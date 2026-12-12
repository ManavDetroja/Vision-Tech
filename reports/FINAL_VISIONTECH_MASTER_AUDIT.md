# VisionTech master website audit

11 December 2026 · Browser, HTTP, source, Vercel metadata and disposable PostgreSQL evidence

## A. Executive summary

**NOT READY for production.** Visitors can read the website, but neither published catalogue returns products. The Vercel private API routes terminate at an explicit 503 fallback, which prevents staff sign-in and customer OTP submission. Restoring the product-list configuration alone will leave those private routes unavailable.

The local application is substantially functional. This run exercised the real Node handlers, Chromium, image processor and a fresh PostgreSQL 17.12 cluster. Local session and SMTP transports, SQL authorization, OTP verification and catalogue galleries passed. The major remaining work is hosting configuration, private API routing, database release review, mail commissioning, recovery and hosted acceptance.

Git started on `feature/visiontech-email-otp` at `267dab4` with empty tracked diffs and two untracked published-site reports. Vercel reports a Production deployment of `main` at `c1d9d9a44278d8bfe7994f8a130633bb3e087621`. GitHub’s current main ref and latest github-pages deployment record identify that same commit. The Pages settings API returned 404 to anonymous inspection, so the exact publishing settings remain unverified. The previous feature-branch asset match is consistent with the merge into main.

## B. Feature-by-feature results

| Feature | Implementation | Local evidence | Published evidence | Cause / severity | Required action |
|---|---|---|---|---|---|
| Homepage, navigation, about, footer | Shared HTML/JS | Browser rehearsal passed | HTML loaded, public footer rendered, 34 unique internal paths returned 200 | Featured catalogue request fails / high | Restore public read API |
| Services and contact settings | Static service copy plus published records/settings | Both fixture endpoints 200 | Services and settings API 503. Shells remain readable | Missing public database configuration / high | Configure reads and verify approved business content |
| Catalogue, categories, search, detail, related cards | Visible-product query, model route, shared renderer | 19 models, 136 static browser checks passed | Both hosts report catalogue unavailable, including on refresh | Catalogue configuration / critical business impact | Restore API and verify model links |
| Product photos, galleries and fallback | Local preview assets and private shared media | Path, fallback, file picker and delivery tests passed | 58/58 static assets match on Pages. No rendered catalogue photos after refresh | Product list fails before media lookup / high | Test approved and withdrawn IDs after list recovery |
| Contact, OTP and enquiry receipt | Application-issued code, server-side proof and transactional receipt | Mobile form, PostgreSQL expiry/replay/concurrency and provider failure tests passed | Pages has no submission endpoint. Vercel enquiry routes return fallback | Private ingress, database rollout and mail / critical business impact | Commission on protected staging |
| Login, refresh, logout, recovery, invitations | Supabase Auth plus opaque application sessions | Synthetic browser login/refresh/logout and unit callback/disabled-role tests passed | Vercel login shows fallback. Pages shows private-site notice. Recovery shell loads | Private route availability / critical business impact | Configure ingress then verify HTTPS and callback flows |
| Dashboard, enquiries, activity, staff, notifications | Protected API with server role checks | Eight sections loaded. Admin, STAFF and SUPER_ADMIN boundaries tested in isolated suite | Protected shells load but session unavailable | Same private routing / high | Exercise hosted roles with disposable accounts |
| Product create/edit/archive/restore, categories and search | Manager UI, validated RPCs and soft archive | Manager CRUD, category validation and retired-model checks passed with fixtures | Hosted editor inaccessible | Same session dependency / high | Keep gated until media and backup tests pass |
| Multiple photos and publication | Up to 30 model-owned selected IDs, private originals and JPEG derivative, independent review | JPEG, PNG, WebP, resizing, invalid MIME, corrupt, oversized and unauthorized requests tested | Real shared upload, independent device read, withdrawal unverified | Private API/approval path / high | Run synthetic two-device drill |
| Pricing and availability | Catalogue consumes priceLabel with “Contact for Price” fallback. Editor controls published/archive, with no editable price or inventory field in its write allowlist | Source reviewed | No products to render | Stock status and editable pricing absent if required / low | Confirm business scope before adding fields |
| Admin import, settings and services | Importer uses separate loopback service and manager/file-write controls. Settings/service updates use authorized RPCs | Import authorization, settings and service guards tested | Import shell reachable anonymously, protected operations untested live | Separate tool and private API / medium | Keep importer local. Verify settings roles in Preview |
| Email delivery, queues | Resend or SMTP for OTP. Durable jobs require provider idempotency | Synthetic acceptance/failure, retries, ambiguous SMTP outcomes tested | Real provider and inbox verification blocked | Sender, recipients and approval / high | Isolated commissioning, preserve existing jobs |
| Security and disaster recovery | RLS, CSRF, private bucket, grant restrictions, backup tooling | 76 pgTAP assertions passed. Scoped browser-source scan and Git ignore checks passed | Hosted ACL drift, effective secrets, off-site restore unverified | Security release gates / high | Verify staging schema and independent restoration |
| Mobile and Android | Responsive layouts and browser file picker | 390 px and desktop browser rehearsals passed | Five pages/host at 390 px had no horizontal overflow. Android upload untested | Browser emulation covers only part of device workflow / medium | Physical Android and independent visitor acceptance |

