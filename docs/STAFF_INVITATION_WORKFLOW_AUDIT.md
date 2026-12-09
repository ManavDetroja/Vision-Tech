# Staff Invitation Workflow Audit and Local Repair

**Date:** 2026-12-09  
**Scope:** local application code, local configuration and automated tests only. No hosted Supabase setting was read or changed in this work, and no invitation email was sent.

## Findings before repair

- The staff page already called the private `POST /api/admin/staff/invite` endpoint. The central API permission map restricts `/api/admin/staff` routes to `ADMIN` and `SUPER_ADMIN`; `STAFF` cannot invite.
- The backend already uses the server-only Supabase secret key for Auth Admin operations. It checks the Auth user directory for an existing address, calls Supabase's invite operation, verifies a per-request nonce on the returned user, records invitation metadata, assigns the requested permitted role through the existing service-only `admin_set_staff` RPC, and audits outcomes. It does not put a password in the invitation request.
- The recipient page takes the invite token hash from the URL, removes the URL fragment/query from browser history, and sends the hash only to the server verification route. The server verifies the invite with Supabase, creates a short-lived HttpOnly invitation-only session, validates the active profile and invitation expiry, accepts a password from the invitee, and revokes the temporary application session. A role supplied by the browser is not used.
- The reported disabled message was controlled by one `STAFF_INVITATION_EMAIL_CONFIGURED` boolean. That value did not verify the callback against the application origin or separately attest that the hosted template, Auth redirect allowlist and email delivery had been checked. A `true` value could therefore enable a flow whose actual hosted settings were unknown. The inspected root `.env` did not define that old flag, so it defaulted false and the staff API correctly reported invitations disabled; this was configuration gating, not a login failure.
- Existing recorded hosted observations in `docs/SUPABASE_AUTH_RECOVERY_CONFIGURATION.md` are dated 2026-11-22: the Site URL was `http://localhost:3000`, additional redirects were empty, and hosted email delivery was not verified. These are historical observations, not current hosted configuration evidence. No current dashboard access was used here.

## Local changes

The old single readiness flag is replaced with a fail-closed server-side gate. Sending is enabled only when:

1. `APP_ORIGIN` is a valid HTTP loopback origin or HTTPS origin; production mode requires HTTPS.
2. `STAFF_INVITATION_REDIRECT_URL` exactly equals `${APP_ORIGIN}/admin/accept-invitation.html`.
3. `STAFF_INVITATION_REDIRECT_APPROVED=true` records an owner/operator check that this exact callback is in the intended Supabase Auth redirect allowlist. The API cannot independently inspect that hosted allowlist.
4. `STAFF_INVITATION_TEMPLATE_APPROVED=true` records verification that the hosted Invite user template uses the reviewed `supabase/templates/invite.html` content.
5. `STAFF_INVITATION_DELIVERY_APPROVED=true` records a controlled email delivery check. It is an attestation, not a live provider health check.

Every check defaults to false or blank. The staff API returns only the combined enabled state; it does not reveal a URL or credential. Invitation creation rechecks readiness on the server before any Auth request. A signed-in manager cannot invite their own normalized email address, and the directory duplicate comparison normalizes case and surrounding whitespace.

The local Supabase CLI configuration now points at the actual local frontend port and includes exact local invitation/recovery callbacks and the reviewed local invite template. This changes `supabase/config.toml` only; it does not change hosted Supabase Auth settings. The local template explains the link-expiry limit and the fallback for opening the link.

## Configuration evidence and current state

- Root `.env` was checked by reading only `APP_ORIGIN` and presence/status of the invitation gate variables; no credentials or secret values were output. `APP_ORIGIN` is `http://127.0.0.1:5500`. All three approval flags and `STAFF_INVITATION_REDIRECT_URL` are absent, so local invitation sending remains disabled.
- Git reports `.env` is ignored and it is not tracked. `.env.example` contains placeholders only and all approval flags default to false.
- The project provides a local invitation template at `supabase/templates/invite.html`. The local config references it. Hosted installation of that template, hosted SMTP configuration, the hosted callback allowlist and hosted delivery remain **UNVERIFIED**.
- The existing mechanism depends on Supabase Auth's invitation email and its approved sender. The application enquiry/Resend settings do not prove Supabase Auth email delivery.

## Security and reliability review

