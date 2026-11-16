# Development handoff

## Baseline and scope

GitHub main matched `ec2a77fdaf3b097dc1c933cd10db234a6c3c62b0` with a clean checkout.
README was read before editing; no repository or ancestor AGENTS.md was present.
The original bundle verified successfully and was fetched into local `sites-history`;
it contains all 12 original commits, ending at `40702128a7a6f9f970d836ec35796f21e1d4d1cf`.
The existing hosting project ID, public audience, DB binding and applied migrations
are preserved. There are no schema changes.

## Changes

- Added Node 24/npm lockfile setup, a Miniflare/workerd gateway and journal-driven
  local D1 migrations. Development data persists separately from disposable tests.
- Added 29 Playwright checks: 11 API checks and nine browser checks each on desktop
  and Pixel 7 emulation. Sample identities, phone numbers and IPs are synthetic.
- Fixed guided implicit form submission so it advances to confirmation without
  triggering validation of hidden personal fields. Final validation focuses the
  visible required input. The regression failed on desktop and mobile before the fix.
- Bounded JSON parsing to 2 KiB while streaming for booking and cancellation.
  Oversized cancellation previously returned validation 400 after reading the body;
  it now returns 413. Malformed and non-object bodies return 400.
- Documented trust boundaries, distributed abuse exposure and outstanding live checks.

## Verification

Managed Linux environment, Node.js 24.22.1, Miniflare 4.20260730.0 and its workerd,
local compatibility date 2026-08-06, Playwright 1.65.1, system Chromium at
`/usr/bin/chromium`. The date is pinned to the maximum supported by the installed
workerd; production compatibility configuration was not changed.

`node scripts/build.mjs` passed before changes. The final Playwright run rebuilt the
Worker and passed **29/29 in 44.2 seconds**. `npm audit` reported zero vulnerabilities
after explicit patched development dependency overrides. `git diff --check` passed.
No dependencies are shipped in the production build.

Mobile/RTL checks exercised widths 320, 375, 390 and desktop/tablet widths 768/1280,
verified visible navigation without document overflow, keyboard submission/focus and
dialog Escape restoration. Main-page axe WCAG A/AA checks and CSP event checks passed.
The shared interactive browser control tool was unavailable; browser tests ran
headlessly in direct tabs. Human Persian copy review, real devices, Safari/Firefox
and screen-reader reading order remain follow-up checks.

Read-only live checks confirmed availability, no-store/HSTS/nosniff and anonymous
management rejection. Fabricated owner identity headers did not grant owner status
on the custom or platform domain. Python urllib was rejected upstream; curl produced
successful application responses. A forged CF IP request was rejected upstream.
No real bookings, cancellations, customer-table reads or production mutations occurred.

## Hosting status and remaining verification

Sites get_site returned owner role, public access, current version 12, and production
https://shimlac.com. Source credential issuance succeeded; automatic publish-on-push
was false. GitHub source pushes still do not automatically deploy.

The managed environment lacks the Sites `site-workflow.mjs` helper and its installed
plugin scripts. The Sites skill requires existing hosted source to be opened with
that helper and packaged from verified pushed source before publishing. This session
could read hosting state but could not complete that supported source/package flow.
Production remains version 12. Restore the Sites helper environment, open the existing
project, integrate these reviewed GitHub changes, build, push/package the exact source
and deploy through Sites while retaining DB and runtime secrets.

Relevant instruction: [Sites SKILL.md](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md)
says “call `get_site` and `create_source_repository_write_credential`, and open with
the source helper … before editing” and “For hosted work, package with the source helper”.
The GitHub development work is complete separately; the hosted-source opening and
publication steps remain blocked by the missing helper.

Before declaring production booking verified, confirm client-IP propagation through
Sites with controlled staging traffic, submit an approved end-to-end booking, and
have Shima exercise her actual signed-in management/cancellation flow. Local simulated
identity checks cannot establish those production behaviors.

## Follow-up: private content editor

The user subsequently confirmed Shima's actual production sign-in and management-panel
access. Live booking submission and cancellation are still unverified.

The editor was previously shipped to every visitor, although it only saved local
browser overrides and exported files. It now requires the existing server-verified
owner identity: the Worker includes its button and form only in owner responses and
denies non-owner GET/HEAD requests to `/owner/` assets. Those responses and HTML use
private, no-store cache headers. Rendering saved browser drafts now occurs only in
the owner editor module; public visits ignore old local overrides.