### Browser and HTTP evidence

The appendix records all 50 page loads. Chromium used fresh anonymous contexts, blocked service workers and allowed read requests only to the two published origins. Desktop covered all 20 root/admin HTML entries per host. Mobile covered five per host. No account, form submission or actual protected business record was used. No uncaught page exceptions were observed. Browser console errors and resource statuses are listed separately. A 200 for an admin or detail HTML file is only a shell result. Navigation HEAD checks covered same-site link paths and did not validate every query string, external link or fragment. Official account contact details remain intentionally opt-in.

Six [browser screenshots](master-audit-20261211-evidence/) show the desktop catalogue/login and mobile contact pages on both hosts. Direct HTTP checks separately exercised the public read endpoints and anonymous GETs for the private route families. The live catalogue could not supply a valid approved image ID, so there is no hosted image paint time. Downloading the 58 static Pages files from this host with six concurrent requests took a median 399 ms per file and a maximum 1,284 ms. These are transfer measurements through body completion, not a browser performance benchmark.

### Local test ledger

| Test | Outcome | Scope |
|---|---|---|
| Node, `node --test --test-reporter=tap services/tests/*.test.mjs` | 124 passed, 0 failed, 0 skipped | Includes four optional Chromium tests, role/session checks, input handling, OTP, provider doubles, storage mocks and real Pillow decoding |
| `node services/tests/local-site-rehearsal.mjs` | Passed, exit 0 | Synthetic API and upstream, local login/refresh/eight sections/logout, 30 public browser checks, eight packaged route probes, proxy CSRF rejection and paused mail gates |
| `scripts/test-product-catalogue.py` | 136 passed, 0 failed, 19 models | Static loopback preview, separate temporary Playwright dependencies and system Chrome |
| `services/tests/rehearse-local-migrations.py` | Passed, 5 pgTAP suites: 21 + 19 + 12 + 9 + 15 = 76; 15 additional OTP SQL assertions passed | All 12 migration files applied only inside a fresh disposable cluster, pinned Auth fixture, pgTAP 1.3.3. Fixture rollback and cluster removal confirmed |
| HTTP/SMTP → PostgreSQL within that rehearsal | Passed | Wrong/expired/rebound proof rejected, cooldown/resend, two concurrent submissions returned 200/201 for one receipt, one enquiry/outbox/job, rate limit enforced, isolated retry retained its key |
| Real Mailpit binary | BLOCKED before launch | Verified GitHub release archive digest, Windows Application Control refused executable. The loopback SMTP capture inbox passed separately |
| Static package and Git checks | Passed | Packaged 78 files in a fresh temporary directory. Git diff whitespace check passed for tracked changes |
| Hosted Auth, provider inbox, independent Storage/backup round trip, optional concurrency harness | NOT EXECUTED here | See section D. Earlier results remain historical |

