# Published Product Image Failure Investigation

**Project:** VisionTech Solutions  
**Investigation date:** 2026-12-11  
**Scope:** Read-only inspection of the repository and both published site origins.

## Executive finding

The primary verified failure is the public catalogue API, not a missing GitHub Pages image file. GET https://vision-tech-chi.vercel.app/api/public/products returns **HTTP 503** with code CATALOGUE_CONFIGURATION. The API checks deployment configuration before querying Supabase; when that check fails, the frontend's product loader reports the catalogue unavailable and supplies no products from which it could render images. GitHub Pages is configured in the deployed JavaScript to call that same Vercel API, so both published frontends share this blocker.

The exact missing or incorrect Vercel environment value cannot be identified from the public response. The local guard returns this failure when the Supabase URL is invalid or missing, the publishable key is missing, or a production Vercel environment is configured with the known staging URL. The request did not reach a Supabase query. No database or Storage permission failure was observed.

There is a second, distinct deployment fact: a direct URL to a product file on Vercel returns **404** because .vercelignore excludes the entire assets/images/products/ directory. The equivalent GitHub Pages URL returns **200**. Hosted catalogue code uses approved media IDs and the Vercel API rather than the checked-in files, so this direct-file 404 is not the first failure in the current public flow. Do not remove this exclusion or publish the archive wholesale without a rights review.

## Repository state and preservation

- Current branch: feature/visiontech-email-otp.
- Current HEAD: 267dab4 — Improve email provider and OTP verification system.
- origin/feature/visiontech-email-otp points to the same commit. The working tree was clean; there were no staged or unstaged diffs.
- GitHub identifies main as the default branch. origin/main is at 9671bc9; the local main and origin/visiontech-website-updates point to 51418a5.
- No repository files, image files, database objects, hosting settings, or DNS settings were changed by this investigation, except creation of this report.

## Image inventory

The product image directory is assets/images/products/. It contains **58 tracked image assets**: 52 raster files (46 PNG, 6 JPEG) and 6 SVG illustrations. All 52 raster files decoded successfully. All six SVG files parsed successfully. Raster files total **4,690,799 bytes (4.47 MiB)**; SVGs total 8,579 bytes.

All 58 assets were fetched from the corresponding GitHub Pages paths. Each returned HTTP 200 and matched the local tracked file byte-for-byte. The project .gitignore does not exclude these assets; git ls-files confirms they are tracked. In total, 62 paths are tracked in the product image directory when the manifest, acquisition records, and .gitkeep are included.

Paths in the following table are relative to assets/images/products/. Sizes are exact bytes.

