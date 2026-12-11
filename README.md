# VisionTech Solutions™

Static website foundation for **VisionTech Solutions™** — *SMART SECURITY. TRUSTED SOLUTIONS.*

The premium commercial website uses the approved transparent logo in `assets/images/logo/visiontech-vt-logo.png`; the supplied source remains untouched at the project root. Public pages use a shared static JSON catalogue that can be updated through the local CP PLUS importer after an administrator reviews and approves a matching result.

## Run locally

1. Open `C:\Vision Tech` in VS Code.
2. Install/use the VS Code **Live Server** extension if it is not already available.
3. Open `index.html` and select **Go Live**. For admin and enquiry testing, start the guarded API from this repository with `node --env-file=.env scripts/start-local-enquiry-api.mjs`. Use the exact frontend origin `http://127.0.0.1:5500`.
4. To run both the frontend and API from one terminal instead, use `node --env-file=.env scripts/start-local-enquiry-api.mjs --site`. Keep the terminal open. Open `http://127.0.0.1:5500/admin/index.html`. `http://127.0.0.1:4175/api/health` reports database connectivity. Email verification has additional configuration requirements.

No frontend install, build step, package manager, or framework is required. The optional product importer uses Node's built-in modules only.

## Optional CP PLUS importer

See [docs/CPPLUS_IMPORTER.md](docs/CPPLUS_IMPORTER.md) for setup. The importer requires a separate local Node process for official-source lookups and approved catalogue writes. Approval requires an environment token; product image permission remains pending until commercial use is documented. The root `index.html` works independently through Live Server.

## Private admin and customer enquiries

The admin UI and Supabase-backed Node API are an optional deployment foundation; Live Server alone does not provide persistence, sign-in, authorization, or email. Review [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), [docs/SECURITY.md](docs/SECURITY.md), [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md), and [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md). Configure credentials only in the server secret store. Until configured, public enquiries are not transmitted or saved and the admin dashboard is unavailable.

## Structure

```text
index.html                 Public entry point
products.html              Public product shell
product-details.html       Public product detail shell
services.html              Public services shell
about.html                 Public about shell
contact.html               Public contact shell
admin/                     Static admin shells
assets/                    Approved images and icons
css/                       Shared, homepage, responsive, animation, and admin styles
js/                        ES modules, components, data, features, utilities
services/                  Optional local CP PLUS importer utility
docs/                      Project records and checkpoint notes
```

## Content policy

Do not add product details, pricing, contact information, customer claims, awards, dealer status, or business statistics unless supplied or explicitly approved. See [docs/PROJECT_SPEC.md](docs/PROJECT_SPEC.md) and [docs/CODEX_PROGRESS.md](docs/CODEX_PROGRESS.md).

## Product image milestone status

The first recovered product gallery is for CP-UNC-DA21L3C-Q. Six unique official gallery images are stored locally and wired into its catalogue/detail views; commercial reuse permission remains unconfirmed. The remaining 21 models were audited: 18 exact official pages expose 42 image URL references, but CP PLUS robots.txt disallows the `/prodassets/` paths and three exact model pages remain unresolved. No other product images were downloaded. See [docs/PRODUCT_IMAGE_RECOVERY_REPORT.md](docs/PRODUCT_IMAGE_RECOVERY_REPORT.md) for the per-model results and browser verification limits. The guarded local importer is [services/product-image-importer.mjs](services/product-image-importer.mjs).

## Product image display diagnostic

The original all-product baseline is [docs/PRODUCT_IMAGE_DISPLAY_DIAGNOSTIC.md](docs/PRODUCT_IMAGE_DISPLAY_DIAGNOSTIC.md); its no-image findings predate the CP-UNC-DA21L3C-Q recovery. The current exact-model result is in [docs/PRODUCT_IMAGE_RECOVERY_REPORT.md](docs/PRODUCT_IMAGE_RECOVERY_REPORT.md). Do not treat the first image's owner-directed display marker as commercial reuse permission.
