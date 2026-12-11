# VisionTech Vercel Staging Configuration

Revised 11 December 2026

Scope covers local preparation, read-only staging metadata, anonymous protection checks and public staging reads. All provider settings and deployments remain as found.

## Current status

Vercel supports the root **vercel.mjs** filename. The configuration now exposes the documented named **config** export. Local HEAD and the existing hosted Preview both point to commit 51418a5, which contains neither the module nor the new api directory. This explains why a Git build of that commit cannot include the candidate. The earlier inference that Vercel requires a JSON replacement was incorrect. [Programmatic configuration requirements](https://vercel.com/docs/project-configuration/vercel-ts)

The browser uses **one HTTPS origin** for HTML, login, the session cookie, admin routes and public reads. Public catalogue, services and contact settings have Vercel Function entry points. Vercel forwards auth, admin, enquiries, health and published-image bytes to one staging Node process. The existing Docker image includes Pillow. Sessions, recovery state and throttles live in memory, so independently scaled function instances cannot reliably share them. A restart requires a fresh login. The upstream needs a reachable HTTPS address. A custom API domain or browser CORS bridge is unnecessary.

The vision-tech project in team manavdetroja8980-6976 has a Ready branch Preview, deployment ID `dpl_HEZLyXUWXyJ1b7Tqe9yupAY291y7`. Vercel's deployment alias list and an independent alias lookup agree on [the protected branch alias](https://vision-tech-git-visiontech-website-8a87ab-manavdetroja8980-6976.vercel.app). Protection scope is `all_except_custom_domains`. Anonymous HEAD requests to 19 representative paths all returned HTTP 302 to Vercel SSO with no-store. The project domain list alone omitted this generated branch alias. Reconfirm its deployment ID and revision after the next approved Preview.

The branch-filtered variable lookup with decryption disabled returned zero entries. Check inherited scopes separately in the dashboard before approving a build. No variable values were inspected. The browser requests published content, contact settings and enquiry endpoints with `credentials: 'same-origin'` so the protection cookie reaches the edge. Cross-origin requests to the local companion or Pages catalogue API exclude credentials.

### Existing public catalogue host is not a verified API origin

The Pages client currently proposes https://vision-tech-chi.vercel.app as the public catalogue origin. The repository incident report says GitHub metadata identified that hostname as the site's Vercel website, but a prior observation found its /api/public/products route returned 404. The report explicitly says no operating production API origin was identified. Treat that hostname as an unverified proposed route target, not as evidence of a working production API or as the staging API origin. This continuation did not contact it.

The public Vercel product-image handler calls **servePhoto**, which uses **SUPABASE_SECRET_KEY** to read the private bucket after checking publication. Do not put that key in Vercel just to make this handler work. Route the preview image path to the separately hosted private API, which already owns the secret, after its exact HTTPS origin is known. Until that route is active, image delivery should fail closed.

Vercel documentation:

- [Project configuration](https://vercel.com/docs/project-configuration)
- [Static configuration with vercel.json](https://vercel.com/docs/project-configuration/vercel-json)
- [Build configuration](https://vercel.com/docs/builds/configure-a-build)

## Proposed Vercel project settings

Apply these only to the approved Preview after the upstream is confirmed.

| Setting | Proposed value |
| --- | --- |
| Repository | Existing Vision-Tech repository |
| Root directory | Repository root |
| Framework preset | Other |
| Build command | node services/package-static-site.mjs dist |
| Output directory | dist |
| Install command | No root install command; the static packager uses Node built-ins |
| Preview branch | visiontech-website-updates |
| Production branch | Do not change; first verify the current branch setting in the Vercel project |
| Preview protection | Keep the verified Vercel Authentication challenge and retest it on the candidate |
| Production deployment settings | Do not change in this task; current Vercel account settings were not inspected |

The packager intentionally copies an allowlist of HTML, CSS, browser JavaScript, icons, and public site imagery into **dist**. The repository root must not be used as the deployment output directory.

### Required supported configuration file

Use the repository-root vercel.mjs as the sole file-based configuration. The Vercel build consumes the Preview-scoped origin and project settings below.

The routes to proxy to the private API are:

- /api/auth/:path*
- /api/admin/:path*
- /api/enquiries
- /api/enquiries/code
- /api/health
- /api/public/product-images/:id (Preview only)

Each proxy rule must match the exact preview host and point to the exact dedicated staging API origin. A nonmatching host must not be sent to staging. The public catalogue, services, and contact-settings handlers remain Vercel functions and use the restricted publishable key. The private image route must go through the API host.

Use **Cache-Control: private, no-store** on API paths. Keep the generated configuration under review and run Vercel's own build/route validation against a protected Preview before treating it as active.

## Required URLs and non-secret identifiers

1. Use `https://vision-tech-git-visiontech-website-8a87ab-manavdetroja8980-6976.vercel.app` for both `VISIONTECH_STAGING_SITE_ORIGIN` and `APP_ORIGIN`, without a trailing slash. Confirm the new Preview retains this alias before signing in.
2. Supply the exact HTTPS origin of the single staging API process for `VISIONTECH_STAGING_API_ORIGIN`. It must differ from the browser origin to avoid a rewrite loop. Browser API calls stay relative. Leave the frontend API base empty.
3. Use `https://fszrsispjxunckknphaw.supabase.co` and the corresponding staging keys. The project identity and ten applied versions were verified read-only. Both December migrations await approval.
4. Before enabling invitation or recovery emails, check the Auth redirect allowlist against the exact alias and the callback paths in the API. Keep mail paused during Preview commissioning.
5. Use Preview-only deployment access. Verify the selected target and Git branch before authorization. The Render blueprint specifies a Starter instance and automatic deploys off. Provisioning requires a separate owner decision.

## Vercel Preview environment variables

Set Preview scope only. Enter values directly in the Vercel protected settings UI; never put secret values in source, chat, build logs, or this document.

| Variable | Purpose | Sensitivity and placement |
| --- | --- | --- |
| VISIONTECH_STAGING_PROJECT_REF | Pins local route-builder checks to fszrsispjxunckknphaw | Non-secret identifier; current local module reads it |
| VISIONTECH_STAGING_SITE_ORIGIN | Exact HTTPS Preview origin | Public origin; current local module reads it |
| VISIONTECH_STAGING_API_ORIGIN | Exact HTTPS staging API origin | Public origin; current local module reads it |
| STAGING_INGRESS_SECRET | Edge-to-API authentication | Sensitive, scoped to the trusted Preview branch and the staging API only |
| SUPABASE_URL | VisionTech-Staging URL for Vercel's public read-only handlers | Non-secret endpoint; Preview scope only |
| SUPABASE_PUBLISHABLE_KEY | Staging publishable key for public read-only handlers | Publishable credential; serverless Preview environment only |

The existing code also accepts **SUPABASE_ANON_KEY** as a legacy publishable-key fallback. Prefer **SUPABASE_PUBLISHABLE_KEY**. Vercel supplies **VERCEL_ENV** automatically; do not hand-set it.

Do not add **SUPABASE_SECRET_KEY**, **SUPABASE_SERVICE_ROLE_KEY**, **RESEND_API_KEY**, **RATE_LIMIT_HASH_SECRET**, or database passwords to the Vercel static build or browser JavaScript. The image proxy needs the secret on the private API host instead.

The edge rule replaces the x-visiontech-ingress request header from the deployment-scoped STAGING_INGRESS_SECRET. Generate at least 32 random bytes in a secret manager and encode as unpadded base64url (43–128 characters). Install the identical value only in the approved branch Preview and the private Node service. The compiled route contains a variable reference. Direct upstream traffic requires the header, except GET /healthz for the platform liveness probe. Treat custom request-header values as sensitive in provider logs. Keep the Preview variables off Production and untrusted PRs.

## Private staging API environment

Configure these on the separately hosted API only, in that provider's secret/configuration store:

| Variable | Required handling |
| --- | --- |
| SUPABASE_URL | Exact VisionTech-Staging endpoint |
| SUPABASE_PUBLISHABLE_KEY | Staging publishable key |
| SUPABASE_SECRET_KEY | Secret key; server-side only |
| APP_ORIGIN | Exact HTTPS Preview origin used for CSRF checks |
| STAGING_INGRESS_SECRET | Match the protected edge secret |
| STAGING_MAIL_APPROVED | false during commissioning |
| RATE_LIMIT_HASH_SECRET | At least 32 random characters; server-side secret |
| NODE_ENV | production |
| TRUST_PROXY | false unless the host's trusted proxy chain is verified |
| STAGING_PRODUCT_EDITOR_ENABLED | false until a separately approved hosted editor activation |
| NOTIFICATION_WORKER_ENABLED | false until queued jobs and recipient configuration are reviewed |
| STAFF_INVITATION_TEMPLATE_APPROVED | false until the hosted template is verified |
| STAFF_INVITATION_REDIRECT_APPROVED | false until the exact redirect is allowlisted |
| STAFF_INVITATION_DELIVERY_APPROVED | false until controlled delivery is approved |
| STAFF_INVITATION_REDIRECT_URL | Exact approved Preview callback URL; leave empty until approved |
| ADMIN_DASHBOARD_URL | Exact Preview dashboard origin for authorized email links |

Do not configure **RESEND_API_KEY**, **ENQUIRY_FROM_EMAIL**, **ENQUIRY_NOTIFICATION_EMAIL**, or **NOTIFICATION_APPROVED_RECIPIENTS** for this local-only phase. A sender, recipients, and a controlled mailbox require owner approval. Keep the notification worker disabled; do not claim email delivery.

The host should inject **PORT** where required. Keep the service at one instance until session state, rate limits, and notification-worker ownership are shared safely. A process-local session store is not a multi-instance deployment architecture.

## Build and runtime checks

Before any preview is created:

1. Inspect the approved Preview deployment revision and its effective root vercel.mjs configuration.
2. Confirm its output directory is **dist** and that the static packager excludes docs, migrations, tests, local configuration, and private files.
3. Verify the Preview host routes the protected path list only to the dedicated API origin.
4. Verify all nonmatching hosts fail closed and never route to staging.
5. Verify the image handler is proxied to the API host and that no service-role/secret key is installed in Vercel.
6. Verify Preview-only environment scope, exact staging project reference, HTTPS origins, cookie scope, and Auth redirect allowlist.
7. Test actual Vercel preview build output, headers, rewrites, login/session refresh/logout, role boundaries, public catalogue, image approval/withdrawal, OTP, and callback flows.

The existing Preview passed the anonymous protection check. A hosted build of this candidate, authenticated access through the edge, effective header replacement, cookie forwarding, and deployment-scoped environment checks remain **BLOCKED**. Use the ordinary Vercel sign-in for this project's protected Preview. Keep access links and bypass credentials out of logs and reports.
