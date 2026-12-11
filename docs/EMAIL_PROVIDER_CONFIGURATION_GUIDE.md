# VisionTech email provider configuration

The Node API sends enquiry verification mail through a server-side provider adapter. Resend remains supported but is not required for OTP delivery. Supabase Auth invitations and password resets continue to use Supabase Auth's own mail configuration; this adapter does not replace those messages.

The generic SMTP adapter supports authenticated implicit-TLS SMTP. It does not implement STARTTLS. Local plaintext SMTP is permitted only for synthetic OTP delivery when both the API origin and SMTP host are loopback, the process is non-production, the exact `LOCAL_OTP_TEST_RECIPIENT` is the sole recipient, and the provider purpose is `otp`. It cannot process the business notification queue. That queue relies on provider idempotency to prevent duplicate emails, which standard SMTP does not guarantee; currently Resend is the only configured adapter with the required idempotency contract.

No live email provider, verified sender or test mailbox was configured during this work. No real email was sent. Provider acceptance means the SMTP server or API accepted a message; it does not prove mailbox delivery.

## Local Windows inbox with Mailpit

Docker is not installed in the inspected environment. Mailpit provides a Windows single-binary alternative. Its default UI/API and SMTP ports are 8025 and 1025; explicitly bind both to IPv4 loopback so the inbox is not available on the LAN. Mailpit's default database is a temporary file that is deleted when Mailpit exits. See [Mailpit installation](https://mailpit.axllent.org/docs/install/), [runtime options](https://mailpit.axllent.org/docs/configuration/runtime-options/) and [SMTP configuration](https://mailpit.axllent.org/docs/configuration/smtp/).

