# VisionTech three-function completion report

16 December 2026 · C:\Vision Tech · feature/visiontech-static-catalogue · Base 96ba77360b59fb32b23a79047bbaa5aa9fc56d80

**Publication is blocked.** All three local paths have been exercised. No published repair or genuine hosted login/save is claimed.

| Requirement | Implementation status | Published acceptance |
| --- | --- | --- |
| Static catalogue | VERIFIED LOCALLY | BLOCKED — OWNER ACTION REQUIRED. Approve hosting and deploy the new release. |
| Administrator login and dashboard | VERIFIED LOCALLY using synthetic Auth and a real local Blobs emulator | BLOCKED — OWNER ACTION REQUIRED. Verify staging access and perform an approved HTTPS deployment and login. |
| Customer enquiries | VERIFIED LOCALLY with real disposable PostgreSQL persistence and separate browser transport tests | BLOCKED — OWNER ACTION REQUIRED. Reconcile the staging ledger and authorize a controlled hosted write test. |

[Architecture and cost assessment](../docs/VISIONTECH_FINAL_THREE_FUNCTION_ARCHITECTURE.md) · [Deployment, checks and rollback](../docs/VISIONTECH_FINAL_DEPLOYMENT_GUIDE.md)

## What changed

### Catalogue

The supplied catalogue screenshot showed placeholders. No second admin screenshot was available in this turn. A read-only check of https://vision-tech-chi.vercel.app returned 200 for products.html and catalogue/products.json, with **zero image references** in that live JSON. The empty release approval list explained the result. Exposing the archive or adding a Supabase key would not add those references.

Manav confirmed commercial publishing permission. The release accepts only the 39 previously matched display hashes in that exact model set. This is owner confirmation, not a separate licensing investigation. The raw archive and database approvals are unchanged. Hash matching checks the original catalogue associations. No new product identification was inferred from visual similarity.

| Model | Approved PNGs | Model | Approved PNGs |
| --- | ---: | --- | ---: |
| CP-UNC-DA21L3C-Q | 6 | CP-UNC-TA21L3C-Q | 6 |
| CP-UNC-DA21L3B-LQ | 7 | CP-UNC-TA21L3B-LQ | 6 |
| CP-UNC-DA61L3C-LQ | 1 | CP-UNC-TA41L3C-D-Q2 | 1 |
| CP-E21Q | 1 | CP-UNC-TA61L3C-LQ | 1 |
| CP-E31Q | 0 | EZ-M32T | 1 |
| EZ-R33T | 1 | EZ-S35T | 1 |
| CP-SL06K | 1 | CP-UNR-104F1 | 1 |
| CP-UNR-4K2081-V4 | 1 | CP-UNR-4K2162-V3 | 1 |
| CP-UNR-4K4322-V4 | 1 | CP-ANW-HP4H2-N65 | 1 |
| CP-ANW-HPU8H2-N12 | 1 | | |

The new core build contains 113 files totaling 5,526,571 bytes. The 39 display PNGs occupy 3,706,478 bytes. All 19 gallery arrays matched the release manifest. Every PNG byte hash matched its filename. All 58 archive assets (46 PNG, six JPG and six SVG, 4,699,378 bytes) matched Git HEAD individually. Running preparation again added zero files. CP-E31Q alone uses the labelled fallback. The user must supply a verified matching photograph to change that.

![Local Chromium screenshot of the core release](VISIONTECH_LOCAL_CATALOGUE_PROOF.png)

### Administrator

Live admin/index.html returned 200 but /api/auth/session returned 503 STAGING_API_UNAVAILABLE. The Vercel fallback is intentional when the private upstream is missing. The existing password handler already uses Supabase Auth and checks active profiles. Its process-local store does not persist across serverless instances. The new same-origin function injects strongly consistent encrypted sessions with a fixed 30-minute maximum, early provider-token expiry, no refresh-token storage, revocation and server-side role rechecks. The local standalone server retains its prior login and recovery behavior. No login code, signup or email dependency was introduced.

The hosted candidate admits active ADMIN and SUPER_ADMIN only. The interface restricts controls to supported actions. The server independently rejects assignment, notes writes, delete, mail retries and editor routes. Local tools remain intact. Existing database RLS permits assigned STAFF access through other authorized clients. The new site cannot assign an enquiry to staff. Review any broader existing assignments with the owner before launch.

### Enquiries

The live contact page still contains the email-code input. Previously both the form and the public handler required a challenge. The new form sends one validated POST /api/enquiries with optional email, consent, honeypot and retry key. The API uses the existing server-only submission RPC and requires the actual save receipt. Unknown or failed outcomes retain form entries. It does not invoke a delivery provider. The existing database trigger can enqueue a notification. Hosted email work and retries remain off.

Local PostgreSQL confirmed that simultaneous requests with a single key and a later retry returned one reference, one enquiry, one outbox row and one delivery job. The saved optional email was empty and the original status was NEW. A synthetic authenticated ADMIN read the message, set CONTACTED via the existing RPC and read it back with one matching activity entry. Anon and authenticated direct submission RPC execution was denied. The database accepted five new submissions in a synthetic IP window and rejected the sixth. Browser and SQL tests used separate controlled transports. They do not constitute a real hosted PostgREST or GoTrue test.

## Verification record

