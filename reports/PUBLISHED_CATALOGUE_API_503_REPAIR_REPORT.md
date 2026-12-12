# Published Catalogue API 503 — Repair Investigation

**Project:** VisionTech Solutions  
**Checked:** 2026-12-11  
**Scope:** Read-only code review, public HTTP checks, and isolated local tests. No hosted settings or databases were changed.

## Result

The 503 is emitted by the application’s configuration guard before the catalogue makes a Supabase request. Read-only inspection of the Vercel project found **zero configured project environment-variable entries** and zero hidden Production entries. The required project-specific Supabase variables are therefore missing from the Vercel project configuration, rather than merely having an unknown value. No values were requested or exposed.

The route is registered and executing: `GET /api/public/products` returns the application’s `CATALOGUE_CONFIGURATION` JSON response, and `/api/public/services` returns its corresponding configuration-unavailable response. This is not a CORS failure or a missing route. No evidence indicates a product query, RLS, Storage, or image-reference failure; those stages are not reached.

No application code change is warranted from the available evidence. The smallest repair is to add the intended environment-scoped variables in Vercel’s project settings, then create a new deployment so the values take effect. That hosted change and deployment remain unperformed.

## Exact guard and failing conditions

`services/api/public-catalogue.mjs` calls `publicDatabaseReady()` before either querying `products` or retrieving published-media references. The readiness expression in `services/api/config.mjs` is equivalent to:

```js
validOrigin(SUPABASE_URL)
&& Boolean(SUPABASE_PUBLISHABLE_KEY || SUPABASE_ANON_KEY)
&& environmentTargetMatches
```

The target check is:

- When `VERCEL_ENV === 'preview'`, `SUPABASE_URL` must equal exactly `https://fszrsispjxunckknphaw.supabase.co` (VisionTech-Staging).
- When `VERCEL_ENV === 'production'`, that exact staging URL is rejected.
- For other environment values, the code does not enforce a project-reference match.

Therefore the observed `CATALOGUE_CONFIGURATION` means at least one of the following is true in the serving function:

1. `SUPABASE_URL` is absent or fails `validOrigin()` (HTTPS origin only in hosted use; no path, credentials, or trailing slash after normalization).
2. Both `SUPABASE_PUBLISHABLE_KEY` and its legacy fallback `SUPABASE_ANON_KEY` are absent/empty.
3. `VERCEL_ENV` is `preview`, but `SUPABASE_URL` is not the exact staging URL.
4. `VERCEL_ENV` is `production`, but `SUPABASE_URL` is the staging URL.

The public error intentionally does not reveal which condition failed. The read-only Vercel environment listing resolves the configuration question: it returned `envs: []` and `hiddenProductionEnvCount: 0`. Vercel’s system variable `VERCEL_ENV` is separate from project-defined variables; `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (or `SUPABASE_ANON_KEY`), and the server-only `SUPABASE_SECRET_KEY` are project-defined values and were not listed. With no app variables present, the catalogue guard cannot pass.

## Public endpoint checks

Direct HTTP requests were made on 2026-12-11:

| Endpoint | Result | Evidence |
|---|---:|---|
| `https://vision-tech-chi.vercel.app/api/public/products` | **503** | `CATALOGUE_CONFIGURATION`; `Cache-Control: no-store`; Vercel response. |
| `https://vision-tech-chi.vercel.app/api/public/services` | **503** | `UNAVAILABLE`; same public readiness guard. |

The products body was `{"accepted":false,"code":"CATALOGUE_CONFIGURATION","error":"Catalogue connection is unavailable.",...}`. Request IDs were deliberately omitted from this report. The Vercel response confirms that a function handler ran; it does not expose the failed predicate.

## Data flow after configuration passes

1. The public route queries `products` with `is_visible=eq.true`, ordered by model, using the publishable key.
2. It maps only approved public product fields and calls `published_product_media` to attach media IDs that are approved and selected for that visible product. If this media lookup fails, it withholds the photos rather than failing the product list.
3. Public image references are generated as same-origin `/api/public/product-images/{media-id}` URLs by the storefront’s shared renderer.
4. The image route checks `published_product_media` with the publishable key, then uses the server-only `SUPABASE_SECRET_KEY` to read private metadata and fetch bytes from the private Storage bucket. It verifies the stored JPEG hash before responding.

`SUPABASE_SECRET_KEY` is not used by the product-list readiness guard or the product-list query. It is required by private product-image delivery. It must stay server-side and must not be added to any browser bundle. The products endpoint currently fails before any of these database or Storage calls.

## Required Vercel environment names and scopes

Use exact variable names; configure values only in Vercel’s protected project environment-variable settings. Do not put values in Git or browser-visible frontend configuration.

| Name | Production scope | Preview scope | Used by |
|---|---|---|---|
| `SUPABASE_URL` | URL for the intended production Supabase project; never the staging URL (**currently absent**) | Exactly `https://fszrsispjxunckknphaw.supabase.co` for the staging preview (**currently absent**) | Readiness guard and all Supabase REST/Storage requests |
| `SUPABASE_PUBLISHABLE_KEY` | Publishable key belonging to the production project above (**currently absent**) | Staging publishable key belonging to VisionTech-Staging (**currently absent**) | Public product query and publication-filtered metadata lookup; also used by user-scoped API calls |
| `SUPABASE_SECRET_KEY` | Production server-only secret key, if private image delivery and privileged server paths are enabled there (**currently absent**) | Staging server-only secret key for private image delivery and authorized server operations (**currently absent**) | Server-side only; not needed to pass the public product-list readiness predicate |