The updated build and **34/34 tests passed in 50.9 seconds** using the same isolated
D1/Node 24/Chromium environment. New checks cover anonymous/non-owner/forged identities,
direct asset access, both homepage URLs, private cache headers, owner save/export,
draft persistence and signing out on desktop and mobile. Existing booking tests pass.
There are no D1 schema changes. Owner edits remain local drafts requiring publication.

Sites still reports production version 12. The editor restriction is implemented in
the GitHub PR and requires deployment through the previously blocked Sites helper
workflow before it takes effect on shimlac.com.

## Publication resolved

The native Sites tools support supplying a deployment archive independently of the
missing workflow script. Using a fresh source credential passed through hidden stdin,
the hosted source was cloned and compared against Sites v12: it matched exactly.
The reviewed GitHub source was then copied into that checkout, built, committed and
pushed as `70f7a3f67ae57b79ec13258618276377122c3a32`. Its built Worker matched the
locally tested Worker byte for byte. A deployment archive containing the unchanged
hosting manifest, built Worker and original migrations was accepted by Sites.

Sites **version 13** deployed successfully to https://shimlac.com and the platform URL.
Deployment ID: `appgdep_6afb4941e0cc8191bd7d88013b72c5ae`.
The public audience, existing DB binding and runtime secrets were retained. There
were no schema changes or production booking/customer-table mutations.

Read-only live checks on both domains confirmed no editor button/form at `/` or
`/index.html`, 403 for direct editor HTML/JavaScript and forged owner headers,
`owner:false` for anonymous availability and 403 for anonymous management.
The previous missing-helper publication blocker is resolved; the earlier sections
record the state before this native publishing fallback was completed.
Shima should refresh her signed-in browser to confirm the private editor remains
available to her. Production booking submission/cancellation and client-IP propagation
remain outstanding.

## Follow-up: owner session and DevTools warnings

The user reported seeing the editor at the public URL and then supplied the same
browser's availability response with `owner:true`. That browser is authenticated as
the owner; a public URL does not imply an anonymous session. Fresh anonymous HTTP
checks still return `owner:false`, omit the editor and deny its assets.

Dynamic private editor fields now receive unique IDs and names. Seven focused
authorization/editor/RTL checks passed, followed by both desktop/mobile owner flows
with strengthened assertions checking every tab's field identifiers and CSP events
before reload. No CSP violations were observed in those local flows.

The field fix is deployed in Sites **version 14**, hosted source
`4c6cd553882187b35b0a59ffeda85f02f2addf00`, deployment
`appgdep_6afb4c5c5d5081918e33de961ee92fcb`. DB, secrets, migrations and access policy
were retained. The reported `feature_collector.js` and inline script are absent from
the repository and delivered anonymous HTML. Their source remains unresolved pending
the user's DevTools source URL; CSP has not been relaxed. A direct headless live
browser attempt hit the environment's certificate-authority error; TLS verification
was retained and live HTTP checks used the configured curl client.

## Follow-up: Cloudflare JavaScript Detection CSP compatibility

The user supplied the offending inline script. It is Cloudflare's JavaScript Detection
bootstrap loading `/cdn-cgi/challenge-platform/scripts/jsd/main.js`, rather than an
application editor script. Cloudflare's official documentation describes the exact
`script-src 'self'` error and supports response-header CSP nonces.

The Worker now generates a random 128-bit nonce per HTML response, adds it to the
CSP header and trusted module tags, and retains private/no-store caching. No broad
inline/eval permission or fixed per-ray hash was added. All **37 tests passed in
55.8 seconds**, including distinct anonymous/owner response nonces and desktop/mobile
checks that matching-nonce scripts execute while absent/wrong nonces are blocked.

Sites **version 15** deployed successfully. Hosted source:
`0c14ccfa3d743fddc41dd03f3ca76448d1ab776f`; deployment:
`appgdep_6afb51399f5c8191953088d44f2d7b82`. The built artifact matched the tested build.
Live requests on both domains verified rotating header nonces matching the two module
tags, no unsafe-inline/eval, no public editor and 403 for editor assets. Cloudflare did
not inject its detection script into these curl responses, so actual edge script
execution and disappearance of the user's browser error still require a fresh browser
reload. The separate `feature_collector.js` deprecation warning remains unattributed.
Existing DB, migrations, runtime secrets and public access remain unchanged.