These suites overlap and test different layers. Their assertion counts are not a combined production-readiness score.

## C. Confirmed errors, causes and corrections

1. **Catalogue.** GET `https://vision-tech-chi.vercel.app/api/public/products` returned 503 `CATALOGUE_CONFIGURATION`. Vercel project metadata returned zero project env entries and zero hidden Production entries. The handler checks a valid SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (legacy SUPABASE_ANON_KEY) and correct environment target before PostgREST. Pages calls this same endpoint. After approval, configure matching project URL/key in the correct scope. Publishable access reads visible products, then filters selected IDs against published_product_media. The list needs no privileged key.
2. **Private routes.** On the Vercel origin, anonymous GETs to /api/health, /api/auth/session, /api/auth/login, /api/auth/logout, /api/auth/password-reset, /api/admin/overview and /api/enquiries/code returned 503 STAGING_API_UNAVAILABLE. The response matches api/staging-unavailable.js. Hosted clients resolve relative URLs to the correct origin. vercel.mjs only forwards approved private routes on the exact configured **Preview** host. In Production it deliberately routes them to the unavailable handler. Adding Supabase variables alone cannot enable login or OTP there. A successful test needs the matching upstream, ingress credential and exact APP_ORIGIN. Cookie compatibility on actual HTTPS remains untested. These read-only probes tested routing, not mutation semantics.
3. **GitHub Pages.** The private-site sign-in notice and disabled enquiry transport are deliberate static-host behavior. Pages cannot execute Node endpoints. Provide a link to the approved functional origin for workflows that require the private API. Browser-side session or key storage would not provide a secure repair.
4. **Business content.** Public services and contact-settings GETs returned 503 UNAVAILABLE. Both check publicDatabaseReady() before the read. Restore the published read configuration and repeat tests. No evidence established that a published contact value exists or was approved.
5. **Images.** A representative direct Vercel archive URL for CP-UNC-DA21L3C-Q_01.png returned 404. The static packager and .vercelignore exclude that tree. Pages serves all 58 originals/derivatives/illustrations byte-for-byte. This is a separate **public exposure** concern where commercial reuse rights remain unconfirmed. The private bucket protects uploaded photographs but cannot withdraw copies published as GitHub files. Review archival distribution rights before changing public publishing rules. CP-E31Q lacks a verified local image and must retain a placeholder.
6. **Custom domain.** Current A lookup for visiontechsolutionmorbi.in returned “DNS name does not exist.” An earlier registry check recorded a client hold. Current registrar reason is unverified. Resolve with the registrar before DNS and TLS acceptance.
7. **Local tooling.** Windows blocked the downloaded Mailpit executable (“An Application Control policy has blocked this file”). SMTP processing itself passed the isolated inbox test. Use an approved executable or controlled development host for Mailpit UI acceptance.

### Architecture and security findings

The storefront calls /api/public/products and /api/public/product-images/{id}. Production image delivery checks publication with the publishable key, reads metadata and private bytes server-side and verifies the JPEG digest. **Preview routes image delivery to the private API**. Keep the staging privileged credential there. The earlier repair report's suggestion to add it to Vercel Preview is unnecessary for the reviewed topology. The independently reviewed project settings and scripts support the Vercel programmatic config filename. Current logs/production API fallback are consistent with those routes. [Vercel programmatic configuration](https://vercel.com/docs/project-configuration/vercel-ts)

Product edits persist in Supabase. The editor uploads to the authenticated API, which checks role, model, MIME and actual decoded format (one frame, up to 4 MiB and 12 MP). It writes immutable original and processed bytes to private visiontech-product-media and registers metadata. Saving the product attaches the ordered IDs. A distinct SUPER_ADMIN verifies rights. Only a visible product with approved, attached media qualifies. This supports cross-device visibility by design. STAFF cannot manage products; active ADMIN or SUPER_ADMIN are the editor roles. Android upload, independent review and subsequent visitor access still require hosted acceptance. Soft archive preserves references. No hard-delete workflow was established as a business requirement.

