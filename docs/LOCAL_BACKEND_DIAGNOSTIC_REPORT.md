# Local enquiry backend diagnostic

9 December 2026 · **READY FOR LOCAL BACKEND STARTUP**

The reported POST went to the static server. Before the repair, a harmless POST with an empty object to `http://127.0.0.1:5500/api/enquiries` returned **405** with `Allow: GET, HEAD, OPTIONS`. A VS Code process owned port 5500 and port 4175 had no listener. The break occurred before request validation, Supabase or a database trigger. The existing API already implements the POST.

## Routing and startup

For a page opened from exactly `http://127.0.0.1:5500`, the contact module now selects `http://127.0.0.1:4175/api/enquiries`. Other origins retain the existing relative endpoint. In particular, use the numeric loopback address in the manual steps. A page opened at `localhost:5500` has a different origin. `ENQUIRY_API_URL` also accepts an absolute URL and takes precedence over the public base URL. Changing only the base while an enquiry URL is set does not redirect submissions.

The installed Live Server extension (5.7.10) supports a workspace proxy. Its actual startup helper binds the underlying server to `0.0.0.0`, as confirmed on this machine. Proxying the API through that listener would also forward requests arriving on network interfaces. The repair keeps the API on IPv4 loopback and uses its existing exact-origin CORS support for the contact POST. Static previews and hosted routing otherwise retain their existing behavior.

- `services/admin-api.mjs` exports `createApiServer()` and `handle()`. Direct invocation creates a Node HTTP listener on `127.0.0.1` using `config.port`. It also starts `startNotificationWorker()` on listening if configured. The worker immediately calls the follow-up RPC and polls deliveries, then repeats every 15 seconds.
- The new local launcher calls the same exported server factory and listens on loopback without starting the background worker. It checks the port, frontend origin, proxy and production flags, and accepts only the owner-identified staging origin or an HTTP upstream on numeric loopback. Starting the listener does not itself check the database. It runs the existing API routes and permissions.
- `services/staging-host.mjs` is a separate entry point for the existing deployment. It wraps the same factory with a static-file allowlist, verifies the staging URL, and listens on `PORT` (default 10000). Its staging directory and binding behavior differ from Live Server. It is unnecessary for this local setup.
- No `package.json` was found at the root or under `services/`. The enquiry path uses local ES modules, built-in Node modules and built-in `fetch`. It runs without an npm install or frontend build. The Codex PATH resolved Node v24.22.3 and did not resolve `npm.cmd`. The installed binaries in `C:\Program Files\nodejs` reported **Node v26.14.0** and **npm 11.21.3**. The tests and commands below use that explicit Node installation.

## Configuration check

The root `.env` exists. Git's ignore check matched it and Git's tracked-file check returned no entry. The checker ran offline with Node's `--env-file=.env`. The module reads `process.env` at import time. Existing process environment variables take precedence over the file, so start in a clean terminal. Presence below means a nonempty entry in the file. Local origin, port, development flags and the expected staging target also passed comparison without printing their values. Key format checks do not validate a key with its issuer.