- **Authorization:** verified by source inspection and automated permission/API tests. The browser cannot set a staff role directly; the backend validates allowed roles and uses the existing service-only RPC. No RLS policy, database function, Auth setting or role grant was changed.
- **Credential boundary:** the Supabase secret key remains backend-only. The public invitation page sends a token hash to the backend and never receives the secret key. No password is created for or sent on behalf of the employee.
- **Invitee completion:** the temporary invitation cookie is HttpOnly, SameSite Strict, bounded, and distinct from the administrator session cookie. The setup endpoint checks invitation metadata, expiry, token identity, active profile state and allowed profile role. Password policy requires 12–256 characters. Expired, disabled, malformed, replayed, cross-origin and unauthenticated cases are denied in the implementation/tests.
- **Duplicate handling:** an existing email is rejected; the currently authenticated manager's own address is rejected before the Auth directory request. The Auth provider's uniqueness constraint remains the final cross-process guard. The in-memory `pendingEmails` set only coordinates a single API process, so simultaneous invitations across multiple API instances are not globally serialized.
- **Partial failure:** Supabase Auth email/invite, profile RPC and audit writes are separate operations, not one transaction. The code records an incomplete event when possible and intentionally does not automatically delete an Auth user or retry privilege assignment. A partial account requires manager review. No email-delivery guarantee is claimed from Auth API acceptance.
- **Order/race limitation:** the Auth invite call can initiate email before the subsequent profile metadata/RPC steps finish. An exceptionally fast recipient may need to retry the link if setup reaches the API before the profile is activated. A transactional outbox or create-user-then-send design would require a separate reviewed change and provider decision; it is not silently introduced here.

## Tests performed

The complete existing Node test suite was run with:

```powershell
$files = Get-ChildItem services/tests -File -Filter '*.test.mjs' | ForEach-Object { $_.FullName }
node --test $files
```

**Result: 87 passed, 0 failed, 1 skipped, 88 total.** The skipped browser file-picker test requires a local Playwright module configured by `VT_PLAYWRIGHT_MODULE`. The passing invitation tests use mocked Auth/PostgREST responses and synthetic addresses on `example.invalid`; they cover accepted invitation request and exact redirect, service-key boundary, duplicate address and self-invite denial, invalid callback fail-closed behavior, STAFF denial, token verification, invitee password setup without browser role escalation, expiry, disabled account, malformed credentials and no Auth access for invalid credentials. The suite does not send email.

`node --check` passed for the changed API modules, invitation/staff tests, local staff test runner and staff UI module. No hosted integration, real inbox receipt, SMTP delivery, or browser automation was performed in this task.

## Owner actions before any real invite

1. Confirm the intended staging web/API origin and HTTPS routing. Do not use the local loopback origin for hosted staff invites.
2. In the correct staging Supabase project, verify the Site URL and exact invitation callback allowlist entry `${APP_ORIGIN}/admin/accept-invitation.html`; separately retain the recovery callback `${APP_ORIGIN}/admin/reset-password.html` if password recovery is in use.
3. Review and install the invitation template from this repository in the hosted **Invite user** template.
4. Configure a verified Supabase Auth SMTP sender and approve a controlled recipient mailbox. Perform a controlled delivery test before attesting readiness.
5. Put `APP_ORIGIN`, exact `STAFF_INVITATION_REDIRECT_URL`, and the three `STAFF_INVITATION_*_APPROVED=true` values only in the API host's protected server-side environment after the corresponding checks pass. Never put them in browser JavaScript. Keep the flags false/blank until then.
6. Before routine use, obtain approval to send one disposable staging staff invitation, then verify actual delivery, link completion, role limits, login and cleanup. No real invitations were sent here.

## Outcome

**Local fail-closed invitation workflow: IMPLEMENTED AND AUTOMATED-TESTED.**  
**Hosted invitation configuration and email delivery: BLOCKED / NOT VERIFIED.**  
The hosted product is not invitation-ready until the owner performs and records the external checks above. This work made no hosted changes, deployment, database migration, commit or push.

## Files changed for this work

- `.env.example`
- `js/admin/staff.js`
- `services/api/config.mjs`
- `services/api/staff-routes.mjs`
- `services/api/staff-service.mjs`
- `services/tests/invitation-workflow.test.mjs` (new)
- `services/tests/staff-local.mjs`
- `services/tests/staff.test.mjs`
- `supabase/config.toml` (local CLI configuration only)
- `supabase/templates/invite.html`
- `docs/LOCAL_BACKEND_DIAGNOSTIC_REPORT.md`
- `docs/SUPABASE_AUTH_RECOVERY_CONFIGURATION.md`
- `docs/STAFF_INVITATION_WORKFLOW_AUDIT.md` (new)