The published private API design requires shared or persistent session and rate-limit state, Python/Pillow for photos, and a durable worker for notifications. Vercel serves the public functions and can proxy a same-origin protected Preview. A conventional stateless function deployment of the current private process has no guarantee that the next request sees the same session or that a background poller keeps running. Reuse an approved persistent Node host with the existing ingress contract, or review a shared-state/worker redesign before using multiple instances. A purchase is not established as necessary.

OTP is issued by the application, independently of staff Auth. The API validates normalized customer fields, derives a six-digit random code, stores a keyed proof bound to payload and request key, calls the provider and acknowledges acceptance only on success. SQL enforces 60-second cooldown, ten-minute expiry, limited attempts and rate buckets. Verification, enquiry persistence and the idempotent receipt are linked. Database triggers create activity, outbox and delivery jobs. Ambiguous SMTP acceptance is handled separately. The mock HTTP provider and local SMTP path passed. No provider acceptance was equated with delivery to an external mailbox. Selected local email settings (provider, sender, key, SMTP host and test recipient) had zero nonempty entries. Credentials and OTP values were omitted.

**Security severity.** No critical authorization compromise was demonstrated. High: the historical staffing/note locking and OTP drafts still require current hosted ledger/grant verification, and independent business-data recovery remains unproven. High business/legal exposure: directly accessible archive bytes bypass the publication decision for those copies, independently of database RLS. Medium: session and rate limiting depend on process continuity; a multi-instance rollout must reconcile this. Low: the public private-route message describes staging even on Production. Local checks passed for HttpOnly/Secure and SameSite cookies, exact Origin, expiry, server role enforcement, disabled profiles, delivery isolation and safe logging. A scoped scan of browser JS/admin/CSS found no service-key references or matching private-key signatures. Git tracks .env.example only among root .env patterns and ignores .env. These checks are limited to the inspected paths and tests.

## D. Blocked verification and prior unfinished work

- **Staging and database.** Previous staging verification recorded ten migrations through 20261123000100, both OTP RPCs absent, and successful disposable staff authentication. Current drift, actual role assignments, policies and Storage objects need a fresh authorized read-only staging check. This audit used isolated fixtures. The drafts 20261209000100_admin_authorization_locking.sql and 20261210000100_enquiry_email_verification.sql passed local rehearsal. No remote migration or production database access occurred. Optional extended locking harness was not rerun in this audit.
- **Hosted workflows.** Login/session/CSRF, protected admin sections, recovery and invite emails, OTP receipt, new product visibility after refresh, withdrawal and cross-device delivery depend on a working protected Preview/API. The private host's current sender credentials/verification status are unknown. Actual historical queue contents were not read or processed.
- **Backup.** Independent encrypted whole-system restore, managed Storage-reader authorization, independent reference receipts, Linux SSH restrictions, Auth recovery and restored Storage API retrieval remain open per FINAL_BACKUP_PREDEPLOYMENT_REPORT. Local DB tests do not establish these. Later Google Drive work supersedes older B2 assumptions. Destination, custodian, retention and alert ownership require confirmation.
- **Owner controls.** No confirmed fresh permission for commercial reuse of the archive, two independent publication operators, custom-domain registrar resolution, hosted callback configuration or approved live-mail recipient. Preserve pending jobs until separately reviewed.
- **Closed or superseded findings.** Current evidence resolves the actual serving commit, supported vercel.mjs filename, 503 source, desktop Chromium availability, Python/Pillow and disposable PostgreSQL SMTP rehearsal. The stale 299-check headline is not reused. Actual Pages source settings, protected Preview user experience, complete accessibility conformance, Android file-picker and external mail receipt remain unverified.

## E–H. Remaining work, order, scoring and owner actions

### E and G. First ten tasks in dependency order

