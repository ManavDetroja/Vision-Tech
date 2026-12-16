# VisionTech production initialization plan

16 December 2026 • Owner Manav • **Deferred. No initialization, migration, account provisioning or deployment is authorized.**

The live URL remains https://vision-tech-chi.vercel.app. Its sign-in and enquiry endpoints are still unavailable. Do not route public traffic or real enquiries to staging. Finish [protected Preview verification](VERCEL_LOGIN_AND_ENQUIRY_REPAIR.md) before considering any production change.

## Evidence boundary

Manav ran the first read-only query on VisionTech-Production (`lykktomzwupfzxvovubo`). The ledger relation was absent, the checked application tables and functions were missing, and service_role had BYPASSRLS. The conditional count and ledger queries were rightly skipped. There is no measured administrator count. This result says nothing about existing Auth users, other schemas, Storage objects, unrelated tables, extensions or backup availability. This planning pass made no production requests.

## Approval gates for a later release

1. **Prove staging first.** Require the exact candidate commit, protected branch scope, successful owner login and session revocation, one synthetic direct-save enquiry, duplicate protection, dashboard retrieval, status update and unauthorized denial. Preserve the five existing jobs. Require a documented decision on the unledgered locking functions and a version-aware release manifest before selecting the production set.
2. **Authorize a new production inventory separately.** Confirm project reference in Dashboard and CLI. Have a second check of the exact target. Inspect the application schema, function grants, event triggers, Auth profile trigger, application role defaults, all conflicting names, managed dependencies and actual migration history. Use [check-readiness.sql](../deploy/vercel/check-readiness.sql) one statement at a time. Skip dependent statements if their relations are missing. Assess existing Auth and Storage counts without retrieving user details or object bytes. Stop on drift or a timeout. Never infer that a database can be reset from an absent application ledger.
3. **Establish recovery.** Confirm the actual backup/PITR status, retention and restore authority. For any state needing preservation, prepare an approved encrypted export outside Git, account separately for Storage bytes and identity recovery, and rehearse restoration into a disposable destination. Do not export authentication secrets or copy test records. If there is demonstrably no business state to preserve, document that decision, managed-resource protection and a tested rebuild from the exact release manifest. Check privilege prerequisites for pgcrypto, auth.users trigger creation, public schema grants and Storage policy changes. Do not adjust managed schemas to force a migration through.
4. **Review and rehearse the candidate below on a fresh disposable database.** Reproduce hosted defaults including the RLS event hook, review every non-core object and compare the result with the accepted Preview. The existing local comparison uses simplified managed fixtures. Run the four direct-compatible pgTAP suites and direct enquiry, session and authorization tests. Require a fresh hash review of the actual release bytes. Exclude any OTP or seed operation. If the owner declines the private media schema or another side effect, design and rehearse a separately reviewed minimal baseline before deployment.
5. **Dry run only after separate approval.** Use a clean release workspace with the approved files only. Verify the production reference and the projected migration order before considering writes. Keep vault updates, roles, seeding and email processing off. Use the supported migration runner for initial history. Never manually create or repair a history table. An absent ledger must not trigger automatic deployment. Compare every proposed version with the signed-off manifest. A dry run does not exercise DDL or validate privileges.
6. **Require explicit production migration approval** for the database, immutable manifest, backup evidence, maintenance window and rollback owner. Keep the site in its previous configuration during migration. Stop immediately at the first failure. Recheck ledger, RLS, triggers, grants and schema objects against the clean rehearsal before introducing credentials or opening traffic.
7. **Provision production access separately.** Require the owner's approved production email identity. Check whether a matching Auth account already exists. Existing users may predate the profile trigger. New Auth users receive a disabled profile by design. Review the exact profile activation separately and use only the minimum authorized role. Never copy the staging profile, password, UUID, session or other data. Confirm sign-up restrictions and existing MFA policy. Keep outbound mail, invitation and worker activation out of this plan. An owner signs in privately.
8. **Release with a separate production approval.** Configure only the Production scope, deploy a fresh build from the reviewed commit and verify on the intended hostname. Branch Preview variables, previews built against staging, and staging database credentials must never be promoted. Confirm anonymous API rejection, password sign-in, refresh and logout, enquiry input validation, 19 static products and 39 approved photos. For any live synthetic enquiry or update, agree on the exact fixture, possible notification records and cleanup first. Verify a single persisted enquiry is retrieved and managed by its authorized administrator. Existing customer data is out of scope.

## Candidate release manifest for review only

