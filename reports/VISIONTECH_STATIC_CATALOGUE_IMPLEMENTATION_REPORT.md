# VisionTech static catalogue implementation and hosting review

12 December 2026 · Branch `feature/visiontech-static-catalogue` · Starting commit `1030292` · Clean working tree at entry.

**Locally verified. No deployment.** The new public package can display all 19 products with no Supabase runtime, credentials, Storage or catalogue API. Local review uses the real 39 verified gallery paths. No commercial image approval has been recorded. The release package therefore shows labelled placeholders for all 19 products. The [published site](https://vision-tech-chi.vercel.app/products.html) has not received this code. The last reported live API result was HTTP 503. This task made no live acceptance claim.

## Running it locally on Windows

In PowerShell from `C:\Vision Tech`, use Node.js 22.2 or newer with built-in zlib CRC32 support (tested with Node 26.14.0). Use a fresh output path each time. This review command is restricted to a direct child of the local temporary directory. Do not share or publish the result.

```powershell
Set-Location -LiteralPath 'C:\Vision Tech'
$review = Join-Path $env:TEMP ('vt-photo-review-' + [guid]::NewGuid())
node services/package-static-site.mjs $review --review-photos
if ($LASTEXITCODE -eq 0) {
  .\.venv\Scripts\python.exe -m http.server 5511 --bind 127.0.0.1 --directory $review
}
```

Open [the local products page](http://127.0.0.1:5511/products.html). Stop the temporary server with Ctrl+C. Serve only the new directory. This is a static viewer and does not start private APIs. Use a separate private rehearsal for admin and enquiry submission. The review package contains actual image files, so protect it even after the server stops.

To inspect the **public release** separately, run the following. To preview this build use the same loopback command with `$release` as the directory.

```powershell
$release = Join-Path $env:TEMP ('vt-public-' + [guid]::NewGuid())
node services/package-static-site.mjs $release --static-catalogue
```

| Mode | Source and effect |
| --- | --- |
| `--static-catalogue` | Vercel project build command in the local repository is `node services/package-static-site.mjs dist --static-catalogue`. It builds a portable site with the approved release only. No hosting setting was changed. |
| `--review-photos` | Local temporary visual review of the same static delivery mechanism. Uses pinned local PNG candidates. Common hosted build and CI environments are rejected. It does not issue approvals. |
| No flag or unpackaged source | Existing private API integration and source preview remain available. This intentionally preserves the dynamic admin and API test workflow. Opening the raw project folder does not exercise the new public build. |

## Implementation

- The release inventory in `config/catalogue-release.json` fixes the accepted model set, SHA-256 of each serialized source record and ordered display PNG digests. The source is still `js/data/products.json`. Validation checks model identity, category relationships, duplicate or missing records, retired models, media mapping, bounded source files and digest drift. No seed or database read is part of the build.
- Build output exposes an allowlisted `catalogue/products.json` with the original specifications and evidence labels. It omits archive metadata, uploader and reviewer identifiers, rights documentation and private fields. The generated mode module contains an integrity digest and record count. The browser fetches the snapshot once per page with integrity checking. A missing, modified or malformed release shows Retry. There is no fallback to the old API or an older snapshot.
- Images use `catalogue/images/<64-lowercase-hex-sha256>.png` resolved against the package root. Only the static loader can register these paths. No arbitrary image URLs are taken from admin/API data. The original preview guard still protects raw files. The static image resolver works on HTTPS hosts and subpaths. Cards retain lazy loading, reuse during filtering, alternate views and independent labelled fallbacks. Structured data uses the deployed HTTPS base. Local HTTP review omits canonical and structured product URLs.
- All 39 candidate display files were already single-frame, non-interlaced, 8-bit RGBA PNGs. The packager verifies chunk integrity, bounded dimensions, decompressed scanlines and release digests, strips embedded text and other unneeded chunks and preserves pixels. No original was rewritten. The six SVGs, six JPGs and remaining unselected PNGs are retained in the source archive. Adding a different display format requires a reviewed conversion or extension to validation.
- CP-E31Q has no eligible picture. The CP-E21Q duplicate in its folder remains unused. A dedicated build check rejects attaching a gallery to CP-E31Q until a future reviewed correction. CP-Z42Q, CP-UNC-DA41L3C-Q2 and CP-DNW-HPU8G2-6-V3 remain excluded.
- The build keeps the archive exclusion. Raw photographs, acquisition logs and manifest files stay outside the public output. The approved input directory is separate. Direct static delivery has no runtime rights lookup. Anyone with a URL can copy a public file. Withdrawing a database approval does not automatically retract deployed bytes.
- Admin sessions, private uploads, RLS, email, OTP, enquiry submission and other APIs remain separate. This change does not repair or remove the legacy public API for other consumers. A static-only host cannot run the existing Node backend without separate hosting or integration. Do not move those routes as part of this catalogue release.

## Local verification

| Check | Result |
| --- | --- |
| Source integrity | PASS. All 58 tracked image files were read and compared byte for byte with Git HEAD. All PNG/JPEG files decoded and six SVGs parsed. The product JSON matches Git after normalizing the checkout's CRLF to repository LF. |
| Private review | PASS. 19 distinct products, 18 model-matched photo galleries, 39/39 views, 1 CP-E31Q placeholder. All 39 derivative hashes matched. Independent Pillow comparison verified dimensions and identical decoded RGBA pixels for every derivative. Photos total 3,706,478 bytes. Review JSON is 155,641 bytes. |
| Public package | PASS for the current empty approval list. 81 files totaling 1,830,122 bytes, including a 153,046-byte JSON snapshot. No archive, source JSON, private configuration or unapproved photograph. 19 placeholders. All 19 specification objects equal source. No tested secret patterns appeared in frontend HTML, JS or JSON. |
| Browser isolation | PASS. Actual packages served over loopback at root and under `/Vision-Tech/`. At 1440, 768 and 390 px, 19 cards, six category counts, IP dome and bullet, search, no horizontal overflow and one JSON fetch per page through filtering. All 19 detail models and enquiry URLs matched. 39 gallery views decoded. No catalogue API or external requests allowed. A non-loopback HTTPS URL was simulated by intercepting requests and supplying local build bytes. Canonical, thumbnail and structured image paths resolved. This was not a hosted test. |
| Failure cases | PASS. Failed images left all 19 cards intact. Tampered JSON showed Retry and recovery after the original response returned. Malformed PNG, unauthorized paths, identity drift, duplicate and retired records, wrong-model approval, missing evidence, self-review, unknown approval, digest mismatch and a hosted review-build attempt were rejected. One positive decision was simulated solely in memory, then removed in the next fixture. |
| Other consumers | PASS. Static homepage, service category links and contact model prefill used the snapshot. Service and contact-settings APIs were locally mocked. Separate public-build browser smoke test opened all 19 details with placeholders and verified 19 exact enquiry prefills. |
| Regression | PASS. Final Node run 133 passed, 0 failed, 0 skipped. Existing Python catalogue QA 136 passed, 0 failed on 19 source models. Includes sorting, detail navigation, failure handling and responsive checks from that suite. These counts are separate and overlap. |
| Isolated private rehearsal | PASS. Synthetic login, cookie and refresh, eight protected sections, logout, 30 public-page checks, protected proxy, unauthorized responses, CSRF rejection and paused mail admission. No real email, account, job or Supabase request. |
| External coverage | NOT TESTED. No hosted deployment or hosted API acceptance. The separate `product-storage-local.mjs` integration harness requires an existing disposable `vt-p11b-local` Supabase stack, which was absent. No database or Storage tests requiring that stack were run. No new migration is needed. |

An initial raw comparison of the text JSON flagged CRLF differences. Git confirmed `i/lf w/crlf` and no content diff. After line-ending normalization, all records matched. The image comparisons used original bytes without normalization. Negative tests intentionally produced simulated 404/502/503 responses. No unresolved local catalogue test failure remains.

Commands used with local Playwright and Chrome configured through `VT_PLAYWRIGHT_MODULE`, `VT_BROWSER_EXECUTABLE` and Python's local package search path:

- `node --test services/tests/*.test.mjs`
- `.\.venv\Scripts\python.exe scripts/test-product-catalogue.py --output <new-temp-folder>`
- `node services/tests/local-site-rehearsal.mjs` with its own disposable loopback fixtures
- `services/tests/product-pages-local.py` with a temporary static HTTP origin and the 19 model identifiers supplied through standard input
- Both package commands above, image SHA-256 and pixel comparisons, Git status and diff checks

## Hosting comparison for a business catalogue

Official sources reviewed on 12 December 2026. ₹0 targets hosting within free allowances. Domain registration, renewal and any private API hosting are separate. An eligible account holder authorized to accept business terms must review the chosen agreement.

| Platform | Commercial eligibility and cost | Domains, workflow and maintenance |
| --- | --- | --- |
| **Cloudflare Pages Free** | Best static delivery capacity. The [self-serve agreement](https://www.cloudflare.com/terms/) covers entities. No personal-only condition was found for this catalogue. Free properties cannot collect or process credit-card information. Rights and acceptable-use restrictions apply. [Pages](https://www.cloudflare.com/products/pages/) lists unlimited bandwidth and [static requests are free](https://developers.cloudflare.com/pages/functions/pricing/). [Free limits](https://developers.cloudflare.com/pages/platform/limits/) include 500 builds/month, 20,000 files and 25 MiB per asset. | Supports custom domains. An [apex domain needs a Cloudflare zone](https://developers.cloudflare.com/pages/configuration/custom-domains/). A subdomain can use external DNS. Git builds or a prebuilt directory work. A [Direct Upload project cannot later switch to Git integration](https://developers.cloudflare.com/pages/get-started/direct-upload/). Test [.html redirects and missing-file behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/) before changing any links. |
| **Netlify Free** | Clearest express permission. Netlify [explicitly permits commercial projects](https://www.netlify.com/blog/introducing-netlify-free-plan/), subject to its [self-serve agreement](https://www.netlify.com/pdf/self-serve-subscription-agreement.pdf). Current [credit pricing](https://www.netlify.com/pricing/) gives 300 credits/month, 15 per production deploy, 20 per GB and 2 per 10,000 web requests. One release leaves at most 14.25 GB before requests and other usage. Exhaustion can interrupt service. | [Custom domains](https://docs.netlify.com/manage/domains/configure-domains/bring-a-domain-to-netlify/), [Git or manual deployment](https://docs.netlify.com/deploy/create-deploys/) and CDN static assets. Watch monthly credits, including other projects on the same account. |
| **Vercel Hobby** | Excluded for this business under [Terms §4](https://vercel.com/legal/terms). Technical fit does not establish commercial eligibility. [Hobby](https://vercel.com/docs/plans/hobby) includes the first 100 GB fast data transfer. | [Custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain), existing Git/build workflow and CDN. Use only if an eligible existing commercial entitlement is confirmed. No upgrade was requested or made. |

**Recommendation:** Use Cloudflare Pages Free for the static catalogue if the business accepts its terms and the catalogue can run separately from private APIs. Netlify Free is a reasonable alternative for light traffic when explicit commercial permission is the priority. Either can serve the same prepared files without rewriting the application. Do not cut over the entire site until private routing, authentication, enquiry handling and OTP have separate working hosting. No free complete business backend was established in this work.

## Publication decisions and maintenance

1. Review the local build and reconcile the 19 pinned models against the latest authorized admin visibility and archive decisions. A server-side edit does not update a static release. Any source record change must be reviewed and the release digest renewed. Do not automatically regenerate approvals.
2. For photo publication, follow the [independent rights workflow](../docs/PRODUCT_RIGHTS_APPROVAL_WORKFLOW.md). Require documented permission to distribute durable public copies for each exact model. Use a separate reviewer. Keep the underlying rights evidence and personal details outside Git. The build only validates the references, not the legal validity of evidence.
3. Only after clearance, place the exact reviewed, stripped PNG in `assets/catalogue-approved/<sha256>.png`. For that pinned gallery digest add an entry to `config/catalogue-release.json` under `approvals` with `model`, `sha256`, `evidenceRef`, `uploaderRef` and `reviewerRef`. Use distinct non-identifying reviewer and uploader references. Protect changes to the manifest and approved binaries through authorized review. Never publish the review directory or the raw project root.
4. Rebuild into a fresh directory, verify each released image and repeat removal tests before requesting deployment. A withdrawal requires a new release, removal of access to older deployments and cache review. Never roll back to a release containing withdrawn assets. For content requiring immediate revocation retain the existing publication-checked private route.
5. Approve the hosting provider, delivery scope and private API routing separately. Before public release verify the exact candidate build, root and deep links, integrity and MIME types, caching, model visibility, real photo approvals, private access controls and enquiry workflow in an authorized hosted environment. No provider, DNS or release action has been performed.

## Changed files

| File | Purpose |
| --- | --- |
| `.vercelignore` | Documented the raw archive exclusion and separate reviewed input directory. |
| `vercel.mjs` | Select the static catalogue for the public build. Existing private routing stays intact. |
| `services/package-static-site.mjs` | Explicit static and local review modes while retaining the API package. |
| `services/package-catalogue.mjs` (new) | Release validation, PNG sanitization, public projection and integrity generation. |
| `config/catalogue-release.json` (new) | 19 pinned records, 39 ordered digest candidates, zero decisions. |
| `services/api/static-site.mjs` | Permit only snapshot JSON and hash-named PNG routes alongside existing public files. |
| `js/data/catalogue-mode.js` (new) | Default live mode replaced only in fresh static output. |
| `js/data/static-catalogue.js` (new) | Integrity-checked fetch and validated static media registration. |
| `js/data/products.js` | Select the correct source without fallback across publication modes. |
| `js/components/product-image.js` | Use released static URLs across cards, galleries and metadata. |
| `js/features/product-details.js` | Portable canonical and image metadata for the static package. |
| `services/tests/static-catalogue.test.mjs` (new) | Local release, negative, browser and portability regression coverage. |
| `reports/VISIONTECH_CATALOGUE_STATIC_ASSET_ASSESSMENT.md` | Mark the previous proposal as locally implemented. |
| `reports/VISIONTECH_STATIC_CATALOGUE_IMPLEMENTATION_REPORT.md` (new) | Implementation evidence, limits and operator instructions. |

No source asset was removed or overwritten. No production, staging, GitHub, Vercel, DNS, credential, billing or email changes were made. The changes remain local and uncommitted.