| Variable | Required | Present | Purpose |
|---|---|---|---|
| SUPABASE_URL | Yes | Yes | Supabase API origin. Matched the known VisionTech-Staging origin. |
| SUPABASE_PUBLISHABLE_KEY | Yes by configuration gate | Yes | Public-key/user-context backend operations. Modern format passed. |
| SUPABASE_SECRET_KEY | Yes | Yes | Server-only service access to the enquiry RPC and health read. Modern format passed. |
| SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY | Legacy alternatives | Neither | Fallback names for the two keys above. |
| APP_ORIGIN | Yes | Yes | Exact allowed browser origin. Matched the local page. |
| RATE_LIMIT_HASH_SECRET | Yes | Yes | HMAC key for submission limits. Passed length and placeholder checks. |
| ADMIN_API_PORT | Optional, default 4175 | Yes | API listener. Matched the local configuration. |
| NODE_ENV | Optional | Yes | Controls production behavior. Local mode check passed. |
| TRUST_PROXY | Optional, defaults off | Yes | Controls forwarded-address trust. Disabled for direct loopback. |
| STAFF_INVITATION_TEMPLATE_APPROVED | Optional gate, defaults false | No | Owner attestation that the hosted invite template matches the reviewed local template. |
| STAFF_INVITATION_REDIRECT_APPROVED | Optional gate, defaults false | No | Owner attestation that the exact invite callback is in the hosted Auth redirect allowlist. |
| STAFF_INVITATION_DELIVERY_APPROVED | Optional gate, defaults false | No | Owner attestation after a controlled SMTP delivery check. |
| STAFF_INVITATION_REDIRECT_URL | Required to enable invitations | No | Must exactly match `APP_ORIGIN/admin/accept-invitation.html`; also must be allowlisted in hosted Auth. |
| RESEND_API_KEY | Optional | No | Server-side email provider credential. |
| NOTIFICATION_APPROVED_RECIPIENTS | Optional | No | Owner-approved recipient mapping. |
| ENQUIRY_FROM_EMAIL | Optional | No | Approved sender. |
| ENQUIRY_NOTIFICATION_EMAIL | Optional | No | Business notification recipient. |
| ADMIN_DASHBOARD_URL | Optional | No | Dashboard link in notifications. |

No missing required names were found. For another installation, obtain the project URL and the matching publishable and secret keys from the intended **staging** project's Supabase dashboard. Enter them directly in the ignored root file using a local editor. Generate the rate-limit secret privately with a password manager (at least 32 random characters). Keep the server secret out of client JavaScript, command history and reports. The public submission itself needs no customer login, cookie, Authorization header or CSRF token. The server sends the modern secret as the upstream `apikey` header. The existing helper uses a bearer only for a user token or a supported legacy JWT key.

## What happens to a submission

1. `contact.html` loads `js/app.js`, which calls `renderContactPage`. The form validates its fields, checks the honeypot and generates a UUID for the payload. An unchanged retry reuses that key while the page remains open. It sends JSON with `Idempotency-Key`, omits credentials, rejects redirects and times out after 20 seconds.
2. The Node handler runs CORS and handles OPTIONS with 204. It permits the configured origin and request headers. `publicRoutes` matches POST and the exact pathname. `sameOrigin` compares the Origin header literally, including scheme, host and port. A missing or mismatched Origin returns 403.
3. Missing required configuration returns 503. The in-memory limiter allows 20 requests per minute per derived client hash. Missing or malformed idempotency UUID returns 400. JSON must be an object, uncompressed, with an application/json content type and at most 32 KiB. Bad JSON, unsupported media and oversized bodies return 400, 415 and 413 respectively.
4. `validateEnquiry` normalizes text, phone and email. Name must be 2–100 characters, phone 7–15 digits with permitted formatting, message 20–2000 characters, consent true and honeypot blank. Email is optional and validated when supplied. The type must be product, general, installation, repair, maintenance or upgrade. The last four require a service description. The model and service fields have length limits. Rejected field data returns 422 before a database call.
5. `saveEnquiry` uses the service credential for `POST /rest/v1/rpc/submit_public_enquiry`. The checked-in SQL validates input again, limits distinct submissions to five per 15-minute bucket, and inserts a NEW enquiry using the idempotency key and enquiry number sequence. A first acknowledged save returns 201, an acknowledged duplicate 200. Persistent throttling maps to 429, an unavailable upstream to 503, and rejected or incomplete database acknowledgements to 502. The browser requires `accepted`, a nonempty enquiry ID and a valid saved timestamp before clearing the form.
6. The checked-in insert trigger `enquiry_created_events` invokes `public.on_enquiry_created()` in the insert transaction. It records `ENQUIRY_CREATED`, an outbox row and dashboard notifications for eligible active administrators. The later `queue_new_enquiry` trigger creates a delivery job from the outbox insertion. A trigger error can abort the insert. A committed outbox or queue record is evidence of scheduling only. Hosted configuration, additional hosted hooks, trigger execution and email delivery were outside this diagnostic.

