# VisionTech live login and contact recovery

16 December 2026 • Manav • **Protected Preview preparation only. Remote changes pending approval.**

## What is failing

The production alias [vision-tech-chi.vercel.app](https://vision-tech-chi.vercel.app) points to main commit `399d2f0334c4c00e7c14a7b9808245a9ac18568b`. Chrome reproduced the same HTTP 503 and `STAGING_API_UNAVAILABLE` on GET `/api/auth/session`, POST `/api/auth/login` and POST `/api/enquiries`. Tests used synthetic inputs and withheld valid consent on the published enquiry request. No owner password was used. The displayed error is generated before password validation or an enquiry insert.

The deployed `vercel.mjs` unconditionally selects `api/staging-unavailable.js` for these production requests. Its external proxy only activates for configured Previews. The existing working core adapter targets Netlify. There were zero Vercel project environment variables in the inspection. Adding keys alone to that deployed version will still leave the fallback in place.

## Current decision and boundary

Use only VisionTech-Staging (`fszrsispjxunckknphaw`) on the protected branch Preview. The owner’s production result supersedes the earlier timeout. The ledger, checked application relations and RPCs are absent. No administrator count was requested from that empty application schema. Leave Production unchanged. See [the separate later initialization plan](VISIONTECH_PRODUCTION_INITIALIZATION_PLAN.md).

### Live staging evidence

- **Identity and ledger verified.** Local project-ref matched the explicit CLI target. Supabase CLI 3.1.0 returned transaction_read_only=on, PostgreSQL 17.12 and the ten versions and names in the reference list below. No session, locking or OTP version was recorded.
- **Account verified by metadata.** One active confirmed manager. The owner-specified UUID joins an ACTIVE SUPER_ADMIN profile to an email identity with a confirmed address, no deletion and no current ban. The auth_user_profile_created trigger is enabled. Password acceptance, Auth limits and any account-specific MFA challenge require an actual owner sign-in. Do not disable MFA or transmit credentials to test this.
- **Access checked.** All twelve public tables have RLS, none grants anonymous write privileges, and no anonymous/public enquiry policy was observed. The sole submit_public_enquiry overload is executable by service_role only among the three client roles. record_own_login, admin_dashboard_stats and admin_update_enquiry_status allow authenticated and service_role, deny anon and are postgres-owned SECURITY DEFINER functions. Their internal role checks and RLS still matter. public_contact_settings is public. No OTP schema or challenge RPCs were found. Aggregate counts were two enquiries and five pending jobs. Do not touch these rows.
- **Session prerequisites checked.** The table, corresponding type, primary index name, expiry index and version are free. The three standard roles exist. postgres has CREATE on public and service_role has schema USAGE and BYPASSRLS. The read-only inspector is not the migration runner. Confirm that the approved executor has the required DDL/grant rights and that a rollback and recovery path exists before applying anything.
- **History discrepancy.** The ten-file replay alone differs from staging. Function bodies normalized to LF match the two replacements from `20261209000100_admin_authorization_locking.sql` exactly. SHA-256 of admin_add_enquiry_note(uuid,text) is `fb7ff5245e87487d548787adea54ca25d1e884f9ae7916b379956c9add9795d3`. For admin_set_staff(uuid,uuid,text,text,text,text) it is `6b64607199bd275074c6a2d8b30681a56db7143dffcb3c265f006a2bbb3de52a`. Both are postgres-owned SECURITY DEFINER with search_path pg_catalog, public, auth, pg_temp. Only the note RPC allows authenticated. Both allow service_role and neither allows anon. This proves the live definitions, not how they arrived. Do not replay, rename or mark that migration applied. Have the owner acknowledge this difference and review earlier deployment records before proceeding. The separate rls_auto_enable() event-trigger function belongs to the active ensure_rls hook and is outside the application comparison. Leave it in place.

### Reproducible staging comparison

Use [the read-only schema query](../deploy/vercel/preview-schema-fingerprint.sql) before and after the approved change. The first digest column below was independently matched against the live read-only output. The last column is a local prediction only. These checks cover selected definitions and grants, excluding business data, sequence counters, Auth internals, extension and event-trigger routines, and service configuration. Review unexpected differences individually. Type rendering or search paths can affect the digest.

```powershell
npx.cmd --offline --yes supabase@3.1.0 db query --remote=fszrsispjxunckknphaw --read-only --file deploy/vercel/preview-schema-fingerprint.sql
```

| Group | Before count | Staging and local SHA-256 | Expected after adding sessions |
| --- | ---: | --- | --- |
| columns | 108 | `f7aaf5f313749885bccb9eeedc9c0980be74ae06277793900f28072253fec364` | 111 / `334e2e38b017918ac7220c816c57efcd65932bd70eb4928d9d085bd558cd3b49` |
| constraints | 54 | `933891cbdd15ebdcdfb256ff02c1dfe5a311ca00224ff3d75959d200e7f0a0bf` | 57 / `cf1d4155faa8e3939063bd416cecf961de9fe3541efea77dc75f3abce6f3b56b` |
| enums | 16 | `11a59e603d42fb917f50157c8ddf06c22bb4854e8222c48e185b65ccc3a51a9a` | Unchanged |
| functions | 30 | `9be018ee3d372718b8abb99891f10aea6fb5bc254da98ce7f9d22afd592246ff` | Unchanged |
| indexes | 30 | `6d64d567554a53688f56b83104973b56b45e68a4f8e0ccfb7d245a0cd5fb0865` | 32 / `1acab6e0e6d21d332c6a2c90fdb9fc79935bcc02b1ffc881c5815badbf23e018` |
| policies | 13 | `0e58b5731d84b1d9b7ac8f6883dc2e7fbe9394d7c77c85f9b82665525e8ab7c1` | Unchanged |
| relations | 14 | `8d3743c71586fe3259afc75d23f4240a5687b65a22d5ece1686c7d95670eb4de` | 15 / `a2ed7fba50373d6cfaa934c9a5d220892e9ff016509d38e3dbeb6b92b1c421de` |
| sequences | 1 | `6ae936640bda937ce6ae726f644c73932fb7a6e92899f1ae8b9082ea308179d3` | Unchanged |
| table_grants | 36 | `f9092a3804c4ec7c41ef2f3f1c023204bda5e1b69e8a6e53b294e4d97532d740` | 39 / `e46c82747dd2c5aa6dd3ce38344ed42755e9168296d7e812c00adea224709930` |
| triggers | 10 | `f8a1726692edb594ca469560d0170c9903c984e9cfb90d05d17fbd82457722ae` | Unchanged |
| views | 1 | `2b6df12752d448b0054d59a6a9599a7757d81b2276cbc257ad7706223b23746d` | Unchanged |

**Disposable rehearsal.** Replayed the ten versions and the two observed locking definitions on a fresh loopback-only PostgreSQL 17.12 cluster using the project's Auth and Storage fixtures. All eleven metadata groups matched. The proposed session SQL added one table, three columns, three constraints and two indexes. Six session checks passed. Existing submission, duplicate, rate-limit, admin read and status persistence checks passed with synthetic data. pgTAP 001, 003, 004 and 005 passed 21 + 12 + 9 + 15 = **57** assertions. Suite 002 stopped at line 21 on missing issue_enquiry_challenge. Its 19 planned assertions are for the OTP draft, so it is excluded from the direct-save result. Do not deploy OTP to make that suite pass. The first temporary harness attempt omitted the baseline before the locking functions and failed safely. The corrected replay applied the baseline first, stopped the temporary server and removed the test directory. No hosted functions or tables were changed.

## Local changes

- `vercel.mjs` opts into the existing core static build and the Vercel Node function via `VISIONTECH_CORE_API=enabled`. An enabled build rejects the wrong database, host or branch, missing keys, identical keys, a short rate secret, active delivery or a conflicting upstream proxy. The default static and legacy Preview paths remain available.
- `api/core.js`, `services/api/vercel-target.mjs` and `services/core-host.mjs` route only approved method/path combinations. They enforce HTTPS, exact origin, matching forwarded host and protocol, the Vercel client IP header, same-origin mutations and no-store responses. The existing Netlify adapter remains pinned to staging.
- `services/api/vercel-session-store.mjs` adapts encrypted hosted sessions to a server-only table. `services/api/auth-routes.mjs` attempts to revoke a newly issued Auth grant if sign-in fails after authentication. On each protected request, the API rechecks the session, Auth identity and active ADMIN or SUPER_ADMIN profile. Data access uses the user's bearer token and RLS. The opaque cookie is Secure, HttpOnly, SameSite=Strict and scoped to /api. A session expires in at most 30 minutes, earlier if the Auth token expires sooner. Reads cannot extend it. Logout deletes its hash. Expired rows are pruned at subsequent sign-ins.
- Enquiries reuse the existing direct service-only RPC after server validation, consent, honeypot, idempotency and rate checks. A valid database receipt is required for success. No OTP or outbound mail is required. Inserts can create pending jobs through existing database triggers. No worker is started. Login rate limits in Node are per instance. Review Supabase Auth limits and Vercel rate controls across instances, including the internal /api/core path, before public release.
- `.gitignore` and `.vercelignore` exclude the additional CLI state directory. No root migrations, customer records, product assets or local credentials changed.

## Database change requiring separate approval

Only [20261216122416_vercel_admin_sessions.sql](../deploy/vercel/supabase/migrations/20261216122416_vercel_admin_sessions.sql) is proposed. SHA-256 of the reviewed LF bytes is `b7ee43292ab07e5cdcb9e789ad5f4851a015bb997c8784b73bbeb394fcc69255`. Recheck the exact file immediately before application. This migration adds an empty RLS table and expiry index. Only service_role receives SELECT, INSERT and DELETE. No browser role receives grants. There is no refresh token, plaintext session identifier or decryption key in the table. It requires a working public schema, PostgREST and the standard Supabase roles with service_role bypassing RLS. Check that the name is free and record the change using an approved migration runner.

The local rehearsal used these ten files in order. Hashes below describe the local bytes only, including checkout line endings. They are reference evidence, **not instructions to deploy all ten**.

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
```

Do not run a blanket db push. The root directory also contains two unapproved drafts. In particular `20261210000100_enquiry_email_verification.sql` removes the permission needed by the direct-save flow. The separate Vercel migration directory does not represent the complete migration ledger either. After consent use a version-aware single-migration operation, check the returned version and grants independently, and retain the additional migration in future ledger comparisons. Never repair history to silence a mismatch.

Rollback first disables traffic to the new function by reverting to the prior deployment and configuration. The previous release still returns 503 on private paths. Do not leave customers believing the form works. Retain the isolated table with its restrictive ACLs, let existing sessions expire, and obtain separate approval before any destructive cleanup. Reverting code must never delete business data or replay the notification queue.

## Protected Preview sequence

1. **Hold for approval.** Confirm the documented locking discrepancy, recovery arrangements and intended target. Check the ten ledger names again immediately before work. Never reconcile history automatically. Keep all new keys out of the old branch and all untrusted branches.
2. **Review the code before exposing keys.** GitHub and Vercel both show the trusted branch at `ecf9392351ff901bb1991563ec52cd79a93a8783`, eleven commits behind main with no unique commits. Local repair work is uncommitted on feature/visiontech-static-catalogue. After Git and Preview approval, prepare a reviewed descendant of current main with this repair and update the trusted branch by normal fast-forward only. Avoid merging to main. No force push. A Git update may launch a Preview automatically. Do the first build without credentials if needed. Never grant Preview secrets to arbitrary PRs.
3. **Database gate.** Recheck all eleven hashes, role grants, applicable backups and name availability. If approved for preflight, assemble a fresh isolated CLI work directory with a minimal config, the ten matching baseline files and only the approved session addition. No seeds, vault settings, roles, .env, linked state or other drafts. Check the exact file hashes. Supabase CLI 3.1.0 help supports this future command. It was not run during this assessment.

```powershell
npx.cmd --offline --yes supabase@3.1.0 --workdir "$ReviewDirectory" db push --remote=fszrsispjxunckknphaw --skip-vault --dry-run
```

   Require exactly `20261216122416_vercel_admin_sessions.sql` to be proposed. Stop for any discrepancy. Obtain separate write approval before applying only that version through a migration-aware runner. Verify the original ten ledger entries plus the new version, the post-change fingerprint, table RLS, grants and session expiry default. The read-only inventory alone does not exercise the PostgREST cache.
4. **Protect the Preview.** Vercel project [vision-tech](https://vercel.com/manavdetroja8980-6976/vision-tech) uses Node 26.x. Vercel Authentication was enabled with all_except_custom_domains. Signed-out GETs to contact.html, admin/index.html, api/auth/session and api/enquiries on the [verified branch alias](https://vision-tech-git-feature-visiontech-7021bf-manavdetroja8980-6976.vercel.app/contact.html) each returned HTTP 302 to Vercel authentication. This proves the outer gate only. A local routing rehearsal using this exact alias and synthetic environment values matched all six tested paths and refused six misconfigurations. Check the protection again after the new build. Do not use a public custom alias, bypass token or public share link.
5. **Configure after approval.** The connector returned zero direct project Preview variables, including zero restricted to the trusted branch. The connector did not confirm automatic system variable exposure or any separately inherited values. Review those in the dashboard. In [Environment Variables](https://vercel.com/manavdetroja8980-6976/vision-tech/settings/environment-variables), select Preview only, restrict each value to `feature/visiontech-staging-infrastructure`, and leave Production and Development unselected. Enter credentials directly in Vercel. Add the enable switch last. No external API domain, DNS change, OTP, Resend, SMTP or queue worker is needed.

| Name | Preview setting |
| --- | --- |
| APP_ORIGIN | https://vision-tech-git-feature-visiontech-7021bf-manavdetroja8980-6976.vercel.app without a trailing slash |
| SUPABASE_URL | https://fszrsispjxunckknphaw.supabase.co |
| SUPABASE_PUBLISHABLE_KEY | Staging publishable key from the matching project's API Keys page |
| SUPABASE_SECRET_KEY | Matching server secret, stored as a Vercel Secret |
| RATE_LIMIT_HASH_SECRET | Unique Preview-only value from a password manager, at least 32 random characters, stored as a Secret |
| EMAIL_PROVIDER | disabled |
| NOTIFICATION_WORKER_ENABLED | false |
| VISIONTECH_CORE_API | enabled |

   Require system values VERCEL_ENV=preview, VERCEL_GIT_COMMIT_REF equal to the trusted branch, and VERCEL_BRANCH_URL equal to the verified host without a scheme. Recheck the alias after deployment. Leave VISIONTECH_STAGING_API_ORIGIN unset. Build from repository root with `vercel.mjs`, Node 26, `node services/package-static-site.mjs dist --core` and output `dist`. Rebuild the approved branch commit after settings are saved. Check the commit, target and authentication gate again.
6. **Hosted acceptance requires separate consent for writes.** After passing Vercel Authentication, check unsigned session and admin data return 401, wrong-origin writes return 403, invalid input fails, and a second browser cannot read admin data. Have Manav sign in privately, refresh the dashboard and verify logout invalidates the cookie. Sign-in itself writes session and audit data. Submit only an approved synthetic enquiry with a unique identifier. Confirm one persisted record and receipt across retries, admin detail, status persistence and RLS isolation. Check for new trigger-generated jobs while leaving the original five untouched. Keep workers disabled, agree on cleanup first and do not send messages. Record hosted evidence and stop for a separate Production decision.

Vercel documents [Preview environment variables](https://vercel.com/docs/environment-variables), [authentication protection](https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication), [programmatic configuration](https://vercel.com/docs/project-configuration/vercel-ts), [server handlers](https://vercel.com/docs/functions/functions-api-reference), [request headers](https://vercel.com/docs/headers/request-headers) and [system environment variables](https://vercel.com/docs/environment-variables/system-environment-variables).


## Earlier local repair evidence and limitations

| Check | Result |
| --- | --- |
| Production before repair | Failure reproduced. All three requests returned 503. The deployed main commit still predates the patch. |
| Native routing | Vercel schema checks and route normalization passed for five configurations, including native Preview and Production with synthetic settings. The standalone @vercel/config helper looked only for TypeScript files. It did not validate vercel.mjs. The equivalent module export was checked directly. |
| Local Vercel Node adapter | @vercel/node 41.0.0 built the Node 26 core function with 34 bundled files in an isolated fixture. The first smoke test reproduced a TLS forwarding mismatch. With the correction and Vercel headers the local adapter returned 401 on anonymous session, enquiry list and status PATCH, and 400 on incomplete login and enquiry POST. No external login was attempted with an owner password. |
| Node tests | 146 passed, 0 failed, 0 skipped via node --test services/tests/*.test.mjs with local Chrome, Playwright and image dependencies. Includes services/tests/core-host.test.mjs and services/tests/vercel-core.test.mjs. |
| Browser | Packaged mobile contact, optional email, password login, dashboard refresh, mobile list/detail, status update, reload and logout passed in local Chrome. Auth and the Supabase REST API were simulated. Cross-origin, invalid login, non-manager, replay, disabled profile, missing config, database failure and session-store failure tests were separate automated checks. |
| Disposable PostgreSQL 17.12 | services/tests/rehearse-local-migrations.py passed the inventory and aggregate-count query on the isolated clone, 6 session-table checks and direct submission, deduplication, rate, admin read, status persistence and audit checks. The 5 pgTAP suites passed 21 + 19 + 12 + 9 + 15 = 76 assertions on the separate draft-test database. 15 historical OTP assertions also passed there. The temporary cluster stopped and was removed. No OTP is part of this release. |
| Static package | 113 files, 19 products, 39 approved photos, core flag enabled. Checked for fixture credentials, credential markers and private configuration files. |
| Staging | Read-only schema check passed for existing tables and RPCs. Session migration pending. No new hosted login, submission or session test. |
| Production | Manav confirmed missing application schema and ledger. No admin count, receipt or sign-in was tested. A successful local exercise cannot establish availability of either hosted environment. |

The tests did not deploy, commit, push, modify DNS or configure Vercel. No new dependencies were added to the application. No real mail was sent. The original product images and existing notification jobs remain intact.
