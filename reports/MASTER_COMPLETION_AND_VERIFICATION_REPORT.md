# VisionTech staging engineering and verification

**Latest status, 11 December 2026.** The local code now supports provider-backed OTP delivery through Resend or SMTP, with a loopback-only SMTP path for synthetic development messages. The complete local Node suite passes 120/124 (four optional browser tests skipped). Real mailbox delivery remains blocked by missing email configuration and the unapplied staging verification migration. No real email, staging change, deployment or push was made. [Provider-independent local OTP](#provider-independent-local-otp-update) · [Local OTP incident](#local-enquiry-and-otp-incident) · [Protected Preview and staging follow-up](#protected-preview-and-staging-follow-up)

## Provider-independent local OTP update

### Implementation

- `services/api/email-provider.mjs` centralizes Resend and SMTP delivery. The OTP service no longer calls Resend directly. Resend is selected explicitly or through the legacy key fallback; email remains disabled when neither provider is configured. The SMTP adapter supports authenticated implicit-TLS SMTP; it does not implement STARTTLS.
- Plaintext SMTP is accepted only for non-production local development, a loopback `APP_ORIGIN`, a loopback SMTP host, one exact `LOCAL_OTP_TEST_RECIPIENT`, and OTP purpose. Other SMTP recipients, hosted origins, production mode and notification-queue use fail closed. SMTP DATA failures that may have been accepted are marked ambiguous, preventing an automatic resend.
- The durable notification queue still requires provider idempotency. Standard SMTP has no idempotency guarantee, so it is rejected for queue purposes; its current Resend integration remains available. Global sender, business recipient and dashboard settings are now validated before a queue claim, so missing configuration does not mutate queued rows.
- `.env.example` and `docs/EMAIL_PROVIDER_CONFIGURATION_GUIDE.md` document the disabled-by-default/local Mailpit setup. The guide keeps Mailpit bound to loopback, limits it to the synthetic `.invalid` recipient, and uses its temporary local database. Docker and Mailpit were not installed in this environment. Automated SMTP tests use a no-dependency in-memory test server bound to `127.0.0.1` and ephemeral ports instead.
- `services/tests/enquiry-verification.test.mjs` exercises the actual HTTP OTP endpoint through the SMTP adapter and reads the generated synthetic code from the loopback capture transport. It verifies the public response omits the code, cooldown, wrong-code rejection, payload binding and successful verification. `services/tests/email-provider.test.mjs` covers adapter scope, MIME, header injection, ambiguous SMTP delivery and queue restrictions.
- Files touched for this update: `.env.example`, `services/api/email-provider.mjs`, `services/api/enquiry-verification.mjs`, `services/api/notification-mail.mjs`, `services/tests/delivery-worker.test.mjs`, `services/tests/email-provider.test.mjs`, `services/tests/enquiry-otp-postgres-local.mjs`, `services/tests/enquiry-verification.test.mjs`, `services/tests/helpers/smtp-capture.mjs`, `docs/EMAIL_PROVIDER_CONFIGURATION_GUIDE.md`, and this report. Other pre-existing modified and untracked project files were preserved.

### Results and boundaries

| Check | Result | Evidence |
| --- | --- | --- |
| Full local Node suite | PASS | `node --test --test-reporter=tap services/tests/*.test.mjs`: 124 tests, 120 pass, 0 fail, 4 skipped. Skips are optional Chromium/Playwright tests that require local browser tooling. |
| Provider-focused tests | PASS | 16 pass, 0 fail, 1 skipped across provider, OTP, notification template and worker tests. |
| HTTP-to-SMTP OTP | PASS, synthetic | Real Node HTTP endpoint and SMTP protocol connected to loopback capture; test response contains no OTP. The PostgREST challenge transport is mocked in this test. |
| Local startup command | PASS, startup/static only | `node --env-file=.env scripts/start-local-enquiry-api.mjs --site` bound the API/site with the worker disabled and reported email disabled. A child process fetched `/contact.html` at 127.0.0.1:5500 and received HTTP 200 with the contact form markup. No API route, Supabase request or email send was made. |
| Disposable PostgreSQL OTP rehearsal using the SMTP adapter | BLOCKED on this rerun | `psql`, `initdb`, `pg_ctl`, Docker and Mailpit are absent from PATH/known install paths. Earlier PostgreSQL 17/pgTAP results below used a provider double and are historical evidence; they do not verify the newly changed SMTP path against PostgreSQL. No attempt was made to connect to staging. |
| Environment readiness | BLOCKED | `.env` was checked without displaying values: Supabase settings exist, email provider/sender/SMTP/test recipient are empty or absent. `.env` remains ignored; it was not edited. |
| Real email / hosted OTP | BLOCKED | No real email was sent. The staging OTP RPC migration remains unapplied, and no sender or test mailbox is configured. |
| Existing queued delivery records | NOT TOUCHED | No remote worker was started. Automated queue tests used mocked transports and synthetic fixtures only. |

### Local inbox setup

Docker was unavailable. For a human-readable Windows inbox, install the official Mailpit Windows binary outside the repo, verify its published release checksum, and run the loopback-only command in `docs/EMAIL_PROVIDER_CONFIGURATION_GUIDE.md`. Configure the API only with a disposable local Supabase/database environment and synthetic recipient `otp-test@example.invalid`; do not repoint it at staging or production for this local rehearsal. The automated capture transport already verifies the SMTP/HTTP code path without a third-party binary.

### Remaining work

1. To repeat the PostgreSQL-backed OTP test after this change, provide or install a disposable local PostgreSQL 17 test toolchain and the pinned local Auth fixture; do not use hosted databases. Then run `services/tests/rehearse-local-migrations.py` and verify the updated SMTP capture assertions.
2. The durable notification queue can only use a provider with a documented idempotency contract. Add and test a second idempotent provider adapter before removing its current Resend dependency.
3. Hosted OTP requires owner-reviewed staging migration deployment, a verified sender and a controlled mailbox. No credentials or approvals were requested in this update.

## Local enquiry and OTP incident

### Root cause and evidence

1. **Reproduced in Chromium.** VS Code served `http://127.0.0.1:5500/contact.html` while port 4175 had no listener. With the browser's native network stack, the OPTIONS preflight for `POST http://127.0.0.1:4175/api/enquiries/code` failed with `net::ERR_CONNECTION_REFUSED`. The browser reported the original generic submission error and hid the code field. There was no HTTP status or API log for that attempt. The POST could not reach Node.
2. **API restored.** With the guarded launcher running, OPTIONS returned 204. The POST returned 503 with `EMAIL_UNAVAILABLE`. The Node error log recorded `api_request_failed` with that same status and code. The health endpoint returned 200 with database connectivity. The configured origin, port and database target matched the documented loopback setup and VisionTech-Staging (`fszrsispjxunckknphaw`). This health check covers basic database connectivity only.
3. **Mail configuration blocked.** The effective environment had no Resend key and no sender. The sender syntax check failed on the absent value. Domain verification and actual mailbox receipt remain unverified. The API stopped before challenge issuance or provider contact. The background worker handles staff notifications separately and was disabled throughout.
4. **Staging schema blocked.** Two read-only checks found no ledger entry for `20261210000100` and neither required RPC signature. Both found five pending delivery jobs and zero enquiry rows for the browser fixture address. No staging records or jobs were written. The database approval boundary below lists the ordered drafts, hashes, dependencies and recovery plan.

### Code changes

- `.vscode/tasks.json` and `scripts/start-local-enquiry-api.mjs` provide a manual VS Code task, **VisionTech: Start local site and API**. On Windows a loopback server could shadow VS Code's wildcard listener. The launcher now checks port 5500 first and retains the existing listener. The final check showed VS Code alone on 5500 and the guarded Node process alone on 127.0.0.1:4175. Startup warnings contain setting names only.
- `js/features/contact.js` identifies an unreachable local API and retains the form. Only HTTP 202 with `verificationRequired: true` opens the OTP step.
- `.env.example`, `services/api/config.mjs` and `services/api/enquiry-verification.mjs` require an exact owner-approved local test recipient before generating a challenge or requesting delivery. Other recipients receive 403 with `TEST_RECIPIENT_REQUIRED` when the configuration is complete. `services/api/supabase.mjs` maps missing challenge RPCs reported as PGRST202 to 503 with `VERIFICATION_UNAVAILABLE`.
- `services/tests/enquiry-verification.test.mjs` and `services/tests/enquiry-otp-postgres-local.mjs` cover the new guards and end-to-end HTTP verification cases. This report records the results. The real .env file remains ignored and untracked.

### Test results

| Check | Result | Evidence |
| --- | --- | --- |
| Local failure and recovery | PASS | Reproduced the original message. After repair the offline case named port 4175. Startup with Live Server already running retained that listener. Repeating the request returned the expected 503 for missing settings. |
| Node regression suite | PASS | `node --test --test-reporter=tap services/tests/*.test.mjs` with local Chrome and Playwright. 119 passed, 0 failed, 0 skipped, 0 cancelled. Includes missing provider, sender, test recipient, wrong recipient, missing RPC and provider failure cases. |
| Chromium across 5500 and 4175 | PASS synthetic | Real contact page and Node HTTP server with in-memory database and provider substitutes. Code request returned 202 and displayed the entry step. Wrong code returned 422 with CODE_INVALID. Correct code returned 201 and the form displayed success. One synthetic provider acceptance and one fixture submission. |
| Isolated PostgreSQL 17.12 | PASS synthetic | `services/tests/rehearse-local-migrations.py` ran the twelve SQL files on a fresh loopback cluster. Five pgTAP suites passed 21 + 19 + 12 + 9 + 15 = 76 assertions. All 15 OTP SQL checks passed. Fixture rollback and disposable cluster cleanup succeeded. |
| OTP lifecycle via Node and disposable PostgreSQL | PASS synthetic | HTTP 202 on issue, 429 during cooldown, 422 for wrong or expired code, 202 on resend and 422 for a changed payload. SQL rejected the prior proof after resend and locked out five incorrect attempts. Concurrent correct submissions returned one 201 and one 200. Reuse with the original key returned the same receipt, a new code request for that completed key returned 409, and counts stayed at one enquiry, one outbox and one delivery job for that submission. The synthetic rate-limit and provider retry tests passed. |
| Real Resend sender, receipt and hosted verification | BLOCKED | No approved mailbox, usable sender or sending key. Both challenge RPCs are absent on staging. No email or remote migration was attempted. |

### Required owner configuration

1. In Resend, verify the sender domain and create a sending-only key restricted to that domain. Configure `RESEND_API_KEY` and `ENQUIRY_FROM_EMAIL` privately in `C:\Vision Tech\.env`. The sender can be a bare address or a display name with one address. [Resend domain verification](https://resend.com/docs/dashboard/domains/introduction) · [Resend key permissions](https://resend.com/docs/api-reference/api-keys/create-api-key)
2. Approve one owner-controlled mailbox for synthetic testing. Set `LOCAL_OTP_TEST_RECIPIENT` to that single bare mailbox locally. Leave `NOTIFICATION_WORKER_ENABLED=false`. Staff notification recipient settings are independent of OTP delivery.
3. Review and separately approve the pending staging migrations after a fresh preflight and recovery check. The request needs `issue_enquiry_challenge(uuid,text,text,text)` before the synchronous Resend call. Final admission needs `verify_enquiry_challenge(jsonb,uuid,text,text)`. Keep the existing proof checks in effect.
4. Restart the guarded API after environment changes using the VS Code task or `node --env-file=.env scripts/start-local-enquiry-api.mjs --site` from the project root. Keep one API process running. After explicit test approval use the approved address on the local contact form. Confirm actual receipt in the mailbox and enter the code directly in the form. A provider message ID establishes acceptance only. Keep credentials and verification codes out of chat and logs.

Reviewed 10 December 2026 on `visiontech-website-updates`. The local frontend and API authenticated a disposable administrator against VisionTech-Staging, restored the browser session and loaded eight protected dashboard sections. Email verification now works in the local application and disposable PostgreSQL. Hosted staging sign-in, hosted OTP persistence and real email delivery still require commissioning. **Production readiness is blocked.**

## Initial audit

The working tree already contained public catalogue, image delivery and frontend fallback changes. The initial Git inspection found nine modified tracked files plus public API handlers, a catalogue incident report and tests. The baseline command `node --test services/tests/*.test.mjs` passed 98/98 before this implementation.

| Finding | Evidence before repair | Engineering decision |
| --- | --- | --- |
| Local login displayed “Failed to fetch” | The frontend selected port 4175 for the exact Live Server origin. Port 5500 served the frontend while 4175 initially had no listener. | Start the guarded listener, add an optional one-command local site, improve connection feedback. |
| Hosted admin returned 404 | The repo contained public product and image functions only. The default admin base selected the current origin. A current request to the Pages origin's `/api/auth/session` returned 404 and HTML. | Keep Pages static, present a private-site notice, and prepare exact-host Vercel Preview routing to the existing Node application. The supplied Vercel production alias does not identify a private staging environment. |
| Unverified public submission | The Node endpoint called `submit_public_enquiry` directly. Staging grants permitted its execution by the service role. Its validation accepted a blank email. | Implement email proof before admission and remove the old direct service RPC grant in a draft migration. |
| Single-process sessions and timers | Session IDs index an in-memory Map, refresh requests coalesce in that process, and delivery uses a polling worker. Images also need a Python/Pillow runtime. | Keep the existing single-instance staging host behind the preview origin. Never route private requests across independent session Maps. |
| Email delivery unresolved | The local server environment lacked the Resend key, sender, business recipient, approved recipient map and dashboard URL. The guarded launcher deliberately avoided the worker. The staging host lacked an opt-in worker startup. | Add explicit worker enablement, sender validation, bounded retries and manager visibility. Keep the existing five pending jobs paused during a mailbox drill. |
| Existing protections | Auth verifies the provider user and active database profile, uses HttpOnly cookies, pins mutation origin and checks permissions on the server. User-scoped requests retain the user token. | Reuse the current route contracts, RPCs, database triggers, login, recovery, product media and notification implementations. |
| External prerequisites | A private hosted API/preview pair and delivery configuration could not be established. Vercel deployment listing returned 403 under the requested team scope. | Run local, disposable-database and approved staging tests independently. Obtain explicit approval before any deployment. |

## Authentication and admin behavior

The linked reference file and the configured Supabase URL matched `fszrsispjxunckknphaw`. Staging test identities used unique synthetic emails, random in-memory passwords and preconfirmed test accounts without invitations. The owner approved these specific fixtures. The test changed roles only on those fixture IDs. Role-change notification records belonging to the fixture were removed inside the same transaction as the change, before any worker could claim them. Provider recovery used a generated synthetic recovery link and did not send a recovery email.

| Scenario | Expected | Actual and scope | Status |
| --- | --- | --- | --- |
| Active ADMIN login | Supabase verifies password and active profile, login audit succeeds, browser gets a session | Real staging ADMIN logged in through Chrome at port 5500 and the guarded API on 4175. Subsequent session request returned 200/ADMIN. | PASS |
| Session restoration and logout | Refresh preserves the authorized session, logout invalidates the cookie | Browser reload and sign-out succeeded. API rejected the prior cookie. Concurrent refresh used the real provider. | PASS |
| Incorrect password and disabled account | Generic rejection, existing disabled session loses access | Synthetic incorrect and unknown credentials returned the same 401. Disabling the synthetic STAFF profile denied new login and invalidated the existing session. | PASS |
| Invalid role, wrong origin, missing session | Reject private access based on server identity and profile | STAFF was denied management routes, forged browser role did not elevate privileges, wrong-origin mutations failed, anonymous requests to eight live route families were denied. Local suite covers the role matrix. | PASS |
| Password recovery | Short-lived recovery cookie, single-use token, prior sessions invalidated | Genuine staging token exchanged, replay denied, synthetic password changed, new password worked and prior password failed. Inbox delivery and hosted callback still need the controlled mailbox. | PASS for token lifecycle |
| Dashboard, enquiries, notifications, activity, staff, services, products, product images | Authorized reads through normal UI | Chromium observed successful staging API responses for all eight sections following real login. Tests inspected statuses and role without logging customer payloads. | PASS for reads |
| Enquiry details, status, notes, follow-ups, assignment | Validate inputs and scope mutations to the actor | Local HTTP tests and disposable SQL exercised role restrictions, allowed changes, user-scoped RPCs, notes and audit history. The approved staging drill did not edit customer enquiries. | PASS locally |
| Product editing, image processing and publication | Manager access, content validation, independent rights controls | Local suite covers CRUD, archive/restore, unsupported bytes, image decoder failures, JPEG/PNG/WebP upload, private delivery, role denial and publication checks. Hosted editor enablement remains owner-controlled. | PASS locally |
| Services, settings and staff edits | Role-checked RPCs and explicit publication flags | Local HTTP tests exercised valid edits, invalid input and role restrictions. Only SUPER_ADMIN could use settings. Staging business settings were not changed. | PASS locally |
| Invitations | Fail closed until sender, callback and template are approved | Local suite validated invitation contracts, account eligibility, duplicate prevention, callback checks and single-use setup. Real staff invitations and inbox testing remain blocked. | PASS locally |
| Product importer | Local operator only | Existing authorization suite passed. Hosted pages show the local-operator limitation. No external import or catalogue write was performed. | PASS locally |

The owner’s permanent SUPER_ADMIN was not used. SUPER_ADMIN behavior was exercised with local fixtures and SQL tests. The temporary staging ADMIN and STAFF passed 48 named checks in total, including the Chrome checks above. Independent SQL subsequently found **0** fixture Auth users, profiles, activity rows and related notifications. The pending queue and failed outbox counts matched their pre-test values.

## Enquiry verification

1. The form sends normalized fields, consent and a random idempotency key to `POST /api/enquiries/code`. The server validates origin, size, data types, honeypot and required email.
2. Node generates a six-digit code with `crypto.randomInt`. Its HMAC binds the exact normalized payload, request key and code. The proof, keyed email tag and timestamps remain in the private schema. Raw codes are confined to the in-memory provider request. The API acknowledges dispatch only when the provider responds with a message ID.
3. `POST /api/enquiries` requires that proof. The SQL wrapper locks the challenge, persists failed attempts, checks expiry and invokes the existing enquiry RPC in the same transaction as recording the receipt. Repeating the same valid request returns the original receipt. A changed address, message, key or code cannot authorize another enquiry.
4. Limits are ten minutes per code, five wrong attempts, sixty seconds between sends to an address, five issues per address per hour and twenty per IP hash per hour. The existing submission limiter still applies. A resend replaces the active proof for the same request. Opportunistic cleanup removes challenge records older than 24 hours the next time a code is requested. Rotating the HMAC secret invalidates pending codes.
5. Provider failures leave the enquiry unaccepted. If a code or the acknowledgement is lost, the form keeps the entered details. Successful enquiry storage and subsequent staff email are separate operations.

| Test | Expected and observed | Status |
| --- | --- | --- |
| Missing code, missing email, honeypot, missing sender | Requests failed before persistence. Live staging preflight found zero rows for its fresh request ID. | PASS |
| Correct, wrong and expired codes | Disposable PostgreSQL accepted the correct proof and rejected wrong and expired proofs. | PASS |
| Resend and too many attempts | Cooldown applied across request IDs, five incorrect guesses blocked the correct code, resend replaced the old proof. | PASS |
| Binding and concurrent retries | Two HTTP requests against real disposable PostgreSQL returned one 201 and one 200 with the same enquiry number. SQL counted one enquiry, one outbox and one corresponding delivery job. | PASS |
| Legacy admission and direct client access | Disposable SQL denied service-role execution of the former admission RPC and denied client execution/read access to verification internals. | PASS locally |
| End-to-end browser interaction | Mobile Chromium completed the real form through Node using a synthetic provider and RPC transport. A separate HTTP-to-PostgreSQL test used the real migration and a synthetic provider. | PASS locally |
| Hosted OTP and delivery to a mailbox | The migration is absent remotely, and provider credentials and a controlled mailbox are pending. | BLOCKED |

### Draft migration and recovery

`supabase/migrations/20261210000100_enquiry_email_verification.sql`  
SHA-256 `8EBD447D420198BD184392EF550F895988850A62E93422D832913F89A95E149E`.

The migration creates `vt_verification.enquiry_email_challenges`, two indexes and two service-only SECURITY DEFINER RPCs with `pg_catalog, pg_temp` search paths and qualified application objects. It enables RLS, revokes client and service grants on the private schema/table, and revokes direct execution of the unverified persistence RPC. The only supported HTTP admission route then requires OTP. The underlying service key remains a highly privileged server credential. Transient challenge data belongs outside the business backup inventory. A fresh recovery target must recreate the private schema and RPCs from versioned migrations. Visitors request fresh codes after recovery.

Staging recorded ten earlier migration versions through `20261123000100`. Both the existing authorization-locking draft `20261209000100` and the OTP draft are absent from that ledger. An unrestricted push of the checkout would include both. Review their versions and checksums separately, reconcile the dry-run output, and deploy only an explicitly approved set. The OTP draft was exercised on the ten-migration baseline in a disposable database. The fifth pgTAP suite also ran after loading the locking draft there.

For a failed rollout, disable public submission and the worker first. A failed transaction rolls back its schema/grant changes. After a committed migration, retain business rows, outbox records and audit history. Restore service by rolling forward the verified RPC/client pair. Re-enabling direct execution of the former RPC would reopen unverified admission and requires a separate approved security decision. A deployment rollback must keep the public submission endpoint closed until compatible code is restored.

## Staging security and mail evidence

A read-only catalogue inspection found 12 public tables with RLS enabled, 12 public policies, 30 public indexes and 16 foreign keys. The public schema contained products, profiles, enquiries, enquiry notes, email outbox, staff activity, admin notifications, notification delivery, product media, service content, site settings and submission rate limits. Anonymous table SELECT was granted only for products and service content. None of the twelve tables granted anonymous INSERT, UPDATE or DELETE. The actual product query returned 19 visible products. The media bucket was private, with the client object restriction present. Upload permissions and rights checks were separately exercised in local tests.

Live execution grants on `record_own_login` and `admin_add_enquiry_note` allowed authenticated and service roles. `admin_set_staff`, `claim_notification_delivery` and the existing `submit_public_enquiry` allowed only the service role among application roles. Read-only inspection observed `enquiry_created_events`, `queue_new_enquiry`, `queue_operational_notification`, `reflect_new_enquiry_delivery`, `notify_enquiry_outcome`, `notify_staff_access` and product guard triggers. The local secret scan compared the configured secret values against the candidate working-tree files without reporting any values. It returned zero matches. Git ignored the real environment file and did not track it. The previous note/staff locking correction remains a distinct **hosted security blocker** pending deployment review.

Both failed outbox records carried the exact historical reason “No active administrator notification email is configured.” One active manager notification address existed at the latest inspection. The queue had five pending jobs, with no claim attempted against it during this task. The local service had no sending configuration. A failed record does not establish the current provider or inbox outcome.

The worker uses `FOR UPDATE SKIP LOCKED`, a lease checked on completion, a stable provider idempotency key, message fingerprints and a retry window. Configuration or provider failure schedules a retry. Six unsuccessful attempts enter REVIEW. A worker reclaiming a previously abandoned seventh attempt records REVIEW before sending. SUPER_ADMIN can see up to 25 recent review job IDs and attempts. Managers see aggregate counts and eligible enquiry outbox information. No recipient addresses or message previews are exposed by the new summary. Provider acceptance records its ID. Actual inbox delivery has not been tested.

## Local startup, hosting and configuration

From the repository in PowerShell:

```powershell
node --env-file=.env scripts/start-local-enquiry-api.mjs --site
```

Open `http://127.0.0.1:5500/admin/index.html`. Check `http://127.0.0.1:4175/api/health`. If using the existing Live Server, omit `--site`. Keep the terminal running. The launcher checks the exact upstream, local origin, port and direct-loopback settings before binding. The optional site serves allowlisted frontend files only, including local preview images. A direct request for `/.env` returned 404.

| Environment | Required configuration and behavior |
| --- | --- |
| Node staging API | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `APP_ORIGIN` and a secret `RATE_LIMIT_HASH_SECRET` of at least 32 characters. Keep the exact HTTPS preview origin, `NODE_ENV=production`, `TRUST_PROXY=false` unless the trusted hop chain is independently established, and one instance. NAT or a shared proxy may cause visitors to share the same rate budget. |
| Vercel Preview | The repository has a locally tested Vercel-oriented module named vercel.mjs, but no root vercel.json. Vercel documentation names vercel.json or vercel.ts as project configuration; platform activation of the .mjs file is unverified. The allowlisted packager and route-builder tests are local evidence only. Exact origin-dependent routing is blocked; see docs/VERCEL_STAGING_CONFIGURATION.md. |
| Private hosting | The existing staging Docker image runs Node and Pillow. `STAGING_PRODUCT_EDITOR_ENABLED` remains an owner decision. A process restart expires sessions. Multi-instance deployment requires a shared token store, atomic refresh/revocation and shared rate limits before scaling. Opaque session cookies use HttpOnly, Path=/api, SameSite=Strict and Secure on HTTPS. Exact Origin and JSON checks protect state changes. |
| GitHub Pages | The project site's public catalogue, service and contact-settings GETs can use the published-content handlers. Staff sign-in, password reset, invitation completion and public form submission require a supported host. A Chromium test loaded the patched Pages login and dashboard with zero private API calls. The deployed Pages copy still returns HTML 404 for the private session path. |
| Email | Use a sending-only `RESEND_API_KEY`, verified `ENQUIRY_FROM_EMAIL`, approved `ENQUIRY_NOTIFICATION_EMAIL`, `ADMIN_DASHBOARD_URL`, and optional `NOTIFICATION_APPROVED_RECIPIENTS` mapping. Set secrets only in the private host or ignored local environment. `NOTIFICATION_WORKER_ENABLED=true` explicitly enables claims on the staging host after validation. Sender setup is owner-pending. |
| Staff invitations | The existing template, exact redirect URL and delivery approval flags remain separately required. Verify `STAFF_INVITATION_REDIRECT_URL`, `STAFF_INVITATION_TEMPLATE_APPROVED`, `STAFF_INVITATION_REDIRECT_APPROVED` and `STAFF_INVITATION_DELIVERY_APPROVED` before enabling invitations. |

## Verification totals from the previous session (historical; not rerun on 2026-12-10)

| Evidence set | Passed | Failed | Scope |
| --- | ---: | ---: | --- |
| Final Node test runner | 113 | 0 | Zero skipped. Includes provider doubles, real HTTP, local file processing, Chrome tests, auth, authorization, enquiry, delivery, product, preview routing and Pages UI. Baseline 98 is excluded from the total. |
| Disposable PostgreSQL 17.12 pgTAP | 76 | 0 | Five suites, respectively 21, 19, 12, 9 and 15 assertions. Included the prior locking draft only on the disposable database. |
| Dedicated SQL verification assertions | 15 | 0 | OTP privileges and transaction semantics. Fixture rollback independently checked empty. |
| HTTP-to-PostgreSQL integration scenarios | 2 | 0 | Concurrent acceptance and duplicate prevention, then field preservation and the five-admission rate limit. Synthetic mail transport. Disposable server stopped. |
| Auth and dashboard against VisionTech-Staging | 48 | 0 | Local HTTP/browser origins, real provider, approved disposable roles, recovery and cleanup. |
| Public Chromium smoke checks | 30 | 0 | Five public pages at 1280 and 390 pixels, all 19 detail models at desktop width and one at mobile width. Verified catalogue/enquiry links and loaded image sources. |
| Live staging enquiry preflight | 7 | 0 | Health, missing code/email, honeypot, missing mail configuration, anonymous access denial and zero fixture enquiries. |
| Packaged staging host on loopback | 8 | 0 | A fresh frontend package and the actual staging server returned the expected HTTP codes for health, login HTML, anonymous session/enquiries, disabled editor, public services/settings/catalogue. Supabase reads targeted staging. |

**Historical previous-session total: 299 passed, zero failed.** This is not a fresh total in the current continuation. Current independently rerun results are recorded below.

The following six external checks remain **BLOCKED**: (1) deployed staging routes and headers, (2) real browser login through the deployed preview and cross-host proxy, (3) hosted OTP persistence and old-RPC denial after migration, (4) live OTP delivery to the approved mailbox, (5) a controlled queued staff email and its provider/inbox reconciliation, and (6) a delivered invitation or recovery link through the hosted callback. A deployed SUPER_ADMIN session and business-record mutations were outside the approved fixture drill. The tests above are not evidence of those specific operations.

## Important files

| Purpose | Files |
| --- | --- |
| Startup and hosting | `scripts/start-local-enquiry-api.mjs`, `services/staging-host.mjs`, `services/api/static-site.mjs`, `services/package-static-site.mjs`, `vercel.mjs`, `api/staging-unavailable.js`, `.env.example` |
| Public read-only API | `api/public/services.js`, `api/public/contact-settings.js`, `services/api/public-site-content.mjs`, `services/api/public-catalogue.mjs`, `services/api/config.mjs`, `js/data/public-content.js` |
| Admin and enquiry interface | `admin/index.html`, `js/data/admin-config.js`, `js/admin/app.js`, `js/admin/invitation.js`, `js/admin/password-reset.js`, `js/admin/notifications.js`, `contact.html`, `js/features/contact.js`, `js/data/contact-config.js` |
| API and worker | `services/admin-api.mjs`, `services/api/public-routes.mjs`, `services/api/enquiry-verification.mjs`, `services/api/enquiry-service.mjs`, `services/api/validation.mjs`, `services/api/notification-mail.mjs`, `services/api/session-store.mjs`, `services/api/http.mjs` |
| Database and tests | OTP migration above, `supabase/tests/002_enquiry_api_security_test.sql`, `services/tests/enquiry-verification-local.sql`, `services/tests/enquiry-otp-postgres-local.mjs`, `services/tests/enquiry-verification.test.mjs`, `services/tests/enquiry-api.test.mjs`, `services/tests/delivery-worker.test.mjs`, `services/tests/admin-audit.test.mjs`, `services/tests/auth.test.mjs`, `services/tests/staging-routing.test.mjs`, `services/tests/static-host-browser.test.mjs`, `services/tests/staging-package-local.mjs`, `services/tests/staging-enquiry.mjs`, `services/tests/staging-public-browser.mjs`, `services/tests/public-catalogue.test.mjs` |
| Operator guidance | `README.md`, `docs/CONTACT_FORM.md`, this report |

## Reproducing the checks

- Run `node --test services/tests/*.test.mjs` for the application suite. Set `VT_PLAYWRIGHT_MODULE` to a local playwright-core installation, `PLAYWRIGHT_BROWSERS_PATH` to its browser cache, and `VISIONTECH_PYTHON` to an interpreter with Pillow for full browser and image coverage.
- Start the guarded local site, then run `node --env-file=.env services/tests/staging-public-browser.mjs`. The separate `node --env-file=.env services/tests/staging-package-local.mjs` command uses an ephemeral local port and a new static package.
- For the staging preflight set `VISIONTECH_STAGING_TEST_APPROVAL=fszrsispjxunckknphaw` in the requesting shell and run `node --env-file=.env services/tests/staging-enquiry.mjs`. It reads staging and checks refusal paths with mail disabled.
- In a disposable PG17 database named `vt_master_otp_test`, initialize the Auth/Storage fixture schema and ten baseline migrations, then apply the OTP draft **locally**. Run `psql -X -v ON_ERROR_STOP=1 -f services/tests/enquiry-verification-local.sql` against that disposable database. With its loopback port in `VT_LOCAL_PGPORT` and its psql binary in `VT_LOCAL_PSQL`, run `node services/tests/enquiry-otp-postgres-local.mjs`. This latter test writes synthetic rows and requires an empty fixture database. Dispose of the cluster afterwards. The test runner used a native PG17 installation, a clean Auth schema fixture and pgTAP 1.3.3.
- The staging Auth drill used the existing opt-in test with a temporary browser extension to the harness and transaction-scoped fixture notification cleanup. This was a real Supabase login through a local frontend/API. A future browser test through a Vercel preview requires separate approval and a live preview.

## Owner decisions before deployment

1. Confirm the private staging API/preview HTTPS origins or select a staging host. Read-only access to the Vision-Tech Vercel team's deployment records is sufficient for inventory. Separate permission is required to deploy a preview. Keep a single API instance until shared state is implemented.
2. Review the OTP migration and separately reconcile the earlier pending authorization-locking migration. Approve the exact staging deployment set after reviewing the dry run. Keep public admission closed during an incompatible API/database rollout.
3. Complete the planned verified sender and owner-controlled mailbox setup in the private secret store. Approve a single controlled OTP and staff notification test. Keep the general worker disabled and review the five older jobs before authorizing processing. Observe provider acceptance, compare the saved provider ID and confirm arrival in that mailbox.

No migration was applied to a hosted database. No website was deployed, email sent, production Supabase connection made, or Git change committed or pushed. The custom domain's A lookup returned “DNS name does not exist.” DNS and registrar settings were untouched.

## Local-only continuation — 2026-12-10

This section supersedes the earlier test headline for current-session status. Work stayed inside the local checkout and disposable loopback PostgreSQL environment. No .env value was read or printed. No Supabase project, Vercel account, remote database, email provider, production site, DNS, or GitHub write operation was contacted.

### Checkout and preserved work

- Repository origin is https://github.com/ManavDetroja/Vision-Tech.git; current branch is visiontech-website-updates; HEAD is 51418a50c5a135f3df8dafd0672c59ea5e1b6437.
- The locally recorded upstream comparison is 0 ahead / 0 behind. No fetch was performed, so this does not assert that GitHub has not advanced since the last fetch.
- Before this continuation's documentation additions, the worktree contained 40 modified tracked paths and 25 untracked files. It had no staged files, deletions, or conflicts. Existing work was preserved. Nothing was committed, pushed, or merged.
- .env is ignored by .gitignore and is not tracked; .env.example remains tracked. The .env file was not opened. High-confidence credential scanning found no credential-shaped values in the examined working-tree text. Two case-insensitive Resend-pattern matches were false positives in synthetic fixture/Cloudflare text after sanitized-context review. No secret contents were emitted.
- git diff --check HEAD returned 0; output consisted of Git's LF-to-CRLF working-copy warnings.

### Tests rerun

| Check | Current result | Scope and limits |
| --- | --- | --- |
| node --test --test-reporter=tap services/tests/*.test.mjs | 112 passed, 0 failed, 4 skipped (116 total) | Application/API unit and integration tests. Skips were the OTP browser submission, logo Chromium renderer, product-image file-picker browser test, and GitHub Pages browser test. Each skip names the missing local Playwright/Chromium dependency. |
| node services/tests/local-site-rehearsal.mjs | Exit 0; 8 route checks passed | Started the actual guarded API/site launcher using a temporary synthetic Supabase-compatible fixture, not .env or hosted Supabase. /api/health and /admin/index.html returned 200; anonymous session/enquiry endpoints returned 401; disabled product editor returned 503; fixture-backed public services/contact settings/catalogue returned 200 and 19 products. The script asserted /.env returned 404. Browser-only login/section-navigation/logout and public responsive-browser checks were explicitly skipped because VT_PLAYWRIGHT_MODULE is unavailable. |
| python scripts/test-product-catalogue.py --output <temporary-directory> | BLOCKED; process exit 1 | The available Python runtime lacks playwright: ModuleNotFoundError: No module named 'playwright'. No browser catalogue checks ran in this continuation. |
| Disposable local PostgreSQL rehearsal with --locking-suite | PASS | PostgreSQL 17.12 and pgTAP 1.3.3 in a disposable native cluster. The runner applied 10 baseline migrations plus the two local drafts for the test only. All five pgTAP suites passed (76 assertions); the OTP SQL fixture passed 15 assertions and verified rollback/empty fixture state; the real-PostgreSQL HTTP flow passed concurrency, duplicate prevention, data preservation, rate limit and synthetic provider retry checks. The locking review reported 20 passed, 0 failed, 0 skipped, 0 blocked. Eight two-session authorization/reassignment checks passed, including both status and follow-up races, denial after reassignment, event suppression for denied operations, and allowed ADMIN/SUPER_ADMIN operations. The disposable server was stopped and its temporary directory removed. This is local synthetic evidence, not hosted compatibility or live email evidence. |
| git diff --check HEAD | PASS, exit 0 | No whitespace errors; only line-ending conversion warnings. |

The local-site rehearsal test was adjusted to report its browser-only portion as skipped when Playwright is unavailable, then continue the non-browser loopback checks. It does not convert skipped browser checks into passes.

### Files changed in this continuation

- services/tests/local-site-rehearsal.mjs — browser-only checks are now explicitly skipped when Playwright is unavailable; non-browser local startup and route checks still run.
- docs/VERCEL_STAGING_CONFIGURATION.md — exact proposed Vercel settings, environment-variable placement, origin requirements, unsupported-config finding, and owner actions.
- reports/MASTER_COMPLETION_AND_VERIFICATION_REPORT.md — current-session evidence, historical-total clarification, Vercel/catalogue blockers, and migration recovery plan.

No application runtime, database migration, RLS policy, .env file, hosted setting, or product record was changed in this continuation.

### Security and implementation review findings

- The current worktree still has local changes; none were staged or discarded. The broader current scope is 40 modified tracked paths and 25 untracked files, not the 28-file count in the earlier request. The diff and tests were reviewed with emphasis on auth/session handling, OTP lifecycle, notification queue, product-media access, routing, migrations and security-sensitive configuration.
- The public Vercel product-image handler calls the media delivery path that requires SUPABASE_SECRET_KEY to retrieve private Storage bytes after its publication check. Do not place that key in the Vercel build or browser. It must be routed to the private staging API.
- The repository contains no supported root Vercel configuration file. vercel.mjs is imported by tests but cannot be assumed to configure Vercel. Therefore neither the allowlisted dist output nor host-conditional staging rewrites can be claimed active on Vercel. Current Vercel deployment settings and auto-deployment behavior remain uninspected.
- The Pages client uses https://vision-tech-chi.vercel.app as a proposed public catalogue origin, but the prior incident report recorded HTTP 404 for that host's /api/public/products endpoint and states that no working production API origin was identified. That host is not confirmed as an operating API or a staging API; this continuation did not contact it. The published catalogue issue remains unresolved until a supported API function/rewrite is deployed and verified.
- The local launcher command documented above was exercised by the rehearsal with synthetic fixture values. It was not run against the real .env or live staging in this continuation. The Node auth tests passed with isolated mock providers; live Supabase login was not repeated.
- No real email was sent. OTP and notification outbox flows were exercised using synthetic local database records and provider doubles only. Existing staging delivery jobs were not accessed or modified.

### Vercel staging configuration

The exact proposed Vercel project settings, required Preview/API origins, environment-variable placement, secret separation, routing requirements and blocked platform checks are in [docs/VERCEL_STAGING_CONFIGURATION.md](../docs/VERCEL_STAGING_CONFIGURATION.md). Owner-confirmed HTTPS Preview and dedicated API origins are still missing. This blocks verification of cross-host cookies, Vercel rewrites, deployed headers, private image delivery and a real browser login against the hosted Preview.

### Reviewed local migration plan and recovery limits

The two local migration files used by the disposable tests are:

| Order | Version and file | SHA-256 | Local evidence |
| --- | --- | --- | --- |
| 1 | 20261209000100_admin_authorization_locking.sql | 2997C97DA1C94384E7C8AA3929A96AE3030FECA0ADDD543ECABD06D6AD5AD82B | Replaced the two reviewed admin functions only in the disposable cluster; locking/RLS tests passed. |
| 2 | 20261210000100_enquiry_email_verification.sql | 8EBD447D420198BD184392EF550F895988850A62E93422D832913F89A95E149E | Installed the challenge schema/functions and ACL changes only in the disposable cluster; pgTAP/OTP tests passed. |

Before any future staging change, independently confirm the linked project reference equals fszrsispjxunckknphaw, inspect the current remote migration ledger and relevant object state read-only, and run a fresh npx supabase db push --dry-run. The dry run must list exactly these two pending versions in this order and no other SQL. Stop if the remote state differs. The remote ledger was not queried during this continuation; earlier reports are historical evidence only.

Only after those checks and separate explicit deployment approval should the supported deployment command be considered. Because db push applies all pending migrations, do not run it if the dry-run lists any additional version. Apply the function-locking correction before the OTP migration, then stop immediately on any error. No migration was applied now.

These migrations have no safe automatic reverse path. Reverting the locking function could restore the authorization race; dropping the OTP schema or restoring direct access to the legacy submission RPC could lose challenge state or weaken verified-submission security. If a deployment fails or produces unexpected state, stop, preserve the ledger/data, do not reset/drop/repair, and inspect the applied version plus database objects read-only. Prefer a new forward corrective migration. Before a real deployment, confirm a recoverable staging database export or provider backup; the independent off-site full-system backup remains unverified.

### Hosted checks still blocked

The exact staging Preview origin and dedicated staging API origin are required to run:

1. Vercel build/output, host-conditional rewrite, cache/header and fallback routing tests.
2. Browser admin login, session refresh/logout, cookie scope, and STAFF/ADMIN/SUPER_ADMIN access through the real Preview and API host.
3. Hosted OTP request/verification, cross-origin browser behavior, persistence, and confirmation that legacy direct submission remains denied after the migration.
4. Real one-time OTP, invitation, or recovery-message delivery to an owner-controlled test mailbox; this requires separately approved sender configuration and is not part of local testing.
5. Hosted private image upload/retrieval/withdrawal and approved-publication behavior through the Vercel-to-API path.
6. Controlled staff notification delivery and provider/inbox reconciliation. Existing staging queue records must remain untouched until separately approved.
7. Current Vercel project identity, deployment target, assigned domains, Git deployment settings and production auto-deploy status. No read-only Vercel account connection was available in this session.

### Exact next owner actions

1. Provide the non-secret exact HTTPS Vercel Preview origin and dedicated staging API origin, and confirm whether Preview access is protected.
2. Confirm the actual production API origin or approve a deliberate Vercel API deployment; the current proposed Vercel website hostname returned 404 for the catalogue API in the prior incident check.
3. Confirm the Vercel project associated with the repository and its production branch/auto-deploy status through read-only account access; do not change settings yet.
4. Approve a supported vercel.json configuration generated from the exact staging origins. Keep Preview environment variables Preview-only and secrets on the private API host.
5. Keep notification and invitation delivery disabled until the sender, template, redirect, recipients, and controlled mailbox are separately approved.
6. Review the two migration hashes and obtain a fresh staging-only preflight plus explicit approval before any remote application.
7. Install or provide a local Playwright/Chromium test dependency if browser verification is required before the preview URLs exist.

Production readiness remains blocked by the missing supported Vercel config and verified platform settings, missing Preview/API origins, untested hosted browser workflows, unapproved live mail delivery, and the absence of a verified independent complete-system backup/restore.

## Private Vercel Preview preparation — 11 December 2026

**Locally verified. Hosted candidate verification blocked.** Branch visiontech-website-updates at 51418a50c5a135f3df8dafd0672c59ea5e1b6437. The starting worktree had 40 modified tracked and 26 untracked files. Existing changes were retained. Existing migration files were read only.

### Project identity and access

Vercel project vision-tech, project ID prj_VvnYwZ8ak78yf3zYnOITIRedekZC, team manavdetroja8980-6976. Read-only project, domain and Preview deployment listings succeeded via the Vercel connection. The temporary local CLI 69.0.0 reported logged out and the checkout had no .vercel/project.json. Connector read access is sufficient for the inventory.

The listing returned one Ready Preview from ManavDetroja/Vision-Tech on the working branch at the exact local HEAD above. Its deployment URL is [the existing branch Preview](https://vision-tech-2jvr6iw78-manavdetroja8980-6976.vercel.app). Its source commit contains neither api/ nor vercel.mjs. Its successful build cannot verify this working tree. The project's SSO setting was enabled for all_except_custom_domains. Project domain listing returned vision-tech-chi.vercel.app with no branch assignment. An anonymous HEAD to the generated Preview admin page returned curl error 6 (could not resolve host) and no HTTP status. A separate deployment-detail lookup encountered a Vercel connector transport error. Reachability, live protection challenge, current environment values and effective build settings remain unverified. No share link was generated.

### Configuration and security

The earlier filename diagnosis was incorrect. Official Vercel documentation supports vercel.mjs and documents the named config export. The candidate provides that export, uses a static allowlist build into dist, and forwards approved paths on the selected Preview host. Only the reference to STAGING_INGRESS_SECRET is embedded in edge routing. The Node upstream checks this secret before serving any route except the liveness probe. Browser clients use one origin. The API still needs one persistent process for the in-memory session store and rate limiter, and Pillow for image processing. [Configuration and variable placement](../docs/VERCEL_STAGING_CONFIGURATION.md) · [Vercel programmatic configuration](https://vercel.com/docs/project-configuration/vercel-ts)

The Preview public functions require the staging Supabase URL. The runtime also rejects that staging URL in the Vercel Production environment. Use branch-scoped Preview variables and the matching staging publishable key. Keep Supabase privileged credentials on the staging API. Vercel Protection and application RBAC are separate checks. The app uses a host-only HttpOnly SameSite=Strict cookie at /api, Secure on HTTPS, exact frontend Origin for mutations, and server-side role checks. The staged configuration gates email issuance, recovery, invitation, retry and the background worker. Prepare Resend's sending-only key, verified sender and approved test mailbox in the API secret manager after approval. Keep STAGING_MAIL_APPROVED and NOTIFICATION_WORKER_ENABLED false during commissioning.

### Verification results

| Check | Local evidence | Hosted candidate |
| --- | --- | --- |
| Node application regressions | 117 passed, 0 failed, 0 skipped. Chromium, Pillow and API fixtures were available. | Pending |
| Login, logout, overview and admin management | Browser login, reload, eight sections and logout passed. Node tests also exercised role-specific permissions and management APIs. | Pending |
| Browser-visible single origin | Chromium used the same loopback proxy for page and API. Host-only session round trip and reload succeeded, cross-origin logout returned 403, the session was still valid, authorized logout invalidated it. TLS and Vercel forwarding require the hosted test. | Pending |
| Public catalogue, published image gate, services and contact settings | Application suite tested published/withheld media with synthetic bytes. Packaged services, settings and product API returned 200 including 19 products. Public browser suite passed 30 desktop/mobile checks. | Pending |
| Private upstream and queued mail | Missing or incorrect ingress credential returned 403. Liveness returned 200. Four mail-triggering routes returned 503 on pause. Anonymous session and enquiry requests returned 401 through admitted ingress. Disabled editor returned 503. | Pending |
| Build and edge rules | Static packager emitted 78 files, 0 forbidden files in the output scan. Generated config passed the official schema for the three properties used and @vercel/routing-utils 6.6.2 normalization in Preview (13 rules), unconfigured and Production simulations (6 each). Full-schema meta-validation itself failed on unrelated function trigger definitions in Vercel's published schema. No linked Vercel build was run. | Pending |

Commands used were node --test --test-reporter=tap services/tests/*.test.mjs, node services/tests/local-site-rehearsal.mjs and node services/package-static-site.mjs with a fresh temporary directory. Tests used synthetic providers and ephemeral loopback servers. No real mail, hosted login, queue claim or Supabase operation was performed during this phase.

### Database approval boundary

| Order | Exact local migration | SHA-256 | Dependencies and recovery |
| --- | --- | --- | --- |
| 1 | supabase/migrations/20261209000100_admin_authorization_locking.sql | 2997C97DA1C94384E7C8AA3929A96AE3030FECA0ADDD543ECABD06D6AD5AD82B | Existing postgres-owned definer note/staff RPCs, Auth actor, role types, profiles, enquiries, notes and activity. Replaces function bodies in place. If incorrect, close the affected mutations and use a reviewed forward correction preserving locks and grants. |
| 2 | supabase/migrations/20261210000100_enquiry_email_verification.sql | 8EBD447D420198BD184392EF550F895988850A62E93422D832913F89A95E149E | Depends on the existing submission RPC, enquiries, submission_rate_limits, Auth role helper and service role. Numeric order follows the locking draft. Adds private challenges and restricts the original submission RPC. Keep admission closed on rollback and retain challenges, receipts and enquiries. |

Before any migration request, verify the staging link, current ledger, object ACLs and usable recovery point, compare exact hashes and run a staging-only dry run. Stop on any unexpected pending version. If a migration fails, inspect committed versions and objects before recovery. Avoid reverting to an API which submits without verification. Any forward migration or restoration needs separate review and approval. No remote dry run or deployment took place here.

### Next approval and hosted verification

1. Use the verified alias below. Confirm the staging-only upstream HTTPS address or select hosting if the upstream does not yet exist.
2. Approve the specific staging configuration and a Preview-only deployment of the reviewed local snapshot. Enter scoped secrets in the provider dashboards. Confirm project identity and Preview protection first. The Vercel connection can already read project metadata.
3. Verify an unauthenticated visitor encounters Deployment Protection and cannot directly reach the upstream API. With approved private Preview access, check JSON public reads, approved/withheld images, anonymous denial, login/reload/logout, cookies and Origin checks, role-specific admin responses and no-cache headers. Keep the editor and email paused. Hosted sign-in creates audit activity and needs an approved staging test identity.
4. Reconcile migrations and controlled mail permissions separately. Existing delivery jobs remain out of scope.

Files prepared in this phase include vercel.mjs, .vercelignore, .env.example, deploy/staging/render.yaml, services/staging-host.mjs, services/api/config.mjs, services/tests/staging-routing.test.mjs, services/tests/staging-package-local.mjs, services/tests/local-site-rehearsal.mjs, the Vercel configuration guide and this report. Git diff --check passed. No deployment, DNS change, SQL execution, Git commit, push or merge.

## Protected Preview and staging follow-up

The working branch remains `visiontech-website-updates` at `51418a5` with 42 modified tracked paths and 26 untracked files. The deployment alias list and project-scoped alias lookup matched [the branch Preview](https://vision-tech-git-visiontech-website-8a87ab-manavdetroja8980-6976.vercel.app) to `dpl_HEZLyXUWXyJ1b7Tqe9yupAY291y7`. Only the committed snapshot is hosted. The branch-filtered Vercel environment lookup with decryption disabled returned zero entries. Shared or inherited variables still require scope review.

| Check | Result | Evidence |
| --- | --- | --- |
| Existing Preview protection | PASS | 19/19 anonymous HEAD requests returned HTTP 302 to vercel.com/sso-api and no-store. Paths covered admin sign-in, products, a missing image, services, contact settings, auth login/session/logout, admin overview/enquiries/notifications/activity/staff/products/services/settings, enquiry submission, code request and health. Redirects were never followed. These responses establish the edge challenge only. |
| Staging identity and ledger | PASS | VisionTech-Staging `fszrsispjxunckknphaw` reported ACTIVE_HEALTHY. All ten migration versions and names through `20261123000100` match the local baseline. The two draft SHA-256 values above were recomputed and matched. Both OTP RPC signatures are absent. The existing note, staff and submission RPCs are postgres-owned definers. Of anon, authenticated and service_role, only service_role can execute staff and submission. Authenticated and service_role can execute the note RPC. |
| Read-only staging data | PASS | Aggregate SELECT returned 19 visible products, zero published media and five PENDING delivery jobs. No claim operation ran. |
| Local public handlers using the live staging publishable key | PASS | With Preview mode and privileged key variables empty, products returned 200 with 19 models, services returned 200 with zero published services, contact settings returned 200 JSON and a missing image ID returned 404. All four responses carried no-store. A real approved photo is unavailable for a positive hosted check. |
| Cookie regression | PASS after repair | The packaged Chromium test originally returned 302 instead of 200 for products despite a synthetic access cookie. Same-origin credentials now cover products, services, settings and both enquiry steps. The cookie-protected local proxy then returned 200 on the three public reads and the intended 503 on a paused code request. Cross-origin requests exclude credentials. |
| Local regression and browser reruns | PASS | 117 Node tests passed, zero failed, skipped or cancelled. The loopback rehearsal passed 30 public browser checks, eight admin sections, login, session reload, cross-origin logout denial and authorized logout. It verified denied direct ingress, paused mail operations, closed final admission and disabled product management. Git diff whitespace check passed. |
| Hosted candidate | BLOCKED | The current Preview lacks the candidate API handlers and config. Hosted browser login, role checks, HTTPS cookie persistence, actual edge proxy behavior, approved photo delivery and OTP remain unverified. |

The worker and email approval flags stay off. The staging host now returns 503 for both enquiry POST endpoints while mail is paused, preventing calls to the absent verification RPC. The existing five jobs remain outside this test. No account or hosted setting changed. No mail, migration, deployment, push, merge or DNS change occurred.

Changed in this follow-up: `js/data/public-content.js`, `js/features/contact.js`, `services/staging-host.mjs`, `services/tests/public-catalogue.test.mjs`, `services/tests/staging-package-local.mjs`, [the staging configuration guide](../docs/VERCEL_STAGING_CONFIGURATION.md) and this report. Rerun with `node --test --test-reporter=tap services/tests/*.test.mjs` and `node services/tests/local-site-rehearsal.mjs` with VT_PLAYWRIGHT_MODULE and VT_BROWSER_EXECUTABLE pointing at local Playwright and Chrome.

### Owner decisions before hosting

1. Identify an existing staging HTTPS API origin or approve a single persistent API host and cost separately. The existing Render blueprint specifies Starter. The browser can use the verified Vercel alias for every request.
2. Review branch-scoped settings in the guide. Authorize only the staging configuration and one protected Preview of the reviewed files. An owner can set the variables in the provider UI. The required testing access is ordinary protected Preview sign-in for this project. Metadata access already works.
3. Approve hosted synthetic login and logout separately if they will write audit activity. Before a database change, verify a recovery point and a dry run of exactly the two drafts above and obtain explicit migration approval. Mail, queue processing and editor activation have independent gates.