## Inspection and changed files

Read the complete API entry, staging entry, and the `public-routes`, `config`, `http`, `supabase`, `enquiry-service` and `validation` modules under `services/api/`. Inspected `contact.html`, `js/features/contact.js`, `js/data/contact-config.js`, `.env.example`, `.gitignore`, `services/tests/enquiry-api.test.mjs`, the root README, deployment and contact documentation. Followed the bootstrap, rate limiter, notification worker, environment checker, opt-in staging test, relevant migrations and installed Live Server implementation.

| File changed | Reason |
|---|---|
| `js/data/contact-config.js` | Select the loopback enquiry API only for the verified local frontend origin. |
| `scripts/start-local-enquiry-api.mjs` | Start the existing listener with local safety checks and without automatic queue processing. |
| `docs/CONTACT_FORM.md` | Correct endpoint precedence and link to local startup instructions. |
| `docs/LOCAL_BACKEND_DIAGNOSTIC_REPORT.md` | Record the diagnosis, evidence and manual verification procedure. |

## Test evidence

| Scope | Result |
|---|---|
| Before repair | Local static POST reproduced 405 and the reported Allow header. |
| Syntax | 26 files passed `node --check` across the API, both host entries, enquiry test, local launcher and contact modules. |
| Existing tests | `node --test services/tests/enquiry-api.test.mjs` passed 18/18, zero failures or skips. Upstream fetch is mocked in this suite. |
| Offline environment checker | Five required settings reported present/valid. Both key formats recognized as modern. |
| Startup using root configuration | Started actual helper with upstream fetch disabled by a test-only process guard. An origin-matched empty POST with a valid UUID returned 422. A separate run refused an unapproved upstream before listening. |
| Local HTTP with disposable loopback upstream | Health returned 200 with all three readiness booleans true against the stand-in. Preflight returned 204, exact allowed origin and Idempotency-Key support. Empty body object returned 422. Other origin returned 403. Neither invalid POST reached the upstream. |
| Real browser with disposable loopback upstream | Headless Chrome opened the actual Live Server contact page and submitted synthetic form values to port 4175. The first RPC response simulated failure (API 502); the form kept the entries. Retrying used the same key, received API 201 after a simulated acknowledgement, displayed success and cleared the form. Zero uncaught page exceptions. The stand-in observed one health read and two RPC attempts. |
| Hosted database and email | Untested in this run. No hosted requests, successful persisted enquiry, trigger execution or email delivery are claimed. Test server and stand-in stopped; the original VS Code listener remained running. |

## Manual PowerShell startup

**Terminal 1 — start the API.** The checker and launcher use the root file. Both commands should run from this directory.

```powershell
Set-Location -LiteralPath 'C:\Vision Tech'
$node = 'C:\Program Files\nodejs\node.exe'
& $node --env-file=.env scripts/check-staging-env.mjs
if ($LASTEXITCODE -ne 0) { throw 'Resolve the reported configuration names before starting.' }
& $node --env-file=.env scripts/start-local-enquiry-api.mjs
```

Leave Terminal 1 open. An `EADDRINUSE` message means another process already owns 4175. Inspect `Get-NetTCPConnection -State Listen -LocalPort 4175` and identify its owner before taking action.

**Terminal 2 — open the frontend.**

```powershell
Set-Location -LiteralPath 'C:\Vision Tech'
code.cmd .
```

In the VisionTech workspace, right-click `contact.html` and select **Open with Live Server** if it is stopped. If it is already listening on 5500, reuse it. Open the exact URL below and reload the page to pick up the updated module.

```powershell
Start-Process 'http://127.0.0.1:5500/contact.html'
```

**Check routing without saving anything.** With the API running, this intentionally incomplete request should return **422** and JSON validation errors. It exercises the handler without an upstream write.