The code also accepts `SUPABASE_ANON_KEY` as a legacy publishable-key fallback. Prefer `SUPABASE_PUBLISHABLE_KEY` consistently. Do not copy a staging key into Production or production credentials into Preview. Vercel applies environment variables to future deployments; after an approved setting correction, a new deployment is needed before the live function sees the new values. [Vercel environment variable scopes](https://vercel.com/docs/environment-variables#environments)

The repository’s `.env.example` shows the names and placeholders only. This investigation did not read `.env` or call `vercel env pull`.

## Vercel project configuration and route registration

The earlier image report stated that `vercel.mjs` was unsupported. That statement is outdated and incorrect under current Vercel documentation: programmatic configuration supports `vercel.mjs`, and requires a `config` struct export. The repository’s `vercel.mjs` exports `config`, including the build command and output directory. The API handlers also exist at `api/public/products.js`, `api/public/services.js`, and `api/public/contact-settings.js`. Current official documentation lists `.mjs` as a supported extension and describes the `config` export: [Programmatic Vercel configuration](https://vercel.com/docs/project-configuration/vercel-ts).

Read-only Vercel project metadata confirms that `vision-tech-chi.vercel.app` is an alias of the latest **Production** deployment. That deployment came from Git branch `main`, commit `c1d9d9a44278d8bfe7994f8a130633bb3e087621`, and is READY. The latest deployment record therefore confirms the actual serving target and source commit; it does not expose the project’s separately configured Production Branch setting.

The repository’s `.vercel/project.json` is absent and the Vercel CLI is not installed, but read-only Vercel metadata supplied the production deployment SHA. The GitHub source at that exact commit was then inspected for `services/api/config.mjs`, `services/api/public-catalogue.mjs`, and `api/public/products.js`. It contains the same readiness guard, `CATALOGUE_CONFIGURATION` response, `is_visible=eq.true` query, and route wrapper as the local project. The deployed commit therefore contains the expected API implementation; this is an environment configuration failure rather than an outdated or missing route implementation.

## Image archive and image API distinction

The earlier report verified 58 tracked product image assets on GitHub Pages. The repository intentionally excludes `assets/images/products/` from Vercel static output through `.vercelignore`. Direct local-archive URLs therefore return 404 on Vercel. This does not explain `CATALOGUE_CONFIGURATION`: the current public site expects published shared-media IDs and the API image route, not local archive URLs. Keep the exclusion and do not substitute local paths or publish the archive to bypass the API failure.

## Local verification

Executed from the existing project without reading local secrets or contacting Supabase:

```text
node --test services/tests/public-catalogue.test.mjs services/tests/staging-routing.test.mjs
tests 7
pass 7
fail 0
skipped 0
```

These isolated tests use a local mock Supabase HTTP server and synthetic rows. They verify:

- visible-products query filter and field projection;
- published-media reference filtering and fail-closed image withholding;
- private image route gating and hash handling;
- Vercel Preview target mismatch rejection;
- the staging route configuration logic.

A separate isolated handler smoke check set the database URL/key to empty synthetic values, replaced `fetch` with a trap, and confirmed HTTP 503 `CATALOGUE_CONFIGURATION` with **no outbound request**. The handler logged only its request ID, status, and safe error code.

They do **not** prove deployed Vercel environment variables, live Supabase product retrieval, real private Storage access, or image rendering in a browser.

`git diff --check` passed. At inspection time, the only working-tree change was the pre-existing untracked `reports/PUBLISHED_PRODUCT_IMAGE_FAILURE_REPORT.md`; no existing changes were overwritten. This report is a new untracked file.

## Repair and deployment blockers

1. **Owner action:** add `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` separately to Vercel **Production** and **Preview** scopes with matching project values. Production must point to the intended production project (not staging); Preview must point to VisionTech-Staging. Add `SUPABASE_SECRET_KEY` server-side in each environment where private product image delivery is required. Keep values out of chat, source, `.env.example`, and browser configuration.
2. Confirm the project’s configured Production Branch in Vercel settings. The latest Production deployment came from `main`, but the separate branch setting was not included in the read-only project response.
3. After owner-approved variable changes, create a new approved deployment; this investigation did not deploy or change settings.
4. Then verify `/api/public/products` returns 200 from the intended environment, the visible-product filter is applied, published media IDs are returned, and authorized published image URLs return image bytes. Also confirm unpublished/unapproved image IDs remain denied.

## Conclusion

**Root cause confirmed:** Vercel has no configured project environment variables. `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (or legacy `SUPABASE_ANON_KEY`) are absent, so `publicDatabaseReady()` returns false before a Supabase request.  
**Exact bad setting identified:** **Yes** — the Vercel project has no configured project environment variables; `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (or legacy `SUPABASE_ANON_KEY`) are absent, so the catalogue guard fails. `SUPABASE_SECRET_KEY` is also absent for private image delivery.  
**Code change required:** **No change supported by evidence.** Do not weaken the guard.  
**Vercel dashboard change required:** yes; add matching variables to Production and Preview scopes. Not performed.  
**Production database contacted:** No.  
**Remote migration/deployment/push:** None.