| File | Format | Dimensions | Bytes |
|---|---:|---:|---:|
| 4G_Cameras/Bullet/EZ-R33T/EZ-R33T_01.jpg | JPEG | 400×520 | 66,851 |
| 4G_Cameras/Dome/EZ-M32T/EZ-M32T_01.png | PNG | 400×520 | 97,289 |
| 4G_Cameras/PT/EZ-S35T/EZ-S35T_01.png | PNG | 400×520 | 117,172 |
| IP_Cameras/Bullet/CP-UNC-TA21L3B-LQ/CP-UNC-TA21L3B-LQ_01.png | PNG | 400×520 | 70,548 |
| IP_Cameras/Bullet/CP-UNC-TA21L3B-LQ/CP-UNC-TA21L3B-LQ_02.png | PNG | 400×520 | 71,241 |
| IP_Cameras/Bullet/CP-UNC-TA21L3B-LQ/CP-UNC-TA21L3B-LQ_03.png | PNG | 400×520 | 121,051 |
| IP_Cameras/Bullet/CP-UNC-TA21L3B-LQ/CP-UNC-TA21L3B-LQ_04.png | PNG | 400×520 | 77,537 |
| IP_Cameras/Bullet/CP-UNC-TA21L3B-LQ/CP-UNC-TA21L3B-LQ_05.png | PNG | 400×520 | 65,898 |
| IP_Cameras/Bullet/CP-UNC-TA21L3B-LQ/CP-UNC-TA21L3B-LQ_06.png | PNG | 400×520 | 75,651 |
| IP_Cameras/Bullet/CP-UNC-TA21L3C-Q/CP-UNC-TA21L3C-Q_01.png | PNG | 400×520 | 57,274 |
| IP_Cameras/Bullet/CP-UNC-TA21L3C-Q/CP-UNC-TA21L3C-Q_02.png | PNG | 400×520 | 54,561 |
| IP_Cameras/Bullet/CP-UNC-TA21L3C-Q/CP-UNC-TA21L3C-Q_03.png | PNG | 400×520 | 66,192 |
| IP_Cameras/Bullet/CP-UNC-TA21L3C-Q/CP-UNC-TA21L3C-Q_04.png | PNG | 520×400 | 59,011 |
| IP_Cameras/Bullet/CP-UNC-TA21L3C-Q/CP-UNC-TA21L3C-Q_05.png | PNG | 400×520 | 36,148 |
| IP_Cameras/Bullet/CP-UNC-TA21L3C-Q/CP-UNC-TA21L3C-Q_06.png | PNG | 400×520 | 40,751 |
| IP_Cameras/Bullet/CP-UNC-TA41L3C-D-Q2/CP-UNC-TA41L3C-D-Q2_01.png | PNG | 400×520 | 38,352 |
| IP_Cameras/Bullet/CP-UNC-TA61L3C-LQ/CP-UNC-TA61L3C-LQ_01.png | PNG | 400×520 | 58,911 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_01.png | PNG | 400×520 | 152,115 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_02.png | PNG | 400×520 | 139,511 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_03.png | PNG | 498×383 | 112,700 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_04.png | PNG | 400×520 | 166,494 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_05.png | PNG | 400×520 | 191,401 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_06.png | PNG | 400×520 | 187,373 |
| IP_Cameras/Dome/CP-UNC-DA21L3B-LQ/CP-UNC-DA21L3B-LQ_07.png | PNG | 400×520 | 199,689 |
| IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_01.png | PNG | 400×520 | 170,640 |
| IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_02.png | PNG | 400×520 | 158,410 |
| IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_03.png | PNG | 400×520 | 122,593 |
| IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_04.png | PNG | 400×520 | 225,172 |
| IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_05.png | PNG | 400×520 | 173,316 |
| IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_06.png | PNG | 400×520 | 165,730 |
| IP_Cameras/Dome/CP-UNC-DA61L3C-LQ/CP-UNC-DA61L3C-LQ_01.jpg | JPEG | 400×520 | 56,433 |
| NVR/CP-UNR-104F1/CP-UNR-104F1_01.jpg | JPEG | 400×520 | 7,735 |
| NVR/CP-UNR-4K2081-V4/CP-UNR-4K2081-V4_01.png | PNG | 400×520 | 24,448 |
| NVR/CP-UNR-4K2162-V3/CP-UNR-4K2162-V3_01.png | PNG | 400×520 | 39,081 |
| NVR/CP-UNR-4K4322-V4/CP-UNR-4K4322-V4_01.jpg | JPEG | 400×520 | 44,451 |
| POE_Switches/CP-ANW-HP4H2-N65/CP-ANW-HP4H2-N65_01.jpg | JPEG | 400×520 | 38,304 |
| POE_Switches/CP-ANW-HPU8H2-N12/CP-ANW-HPU8H2-N12_01.jpg | JPEG | 400×520 | 56,176 |
| POE_Switches/CP-DNW-HPU8G2-6-V3/CP-DNW-HPU8G2-6-V3.png | PNG | 477×311 | 59,551 |
| processed/4g-cameras/EZ-M32T.png | PNG | 398×428 | 72,193 |
| processed/4g-cameras/EZ-R33T.png | PNG | 418×393 | 86,360 |
| processed/4g-cameras/EZ-S35T.png | PNG | 404×554 | 86,906 |
| processed/ip-cameras/CP-UNC-DA61L3C-LQ.png | PNG | 418×382 | 82,690 |
| processed/ip-cameras/CP-UNC-TA61L3C-LQ.png | PNG | 414×249 | 44,001 |
| processed/nvr/CP-UNR-104F1.png | PNG | 445×123 | 18,920 |
| processed/nvr/CP-UNR-4K4322-V4.png | PNG | 443×191 | 34,313 |
| processed/poe-switches/CP-ANW-HP4H2-N65.png | PNG | 391×144 | 27,511 |
| processed/poe-switches/CP-ANW-HPU8H2-N12.png | PNG | 444×165 | 41,539 |
| processed/solar-products/CP-SL06K.png | PNG | 441×582 | 164,664 |
| Solar_Products/CP-SL06K/CP-SL06K_01.png | PNG | 400×520 | 156,125 |
| WiFi_Cameras/PT/CP-E21Q/CP-E21Q_01.png | PNG | 400×520 | 69,081 |
| WiFi_Cameras/PT/CP-E31Q/CP-E21Q_01.png | PNG | 400×520 | 69,081 |
| WiFi_Cameras/PT/CP-Z42Q/CP-Z42Q.png | PNG | 467×602 | 71,654 |

