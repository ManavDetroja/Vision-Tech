# Product Image Coverage Report

**Historical report.** The subsequent repair and current results are recorded in [Website redesign and verification](WEBSITE_REDESIGN_VERIFICATION.md).

**Scope:** public catalogue, detail-page and related-product image display. No original product images, product records, Supabase objects, or hosted publication settings were changed.

## Coverage summary

| Measure | Result | Evidence / qualification |
| --- | ---: | --- |
| Local catalogue records reviewed | 19 | `js/data/products.json`; records span six existing categories. |
| Retired products in local catalogue | 0 | Checked exact retired model list: CP-Z42Q, CP-UNC-DA41L3C-Q2, CP-DNW-HPU8G2-6-V3. |
| Raster files found under product image assets | 52 | Counted in `assets/images/products/`; all decoded with System.Drawing and reported non-zero dimensions. |
| Raster files that failed decoding | 0 | File decoding verifies image bytes only; not exact-model identity, permission, or browser display. |
| Local archival image paths referenced | 19/19 exist | Path existence only. This does not re-verify model identity or usage rights. |
| Archival image records marked permission pending | 19/19 | `image.permissionStatus` in the local catalogue. None are rendered by the public fallback. |
| Products with an approved/published local media ID | 0/19 | The local static product data contains no `publishedMedia` IDs. |
| Authentic published product photos | 0 in the latest dated staging evidence | The staging verification report dated 23 November 2026 recorded zero attachments, approved media, published media, or Storage objects for the 19 seeded records. This was not refreshed against staging on 9 December. |
| Model records with labelled illustrative fallback | 19/19 | Renderer output checked for every local record; the label says it is not a photo of that model. |
| New category illustration assets | 6 SVGs | Generic category artwork only: IP camera, Wi-Fi camera, 4G camera, solar kit, NVR and PoE switch. |
| Model-specific product photos generated or enhanced | 0 | No AI or photo-editing substitutes were created. |
| Hosted image uploads in this milestone | 0 | No Storage upload or hosted configuration was attempted. |

## Per-product coverage

All rows below use a category illustration in the static catalogue experience. Local archive files are not used because their commercial permission remains pending. No assertion is made that a local archive filename alone proves the photograph depicts the exact model.

The acquisition manifest specifically records CP-E31Q as `COMPLETE_DUPLICATES_ONLY`, with the duplicate matching `CP-E21Q_01.png` and no unique downloaded file. Its official-page alt text is not enough to verify that the shared photograph is visually correct for CP-E31Q. That model remains on an illustration until identity and reuse rights are confirmed.

| Exact model | Category | Local archive path | Rights status | Public display |
| --- | --- | --- | --- | --- |
| CP-UNC-DA21L3C-Q | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-UNC-DA21L3B-LQ | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-UNC-DA61L3C-LQ | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-UNC-TA21L3C-Q | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-UNC-TA21L3B-LQ | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-UNC-TA41L3C-D-Q2 | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-UNC-TA61L3C-LQ | IP Cameras | Exists; archive only | Permission pending | Labelled IP camera illustration |
| CP-E21Q | Wi-Fi Cameras | Exists; archive only | Permission pending | Labelled Wi-Fi camera illustration |
| CP-E31Q | Wi-Fi Cameras | Points to shared CP-E21Q archive image; identity unverified | Permission pending | Labelled Wi-Fi camera illustration |
| EZ-M32T | 4G Cameras | Exists; archive only | Permission pending | Labelled 4G camera illustration |
| EZ-R33T | 4G Cameras | Exists; archive only | Permission pending | Labelled 4G camera illustration |
| EZ-S35T | 4G Cameras | Exists; archive only | Permission pending | Labelled 4G camera illustration |
| CP-SL06K | Solar Products | Exists; archive only | Permission pending | Labelled solar security illustration |
| CP-UNR-104F1 | NVR | Exists; archive only | Permission pending | Labelled NVR illustration |
| CP-UNR-4K2081-V4 | NVR | Exists; archive only | Permission pending | Labelled NVR illustration |
| CP-UNR-4K2162-V3 | NVR | Exists; archive only | Permission pending | Labelled NVR illustration |
| CP-UNR-4K4322-V4 | NVR | Exists; archive only | Permission pending | Labelled NVR illustration |
| CP-ANW-HP4H2-N65 | PoE Switches | Exists; archive only | Permission pending | Labelled PoE switch illustration |
| CP-ANW-HPU8H2-N12 | PoE Switches | Exists; archive only | Permission pending | Labelled PoE switch illustration |

## Display and failure handling

- The website continues to derive real product image URLs only from `publishedMedia` UUIDs and `/api/public/product-images/<uuid>`.
- With no published media ID, the UI now shows a local category illustration and a visible “Illustrative category image / Not a photo of [model]” label.
- If a published image request fails, the card and related-product renderer replaces the failed image with the same clearly labelled illustration.
- If every image in a product detail gallery fails, its gallery fallback displays the category illustration; it does not invent thumbnails or a model photo.
- In this local static source, no published media URLs were available to make browser image requests for. The error-handler behavior was exercised with a simulated image error; hosted URL delivery was not tested.

## Why the archived product photos do not display

The shared renderer obtains a public image URL only from the product's publication-approved `publishedMedia` identifiers, then uses the existing `/api/public/product-images/<uuid>` endpoint. The archival `image.localPath` property is intentionally not used in product cards or detail pages. Those local files have pending commercial permission, and the source record for CP-E31Q points to the CP-E21Q archive file. The latest repository-hosted staging report dated 23 November 2026 recorded zero attached/approved/published media and zero Storage objects; no fresh staging query was made on 9 December. Therefore category art is the expected safe fallback, and no evidence supports presenting the archive files as public product photos.

## Tests and limitations

- Passed: 19/19 local records have a present local archival path; none are used for public rendering.
- Unverified: local path presence does not prove model identity; CP-E31Q specifically references the CP-E21Q archive image identified as a duplicate in the acquisition manifest.
- Passed: 19/19 renderer outputs contain a valid local SVG path and explicit not-a-model-photo wording.
- Passed: six SVG files parse as XML and have the expected SVG root.
- Passed: 52 product-folder raster files decoded with non-zero dimensions; no exact-model identity or commercial reuse claim is inferred from this.
- Passed: a simulated failed image request switches to the labelled category illustration.
- Passed: a valid published media UUID still maps to the existing publication-checked image endpoint.
- Blocked: browser rendering and viewport testing because browser policy denied navigation to the local origin `http://127.0.0.1:5500`.
- Not tested: current live staging media state, hosted image responses, CDN/cache behavior, or Supabase Storage retrieval. The last recorded hosted result is dated 23 November 2026.

**Approval status:** no product-photo upload or rights approval occurred. Archival product photographs remain unpublished until authorized source/use rights are established and a separately approved upload is performed.
