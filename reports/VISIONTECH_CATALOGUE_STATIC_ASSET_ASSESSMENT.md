# VisionTech catalogue static asset assessment

## Implementation update · 12 December 2026

The approved local implementation now exists on `feature/visiontech-static-catalogue` at base `1030292`. The remainder of this assessment records the earlier feasibility investigation. Its implementation proposal and file-change statements describe that earlier stage. See the [implementation and hosting report](VISIONTECH_STATIC_CATALOGUE_IMPLEMENTATION_REPORT.md) for current commands, tests and release gates.

- The Vercel build command now selects the static catalogue. The ordinary private rehearsal still uses the live API. Static builds require no catalogue credentials and make no product API calls.
- Local photo review rendered 39 hash-bound PNGs on 18 exact models. CP-E31Q has a labelled placeholder. The public build emits 19 products and zero photo files pending independent clearance. All 58 originals match Git.
- The verified package works under a base path as well as at the site root. No dashboard settings, Supabase resources or hosted deployments changed. The live failure described below remains outside the scope of the local test.

## Original assessment

12 December 2026 · `feature/visiontech-staging-infrastructure` · base `ecf9392351ff901bb1991563ec52cd79a93a8783`

## Decision for Manav

**Yes, a public catalogue can run entirely from static files without a Supabase key or Storage requests.** All 58 files decoded in a local browser simulation. Only 39 are gallery candidates for the 19 active models. **Zero have documented commercial clearance in the catalogue.** Start with a reviewed 19-product snapshot and placeholders if a manual release process is acceptable. Release only approved derivatives later.

The decision is how quickly admin changes must reach visitors. A static release can leave the admin application intact, but editing, archiving or withdrawing an image in the admin panel will not update files already published. **Keep the existing dynamic path for anything that requires immediate withdrawal.** Do not silently substitute an old snapshot on API failure.

This assessment added only this report. It did not enable a new publication mode. No keys were supplied, no Supabase connection was needed, and no images, project settings, application files, hosted data or deployments changed.

## Why the current site fails

