# Admin dashboard audit and repair

**9 December 2026 · Local verification passed. Production sign-off remains blocked.**

The existing dashboard uses an opaque session cookie, the native Node API, Supabase Auth, and PostgreSQL RLS and RPCs. This audit exercised all 14 HTML entry points, including login, and ran 58 automated tests. Two database authorization decisions still need concurrency hardening and a reviewed deployment. No hosted account, enquiry, product, application policy, migration or email setting was changed.

## Local address and evidence boundaries

- The owner confirmed an active staging SUPER_ADMIN and a successful local login. This audit did not use or change that identity. A UUID alone cannot authenticate a user.
- On initial inspection, port 5500 served the frontend. Port 4175 served the Node API on loopback. Cookie-free GET requests to `/api/auth/session` and `/api/admin/overview` on 4175 returned **401**. `/admin/dashboard.html` on 4175 returned **404 JSON**. Use `http://127.0.0.1:5500/admin/index.html` for the login page in this configuration.
- On the final listener check the frontend still returned **200**, and 4175 had stopped listening. The execution environment rejected the attempt to restart it in the background with “blocked by policy”. Use the foreground startup command below. The audit did not stop the owner's original process.
- All successful authenticated tests in this report used synthetic identities or synthetic browser responses. The actual Node route and cookie tests used an isolated listener and simulated upstream responses. They establish application behavior; they do not attest to current hosted SQL definitions, real inbox delivery, or an authenticated browser session on staging.

## Page-by-page results

| Page | Verified in this audit | Limit or remaining work |
|---|---|---|
| Login | Anonymous redirect, sign-in, reload with an opaque cookie, logout, and disabled-session redirect. Actual Node handlers exercised for STAFF, ADMIN and SUPER_ADMIN. | Owner's staging login is owner-reported. Local sessions end on process restart. |
| Dashboard | Empty statistics, retry after simulated 503, role-specific navigation, refresh, desktop and 390 px layouts. Private overview uses the caller's token; staff totals and staff activity are manager-only. | Live counts versus staging records and production-scale latency remain unverified. |
| Enquiries | List, search, clear, status confirmation, and navigation to the record in Chrome. Query tests cover date bounds, pagination, sorting and rejected filters. | Real assignment, reassignment and due-date changes require disposable database records. |
| Enquiry details | Customer record, notes, timeline, role-specific controls and adding a synthetic internal note. API rejected blank notes and passed the caller's token to the note RPC. | Concurrent reassignment versus note insertion needs the SQL correction below. Real deletion, follow-up and email retry were not exercised. |
| Notifications | Read/unread state, mark-one action, empty state and bell; mark-all backend call scoped to authenticated recipient. Background polling leaves the idle deadline intact. | Hosted cross-recipient isolation and delivery were not rerun. |
| Activity | Empty state rendered. Malformed actor IDs now return 422 instead of silently broadening a filtered query. Reads use the caller's token. | Page shows the most recent 100 entries; there is no full-history pagination here. |
| Staff | Empty directory, filters and invitation-disabled state. API tests cover allowed STAFF updates by ADMIN, denied promotion/self-edit, protected SUPER_ADMIN targets and disabled accounts. | Actual invite delivery and multi-system partial failure recovery require an authorized test identity. Admin SDK and database updates span separate systems. |
| Products | Product preview and edit in Chrome. API tests cover create/read/edit, archive/restore, stale edit rejection, excluded models, source validation and role restrictions. | The supported removal operation is archival. A staged write, private upload and database ACL round trip were outside this run. |
| Product images | Repaired private preview URL and registry-backed per-model display. Browser checked pending media, search and zero matches. Ordinary staff are denied the media APIs. | Actual private object bytes, rights evidence and independent SUPER_ADMIN review require a dedicated staging fixture. |
| Product import | Repaired operator authentication, accurate model count, local-only entry and feedback. Chrome displayed all 19 local models, handled lookup failure and denied STAFF. A real local importer process passed the authorization tests. | Optional separate operator on 4174. It writes only the local fallback JSON. External lookup and an actual file import were deliberately excluded. |
| Services | Draft service editor opened, edited a synthetic title and refreshed after confirmation. Route requires a manager, validates the service ID and fields and uses the caller's RPC context. | Browser save used a fixture response. Verify database persistence using a disposable service. |
| Settings | SUPER_ADMIN form, publication switch and save feedback in Chrome. Public contact now requests the public projection with the default same-origin configuration and the split local configuration. Browser rendered a synthetic published value; unauthorized roles were denied by the API. | Actual staged persistence, withdrawal and visibility across processes remain untested. No private business details were published. |
| Accept invitation | Missing-link state, disabled button, removal of the token from the URL, synthetic completion. Backend tested eligibility, one-time setup session and denial of dashboard access with that cookie. | Real invitation is disabled in this local configuration; email template, callback and mailbox delivery need owner verification. |
| Reset password | Generic reset request, invalid-link state, stripping of URL credentials, browser form completion; backend tests cover PKCE, one-time password update, prior-session invalidation and provider failure. | A real email, its redirect and subsequent sign-in require a disposable mailbox/account. Never use the owner's SUPER_ADMIN for this drill. |

