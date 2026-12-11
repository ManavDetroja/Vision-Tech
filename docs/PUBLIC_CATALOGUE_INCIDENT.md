# Public product catalogue incident

10 December 2026 · Local repair verified. The published storefront still fails.

## Production observations

| Surface | Browser or network evidence |
| --- | --- |
| GitHub Pages catalogue | `GET https://manavdetroja.github.io/Vision-Tech/products.html` returned 200. Its module requested `https://manavdetroja.github.io/api/public/products` and received a 404 HTML page. Chromium displayed “Catalogue unavailable”, with zero cards and zero product-image requests. The observed page made zero loopback requests and raised zero uncaught JavaScript exceptions. |
| GitHub Pages homepage and detail | Featured products reported temporary unavailability after the same 404. The CP-E31Q detail page reported that the published catalogue could not be loaded. The mobile listing reproduced the same failure. |
| Repository’s advertised Vercel website | `https://vision-tech-chi.vercel.app/products.html` returned 200. `GET /api/public/products` returned HTTP 404, text/plain, with `X-Vercel-Error: NOT_FOUND`. No product photo request followed. Both hosts served the same pre-fix public loader as local HEAD. |
| Hosted admin check | The public admin products shell loaded on Pages, then its `/api/auth/session` call returned 404. Authenticated hosted product management remains unverified. This catalogue repair exposes only public reads. |
| Custom domain | Chromium reported `net::ERR_NAME_NOT_RESOLVED`. Public DNS returned NXDOMAIN for the apex and www. NS and SOA lookups at the apex returned the parent .in SOA. The registry lists an existing registration through November 2027, nameservers and the registrar-set status `client hold`. The registrar must establish the reason for the hold and clear it. Changing the application or adding a repository CNAME cannot lift it. [Registry record](https://rdap.nixiregistry.in/rdap/domain/visiontechsolutionmorbi.in) · [ICANN status definitions](https://www.icann.org/resources/pages/epp-status-codes-2014-06-16-en) |

## Cause and publication boundary

The homepage, listing and detail page import the same product collection. The existing production configuration left the API origin empty and expected a same-origin Node backend. GitHub Pages serves static files. The project directory prefix does not give it a Node runtime. The backend route existed in `services/admin-api.mjs` but the repository had no matching Vercel function entry point. The observed errors occurred at the hosts before any PostgREST query, Storage retrieval, or authentication decision. An incorrect production Supabase credential cannot be inferred from these responses.

GitHub's public repository metadata identifies the Vercel site as the project homepage. Using it as the catalogue API host is a proposed deployment choice. No operating production API origin was identified. Before this patch only the exact local Live Server origin used port 4175. During testing port 5500 was available and 4175 was offline. The same public JavaScript file on both live hosts matched the pre-fix source. [Repository metadata](https://api.github.com/repos/ManavDetroja/Vision-Tech)

## Local repair

- The Pages frontend selects the proposed Vercel origin for catalogue GETs and approved image URLs. The hostname and project path must both match. Vercel and other hosted origins continue to use same-origin URLs by default. Local archive preview remains restricted to loopback.
- The Node process and two Vercel entries share a public catalogue handler. The listing requires the database URL and publishable key. It reads visible products using the anonymous database identity and returns the fields needed by the storefront. A missing mail, admin or private image credential cannot prevent the product list from loading.
- Image selection must match the model and the approved, attached image IDs in the `published_product_media` view. A failed media-index query suppresses the images, keeps the catalogue visible and logs a warning. The existing image delivery code rechecks publication for each request, reads from the private bucket, verifies the byte hash, and returns a non-cacheable image. Public clients receive no privileged credentials.
- The Pages browser uses credential-free requests and receives a CORS header for its origin. Loading, zero published products, zero search results and request failure have distinct displays. Retry reloads the current page. Diagnostics give the public route and a bounded status or failure category.
- Relevant migrations were inspected. `products_read_published` permits anonymous reads of visible rows. The media view requires approval, visibility, model match and attachment. The implementation requires no migration, bucket change or RLS change.

## Verification

| Check | Result |
| --- | --- |
| Current Node regression suite | 98 passed, 0 failed, 0 skipped. Includes catalogue routing, publication and private media handling, isolated admin product validation and the browser file-picker workflow. |
| Real staging reads | The local handler using only the staging publishable key returned all 19 intended models. A separate anonymous query to the public media view returned HTTP 200 and zero rows. A scoped read of staging metadata confirmed one registered media record and a private `visiontech-product-media` bucket. Registration alone does not make an image deliverable. |
| Browser rehearsal | Chromium loaded the actual frontend files under a simulated Pages origin with the local handler’s response from staging. At 390 and 1366 px the catalogue rendered 19 models and 19 labelled placeholders, including after refresh. Search for CP-E31Q returned one model. IP cameras returned seven and the Dome subcategory returned three. All 19 details matched the selected model. Homepage featured state, empty catalogue, server failure and retry passed. Zero uncaught page errors. This was a local origin simulation. |
| Archive preview | On the existing Live Server, all 39 mapped local files across 18 models returned HTTP 200, matched disk bytes and decoded at each of the two viewport widths after catalogue reload. CP-E31Q retained its placeholder. These are local archive checks and establish neither a public delivery URL nor commercial permission. |
| Public images | The broken public sites issued zero product-image requests. Staging yielded zero publishable image IDs across all 19 models. Consequently there was no real public product-photo URL to verify for a customer. The isolated handler test exercised an approved ID and a withheld ID against test storage. |
| Hosted verification limits | No authenticated Vercel project configuration or production database identity was available. Production variable presence, live product count, image approvals, and Vercel execution of the patched functions are unverified. No production or staging state was changed. |

## Approval and release order

1. Confirm the production Supabase project identity and approve the existing Vercel project as the API host. The only project checked here was VisionTech-Staging. Keep credentials in Vercel's server-side environment.
2. For listings, configure or confirm `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` for the selected production database. The existing `SUPABASE_ANON_KEY` alternative also works. For approved private photographs the existing delivery implementation also requires server-only `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY`. Keep private image delivery unconfigured if that credential has not been approved.
3. After deployment approval, publish the two Vercel functions from the repository root. Check that GET /api/public/products returns 200 JSON from the intended database and permits the Pages origin. Validate returned model IDs and each published photo, then publish the frontend on Pages. Verify desktop and phone listing, search, details, refresh and image withdrawal against the actual URLs.
4. Restore custom-domain delegation through the registrar independently. Verify DNS and TLS before assigning the domain to the storefront. No DNS change is required to restore the existing github.io storefront.

## Files

`api/package.json`, `api/public/products.js`, `api/public/product-images/[id].js`, `services/api/public-catalogue.mjs`, `services/admin-api.mjs`, `services/api/config.mjs`, `services/api/product-media.mjs`, `js/data/public-content.js`, `js/data/products.js`, `js/components/product-image.js`, `js/features/catalogue.js`, `products.html`, `product-details.html`, `services/tests/public-catalogue.test.mjs`, and this report.
