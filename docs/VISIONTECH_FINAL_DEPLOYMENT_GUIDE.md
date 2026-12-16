# Deployment guide for Manav

16 December 2026 · Staging candidate only. No remote change has been made.

## Decision and gates

Use one dedicated, owner-controlled Netlify Free site for the staging rehearsal, with a stable HTTPS origin and no production credentials. Do not attach the public GitHub repository to an automatic build with privileged credentials. Start with trusted, reviewed local sources and a manual deployment only after approval. Never enable untrusted previews on a site sharing sessions or secrets. A random subdomain and noindex are not access controls. Require a verified private access gate for staging, or stay local if that gate is unavailable without spending. Do not accept real customer submissions on staging.

1. Confirm the Netlify account and commercial Free eligibility. Free includes one concurrent build. [Credit-based plans](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) meter production publishes, bandwidth, requests and compute. [Code-based rate limits](https://docs.netlify.com/manage/security/secure-access-to-sites/rate-limiting/) must appear in the deploy summary. Confirm strong Blobs availability, access protection, runtime version and usage limits. Do not enable paid add-ons.
2. Restore read-only staging diagnostics. In the Supabase dashboard verify the exact project name VisionTech-Staging and reference fszrsispjxunckknphaw. The project metadata was healthy but the database connector returned 28P01. REST schema discovery returned 401 with the configured publishable credential and later 526 on the server path after a timeout. Check project health, endpoint TLS, Data API exposure, key association and connector authorization privately. Do not bypass certificate validation, enter credentials in chat or infer a specific missing key from those errors.
3. Run the following read-only checks in **that project's** SQL Editor. Compare the ledger to the ten baseline files from 202611120001_secure_admin.sql through 20261123000100_product_media_security.sql. Check that the service role alone among API roles can execute the direct submission function. Verify active managers without extracting identifiers. Inspect existing queue counts, trigger definitions, role exposure and database backup readiness before authorizing any synthetic writes.

~~~sql
select version from supabase_migrations.schema_migrations order by version;
select c.relname,c.relrowsecurity from pg_catalog.pg_class c
where c.relnamespace='public'::regnamespace
and c.relname in ('enquiries','profiles','enquiry_notes','admin_activity',
                  'admin_notifications','email_outbox','notification_delivery');
select tablename,policyname,roles,cmd,qual,with_check from pg_catalog.pg_policies
where schemaname='public' and tablename in ('profiles','enquiries','enquiry_notes');
select p.oid::regprocedure, pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
       has_function_privilege('anon',p.oid,'execute') as anon_ok,
       has_function_privilege('authenticated',p.oid,'execute') as user_ok,
       has_function_privilege('service_role',p.oid,'execute') as service_ok
from pg_catalog.pg_proc p where p.pronamespace='public'::regnamespace
and p.proname in ('submit_public_enquiry','verify_enquiry_challenge',
 'record_own_login','admin_dashboard_stats','admin_update_enquiry_status');
select count(*) as active_managers from public.profiles
where account_state='ACTIVE' and role in ('ADMIN','SUPER_ADMIN');
select count(*) as enquiries, count(assigned_to) as assigned from public.enquiries;
select state,count(*) from public.notification_delivery group by state;
select tgname,pg_get_triggerdef(oid) from pg_catalog.pg_trigger
where tgrelid='public.enquiries'::regclass and not tgisinternal;
~~~

Stop on drift. The 20261210000100_enquiry_email_verification.sql draft revokes direct service execution. Do **not** push the migration directory. The separate 20261209000100_admin_authorization_locking.sql draft is also outside this release. If the direct RPC is absent or revoked, prepare a separate reviewed correction. No migration or rollback SQL is needed for the tested ten-version baseline. Do not give anon or authenticated permission to invoke submission.

4. Confirm public signups are disabled, password login is enabled, the existing administrator is active, and no worker or webhook will send mail. Review any legacy STAFF assignments and separate client access. Do not change existing roles or jobs. Use only synthetic data after separate approval for hosted tests. Confirm who will clean up any newly created synthetic records without affecting historical jobs.

## Build and packaging

From C:\Vision Tech, using a trusted clean build copy with a fresh output directory and Node 22.2+ (local tests used 26.14.0), install the locked dependency using npm ci --ignore-scripts in that clean copy. Include all 39 approved derivatives, the manifest, JS data and required source. Never upload a working directory, .env, virtual environment, reports, local backup or raw image archive.

~~~powershell
node scripts/prepare-catalogue-photos.mjs
node --test services/tests/*.test.mjs
npm run build
~~~

The photo preparation step is local and needs the original archive. Omit it on a host using the already prepared derivatives. Set VT_PLAYWRIGHT_MODULE and VT_BROWSER_EXECUTABLE to local test tools for browser coverage. The packager intentionally refuses an existing output folder. For another local build without touching dist, run the following in PowerShell.

~~~powershell
$out = Join-Path $env:TEMP ("vt-core-" + [guid]::NewGuid())
node services/package-static-site.mjs $out --core
~~~

Review the selected release before uploading. Publish only the static output plus the separately bundled Node function. A drag-and-drop of only dist omits the API. netlify.toml sets build command npm run build, publish directory dist, Node 22, function directory netlify/functions and esbuild exclusions. Disable Pretty URLs and preserve .html paths. Keep the declared path /api/* and same origin. Confirm API responses are never cached. No Render, separate API domain, DNS or Storage bucket is required.

## Server configuration after approval

Use the site-specific [Netlify environment settings](https://docs.netlify.com/build/environment-variables/overview/) for the approved staging context only. Prefer Functions-only scope. If the account cannot isolate scopes, use only a dedicated manual deployment with trusted builds and no repository or pull-request execution. Never pass privileged credentials through static build flags, HTML, public JS or Git.

| Name | Required configuration |
| --- | --- |
| APP_ORIGIN | Exact approved staging HTTPS origin, without a trailing slash or path. Alias and preview URLs that differ will fail closed. |
| SUPABASE_URL | https://fszrsispjxunckknphaw.supabase.co only |
| SUPABASE_PUBLISHABLE_KEY | Matching staging publishable key, server configuration for password Auth and user-scoped calls |
| SUPABASE_SECRET_KEY | Matching staging server key for the submission RPC only. Protect it as privileged. |
| RATE_LIMIT_HASH_SECRET | Independent cryptographically random staging value, at least 32 characters, stable across instances |
| EMAIL_PROVIDER | disabled |
| NOTIFICATION_WORKER_ENABLED | false |
| TRUST_PROXY | false. The wrapper uses context.ip and discards untrusted forwarded IPs. |

Leave sender keys, SMTP credentials, recipient lists, invite flags, old key aliases, catalogue keys and Vercel routing overrides unset. Netlify supplies its own site-scoped Blobs context. Never give a browser an API token for that store. Confirm site access before configuring secrets. The function uses no .env loader. No public Supabase client configuration is needed.

## Approval order and acceptance

- First approve the exact isolated site, access gate, origin and server configuration. Then separately authorize the protected staging build and deployment. Verify the dedicated site ID before any publish command. No automated push, merge or DNS change is part of the build.
- Inspect the deployment summary for visiontech, /api/* and the IP limit. Confirm the package is free of .env, Python, original product files and credentials. Test the configured origin and reject alternative hosts. Confirm a private visitor cannot read the staging site outside the approved gate.
- Inside the gate test all 19 models and 39 images plus CP-E31Q fallback at phone, tablet and desktop widths. With all catalogue and Storage backend URLs blocked, browse cards, filters, galleries, deep links and contact prefills. Check content type and status for every published PNG.
- A signed-out GET /api/auth/session and /api/admin/enquiries must return 401. Unknown routes must return 404. A cross-origin mutation must fail. Use Manav's approved account privately. Verify wrong password rejection, valid password login without email, real role, dashboard totals, secure cookie, refresh, fresh function instance, session expiry, logout and replay rejection. Confirm an anonymous browser cannot retrieve any detail.
- Only after write approval, record baseline counts and submit a unique labelled synthetic enquiry without email. Verify its receipt, one committed row, dashboard visibility, detail text, status update and activity. Retry with the same key and payload. Confirm the same reference and no second record. Verify no job was dispatched. A save can create new queued rows. Never retry or purge earlier jobs. Reconcile only the fixture IDs under the agreed cleanup plan.
- On failure, suspend the candidate using the owner's approved host controls or restore the previous reviewed deployment. Revoke test sessions, retain business data and audit traces, and reconcile the synthetic rows separately. No database reset or destructive cleanup is part of rollback.
- Production requires separate approval, commercial/account review, an independently reviewed production target guard and credentials, recovery readiness and final live tests. This staging-only handler intentionally refuses any other Supabase URL. Do not repoint the public domain to staging.