1. Download the Windows binary from the official [Mailpit releases](https://github.com/axllent/mailpit/releases) page and verify it using the checksum published with the selected release. Extract it outside the VisionTech repository, for example under `%LOCALAPPDATA%\VisionTech\tools\Mailpit`.
2. In PowerShell, run Mailpit in a separate window. This restricts accepted mail to the synthetic address and keeps both listeners local:

   ```powershell
   & "$env:LOCALAPPDATA\VisionTech\tools\Mailpit\mailpit.exe" `
     --smtp 127.0.0.1:1025 `
     --listen 127.0.0.1:8025 `
     --smtp-allowed-recipients '^otp-test@example\.invalid$' `
     --max-age 1h
   ```

3. In a separate local-only API environment file, configure `EMAIL_PROVIDER=smtp`, `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`, empty SMTP username/password, `LOCAL_OTP_TEST_RECIPIENT=otp-test@example.invalid`, `APP_ORIGIN=http://127.0.0.1:5500`, and `ADMIN_API_PORT=4175`. Set `ENQUIRY_FROM_EMAIL` to a syntactically valid test sender such as `VisionTech Test <qa@example.invalid>`. Include only a disposable local Supabase/PostgREST URL and local keys in that environment. Keep the file outside the repository. Do not point the test API to staging or production data. Use a disposable local database with the OTP migration installed.
4. Start the site and API with the separate environment file, for example:

   ```powershell
   node --env-file="$env:LOCALAPPDATA\VisionTech\otp-local.env" scripts/start-local-enquiry-api.mjs --site
   ```

5. Open `http://127.0.0.1:8025/` and submit an enquiry containing synthetic data to `otp-test@example.invalid`. Mailpit captures the message locally; read the code in the inbox and enter it into the form. Do not use a customer's address or a real OTP mailbox.
6. Stop the site/API and Mailpit after the rehearsal. The default temporary database is removed at exit. Never enable Mailpit's relay or expose its UI/API or SMTP ports beyond loopback.

This repository also includes a no-dependency loopback SMTP capture harness. It uses ephemeral ports and in-memory messages for automated tests, so it can verify the whole HTTP-to-database OTP flow without Docker, Mailpit installation or outbound email.

## Server configuration

Supply settings to the standalone API through the deployment secret store. For local development the existing command from the project root is `node --env-file=.env services/admin-api.mjs`. The local environment file is `C:\Vision Tech\.env`. Keep live values outside source control, frontend JavaScript and browser configuration.

| Variable | Required value |
| --- | --- |
| EMAIL_PROVIDER | `disabled`, `resend`, or `smtp`. Omission preserves legacy behavior: a non-empty Resend key selects Resend; otherwise delivery is disabled. Set `disabled` explicitly to guarantee no provider calls. |
| RESEND_API_KEY | Optional server-side Resend sending credential. Required only when `EMAIL_PROVIDER=resend`. |
| SMTP_HOST / SMTP_PORT | Server-side SMTP endpoint. Local loopback is restricted to the synthetic OTP test recipient. |
| SMTP_SECURE | `true` uses implicit TLS. The adapter does not support STARTTLS. Required for non-loopback SMTP. |
| SMTP_USERNAME / SMTP_PASSWORD | Required for non-local SMTP and used only over implicit TLS. |
| ENQUIRY_FROM_EMAIL | Owner-approved sender on a verified domain |
| LOCAL_OTP_TEST_RECIPIENT | Exact synthetic recipient permitted by the local-only SMTP mode; use `otp-test@example.invalid` only for local tests. |
| ENQUIRY_NOTIFICATION_EMAIL | Approved private business mailbox for new customer enquiries |
| APP_ORIGIN | Canonical frontend origin used by the existing API |
| ADMIN_DASHBOARD_URL | Absolute dashboard URL on APP_ORIGIN, for example the approved origin followed by /admin/dashboard.html. Use HTTPS for hosted environments. |
| NOTIFICATION_APPROVED_RECIPIENTS | JSON object mapping each approved profile UUID to its approved email address. Default is an empty object. |

Use a JSON object of the form `{"<profile UUID>":"<owner-approved mailbox>"}`. Each entry must match the profile's current notification email. Approve the business mailbox independently because it can receive a customer name and message preview. A manager's eligibility alone does not subscribe their mailbox. Removing an entry prevents future sends to that profile. When creating a new assignment, configure its approved address first if the assignee must receive the email. Ineligible queued jobs can end in SKIPPED. A local-only SMTP configuration is rejected before the queue is claimed, so it cannot process the existing pending delivery jobs.

## Owner setup and rollout

1. Approve the sending domain and sender, the new-enquiry business mailbox, and the individual mailboxes allowed to receive assignment, status or administrative notices.
2. Choose and configure an owner-approved provider. For Resend, verify the sending domain and store its credential only in the server secret store. For another SMTP provider, use implicit TLS, credentials with send-only scope where available, and the provider's verified sender requirements. Generic SMTP can deliver direct OTPs but is not currently eligible for the durable notification queue because that queue needs provider idempotency. [Resend domains](https://resend.com/docs/dashboard/domains/introduction)
3. Review the exact migration and authorize staging separately. Coordinate the schema and backend rollout so the previous synchronous sender and the new worker do not process the same enquiries. Configure the approved staging recipients before starting the new API. [Proposed migration](../supabase/migrations/20261122000200_notification_delivery.sql)
4. Keep the standalone API process running. It polls every 15 seconds and resumes queued work after a restart. Start it with the same environment used by the authenticated admin API. Confirm the API is reachable from the private dashboard.
5. Once an owner-controlled test mailbox and a targeted send are authorized, submit one test enquiry, record its enquiry ID and provider message ID, inspect the Resend event, and confirm receipt of both the expected subject and private dashboard link. Verify a separate assignment reaches only the approved assignee. Use approved disposable records and clean them up afterward.

## Delivery checks and recovery

Use aggregate SQL in an authorized database session to monitor the queue without retrieving customer messages or mailbox addresses.

```sql
select state, count(*) as jobs, min(next_attempt) filter (where state='PENDING') as earliest_retry
from public.notification_delivery
group by state order by state;
```

| State | Meaning and action |
| --- | --- |
| PENDING | A worker can claim the job when due. Check API uptime, provider and configuration if errors recur. |
| ACCEPTED | Resend returned success and a message ID. Use that ID to verify downstream delivery in Resend and confirm receipt with the controlled mailbox. |
| SKIPPED | No eligible recipient or record remained before the first send. Review current permissions and approval if an operational email was expected. |
| REVIEW | A prior send may have succeeded, an attempted envelope changed, the provider returned a conflict, or the row predates the new worker. Reconcile with provider history before deciding whether a separate send is justified. |

Resend documents a 24-hour idempotency window. VisionTech stops automatic retries 23 hours after the first send attempt. The existing outbox label SENT corresponds to provider acceptance. There is no delivered/bounced webhook in this milestone. Dashboard access does not depend on delivery. [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys) · [Send email API](https://resend.com/docs/api-reference/emails/send-email)

The local root environment check inspected the presence of the five notification-specific settings without printing values. None was assigned in that file at inspection time. Hosted environment variables and provider account status were not inspected.
