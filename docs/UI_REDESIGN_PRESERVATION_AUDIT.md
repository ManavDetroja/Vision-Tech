# UI Redesign Preservation Audit

**Scope:** public-site and admin presentation improvements. No business rules, database, hosted settings, authentication, or product records are changed.

## Existing structure and behavior inspected

| Area | Existing implementation to preserve |
| --- | --- |
| Public entry pages | `index.html`, `products.html`, `product-details.html`, `services.html`, `about.html`, `contact.html` |
| Shared navigation and footer | `js/components/layout.js`; current-page navigation state, mobile menu, Escape handling, relative site-root links |
| Homepage | `js/features/home.js`; existing hero, service/category sections, logo and enquiry links |
| Catalogue | `js/features/catalogue.js`; current published data source, model search, category/subcategory/resolution filters, sort, clear controls, count, empty and unavailable states |
| Product details | `js/features/product-details.js`; model query route, breadcrumb, specifications, verified-source labels, enquiry links, related products and publication-gated gallery |
| Services/About/Contact | `js/features/services.js`, `about.js`, `contact.js`; current page content and enquiry form behavior |
| Branding | Existing VisionTech logo at `assets/images/logo/visiontech-vt-logo.png`; retain the file and its references unchanged |
| Product media security | `js/components/product-image.js` only creates `/api/public/product-images/<uuid>` paths from `publishedMedia`. This publication-checked delivery behavior must remain intact. |
| Admin shell | `js/admin/app.js`; authentication/session handling and role-filtered navigation remain unchanged. The authenticated shell adds the shared theme control; login, invitation, reset and import use the same theme module. |

## Catalogue and image evidence

- Local public catalogue fallback source contains 19 product records in six established categories.
- The latest checked-in staging seed verification report records 19 products, zero attached/approved/published media rows, and placeholder rendering for all 19 as of 23 November 2026. This is historical report evidence, not a fresh hosted query.
- Local archival image metadata marks reuse permission `PERMISSION_PENDING`; those files must remain unpublished and will not be used by the public fallback.
- The three retired models remain excluded from the 19-record catalogue.
- Current code renders a category illustration labelled “Illustrative category image / Not a photo of [model]” when no approved media exists. Broken media requests fall back to that illustration.

## UI baseline

- Shared palette and responsive rules already exist, including a mobile navigation menu and reduced-motion support.
- Public pages retain their white-and-blue light theme and now share one persistent light/dark preference. A synchronous bootstrap applies the saved theme before CSS paints.
- Public pages load the shared redesign stylesheet after route styles. Admin pages load responsive styles before the final redesign stylesheet.
- This checkout contains unrelated pre-existing modified and untracked files. They are outside this task and must be preserved.

## Preservation and verification boundaries

- Add presentation-only CSS, a UI preference toggle, and generic labelled category SVG illustrations.
- Keep the navigation destinations, search/filter behavior, form endpoints/validation, model identifiers, product data, and API calls unchanged.
- Do not publish local archival product photos, upload media, change Supabase, or deploy.
- Verify all 19 fallback records, local asset paths, route/source syntax, and mobile/tablet/desktop rendering where a local browser is available.

## Continuation verification — 9 December 2026

- The pre-paint theme bootstrap is present on all six public pages and all fourteen admin pages. Ten authenticated admin pages receive the toggle in the existing app shell; login, invitation, password-reset and import pages have a standalone toggle.
- The catalogue CSS keeps two product columns at 360–470 px and changes to one column only at 320–350 px. CSS rules cover 320, 360, 375, 390, 397, 412 and 430 px; actual viewport rendering was not browser-tested.
- The local product data contains zero explicit featured flags and zero published media IDs. The featured-products section therefore displays an honest empty state until an administrator selects products; no product rankings or photos were fabricated.
- A mocked Live Server static-fallback test loaded 19 product records, kept all three retired models excluded, exercised the image error fallback, retained the publication-gated image URL and checked saved theme accessibility/persistence state.
- All 52 raster files in `assets/images/products/` decoded successfully. They remain archival, and this byte-level check does not establish exact model identity or commercial use rights.
- Browser rendering, console/network inspection and screenshots remain blocked by the local-origin browser policy. No visual browser sign-off is claimed.