| Level | Actual result |
| --- | --- |
| Static | Initial tree clean. Git diff check passed. Node 26.14.0. npm audit --omit=dev reported zero known vulnerabilities. Locked dependency install emitted transitive OpenTelemetry deprecation warnings. Site package checks excluded credentials, private manifests and the archive. |
| Release packaging | npm run build passed using --core. Netlify zip-it-and-ship-it 16.8.0 in a temporary tools directory detected /api/*. The first bundle included .venv/Scripts/python.exe through the old editor. Exclusion patterns corrected this. The final local ZIP with matching esbuild exclusions was 399,867 bytes, 15 entries. CRC and targeted sensitive-file and token scans passed. The extracted entry imported and rejected an unconfigured request with 503. No hosted build was run. |
| Node regression | Initial run after removing challenge requirements had 127 passes and seven obsolete challenge expectations. Updated those HTTP cases while retaining separate provider and SQL checks. Final node --test services/tests/*.test.mjs passed 139/139 with zero skips or failures, including four core-host tests. |
| Browser | Chromium against locally packaged HTML and JS at root and subpath, 1440, 768 and 390 pixels. All 19 details, 39 decoded gallery choices, filters, search, contact links, failure isolation and JSON retry passed. No product API or Supabase dependency was needed. A separate 1440 × 1000 local release screenshot showed 19 cards, 18 image elements and one placeholder. |
| Additional browser regressions | scripts/test-product-catalogue.py passed 136/136 checks on 19 models. services/tests/local-site-rehearsal.mjs exited 0, including 30 public browser checks and the prior isolated proxy login, refresh, CSRF, logout and intentionally paused admission checks. Totals overlap in scope and are not combined. |
| Hosted adapter simulation | Actual function module with temporary loopback @netlify/blobs/server, intercepted HTTPS and synthetic Auth/PostgREST. Wrong password, STAFF, disabled user, cross-origin requests, unauthorized reads, expired and replayed cookies rejected. ADMIN and SUPER_ADMIN login, Secure HttpOnly Strict cookie, session persistence, logout, phone-only submission, dashboard reload, list, detail and status reload passed. No live credentials used. |
| Local database | services/tests/rehearse-local-migrations.py ran PostgreSQL 17.12 with the pinned Auth schema. Direct API exercised the first ten migrations in a separate clone. The historical drafts were then tested only in the isolated regression environment. pgTAP 1.3.3 passed 21 + 19 + 12 + 9 + 15 = 76 assertions. Fifteen separate archival challenge SQL assertions passed. Synthetic queue provider failure/retry stayed local. Disposable listener shutdown and directory removal verified. |
| Staging, read-only | Project metadata verified VisionTech-Staging, fszrsispjxunckknphaw, ACTIVE_HEALTHY. Both SQL inspection and ledger listing failed with PostgreSQL 28P01. Read-only OpenAPI requests returned 401 on the publishable path and timeout then HTTP 526 on the server path. These results do not establish the exact credential or upstream fault. The live schema, keys, Auth and current permissions remain unverified. |
| Hosted Preview | BLOCKED — OWNER ACTION REQUIRED. No new deployment, platform rate-limit test, cross-instance cloud test, real login, save or status update. |
| Production | No production database access, mutation or acceptance test. Only the existing website's unauthenticated HTTP responses were inspected. |

## Change inventory

Modified files

- .gitignore, config/catalogue-release.json, services/package-catalogue.mjs, services/package-static-site.mjs
- contact.html, js/features/contact.js, js/admin/app.js, js/admin/dashboard.js, js/admin/enquiries.js, js/admin/notifications.js
- services/admin-api.mjs, services/api/auth.mjs, services/api/auth-routes.mjs, services/api/session-store.mjs, services/api/public-routes.mjs, services/api/enquiry-service.mjs
- scripts/test-product-catalogue.py, services/tests/enquiry-api.test.mjs, services/tests/enquiry-verification.test.mjs, services/tests/enquiry-otp-postgres-local.mjs, services/tests/rehearse-local-migrations.py, services/tests/static-catalogue.test.mjs, services/tests/staging-package-local.mjs, services/tests/staging-public-browser.mjs

Created files

- assets/catalogue-approved/ contains 39 new digest-named PNGs enumerated by config/catalogue-release.json
- js/data/core-site.js, netlify.toml, netlify/functions/visiontech.mjs, package.json, package-lock.json, services/api/hosted-sessions.mjs, services/core-host.mjs, services/tests/core-host.test.mjs
- docs/VISIONTECH_FINAL_THREE_FUNCTION_ARCHITECTURE.md, docs/VISIONTECH_FINAL_DEPLOYMENT_GUIDE.md, this report and reports/VISIONTECH_LOCAL_CATALOGUE_PROOF.png
- Ignored local dependencies and dist output. No generated site directory should be committed. Only this run's first generated package was moved to a temporary tools folder to allow a clean rebuild.

No project file was deleted. Public challenge dispatch and its form steps were retired. Historical SQL, unrelated email helpers, development handlers, original photographs, administrator accounts, customer data and existing delivery jobs were preserved. No migrations were modified, no external mail was sent and there was no push, merge, deployment, DNS change or purchase.

## Remaining owner actions

1. Review the local screenshot, approved set and CP-E31Q placeholder. Retain evidence of photo permission.
2. Resolve the staging connector and REST errors privately. Run the read-only checks in the deployment guide. Confirm the ten-version baseline and direct RPC grant. Never apply the historical OTP draft to this design.
3. Approve a dedicated, trusted Netlify Free staging site and origin with appropriate access protection. Confirm commercial account terms and free limits. Configure server values in the platform after approval. Leave other workers off.
4. Authorize a controlled staging deployment and a distinct synthetic end-to-end test with cleanup. Confirm real administrator login, persistence, private data protection and all published photo requests.
5. Decide separately on the production backend, recovery, data retention and publication. The staging guard must not be pointed at a public production business site.
