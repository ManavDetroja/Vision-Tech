# VisionTech three-function architecture

16 December 2026 · Local release candidate · Owner Manav

**Decision** — Serve the packaged HTML, CSS, JavaScript, product JSON and approved PNGs on one HTTPS origin. Route that origin’s /api/* requests to one Netlify Node function. Use the existing VisionTech-Staging Auth and PostgREST services only for the API. Use a dedicated staging site with no untrusted builds. No production connection is implemented in this host.

## 1. Catalogue

The published JSON responded with no photo references. Its previous empty approval list filtered every candidate during packaging. Direct access to the original archive was deliberately excluded. Neither a public Storage bucket nor a Supabase browser key fixes an empty static release.

- Edit js/data/products.json locally. Preserve stable model, id, category and specifications. Review changes and recompute the affected recordSha256 with SHA-256 over JSON.stringify(record). Rebuild into a fresh output directory. No automatic update from the private product editor is intended.
- config/catalogue-release.json contains the owner's explicit permission decision for the existing 39 exact model and display-hash pairs. The additional approval path pins the ordered model/gallery digest to ba75898c3102b9fca048c084e0b3bf181605be6297063a0f6fd0b98edc6f98a7. The record checks, exact filename, manifest mapping, PNG integrity and model associations still apply. No uploader or second reviewer was invented. The owner remains custodian of the underlying permission evidence. No database approval was issued.
- scripts/prepare-catalogue-photos.mjs validates the source bytes and creates only missing metadata-stripped, digest-named display files in assets/catalogue-approved/. The 58 archive assets stay in assets/images/products/. Keep the archive excluded from hosting. Existing .vercelignore already allows the derivative directory. Never serve the repository root.
- services/package-static-site.mjs with --core publishes catalogue/products.json, catalogue/images/<sha256>.png and a matching integrity pin in js/data/catalogue-mode.js. The frontend selects the static reader. Failure displays a retry for invalid JSON or an individual image fallback for a broken photo. It never silently substitutes a different catalogue. CP-E31Q has an empty gallery. Its neighbour CP-E21Q retains its own photograph.
- Withdraw permission by removing the corresponding approval entries and building fresh. Never mutate an old hashed image. Review any gallery changes separately. A changed set cannot inherit this one-time blanket decision. Retire old deployments and purge affected caches when withdrawing content. The new host sets a one-day image cache lifetime.
- Legacy dynamic product code remains available to the separate development tools. The core function has no product endpoint. No image bytes pass through the API or Supabase Storage.

## 2. Administrator

The live HTML is available but the Vercel routing fallback returns 503 STAGING_API_UNAVAILABLE. A frontend-only change cannot fix this. The original API signs in with work email and password already. Its single-process Map cannot provide serverless persistence.

1. The Netlify entry delegates to services/core-host.mjs. It accepts only the configured HTTPS origin, exact staging database URL and explicit methods and routes. No caller-supplied forwarded IP is trusted. The platform IP feeds the existing keyed abuse counter.
2. POST /api/auth/login calls Supabase password sign-in and checks the provider user, active profile, ADMIN or SUPER_ADMIN role and login audit. No signup, invitation, recovery or OTP operation is routed by the core function. Login never needs mail. The full local administration tools remain separate.
3. The host injects a strongly consistent site-wide Netlify Blobs store. A fresh 32-byte random opaque cookie is HttpOnly, Secure, SameSite=Strict, host-only and scoped to /api. Its maximum age is 1,800 seconds. The session ends earlier at the Supabase access expiry minus 30 seconds. There is no refresh token in the store, automatic extension or dependency on a warm instance.
4. Separate SHA-256 domains derive the lookup key and AES-256-GCM key from the origin and opaque random cookie. A random IV and authentication tag protect the stored session. The cookie alone contains no user details or provider tokens. A stolen valid cookie remains a bearer capability. Never log it. Ciphertext alone does not supply the decryption key.
5. GET /api/auth/session and private routes recheck provider identity, session existence and the active profile using the user JWT. Access tokens never go to the browser. Data access uses existing user permissions and database RLS. Logout removes the shared entry before attempting provider revocation. A failed storage operation fails closed. Deleted entries cannot be recreated by reads. Expired records are deleted on access. Abandoned ciphertext may remain after cookie expiry. Review retention before long-term use. No automatic bulk purge was added.
6. The core build keeps overview, enquiry list/detail, status updates, activity and existing notification inbox controls. It omits unrelated editor and account pages. The server rejects out-of-scope routes independently of the UI. No worker, mail retry, deletion, signup, staff assignment or product writes are available on this host.

## 3. Customer enquiries

POST /api/enquiries accepts name, phone, optional email, enquiry type, optional product, service detail when relevant, message and consent. The browser validates, disables submission in flight, uses a random UUID per payload and retains it on an ambiguous retry. Entries remain on failure. A fresh page or changed payload gets a new key. This prevents accidental repeats within a submission, not all intentional repeats.

Server checks cover origin, JSON type/size, UUID, field types and lengths, consent, phone, optional email, plain text, honeypot and request limits. The deployed function declares 90 API requests per IP per minute. Instance-local limits supplement the shared database limit of five new saves per hashed IP per 15-minute window. Confirm platform enforcement after deployment. The service-only submit_public_enquiry(jsonb,uuid,text) RPC owns atomic persistence, idempotency and activity/outbox triggers. Only a valid accepted receipt with reference and timestamp yields 201, or 200 on replay. No email proof or provider is consulted. The public API exposes no customer read, edit or delete operation.

Authenticated overview and GET /api/admin/enquiries and /api/admin/enquiries/{id} use the signed-in user. PATCH /api/admin/enquiries/{id}/status uses admin_update_enquiry_status, validates the five existing statuses and retains activity logging. The staging baseline gives active STAFF access to already assigned enquiries through separate existing RLS paths. The core host rejects STAFF login, creates unassigned enquiries and exposes no assignment route. It does not revoke historical database privileges. If an absolute ban on staff reading historical assignments by any other client is required, explicitly review database policies and RPCs before launch.

The database still creates notification/outbox records on legitimate saves. A successful save does not mean email delivery. Keep every external worker paused and review queued records separately before any future mail enablement.

## Hosting and budget

| Option | Commercial conditions | Static site, domain and API | Operational constraints |
| --- | --- | --- | --- |
| Netlify Free, recommended for evaluation | [Explicit commercial permission](https://www.netlify.com/platform/) within the plan | Custom domain and HTTPS, Functions with server-side configuration, [strong Blobs reads](https://docs.netlify.com/build/data-and-storage/netlify-blobs/), HTTPS Supabase access | [300 credits/month](https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans/), 15 per production publish, 20/GB bandwidth, 2 per 10,000 web requests, 10 per GB-hour function compute. No automatic paid overage on Free. Exhaustion can pause service. |
| Existing Vercel deployment | [Hobby excludes business use](https://vercel.com/docs/limits/fair-use-guidelines) | Static and Node hosting, custom domain, scoped environment configuration and HTTPS supported. The current private routes return 503. | Commercial use requires a suitable paid plan. A persistent session adapter would still be needed. No purchase or switch made. |
| GitHub Pages | [Restrictions on running an online business](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) | Static hosting and custom domains. No same-origin Node function or runtime secrets. | Cannot supply this full architecture independently. |

The target is ₹0 in additional monthly charges, conditional on free-plan eligibility and usage. For example one production publish, 5 GB delivered, 100,000 requests and 2 GB-hours total 155 credits at those rates. This is a scenario, not measured traffic. Domain registration, paid access controls and existing subscriptions are separate. Use the provider subdomain for testing. [Supabase Free](https://supabase.com/pricing) lists 500 MB database and 5 GB egress. Current remaining project allowances and storage charges were not verified. The static photos cost no Supabase bandwidth. Keep build and runtime configuration isolated and review provider terms and quotas on the selected account before use.

See the [deployment guide](VISIONTECH_FINAL_DEPLOYMENT_GUIDE.md) and [local evidence](../reports/VISIONTECH_THREE_FUNCTION_COMPLETION_REPORT.md).