## Authorization review

Every `/api/admin/*` route passes through `actorFor` and `routePermission` before dispatch. The server validates the Supabase user and reads the current profile; it rejects inactive or missing profiles and unrecognized roles. Private mutations also require an exact Origin match. The generic OPTIONS response supplies no private data. Account setup and recovery use separate expiring session kinds. Browser navigation controls supplement the server checks.

| API family | Permitted operations and enforcement |
|---|---|
| Overview, activity, enquiry list/detail | All active roles. Reads use the user token. Checked-in policies scope STAFF enquiries to assignments, activity to permitted records and notes to accessible enquiries. The dashboard statistics RPC scopes aggregates by role. |
| Enquiry status, follow-up, notes | Active managers or authorized STAFF. RPCs enforce the business operation. The reviewed status and follow-up definitions include assignment in the update predicate. Notes have the separate outstanding concurrency issue below. |
| Assignees, assignment, delivery retry | ADMIN and SUPER_ADMIN. The assignment RPC checks that a non-null assignee is active. Delivery retry uses a privileged server operation after authorization. Deleting an enquiry requires SUPER_ADMIN and explicit confirmation. |
| Notifications and read state | All active roles, own inbox. Lists/counts use RLS; mark-one uses the ownership-checking RPC and mark-all filters on the verified user ID. |
| Staff list, detail, invite and update | Managers only. ADMIN can manage STAFF. SUPER_ADMIN can manage ADMIN and STAFF. The service refuses self-edits and changes to any SUPER_ADMIN. Privileged calls use the verified actor. |
| Products, media and services | ADMIN and SUPER_ADMIN for management. Product saves use version checks and field validation. Rights approval additionally requires SUPER_ADMIN, evidence and a different uploader. Public delivery checks publication eligibility separately. |
| Site settings | SUPER_ADMIN for private reads and writes. Public contact requests only the filtered public projection. |
| Local importer | Separate process, exact allowed origin and a live active-manager session independently confirmed by the API. Approving a filesystem write also requires its operator token. The importer forwards only the parsed opaque session cookie to the fixed loopback host; an unavailable verifier fails closed. |

The anonymous HTTP test covered **28 method/path combinations** across the private route families, before upstream access. Role tests covered each manager-only family as STAFF and the SUPER_ADMIN-only actions as ADMIN. The Node suite includes invalid inputs, upstream failures and safe error responses. Database policy enforcement was inspected in source; a mocked provider cannot test PostgreSQL RLS.

## Security findings and repairs

1. **Local-only API address in every environment.** An unconditional loopback URL would send hosted visitors' admin requests, including sign-in attempts, toward their own machine. Kept the owner's port 4175 routing for the exact Live Server origin. Other sites now use their own origin. The protected preview requests use the same selected base.
2. **Unattended tabs renewed the session.** A once-per-minute unread-count request renewed the 30-minute idle window. The server now verifies the poll without extending the idle deadline, and rechecks an in-flight session without renewing it again. Disabled accounts clear the private view immediately when the API returns the explicit account-disabled response. An ordinary role-denied 403 leaves a valid session intact.
3. **Legacy importer lacked dashboard authorization.** Lookup previously accepted requests without verifying a manager; approval relied on a shared operator token. Both operations now require live manager verification. The importer also uses the existing bounded JSON reader, rejects incorrect origins and keeps the operator token out of the dashboard API request. Fixed approval feedback after async completion and removed the obsolete hard-coded 22-model button.
4. **Admin media and contact settings did not reflect saved data.** The image review page previously rendered legacy record metadata rather than the private media registry, and two private image URLs targeted the static server. The contact page previously skipped public settings when the base URL was empty. Both page paths now use their intended endpoints. Invalid successful HTTP payloads in the shared admin client now produce an error instead of being treated as an empty successful response.
5. **Two unresolved database authorization windows.** In the checked-in `admin_add_enquiry_note`, assignment is checked separately before insertion without holding the enquiry row lock. In `admin_set_staff`, the target is locked but the acting manager's role/state is read without a lock; concurrent demotion or deactivation can invalidate that decision. These are source findings; no concurrent operations were attempted against staging. The companion [SQL review draft](ADMIN_DASHBOARD_AUTHORIZATION_REVIEW.sql) locks the actor, protects the note's assignment decision until commit, and explicitly excludes self-edit in the staff RPC. It preserves signatures, owners, grants and audit writes. It is outside the migrations directory and has **not been executed or database-tested**. API-only checks cannot close these windows for all database callers.