| Order | Priority / classification | Work and acceptance criterion | Dependency and automation |
|---|---|---|---|
| 1 | P0 · Requires my manual action | Select the protected staging site/API origins, intended public origin, operator and independent reviewer. Decide whether pricing/stock editing is required. | Owner decisions. Codex can validate the proposed configuration |
| 2 | P0 · Requires external provider or infrastructure | Prepare a persistent staging API with Node, Pillow, HTTPS and secret store. Select independent backup destination, custodian and alerts. | 1. Reuse existing host if suitable. External account control required |
| 3 | P0 · Codex can complete automatically | After read access, reconcile staging identity, ledger, RPC grants, policies, exact draft hashes, backup verifier and restore prerequisites. Rehearse recovery against disposable data. | 1–2. Stop on drift. Hosted read access and independent recovery inputs required |
| 4 | P0 · Requires my explicit approval | Review recovery point, dry run and ordered locking/OTP SQL. Authorize any staging changes separately. Reconcile ledger/ACLs after each rollout. | 3. Codex can run approved operations |
| 5 | P0 · Requires my explicit approval | Configure Preview public URL/key, exact staging origins/ref and ingress secret. Configure private host credentials, APP_ORIGIN and rate-limit secret. Keep mail, editor and worker gates paused. Prepare authorized private production routing separately. | 1–4. Owner enters secrets in provider stores |
| 6 | P0 · Codex can complete automatically | After authorized Preview deployment, test catalogue, session refresh/logout, roles, CSRF, staff, enquiries, notifications, service/settings reads and archived/unapproved denials. | 4–5. Use disposable business data |
| 7 | P0 · Requires external provider or infrastructure | Approve sender, mailbox, recipients, templates and redirects. Verify targeted OTP, invitation, recovery and idempotent notification acceptance plus actual receipt. Reconcile old jobs separately. | 5–6. Owner controls domain and mailbox. Codex can run isolated checks upon approval |
| 8 | P1 · Requires my explicit approval | Review archive licensing/exposure, designate reviewers and test upload → attach → publish/review → withdraw using synthetic artwork. Decide what may lawfully remain publicly downloadable. | 2–6. Codex can automate API checks and prepare publishing changes |
| 9 | P1 · Requires final real-device acceptance testing | Android ADMIN uploads from camera/gallery, second reviewer approves synthetic image, unrelated device sees it and loses access after withdrawal. Confirm search, mobile navigation, contact and keyboard feedback. | 6–8. Physical device and independent operator required |
| 10 | P0 release gate · Requires my explicit approval | Resolve registrar hold if custom domain is required. Review recovery, evidence, mail queue and role controls. Approve separate Production configuration and release. Verify public list, rights-filtered images, private ingress and TLS on intended domains. | 1–9. Codex can prepare and verify an approved release |

### F. Completion estimate

**8 of 20 acceptance requirements verified (40%). 12 of 20 remain (60%).** Each requirement carries five points. This measures demonstrated release capabilities and their local prerequisites. It does not estimate hours, code volume or probability of shipping. Local checks earn credit only where the requirement explicitly describes an isolated control.

| Outcome | Five-point acceptance requirements | Points earned / available |
|---|---|---:|
| Verified | 1 Public HTML and internal path availability; 2 responsive shell at tested widths; 3 isolated catalogue/model/gallery behavior; 4 isolated role/session/CSRF protection; 5 isolated manager CRUD and media validation; 6 local RLS and OTP database invariants; 7 local SMTP and retry/idempotency behavior; 8 static build and isolated API/browser integration | 40 / 40 |
| Failed on published site | 9 published catalogue/list/detail; 10 published catalogue photo rendering; 11 published services/contact settings API; 12 hosted staff session access; 13 reachable published enquiry verification workflow; 14 custom-domain DNS | 0 / 30 |
| Implemented, hosted acceptance unverified | 15 invite and password recovery; 16 authorized media upload and withdrawal across devices; 17 hosted admin enquiry/notification operations | 0 / 15 |
| Blocked | 18 approved provider delivery and mailbox receipt; 19 independent whole-system recovery; 20 real Android acceptance | 0 / 15 |

Missing optional stock/price editing is recorded in B and excluded pending a business requirement. A successful local test never substitutes for a failed or blocked hosted requirement.

### H. Final manual actions

