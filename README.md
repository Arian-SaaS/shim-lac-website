# shim-lac-website
Public beauty website 

SHIM_LAC is Shima’s Persian, right-to-left nail studio website at https://shimlac.com.
It includes a portfolio, service information, appointment booking, and a guided booking assistant.

## Build

Use Node.js 24. The build script uses Node’s standard library.

```sh
node scripts/build.mjs
```

The output is `dist/server/index.js`, a Cloudflare Worker with the frontend assets embedded.

## Local development and tests

Use Node.js 24 (`.nvmrc`) and the committed npm lockfile:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:4173 directly in a browser tab. The loopback gateway serves the
built frontend and real Worker code through Miniflare/workerd with a local D1 binding.
Migrations are read in journal order and recorded in a local-only migration table.
The development database persists under ignored `.local/d1`; delete that directory
with the server stopped to reset sample data. Restart the command after source edits.
No Cloudflare account, production credentials, or production database is used.

`npm run dev:owner` enables a **local owner simulation** with `owner@example.test`.
The gateway strips incoming identity and proxy headers and derives IP from the socket.
Keep both the gateway and Miniflare ports local; this harness is not a production
authentication proxy. It is not included in the deployed Worker build.

```sh
npx playwright install chromium
npm test
```

On Linux, install browser system prerequisites with Playwright's documented
`npx playwright install --with-deps chromium` when necessary. To use an existing browser:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium npm test
```

Tests start their own gateway on 4173 and authenticated control server on 4174,
use a fresh disposable D1 database, and run serially because each test resets it.
Stop any development server before testing. Test identities and IPs are injected
through opaque local sessions; these simulate the trusted edge and do not verify Sites.
Control routes exist only with `--test` and a generated `LOCAL_TEST_TOKEN`.
`npm run test:api` and `npm run test:ui` select subsets. Open the generated report
with `npx playwright show-report`; failed checks retain traces and screenshots.

The suite covers direct/guided booking, simultaneous overlap and phone-cap races,
idempotent retries, malformed requests, limits and expiry, owner authorization,
cancellation, dashboard times, RTL/mobile overflow, keyboard focus, axe checks,
and CSP violations. See [the security review](SECURITY_REVIEW.md) for trust-boundary
limits and [the handoff report](HANDOFF.md) for execution evidence and publishing status.

All dependencies are development-only. Overrides pin patched `undici` and `sharp`
versions used by Miniflare; review those overrides when upgrading the runtime.

## Source layout

- `public/` contains HTML, CSS, JavaScript, content, images, and the Persian font.
- `worker/index.js` serves the frontend and implements the booking API.
- `drizzle/` contains the ordered D1 migrations and their journal.
- `.openai/hosting.json` identifies the existing ChatGPT Sites deployment and its `DB` binding.

## Runtime

The Worker expects a D1 binding named `DB` with the committed migrations applied.
Configure `BOOKING_OWNER_EMAIL` and `BOOKING_RATE_LIMIT_SECRET` as deployment secrets.
Sites supplies the authenticated visitor email for owner authorization. A deployment outside
Sites must provide a trusted authentication layer before exposing the management routes.

Content editing is owner-only too: the Worker omits the editor form from public pages
and denies non-owner requests to `/owner/` assets. Serve this project through its
Worker, including during development; a generic static server does not enforce these
rules. The editor still saves private drafts in the owner's browser and exports JSON
for publication. It does not update the shared content or D1 database automatically.

Bookings use the Asia/Tehran timezone. The current abuse controls allow eight new booking
attempts per client IP in a fixed ten-minute window and three upcoming appointments per
normalized phone number. These limits reduce abuse; phone ownership verification and
protection against distributed abuse are further work.

The current production workflow publishes through ChatGPT Sites. This repository provides
the editable source. GitHub pushes have no deployment automation configured.

## Original Git history

The imported source matches Sites version 12, commit
`40702128a7a6f9f970d836ec35796f21e1d4d1cf`.

`source-history.bundle` preserves all 12 original commits, including their original hashes,
authors, timestamps, and file versions. The GitHub import commit follows this repository’s
initial README commit. To bring the original history into your local checkout:

```sh
git fetch ./source-history.bundle refs/heads/main:refs/heads/sites-history
git log sites-history
```

## Verification at import

The Node build and JavaScript syntax checks passed. The earlier security release was tested
with an isolated SQLite fixture and a browser preview. A test booking displayed the correct
start and end times. Live checks verified HTTPS, availability, security headers, and rejection
of anonymous management access. Production booking submission and Shima’s actual signed-in
management session still require an end-to-end check.