| Layer | Finding and effect |
| --- | --- |
| Public HTTP | Fresh read-only checks returned [HTML 200](https://vision-tech-chi.vercel.app/products.html), [products API 503](https://vision-tech-chi.vercel.app/api/public/products) with `CATALOGUE_CONFIGURATION`, [raw product JSON 404](https://vision-tech-chi.vercel.app/js/data/products.json) and [sample archive PNG 404](https://vision-tech-chi.vercel.app/assets/images/products/IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_01.png). The earlier [repair report](VISIONTECH_PUBLIC_CATALOGUE_COMPLETE_REPAIR_REPORT.md) recorded all 58 direct Vercel paths returning 404 and all 58 Pages copies matching local hashes. Only the sample archive URL was rechecked live here. |
| Deployment input | `.vercelignore` excludes `assets/images/products/`. Git tracks the files. Uploading a local directory to a host requires a deliberate deployment step. See [Vercel exclusions](https://vercel.com/docs/deployments/vercel-ignore). |
| Deployment output | `vercel.mjs` runs `node services/package-static-site.mjs dist`. The packager copies approved asset directories, HTML, CSS and JS. It omits the archive and JSON. A fresh local build confirmed this. Changing only the ignore file cannot include them in [Vercel's served output](https://vercel.com/docs/builds/configure-a-build#output-directory). |
| Visitor data | `products.html` loads `js/features/catalogue.js`. The shared `js/data/products.js` calls `js/data/public-content.js` for `/api/public/products`. Hosted 503 responses produce an unavailable state. The source manifest and preview mapping in `js/data/preview-media.js` are loopback-only. GitHub Pages currently calls the same Vercel API. |
| API | `api/public/products.js` calls `services/api/public-catalogue.mjs`. The prior project inspection found no Vercel variables. The default reader requires a permitted `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` or legacy `SUPABASE_ANON_KEY`. The general guard in `services/api/config.mjs` disallows the staging URL in Vercel Production. The uncommitted repair in `services/api/staging-catalogue.mjs` opts in with `VISIONTECH_CATALOGUE_PUBLISHABLE_KEY` for public staging rows. The new name applies to that reader only. Copying images alone cannot resolve this failed product request. |
| Photo delivery | `js/components/product-image.js` uses published UUIDs. `api/public/product-images/[id].js`, `services/api/product-media.mjs` and the optional `supabase/functions/published-product-image/index.js` check permissions and deliver private JPEG derivatives. The last verified database state had 19 visible products, no attached photos and no approved public media. No new database check was made. |
| Administration | `js/admin/product-management.js`, `services/admin-api.mjs` and `services/api/product-management.mjs` use separate authenticated routes, product writes and private uploads. These do not write into a Vercel deployment. `services/catalogue-seed.mjs` inserts missing baseline records. It does not synchronize later admin edits back to the source JSON. |

## What exists locally

| Measurement | Verified result |
| --- | --- |
| Archive | `C:\Vision Tech\assets\images\products\` contains 58 tracked image files totaling 4,699,378 bytes, about 4.48 MiB. 46 PNG, 6 JPG and 6 SVG illustrations. Largest file is 225,172 bytes. |
| Active product input | `js/data/products.json` contains 19 distinct model codes across six categories. The 273,521-byte file carries provenance and editorial fields. It has no authoritative live `is_visible` state. |
| Gallery mapping | 39 distinct exact-case paths totaling 3,791,066 bytes across 18 models. All exist. The primary `image.localPath`, `imagePath`, gallery order and `imageAssets[].path` agree. All 39 original files match SHA-256 and model provenance. Ten display files are processed derivatives. Hash each derivative separately for publication. |
| Other 19 files | Ten alternative originals, six illustrations, two retired-model images and one duplicate. These are not 19 additional gallery views. |
| Identity issue | `WiFi_Cameras/PT/CP-E31Q/CP-E21Q_01.png` matches the E21Q file byte for byte. CP-E31Q has no mapped image. Preserve the duplicate, keep the placeholder and obtain a verified E31Q asset. Renaming it would misidentify the product. |
| Manifest drift | `assets/images/products/product-image-manifest.json` and `reports/product-image-manifest.json` are identical acquisition records with 22 historical models. Do not use them as an active product list. Exclude CP-Z42Q, CP-UNC-DA41L3C-Q2 and CP-DNW-HPU8G2-6-V3. Seventeen active rows with valid files still have legacy `image.retrievalStatus=NOT_DOWNLOADED`. Reconcile that field separately if needed. Never use it to decide rights or availability. |
| Rights | All 19 rows say `PERMISSION_PENDING`. Eighteen say `OWNER_DIRECTED_RIGHTS_UNCONFIRMED` and CP-E31Q says `PENDING_VERIFICATION`. `services/cpplus-product-image-config.json` records no confirmed rights. Local preview, official sourcing, matching hashes and existing GitHub exposure do not grant commercial rights. |

No active gallery filename needs a case correction. The browser experiment did identify a deployment-base issue. A path beginning `/catalogue/` resolves outside a site hosted below `/Vision-Tech/`. Resolve validated relative paths against the module-derived site root, including gallery thumbnails and structured data.

## Options and cost

| Public design | Key required for visitors or delivery? | Effect on admin changes | Tradeoff |
| --- | --- | --- | --- |
| Existing live products and private media | Browser needs no Supabase credentials. Server requires database configuration and private media retrieval credentials in a trusted runtime. | Current visibility, attachment and approval govern each fresh request. | Best when immediate withdrawal matters. Published API still fails today. |
| Live products and static photos | Static image GETs need no key. Current product API still needs a public database key. | Product changes stay live. Changing a photo requires a release. Hidden cards do not revoke direct asset URLs. | Useful when text changes frequently. Does not eliminate the current 503 by itself. |
| Reviewed JSON plus static derivatives | No catalogue credential in the browser, Vercel runtime or build when building from reviewed local files. No Storage calls. | Admin writes stay private. Public changes require a new snapshot and release. | Simplest for a small, infrequently changed catalogue with permission for durable public copies. |

The standard package measured 1,674,716 bytes in 78 files. The hypothetical public JSON measured 157,571 bytes without photos or 161,024 bytes with all candidate URLs. Even adding all 58 image files would leave this example output under 7 MB. [Vercel's limits](https://vercel.com/docs/limits#static-file-uploads) describe 100 MB Hobby and 1 GB Pro CLI **source upload** ceilings. These apply to the total CLI upload, not just images or the measured output. Static file size is not the obstacle here.

**₹0 additional software or storage subscription is technically possible** on an existing eligible host within its included usage. No paid optimizer, function or database is needed for static delivery. Vercel project and team metadata did not expose a definitive plan label. The rolling-release entitlement reported `plan_not_supported`. [Vercel Terms §4](https://vercel.com/legal/terms) restrict Hobby to personal or non-commercial use. A business catalogue does not qualify merely because it is static. Manav must confirm existing commercial eligibility and usage headroom. If Hobby is the only entitlement, a ₹0 commercial Vercel release is unverified and should not proceed there. The static output is portable to an eligible host.

## Verification performed

1. Built the existing package into a fresh temporary directory. Neither the source JSON nor the archive was included. Recomputed original hashes, checked actual path spelling, decoded raster files and parsed SVGs.
2. In an isolated Chrome session, intercepted all page requests at a reserved `.invalid` origin. Used **in-memory test substitutions** for the data loader and image resolver over the actual packaged HTML, CSS, catalogue and detail modules. No file was exposed on a network server. No Supabase credentials, API requests or outbound page requests were needed. This tests feasibility only.
3. Tested both the safe placeholder snapshot and a local-only candidate gallery simulation. At 1440 px on `/` and 390 px under `/Vision-Tech/`, all 19 cards rendered, all six category counts and model search passed, no horizontal overflow appeared, and filtering reused one JSON request. The first prefix simulation failed with root-relative image paths. After site-relative resolution in memory, both variants passed.
4. All 19 detail models and enquiry link parameters matched. All 39 views decoded on the corresponding detail pages and all 58 files separately decoded as simulated static URLs. No final page errors or missing requests. No form was submitted. Neither public release nor live admin synchronization was tested.
5. Ran `node --test` with `services/tests/catalogue-images.test.mjs`, `services/tests/public-catalogue.test.mjs`, `services/tests/staging-catalogue.test.mjs` and `services/tests/product-management.test.mjs`. **16 passed, 0 failed, 0 skipped.** These cover the current implementation. They do not authorize changing the publication model.

## Exact implementation plan after approval

Use an explicit release mode so a database outage never republishes stale or withdrawn content. Preserve the current dynamic mode as the default until a reviewed snapshot is selected.

| File | Proposed change |
| --- | --- |
| New `config/catalogue-release.json` | Pin release version, reviewed active IDs, exact models, record hashes and ordered approved derivative hashes. Begin with no images. Keep evidence, internal notes, reviewers and secrets outside the public artefact. |
| New `services/package-catalogue.mjs` | Validate the release against `js/data/products.json` or an explicitly reviewed export of the latest visible records. Reject unknown or duplicate models, inconsistent categories, retired records, missing approvals, invalid paths, symlinks, hash drift or malformed files. Copy only bounded, decoded, metadata-stripped raster derivatives. Generate `dist/catalogue/products.json` and `dist/catalogue/images/<sha256>.png` or the actual encoded extension. Include only storefront fields needed for model IDs, taxonomy, search, descriptions, verified specs, evidence labels, links, SEO and display ordering. |
| New `assets/catalogue-approved/` when rights exist | Stage only independently approved derivatives cleared for permanent public distribution. Do not copy the archive, acquisition logs, SVGs, unapproved originals or review evidence. Keep the archive exclusion in `.vercelignore`. |
| `services/package-static-site.mjs` | Invoke the catalogue packager only for an explicitly selected release. Generate a small build-mode module in the output, never a key. Refuse partial releases. No changes to `vercel.mjs` or Vercel settings are needed to serve files under `dist/catalogue/`. |
| `js/data/products.js` and new `js/data/catalogue-mode.js` | Default source mode stays dynamic. In a static build, load the validated snapshot once with a module-relative URL, check its schema and render the existing empty/error/retry states. Do not call the live API or fall back to raw JSON on errors. |
| `js/components/product-image.js` | Resolve only release-bound relative filenames with full hashes and allowed extensions. Use the same validated mapping for cards, gallery, related products and SEO. Reject external URLs, traversal and dynamic API injection. Preserve lazy decoding, fallbacks and the loopback preview guard. |
| `js/features/product-details.js` | Verify canonical and image URLs against the approved public base. Current metadata uses a hardcoded custom origin. Avoid pointing static image metadata to an unverified host. |
| `services/api/static-site.mjs` | For local packaged parity, allow GET and HEAD only for the exact snapshot and hash-named derivative pattern inside the public output. Keep the realpath check. Never open the source archive or raw product JSON on hosted requests. |
| New `services/tests/static-catalogue.test.mjs`, extend `services/tests/catalogue-images.test.mjs` | Test output allowlist, no secrets or source material, hash and model mismatches, blocked retired and unapproved files, root and subpath rendering, missing images, review withdrawal, search, filters, details, homepage, services, enquiry links and continued dynamic mode. |

Keep `products.html`, the catalogue UI, `js/data/public-content.js`, admin routes, product editor, Auth, RLS, Storage, migrations, seed, API wrappers and email/OTP flows intact. A static frontend bypasses the broken products endpoint for that build only. It does not fix consumers still calling that endpoint, including the existing GitHub Pages build. Plan separate acceptance for any client that continues using the API.

### Publication controls and owner decisions

1. **Choose release semantics.** Approve manual publishing only if delayed admin changes are acceptable. Reconcile the local 19 records with current visible admin decisions before the first release. Do not reseed or infer visibility from acquisition history. After every edit or archive, review the diff and rebuild. For automatic admin synchronization, keep the live API or separately authorize a trusted export process.
2. **Choose rights scope.** Approve a placeholder-only snapshot first, or supply documented rights for public copies of exact-model derivatives. Follow the [independent review workflow](../docs/PRODUCT_RIGHTS_APPROVAL_WORKFLOW.md). The existing reviewer gate cannot be replaced with a filename, an unchecked JSON flag or uploader self-approval. If permission requires per-request revocation, keep private delivery for that photo.
3. **Review security.** A static URL works for anyone who knows it, even when a card is hidden. A hash is an integrity identifier, not access control. Deleting a reference does not purge historical deployment URLs, caches or downloaded copies. Remove withdrawn files from the next release, restrict old deployments, verify direct denial and never roll back to an artefact containing revoked content. Review the previous Pages exposure separately before adding new derivatives to a public repository.
4. **Approve hosting and verification.** Confirm eligible commercial hosting at the desired budget. After authorizing implementation, run the build and tests with the catalogue credentials absent. Inspect the output file list, validate both URL bases and verify that the public site makes no catalogue API calls. Obtain separate approval for a protected Preview, then for any public deployment. No new Supabase variable, migration, DNS change or public bucket is required for the static option.

**Release decision:** The owner approved local implementation of the manual snapshot model. A public release, the visibility and withdrawal procedure, commercial hosting eligibility and each photo's publication rights still require review.
