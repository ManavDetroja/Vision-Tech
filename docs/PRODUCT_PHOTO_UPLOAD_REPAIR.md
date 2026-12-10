# Catalogue photo upload repair

**Result on 9 December 2026: 35 isolated tests passed, 0 failed, 0 skipped.** Headless Microsoft Edge uploaded a JPEG, PNG and WebP from the real admin product editor. The test compared the original bytes from each file picker submission with the bytes received at the private Storage HTTP boundary, then decoded each private JPEG preview in the browser.

## Reproduced failure

In this checkout the API's environment had no `VISIONTECH_PYTHON` override. The original decoder launched `python -I services/api/product-photo.py FORMAT`. Windows resolved `python` to its Microsoft Store app execution alias. It exited **9009** and produced zero output for each valid file. The old Node close handler converted every nonzero exit into HTTP 422, “Unable to decode this photograph.” The failure occurred before Pillow read the file and before the first Storage request. The older importer virtual environment also exited 103 because its Python 3.12 base installation was missing.

| Original decoder probe | Input size | Default Windows launcher | Same input with working Pillow |
| --- | ---: | --- | --- |
| JPEG | 637 bytes | Exit 9009 | Exit 0, 24 × 16 preview |
| PNG | 92 bytes | Exit 9009 | Exit 0, 24 × 16 preview |
| WebP | 74 bytes | Exit 9009 | Exit 0, 24 × 16 preview |

These probes establish a failure that affects valid files under the local configuration. The user's original file, running API process environment and hosted logs were outside the rehearsal.

## Changes

| File | Change |
| --- | --- |
| `services/api/product-management.mjs` | Respect an explicit interpreter override, then look for the project's local virtual environment in development. Fall back to the system interpreter. Distinguish image validation errors from an unavailable processor, bound subprocess output and validate the preview before registration. Reject noncanonical base64. |
| `services/api/product-photo.py` | Check the required codecs, identify the actual format, verify and load the image, enforce the single-frame and pixel limits, and report distinct validation outcomes. Finish encoding the metadata-free JPEG before emitting dimensions and preview bytes. |
| `js/admin/product-management.js` | Give specific feedback for unsupported files, size and missing confirmation. The browser sends the selected File's original bytes via FileReader. A recognized suffix supplies a MIME hint only if the browser supplies none. The server still verifies content. |
| `services/tests/product-photo-upload.test.mjs` | Exercise the real router, session/permission checks, image processor, Storage client, metadata registration and preview route against a disposable loopback provider. Includes the Edge file-picker test. |
| `docs/PRODUCT_PHOTO_UPLOAD_REPAIR.md` | Records the reproduction, environment setup, verification and limits. |

A new Git-ignored `.venv` in this checkout uses the available local Python 3.12.14 installation and its Pillow 13.0.0 package via system site packages. JPEG, zlib/PNG and WebP codecs were checked under Python's isolated mode. This environment depends on that base interpreter remaining installed. On another API host, use a virtual environment with Pillow and these codecs installed, or set the server-side `VISIONTECH_PYTHON` to its interpreter. The existing staging Dockerfile selects `/usr/bin/python3` and installs `python3-pil`.

## Upload and Storage contract

- The UI posts JSON with the confirmed exact model, MIME type and base64 file bytes. The server limits the JSON envelope to 5,700,000 bytes, original files to 4 MiB and decoded images to 12,000,000 pixels. It accepts single-frame JPEG, PNG and WebP. Output retains the aspect ratio and fits within 1800 × 1800 pixels. The frontend and backend never change an unsupported file's extension to make it pass.
- The application requires an active ADMIN or SUPER_ADMIN session and the expected request origin. Original bytes are hashed and kept in their original format. The separately encoded JPEG has its own hash and object key. Both Storage requests use server-side credentials and disable upserts. Retries can reuse existing objects only after digest verification.
- The existing `20261123000100_product_media_security.sql` defines the private `visiontech-product-media` bucket, an 8 MiB object ceiling, the three allowed MIME types, and a restrictive object policy for anonymous and authenticated clients. Registration stores both hashes and sizes, original MIME, derivative dimensions, model and uploader. Its trigger requires an active manager and the row starts unapproved. Public delivery checks the published-media view. SQL, RLS, bucket policies and approval logic received no changes.

## Isolated verification

| Suite | Passed | Coverage |
| --- | ---: | --- |
| Photo upload | 21 | Each supported format, exact original and preview hashes, dimensions, proportional resize, duplicate retry, unapproved public denial, malformed input, size and pixel limits, animation, media-type mismatch, missing confirmation, unavailable processor, Storage failure, session/role/origin rejection, browser file picker and preview |
| Product-management regression | 8 | Model exclusions, catalogue validation, source requirements and gallery restrictions |
| Admin authorization regression | 6 | Session and role restrictions, staff and product operations |
| **Total** | **35** | **0 failed, 0 skipped** |

The browser used the actual admin page, JavaScript, loopback Node API, real Pillow subprocess and synthetic images. The disposable provider implemented the Auth, PostgREST and Storage HTTP responses in memory. The test also verified that anonymous reads of an unapproved preview returned 404 and that invalid uploads generated no Storage writes. Docker Desktop tooling was unavailable in this environment. A real Supabase Storage service, hosted bucket state, hosted RLS enforcement and production hosting limits were not exercised in this run.

To repeat from the project root, set `VT_PLAYWRIGHT_MODULE` to an installed `playwright-core` module and `VT_BROWSER_EXECUTABLE` to its compatible Chromium or Edge executable. Then run:

```powershell
node --test services/tests/product-photo-upload.test.mjs services/tests/product-management.test.mjs services/tests/admin-audit.test.mjs
```

For this checkout, the interpreter can be checked independently of the API:

```powershell
.\.venv\Scripts\python.exe -I -c "from PIL import features; print(features.check('jpg'), features.check('zlib'), features.check('webp'))"
```

The existing listener on port 4175 was left running. Restart the local API using its usual startup command to load the revised Node module, then reopen the editor. All test writes used synthetic data on ephemeral loopback servers. No product records, existing images, hosted configuration or remote deployments were changed.