1. Identify the exact approved Preview and private API origins, hosting account and budget. Enter server credentials directly in the provider stores. Use different Supabase projects for Preview and Production.
2. Select a recovery destination, key custodian, retention and alert recipient. Authorize a disposable restore drill and a current read-only staging ledger/ACL review.
3. Review the staging migration and deployment proposals after their preflight. Approve staging configuration, deployment and permitted synthetic data operations separately from Production.
4. Verify the sender/domain with the mail provider, name a controlled mailbox and approve exact Auth redirects, templates and recipients. Confirm actual message receipt. Decide the disposition of outstanding delivery jobs separately.
5. Confirm the ADMIN operator and distinct SUPER_ADMIN reviewer, retain licensing evidence and decide the public archive policy.
6. Perform the Android and second-device acceptance steps in task 9. Confirm whether inventory/prices and the custom domain are release requirements. Contact the registrar if restoring the custom domain.
7. Review staging results, recovery evidence and the remaining risk register before authorizing a production release.

## I. Production readiness verdict

**NOT READY.** Published product discovery, private account access and verified enquiry submission fail at the hosting boundary. Independent restoration, hosted mail, rights-controlled image delivery and physical-device acceptance still need evidence.

## Published page observations

Chromium tested product-details.html with model CP-UNC-DA21L3C-Q. Counts below distinguish uncaught JavaScript exceptions from console error events. API and missing-resource entries are the observations within each navigation window. A blank request list cannot establish backend health. All reported internal link HEAD responses were HTTP 200.

| Host | Width (px) | Page | HTML HTTP | JS exceptions / console errors | Overflow | API and failed resources |
|---|---:|---|---:|---|---|---|
| Vercel | 1440 | about.html | 200 | 0 / 0 | no | None observed |
| Vercel | 1440 | admin/accept-invitation.html | 200 | 0 / 0 | no | None observed |
| Vercel | 1440 | admin/activity.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/dashboard.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/enquiries.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/enquiry-details.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/index.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/notifications.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/product-images.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/product-import.html | 200 | 0 / 0 | no | None observed |
| Vercel | 1440 | admin/products.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/reset-password.html | 200 | 0 / 0 | no | None observed |
| Vercel | 1440 | admin/services.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/settings.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | admin/staff.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 1440 | contact.html | 200 | 0 / 2 | no | /api/public/products 503, /api/public/contact-settings 503 |
| Vercel | 1440 | index.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Vercel | 1440 | product-details.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Vercel | 1440 | products.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Vercel | 1440 | services.html | 200 | 0 / 2 | no | /api/public/products 503, /api/public/services 503 |
| Vercel | 390 | admin/index.html | 200 | 0 / 1 | no | /api/auth/session 503 |
| Vercel | 390 | contact.html | 200 | 0 / 2 | no | /api/public/products 503, /api/public/contact-settings 503 |
| Vercel | 390 | index.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Vercel | 390 | product-details.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Vercel | 390 | products.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Pages | 1440 | about.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/accept-invitation.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/activity.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/dashboard.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/enquiries.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/enquiry-details.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/index.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/notifications.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/product-images.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/product-import.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/products.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/reset-password.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/services.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/settings.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | admin/staff.html | 200 | 0 / 0 | no | None observed |
| Pages | 1440 | contact.html | 200 | 0 / 2 | no | /api/public/products 503, /api/public/contact-settings 503 |
| Pages | 1440 | index.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Pages | 1440 | product-details.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Pages | 1440 | products.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Pages | 1440 | services.html | 200 | 0 / 0 | no | None observed |
| Pages | 390 | admin/index.html | 200 | 0 / 0 | no | None observed |
| Pages | 390 | contact.html | 200 | 0 / 0 | no | None observed |
| Pages | 390 | index.html | 200 | 0 / 0 | no | None observed |
| Pages | 390 | product-details.html | 200 | 0 / 1 | no | /api/public/products 503 |
| Pages | 390 | products.html | 200 | 0 / 1 | no | /api/public/products 503 |

## Node test results by case