The six SVG assets under illustrations/ are: 4g-camera.svg (1,474 B), ip-camera.svg (1,495 B), nvr.svg (1,322 B), poe-switch.svg (1,577 B), solar-kit.svg (1,278 B), and wifi-camera.svg (1,433 B). Each declares a 640×480 viewBox.

### Duplicates and catalogue coverage

- Exact SHA-256 duplicate: WiFi_Cameras/PT/CP-E21Q/CP-E21Q_01.png and WiFi_Cameras/PT/CP-E31Q/CP-E21Q_01.png. Their bytes and decoded pixels match. The file under the CP-E31Q directory is named CP-E21Q and is not referenced as an image for CP-E31Q.
- The local data source has 19 products and 39 distinct referenced gallery/image paths; all referenced files and all manifest original paths exist with exact case.
- 18 products have local preview galleries. CP-E31Q has no imagePath or galleryPaths.
- The duplicate is an identity concern, not a missing GitHub file. Product image identity was not re-verified visually.

## Image paths and rendering

- js/data/products.js calls /api/public/products through publicCollection. Its local JSON/image fallback is for loopback preview. A remote 503 is not handled by falling back to the checked-in product image directory.
- js/components/product-image.js and js/features/product-details.js use the shared displayGalleryPaths() helper. Public photos are built as /api/public/product-images/{media-id} against catalogueOrigin. Local photo paths are registered only for localhost/127.0.0.1 preview.
- GitHub Pages has the /Vision-Tech/ path prefix. The frontend points its catalogue API to the absolute Vercel origin, and product image API paths are prefixed with that origin. No relative /Vision-Tech/api/... path error was found.
- Exact local case matches were verified. A representative uppercase product path returns 200 from GitHub Pages.
- The direct GitHub Pages product-file URL returns 200; the same direct Vercel URL returns 404. .vercelignore excludes assets/images/products/. services/package-static-site.mjs also excludes that directory from its static allowlist.
- No product-photo URL is hard-coded in page HTML or CSS. The catalogue, homepage product cards, detail page and related cards use the shared JS image renderer.
- Cross-origin access from GitHub Pages is not the API failure: the Vercel 503 response includes Access-Control-Allow-Origin: https://manavdetroja.github.io.