```powershell
$key = [guid]::NewGuid().ToString()
curl.exe --noproxy '*' -i -X POST 'http://127.0.0.1:4175/api/enquiries' -H 'Origin: http://127.0.0.1:5500' -H 'Content-Type: application/json' -H "Idempotency-Key: $key" --data '{}'
```

In the browser DevTools console on the contact page, evaluate `(await import('/js/data/contact-config.js')).ENQUIRY_API_URL`. It should show the loopback API on port 4175. A real form submission should appear in Network under **Fetch/XHR** as a POST there, potentially preceded by OPTIONS. Inspect the status and JSON response locally. Keep request bodies and headers private.

**Optional health check.** The existing health endpoint performs a server-side read on the configured database (`select=id&limit=0`, cached for ten seconds). With the current root configuration, running the following is a read against staging. For a fully offline check, run the existing mocked suite below instead.

```powershell
curl.exe --noproxy '*' -i 'http://127.0.0.1:4175/api/health'
```

A 200 with `ready`, `configured` and `databaseReachable` true confirms that specific read. A 503 reports failed readiness. Neither response verifies INSERT or a trigger. To repeat the **offline synthetic submission** with no live credentials or mail, run:

```powershell
Set-Location -LiteralPath 'C:\Vision Tech'
& 'C:\Program Files\nodejs\node.exe' --test services/tests/enquiry-api.test.mjs
```

**Stop safely.** Press Ctrl+C in Terminal 1. Stop Live Server from its VS Code status-bar control if you started it for this session. A subsequent `Get-NetTCPConnection -State Listen -LocalPort 4175 -ErrorAction SilentlyContinue` should return no listener.

## Separate persisted-enquiry and trigger verification

For a later authorized test, prefer a disposable database with the reviewed schema and workers, outbound email and external webhooks disabled. To target a disposable loopback PostgREST/Supabase API, set matching test settings in a local ignored environment file and pass that filename instead of `.env`. Use only its matching credentials. A hosted staging write requires the owner's permission and confirmation that **all** other consumers and database hooks cannot deliver a real message. Disabling this local worker alone cannot establish that.

1. Generate a unique marker in Terminal 2 with `$marker = 'VT-SYNTHETIC-' + [guid]::NewGuid().ToString(); Set-Clipboard $marker`. In the open form enter name **Synthetic Contact Test**, reserved fictional phone **2025550147**, blank email, type **General enquiry**, and paste the marker into the message. Check consent and click **Send enquiry** once. Inspect the POST status and response. Retain the enquiry code and UUID header locally. A timeout leaves the result uncertain; use the same form/key for a retry.
2. Verify storage independently using the authorized Table Editor in the chosen test database. Filter `public.enquiries` by the **exact** returned `enquiry_code` and confirm one row, matching idempotency key, synthetic marker, normalized fields and NEW status. Record its internal `id`. The returned enquiry code and internal UUID are different identifiers.
3. Verify trigger effects separately by that internal UUID. Check `admin_activity` for `entity_type=ENQUIRY`, matching `entity_id` and `action=ENQUIRY_CREATED`. Check `email_outbox` for one matching `enquiry_id` and `notification_delivery` for the matching `outbox_id`. Check `admin_notifications` for NEW_ENQUIRY rows for the eligible recipients at insertion time; zero recipients can legitimately yield zero dashboard rows. Inspect status without triggering delivery. Compare enabled trigger definitions on that database with the checked-in migration before attributing an effect to a particular function.
4. Prefer disposal of the isolated fixture through its normal lifecycle. If a staging test was separately authorized, retain exact test row IDs, verify the marker and idempotency key again, and use the authorized SUPER_ADMIN enquiry deletion flow only for that single row after confirmation. Recheck the parent, notes, outbox and delivery jobs by their recorded identifiers. Dashboard notifications may retain a null enquiry reference, and activity/deletion audit records can persist. Record those residuals by their saved IDs, preserve the audit trail and use the owner's approved retention process. Avoid bulk deletion, shared rate-bucket cleanup or sequence resets.

The local startup and routing checks passed. Live persistence and the current hosted trigger configuration remain unverified by this diagnostic.
