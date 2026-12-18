# Security review

Reviewed against handoff `ec2a77fdaf3b097dc1c933cd10db234a6c3c62b0`.
This is a code review plus focused local and read-only live checks, not a penetration test.

## Identity and client IP

Sites documents `oai-authenticated-user-id` and `oai-authenticated-user-email` as
authenticated visitor identity. The Worker compares the email against the runtime
`BOOKING_OWNER_EMAIL`; missing configuration and anonymous identities fail closed.
Both management endpoints authorize on the server. No alternate forwarded email is used.

Read-only curl requests to both `shimlac.com` and the platform URL, carrying the known
owner email and a fabricated user ID, returned availability with `owner:false`.
Anonymous management returned 403 on the custom domain. These checks support header
sanitization at the public edge for those requests; they do not prove every internal
route, authenticated session transition, or alternate origin. The user subsequently
confirmed Shima's real sign-in and management-panel access. Never expose the Worker directly behind a proxy
that passes caller-supplied identity headers. Merely requiring both identity headers
would not fix an untrusted proxy.

The rate limiter trusts only `CF-Connecting-IP`, never `X-Forwarded-For`. A request
carrying a forged Cloudflare IP was rejected upstream (error 1000); that does not
establish what IP Sites actually forwards. The reviewed Sites identity documentation
does not specify the client-IP contract. Verify with platform support or temporary
privacy-preserving diagnostics in an isolated staging Site, using two controlled
network egresses. Do not infer correct propagation from successful local tests.
If Sites forwards a shared proxy IP, unrelated customers share eight attempts;
if it omits the IP, everyone shares the 25-attempt fallback. If an attacker can control
the trusted IP header, they can bypass the IP limit.

## Abuse controls and remaining exposure

Atomic D1 writes enforce overlap exclusion, fixed-window attempts and three upcoming
appointments per normalized phone. Concurrent local tests cover both appointment
constraints and the eight-attempt cap. The missing-IP fallback shares one key and is
tested separately. Exact completed retries bypass new-attempt accounting, preventing
an uncertain network result from creating duplicates. HMAC hashes hide raw IPs in D1;
they remain pseudonymous data. Expired keys are pruned in bounded batches on attempts.

Phone numbers are **unverified**. Distributed clients can rotate IPs and invent phone
numbers to occupy every available slot, or exhaust another person's phone allowance.
Attackers can send Origin headers themselves. Cross-origin browser protections do not
authenticate a booking customer. The ten-minute fixed window also permits bursts on
both sides of a boundary. Existing controls reduce casual abuse; they do not establish
customer identity or protect against distributed booking abuse.

Prioritize phone verification and short-lived pending reservations with expiry, plus
an edge challenge (with server-side verification) and monitored aggregate booking
velocity. Choose these with Shima because they affect accessibility, delivery costs,
and conversion. A distributed rate limiter alone cannot distinguish real customers
from invented ones. Schema work must append migrations and preserve existing rows.

Invalid requests and availability reads currently do not consume the booking-attempt
quota. They can still cost runtime/database resources; upstream request limits are
needed for volumetric traffic. This change bounds booking and cancellation JSON to
2048 bytes while streaming rather than buffering arbitrarily large bodies first.
Request timeouts and network-level protections remain the hosting edge's responsibility.

## Cross-origin requests, rendering and data

Every POST requires an exact same-origin Origin header. Missing, null and foreign
origins fail with 403, including owner cancellation. No permissive CORS response is
emitted. This prevents ordinary cross-origin browser writes; it is not bot protection.
Origin matching depends on Sites preserving the public request URL and Origin.
No live write was attempted to establish that path in production.

SQL values use bindings. Appointment names render through textContent and phones are
normalized before storage. Booking responses omit customer name/phone; management
responses use no-store. Review D1 access, retention and backups operationally: names
and phone numbers are stored in plaintext, and no automatic retention policy exists.

CSP permits same-origin modules, CSS, fonts and API calls, HTTPS images/media, and
blocks framing, objects, base URLs and foreign form submission. Tests observed no CSP
violations on the main rendered page and completed booking flows in direct tabs.
The framing policy intentionally prevents embedded previews. Axe checks found no
WCAG A/AA violations in the main page; this does not replace screen-reader testing.
HSTS and nosniff remain present. HTTPS remote media may contact third parties.

The user subsequently supplied the blocked inline script: it is Cloudflare's
JavaScript Detections bootstrap (`/cdn-cgi/challenge-platform/scripts/jsd/main.js`).
Following [Cloudflare's CSP guidance](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/#if-you-have-a-content-security-policy-csp),
HTML responses now generate a cryptographically random 128-bit nonce, include it in
the CSP response header and attach it to the site's module tags. Cloudflare documents
copying header nonces to its injected scripts. Nonces change per response; HTML stays
private/no-store. `unsafe-inline`, `unsafe-eval` and fixed challenge-script hashes
are not enabled. Browser tests prove matching-nonce scripts execute and absent/wrong
nonces are blocked. This emulates edge authorization, not real bot detection.

The content editor saves owner drafts to localStorage or exports JSON; it does not
write shared server content. The Worker now includes its button/form only for the
configured owner and authorizes direct requests to `/owner/` editor assets. HTML and
editor assets use private, no-store responses to prevent identity-specific caching.
Anonymous and non-owner visitors always render published content, ignoring old local
drafts. Local drafts can still mask published updates in the owner's browser.

Shima's actual production sign-in and management-panel access were subsequently
confirmed by the user. Booking submission and cancellation in production remain
unverified. That confirmation applies to the existing production release; the new
editor restriction is now deployed in Sites version 13. Anonymous checks on the
custom and platform domains confirm the form is absent, direct editor requests and
forged-identity requests return 403, and management remains denied anonymously.
Shima's editor access after the new deployment still needs her browser confirmation.

## Secrets and deployment

Keep `BOOKING_OWNER_EMAIL` and `BOOKING_RATE_LIMIT_SECRET` in Sites runtime secrets;
do not put their real values in source, hosting.json, test fixtures or client bundles.
No production secrets were read, changed or rotated. Local sample bindings are only
used by the development harness. Changing the rate-limit secret resets IP key identity.
The production build continues to embed only public assets and Worker source.