This is a parity candidate, not a deployment list approved by the owner. The ten original versions precede the two-function locking correction and then the Vercel session table. The locking version is an **explicit decision for a fresh database**. Its live bodies match staging, where that version is absent from the ledger. Do not apply it automatically to staging. This would produce twelve recorded versions on fresh production and eleven on staging after the session addition unless their histories are reconciled. Resolve and document that difference before establishing a shared migration workflow.

- The first three versions create business records, helper functions, disabled profiles, enquiry lifecycle, RLS, grants and the default public settings row. The next two constrain the enquiry sequence and allow absent customer email.
- The next three add staff activity protections, atomic updates and notification records/queue triggers. Direct submission may produce pending records even with delivery off. Disable all external worker schedules before live acceptance.
- The product editor and media versions also introduce management RPCs, a private bucket and a restrictive Storage policy. These need specific review. The public catalogue is static and needs no product seed, media import or Supabase Storage for browsing.
- The locking draft replaces two postgres-owned SECURITY DEFINER functions. The Vercel addition creates only a session table with RLS and expiry index. **Exclude** `20261210000100_enquiry_email_verification.sql` because it revokes service-role execution of direct enquiry submission. No unrestricted push from the repository root.

Local SHA-256 values are for the current working files. Line-ending conversions can change them. Recheck on the exact release machine. The first eleven files listed reside in `supabase/migrations`; the last is under `deploy/vercel/supabase/migrations`.

```text
202611120001_secure_admin.sql 03920f5f77e1713606ed2429a3bac13e091d1cf6df5da0890b911bbc2c3664c7
202611120002_enquiry_lifecycle.sql 022c87ac5e7cae89205a0c63e41b74cec3ec274a8914a006e8513f8f8dd09f7c
20261112170000_security_hardening.sql 5c40e5f5c1e1c4c68d498b34e5fe1a771748bd44db660b85fa1655b7b7b50d4a
20261116130000_enquiry_sequence_privileges.sql 4bbbe374343541e51c083989a76cd99f95b47b465b6872aba0c30822b1d6dd52
20261116130100_optional_enquiry_email.sql 81b2792b09825732fcc0f96c17ff41aa8e98f90bba06aabe894513437813825c
20261122000100_staff_activity_access.sql e8580798304c7db4d3e4afcdd4c693f83d610e499f7564b9dee73048aa8ebc79
20261122000150_atomic_enquiry_updates.sql 6c513b389554c6a8e298f8b772195db6e9b618d23afd3f1e5bfcdc1a0296f820
20261122000200_notification_delivery.sql 966fe7ee1ca61fcaf498443004aafdbf1b64610796784f1bea12fe317cf1998d
20261122000300_product_editor.sql 31ef51010c7a573be825633b37a0a8498a1109c5c53e2f6296790aa7d7ff5d54
20261123000100_product_media_security.sql 197d641a02dead7a3f3c24f29290b681e3e8539eebd618f55f26c5538c341adb
20261209000100_admin_authorization_locking.sql 2997c97da1c94384e7c8aa3929a96ae3030feca0addd543ecabd06d6ad5ad82b
20261216122416_vercel_admin_sessions.sql b7ee43292ab07e5cdcb9e789ad5f4851a015bb997c8784b73bbeb394fcc69255
```

## Production settings for future approval only

| Variable | Future Production value source |
| --- | --- |
| APP_ORIGIN | https://vision-tech-chi.vercel.app |
| SUPABASE_URL | https://lykktomzwupfzxvovubo.supabase.co |
| SUPABASE_PUBLISHABLE_KEY | Production project publishable key |
| SUPABASE_SECRET_KEY | Production server key in Vercel Secrets |
| RATE_LIMIT_HASH_SECRET | Independent high-entropy Production secret, at least 32 characters |
| EMAIL_PROVIDER | disabled |
| NOTIFICATION_WORKER_ENABLED | false |
| VISIONTECH_CORE_API | enabled last, after approval |

Use Node 26 and the project's core build. Require VERCEL_ENV=production and the exact host. Confirm Vercel project access, server-side secrets, log privacy and rate limits. No DNS changes or paid upgrades are implicit.

## Failure response

If a database step fails, stop. Preserve diagnostics without credentials, inspect committed versions and partial objects, and obtain a forward-fix or recovery decision. Do not retry blindly, reset, drop tables or mark failed migrations applied. A code rollback cannot undo committed DDL. On a web failure return traffic to the prior reviewed deployment or a safe maintenance state, clearly disable failed submission, retain committed enquiries and reconcile accepted receipts before retries. Keep all delivery workers off. Data restoration requires an independent approval and a tested recovery destination.

See [Supabase migration management](https://supabase.com/docs/guides/deployment/database-migrations) and [Vercel environment scopes](https://vercel.com/docs/environment-variables).