```text
ok 1 - anonymous requests to every private route family stop before provider access
ok 2 - staff and manager requests respect server role boundaries
ok 3 - notification polling preserves idle deadline; disabled session is revoked
ok 4 - activity rejects invalid actor, notes and notification updates retain user scope
ok 5 - managers create, read, edit, archive and restore products through existing RPC
ok 6 - staff update uses authenticated actor and refuses self-edit or admin promotion by an admin
ok 7 - delivery summary is manager-only and returns aggregate counts
ok 8 - enquiry detail and lifecycle calls use the acting user; invalid statuses and dates stop before mutation
ok 9 - service editor and SUPER_ADMIN settings use user-scoped RPCs and require explicit publication choices
ok 10 - opaque store enforces idle expiry, absolute expiry and capacity
ok 11 - recovery session expires after ten minutes and cannot be an admin session
ok 12 - production cookie is Secure HttpOnly SameSite and bounded
ok 13 - legacy encrypted and arbitrary bearer cookies fail closed
ok 14 - login rotates an existing browser session and exposes no tokens
ok 15 - missing or incorrect origin prevents auth writes
ok 16 - provider outage does not masquerade as invalid credentials
ok 17 - invalid refresh token invalidates server session
ok 18 - provider logout failure still invalidates app cookie and is reported honestly
ok 19 - reset request is uniform despite provider response and uses PKCE
ok 20 - PKCE exchange requires originating browser cookie
ok 21 - expired recovery session and browser access-token substitution rejected
ok 22 - verified recovery permits one password update and revokes the previous admin session
ok 23 - invitation session requires an eligible profile and can complete only once
ok 24 - active profile with an unknown role cannot establish a login session
ok 25 - disabled user cannot establish a login session
ok 26 - login throttles repeated attempts independently of supplied roles
ok 27 - bundled galleries use distinct verified file bytes for their exact models
ok 28 - only published identifiers render on the public site
ok 29 - a selected published image takes precedence over a local preview
ok 30 - card retries the next view then shows a labelled fallback, including private admin previews
ok 31 - provider acceptance persists provider ID and uses the same idempotency key for a retry
ok 32 - provider rejection schedules retry and sixth unsuccessful attempt requires review
ok 33 - missing recipient, invalid sender and missing key never claim or send a queue job
ok 34 - loopback SMTP delivers a synthetic OTP to the exact local test mailbox
ok 35 - local SMTP refuses non-OTP, non-loopback, production and other recipient use before connecting
ok 36 - SMTP failure after DATA is marked ambiguous so callers do not automatically duplicate it
ok 37 - generic SMTP cannot be used for durable notifications without provider idempotency
ok 38 - provider rejects header injection, empty recipients and malformed idempotency keys
ok 39 - new keys never used as bearer; user bearer remains separate; legacy supported
ok 40 - valid enquiry normalized and saved only after acknowledgement
ok 41 - optional email supported in validator
ok 42 - duplicate database acknowledgement returns same ID without a second success creation
ok 43 - missing fields, invalid email/phone and non-text values rejected
ok 44 - malformed and non-object JSON rejected
ok 45 - unsupported content type and oversized body rejected
ok 46 - chunked oversized request returns JSON 413 rather than resetting connection
ok 47 - XSS markup rejected; SQL-looking text remains bound JSON data
ok 48 - disallowed origin and unauthenticated private route protected
ok 49 - invalid idempotency UUID rejected
ok 50 - database failures are 502 without SQL or secrets
ok 51 - unconfirmed database result never returns success
ok 52 - upstream network failure returns safe 503
ok 53 - persistent database limiter maps to HTTP 429
ok 54 - HTTP limiter rejects repeated malformed submissions before database access
ok 55 - bounded limiter expires entries and does not grow without bound
ok 56 - health verifies connectivity without configuration disclosure
ok 57 - inclusive UTC date bounds and deterministic sorting reach PostgREST before pagination
ok 58 - unsupported filters are rejected before any database call
ok 59 - local delivery requires both sender configuration and an exact approved recipient before issuing
ok 60 - missing OTP RPCs fail closed without leaking database details or acknowledging mail
ok 61 - unverified, blank-email and honeypot submissions stop before persistence
ok 62 - HTTP enquiry OTP is captured by loopback SMTP and remains bound to payload and request key
ok 63 - missing sender and failed SMTP provider never acknowledge code dispatch
ok 64 - malformed successful provider responses never acknowledge code dispatch
ok 65 - mobile Chromium verifies and submits an enquiry through the Node API with isolated transports
ok 66 - hero is present without JavaScript and uses the exact original logo
ok 67 - motion respects system preference, explicit pause, offscreen and hidden-tab states
ok 68 - CP-E31Q has no active duplicate mapping and keeps its product record
ok 69 - isolated logo render across widths, themes and motion preferences
ok 70 - local importer requires an independently verified manager session and separate file-write authorization
ok 71 - invitation creation uses the exact callback and service-only Auth Admin credentials
ok 72 - duplicate email and duplicate signed-in administrator are rejected before invite creation
ok 73 - invalid callback configuration keeps email sending closed
ok 74 - unauthorized STAFF cannot request an invitation
ok 75 - verified invite sets a password and completes without granting a browser-supplied role
ok 76 - expired invite and disabled profile cannot finish password setup
ok 77 - missing or malformed invitation credentials fail before Auth access
ok 78 - notification templates escape HTML while preserving readable plain text and optional fields
ok 79 - expired ambiguous provider attempt enters review without another provider call
ok 80 - rejects excluded model CP-Z42Q
ok 81 - rejects excluded model CP-UNC-DA41L3C-Q2
ok 82 - rejects excluded model CP-DNW-HPU8G2-6-V3
ok 83 - mismatched category is rejected before the write
ok 84 - unsourced specifications is rejected before the write
ok 85 - external image is rejected before the write
ok 86 - unsourced features is rejected before the write
ok 87 - invalid resolution is rejected before the write
ok 88 - JPEG preserves original bytes, registers a private JPEG preview and supports retry
ok 89 - PNG preserves original bytes, registers a private JPEG preview and supports retry
ok 90 - WEBP preserves original bytes, registers a private JPEG preview and supports retry
ok 91 - a wide PNG is resized proportionally while its original is preserved
ok 92 - truncated JPEG is rejected before Storage
ok 93 - corrupt PNG is rejected before Storage
ok 94 - corrupt WebP is rejected before Storage
ok 95 - GIF is rejected before Storage
ok 96 - wrong MIME is rejected before Storage
ok 97 - spoofed JPEG is rejected before Storage
ok 98 - empty file is rejected before Storage
ok 99 - 4 MiB plus one is rejected before Storage
ok 100 - over 12 MP is rejected before Storage
ok 101 - animated WebP is rejected before Storage
ok 102 - invalid base64 is rejected before Storage
ok 103 - missing model confirmation is rejected before Storage
ok 104 - missing processor returns 503 before Storage
ok 105 - misconfigured executable that starts and exits nonzero returns 503 before Storage
ok 106 - Storage refusal is separate from decode errors
ok 107 - anonymous, cross-origin and STAFF uploads are denied before writing
ok 108 - browser file picker sends original JPEG, PNG and WebP through the admin API
ok 109 - public catalogue handlers work without admin configuration and gate private Storage
ok 110 - only published content requests on the Vision-Tech Pages site use the Vercel host
ok 111 - permission matrix prevents self edits and protects every Super Admin
ok 112 - central private route matrix limits operational and business-wide features
ok 113 - invitation status distinguishes missing, malformed, completed and expired state
ok 114 - typed staff inputs reject markup, objects and privileged role requests
ok 115 - invitation readiness requires approved template, allowlisted redirect, delivery, and secure production origin
ok 116 - unconfigured invitations stop before Auth access
ok 117 - a manager cannot invite their own signed-in address
ok 118 - public functions on a Vercel preview reject a database target mismatch before connecting
ok 119 - the platform config pins private requests and replaces the upstream credential at the edge
ok 120 - preview forwards only specified route families on the exact staging host
ok 121 - missing configuration or production cannot forward to staging; invalid preview origin or ref fails build
ok 122 - only the configured preview can proxy published photographs to private Storage delivery
ok 123 - contact and credential forms keep sensitive fields out of GET URLs before modules initialize
ok 124 - GitHub Pages login and dashboard explain private hosting without attempting authentication
```