## Tests and exact outcomes

| Evidence | Result |
|---|---|
| Baseline automated suites | 48 passed before repairs. |
| Final Node suites | **58 passed, 0 failed, 0 skipped.** Auth 16; private-route audit 6; enquiry API 18; enquiry queries 2; importer authorization 1; notification mail 2; product management 8; staff management 5. |
| Local importer process | Anonymous, wrong-origin, STAFF, disabled, expired and unavailable-session cases denied. Active managers reached validation. Missing operator token denied approval. Oversized JSON returned 413. No external lookup or file write. |
| Chrome with synthetic API responses | All 14 admin HTML entries exercised. Thirteen groups of workflow/role checks passed, plus a final check for zero uncaught page exceptions and unexpected API paths. Includes validation/empty/error states, navigation, filters, dialogs, private preview, retry, recovery and mobile navigation. These checks do not exercise every possible button with a hosted service. |
| Chrome with real Node handlers and simulated Auth/PostgREST | STAFF, ADMIN and SUPER_ADMIN sign-in and refresh passed. STAFF and ADMIN sign-out passed. Deactivating the SUPER_ADMIN **fixture** caused the protected page to redirect with the disabled-account message. |
| Source and formatting checks | 43 relevant JS/MJS files passed syntax checks. Git whitespace check passed. The admin frontend scan found no references to the checked server-secret variable names or secret-key prefix. |
| Hosted checks | No authenticated hosted request, SQL, email, provider login, Storage mutation, deployment or GitHub action was performed. No actual account was created during the tests. |

Run the permanent suites in PowerShell:

```powershell
Set-Location -LiteralPath 'C:\Vision Tech'
& 'C:\Program Files\nodejs\node.exe' --test (Get-ChildItem services/tests -Filter '*.test.mjs').FullName
```

## Changed files

- `js/data/admin-config.js`, `js/admin/app.js`, `js/admin/product-management.js` — environment-specific routing, session/error handling, registry-backed review, protected previews and local importer navigation.
- `services/admin-api.mjs`, `services/api/auth.mjs`, `services/api/session-store.mjs` — non-renewing bell checks, disabled-account indication and strict activity filter validation.
- `js/features/contact.js` — public settings delivery after admin publication.
- `admin/product-import.html`, `js/admin/product-import.js`, `services/cpplus-importer.mjs`, `docs/CPPLUS_IMPORTER.md` — local manager workflow, authorization, request validation, feedback and operator instructions.
- `services/tests/auth.test.mjs`, `services/tests/admin-audit.test.mjs`, `services/tests/importer-auth.test.mjs` — auth lifecycle, role/route, product lifecycle, staff and importer regressions.
- `docs/ADMIN_DASHBOARD_AUTHORIZATION_REVIEW.sql` and `docs/ADMIN_DASHBOARD_AUDIT_REPORT.md` — review-only SQL proposal and this report.

Earlier contact configuration, backup work and local startup files were already in the working tree. They were preserved. The original migrations were unchanged.

## Manual checks and launch gates

1. **Start the local API.** From `C:\Vision Tech`, run `& 'C:\Program Files\nodejs\node.exe' --env-file=.env scripts/start-local-enquiry-api.mjs` in a foreground PowerShell terminal. The local launcher leaves the notification worker disabled. Open the login page from Live Server on port 5500. Reload once so the browser uses the updated modules. The configured origin, port and staging project matched the local launcher's expected values during the offline check.
2. **Owner acceptance.** In the existing authorized browser session, verify the dashboard loads and refresh preserves the session. Compare visible counts and notifications against independently known staging records. Use a fresh private window for anonymous redirects. Reserve changes, expiry drills and password resets for designated disposable accounts. Keep the bootstrap SUPER_ADMIN unchanged.
3. **Database review before production.** Review the two SQL changes, run them on an isolated schema only after approval, and verify assignment changes and manager deactivation serialize with the affected operations. Successful writes should have exactly one audit event; denied writes should have none. Verify RPC ownership/grants and the deployed ledger independently before requesting staging deployment. Preserve RLS.
4. **Provider and role acceptance.** With separately approved disposable identities, verify live STAFF assignment isolation, ADMIN staff-management scope, notification recipient isolation, service edits, product archive/restore and independent rights review. Verify real invitation and password-recovery delivery and approved HTTPS callback origins. The local invitation flag was off; keep it off until its delivery setup is approved.
5. **Operational gates.** Test durable image storage/recovery with approved synthetic media and an independent reviewer before enabling the hosted editor. Verify production HTTPS, secure cookies, the exact application origin and access-log redaction. The session store is process-local: confirm single-instance operation or introduce a reviewed shared store before scaling. Live email delivery, production hosting and hosted editor enablement remain separate decisions.

**Decision: local repairs verified; production approval remains blocked on the database corrections and hosted acceptance checks.**