The root-level Vercel file is vercel.mjs. Current Vercel project-configuration documentation lists vercel.json, vercel.ts, and vercel.toml; it does not list vercel.mjs. No recognized configuration file was found. Thus the buildCommand, route and output settings exported by vercel.mjs are not established as active Vercel settings. Vercel does report a successful deployment check for commit 267dab4, and the /api function is responding, but the private project build configuration was not available for inspection. [Vercel project configuration](https://vercel.com/docs/project-configuration), [programmatic vercel.ts configuration](https://vercel.com/docs/project-configuration/vercel-ts).

## Deployment comparison

The tested production URLs serve the same versions of these assets as origin/feature/visiontech-email-otp at commit 267dab4: js/data/public-content.js, js/data/products.js, js/components/product-image.js, js/features/catalogue.js, contact.html, js/features/contact.js, js/data/contact-config.js, product-details.html, and js/features/product-details.js. Their SHA-256 hashes match the branch files and differ from origin/main. The latest email/contact frontend and product-image frontend changes are therefore present in both published frontends.

GitHub's commit status API reports Vercel: success for 267dab4. The effective published content matches the feature branch; the Vercel Git production-branch setting and build logs could not be retrieved. The GitHub Pages source/settings API returned 404, and the repository has no Pages workflow under .github/workflows/; the effective Pages assets nevertheless match 267dab4. Therefore the served content is not stale relative to the latest local feature commit, but the configured source-branch settings remain unverified. The remote default branch main is behind that feature commit.

The server-side email provider implementation cannot be functionally tested through a public asset request. No email was sent, and no credentials or environment values were inspected.

## Upload and storage flow

1. js/admin/product-management.js reads the selected image as a Base64 data URL and posts it to /api/admin/products/images.
2. services/api/product-management.mjs validates JPEG/PNG/WebP data, size, and decoded content; services/api/product-photo.py creates a JPEG derivative.
3. services/api/product-media.mjs stores the original and JPEG in the private visiontech-product-media Supabase Storage bucket and upserts the product_media metadata record.
4. The editor places the media ID in its in-memory mediaIds; the product save persists it through admin_save_catalogue_product. Upload alone is not enough—the editor status explicitly says to save to attach the photo.
5. The published_product_media view only exposes media that is approved, selected in mediaIds, and attached to a visible product. Approval is a separate SUPER_ADMIN workflow.
6. The public route checks that view, retrieves the media metadata and private Storage bytes, verifies the JPEG hash, then responds with the image.

Once saved, approved, and published, the shared Supabase object is available across devices through the public API. The URL is a public API URL with an ID, not a public Storage-bucket URL or a signed Storage URL; the API enforces the publication check. No database or Storage state was queried, so the state of any particular uploaded photo is unknown.

## Published endpoint evidence

| Request | Result | Finding |
|---|---:|---|
| GET https://vision-tech-chi.vercel.app/ | 200 text/html | Vercel homepage HTML loads. |
| GET https://vision-tech-chi.vercel.app/products.html | 200 text/html | Catalogue page shell loads. |
| GET https://manavdetroja.github.io/Vision-Tech/ | 200 text/html | GitHub Pages homepage HTML loads. |
| GET https://manavdetroja.github.io/Vision-Tech/products.html | 200 text/html | GitHub Pages catalogue page shell loads. |
| GET https://manavdetroja.github.io/Vision-Tech/product-details.html?model=CP-UNC-DA21L3C-Q | 200 text/html | Detail page shell loads. |
| GET https://vision-tech-chi.vercel.app/api/public/products | **503** application/json | Body code: CATALOGUE_CONFIGURATION; “Catalogue connection is unavailable.” |
| Same API request with Origin: https://manavdetroja.github.io | **503**, CORS header matches Pages origin | CORS is present; the failure is the server configuration check. |
| GET https://manavdetroja.github.io/Vision-Tech/assets/images/products/IP_Cameras/Dome/CP-UNC-DA21L3C-Q/CP-UNC-DA21L3C-Q_01.png | 200 image/png, 170,640 B | Static photo exists on Pages and matches the local tracked asset. |
| Same direct file path on https://vision-tech-chi.vercel.app/ | **404** text/plain | Product archive files are excluded from the Vercel deployment. |
| All 58 tracked product-directory image assets on GitHub Pages | **58/58 HTTP 200**, hashes match | No GitHub Pages asset omissions or byte mismatches found. |

No valid published media ID could be obtained because the product-list API returns 503. Consequently, no /api/public/product-images/{id} image response or Storage retrieval status was tested. No direct Supabase connection was made.

## Browser diagnostic limits

The web inspection tool could not open either site. A local Chrome 158 executable was available, but headless automation exited with Windows code -2147483645 before producing a DevTools port. Therefore no browser-rendered screenshot, Console panel, browser Network panel, naturalWidth, or paint timing is claimed. The status codes above came from direct HTTP requests, not browser automation.

## Causes and smallest safe corrections

1. **Primary: public catalogue configuration is unavailable.** Verify the Vercel Production environment has the intended production Supabase URL and publishable key. Do not configure the production deployment with the staging URL; the code intentionally rejects staging when VERCEL_ENV=production. Keep SUPABASE_SECRET_KEY server-side and verify it for the later private-media retrieval route. Exact missing values need to be checked in Vercel Settings; they were not visible in this diagnostic.
2. **Secondary: direct Vercel static image paths are absent.** The project intentionally excludes the local product archive from Vercel and the public renderer uses private Storage media IDs. Keep the archive private unless an exact image has approved publication rights. Restore the API data path first; do not expose the full image folder as a shortcut.
3. **For any newly uploaded image:** confirm it was attached and saved, the product is visible, and an independent SUPER_ADMIN approval is recorded. A pending or unattached media object is intentionally withheld from public responses.
4. **Deployment configuration:** confirm the Vercel dashboard's active build/output/routing settings. If repository configuration is intended to drive them, prepare a supported Vercel configuration file in a separate approved change. This is a deployment review issue; it was not changed here.

## Files that may need later changes

- Vercel environment configuration (owner-managed; no repository file identified for its private values).
- vercel.mjs or a supported replacement configuration file, if owner review confirms the repository should control deployment settings.
- If a product has not completed the approval flow: js/admin/product-management.js for clearer status feedback; application code/schema should only be changed after separate review.
- services/api/config.mjs, services/api/public-catalogue.mjs, and services/api/product-media.mjs only if post-configuration testing identifies a code defect. The current catalogue endpoint fails before reaching those data paths.
- No image file should be moved, renamed, compressed, deleted, or included in the public deployment as part of this fix without separate approval.

## Tests required after an approved repair

1. Confirm the public products endpoint returns 200 JSON from the intended environment without exposing environment values.
2. In a real browser, open the catalogue and the CP-UNC-DA21L3C-Q details route on both published hosts; inspect Console and Network.
3. Confirm visible products include only publishable media IDs and that each image API URL returns 200 with an image MIME type and non-zero naturalWidth.
4. Confirm unapproved, unattached, archived, or withdrawn media remains unavailable publicly.
5. Verify the GitHub Pages cross-origin request remains permitted and the /Vision-Tech/ base prefix does not appear in Vercel API paths.
6. Verify Vercel production and preview environments target their intended separate Supabase projects, then review deployment logs and the effective Vercel configuration.

**Conclusion:** GitHub contains the product image files and GitHub Pages serves all of them. The local image paths are case-correct. The current published catalogue failure is confirmed at the Vercel products API configuration gate (503), which prevents the frontend from receiving products and image IDs. Vercel also does not serve the local archive as static files (404), by explicit exclusion. No fix was implemented; wait for owner review before making changes.

## Follow-up verification — 2026-12-11

The read-only Vercel project inspection and local tests are documented in [PUBLISHED_CATALOGUE_API_503_REPAIR_REPORT.md](PUBLISHED_CATALOGUE_API_503_REPAIR_REPORT.md).

Corrections and new evidence:

- The earlier statement that `vercel.mjs` is unsupported is incorrect under current Vercel documentation. Programmatic config supports `.mjs` with a named `config` export; this repository has that export. The deployed API response also confirms that `/api/public/products` reaches a handler.
- The Vercel project’s environment-variable listing returned zero configured entries and zero hidden Production entries. This confirms `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (or its legacy `SUPABASE_ANON_KEY` fallback) are absent from the Vercel project settings. The server-only `SUPABASE_SECRET_KEY` is also absent, so private image delivery would remain unavailable after the product-list guard is fixed unless it is configured.
- Vercel metadata identifies `vision-tech-chi.vercel.app` as an alias of a READY Production deployment from Git branch `main`, commit `c1d9d9a44278d8bfe7994f8a130633bb3e087621`. Source at that exact commit contains the same catalogue guard and published-product filter as the local route.
- Local mocked catalogue/routing tests passed 7/7. No Vercel settings or Supabase data were changed, and no deployment was made.
