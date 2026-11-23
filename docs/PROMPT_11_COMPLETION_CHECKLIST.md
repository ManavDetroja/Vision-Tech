# Prompt 11 acceptance checklist

**Overall status: INCOMPLETE — external hosting, independent backup and permanent reviewer pending.**

On 23 November 2026, local main, origin/main and the live GitHub main ref matched `9671bc9e4f984addd752b47cc24334c807fe0c5b`. The released source, reports, staging configuration and all ten migrations are committed. The checkout was clean at the start of this review.

| Category | Evidence and disposition |
| --- | --- |
| A — Verified on staging | Real disposable role logins, product create/edit/publish/archive/restore, private uploads and previews, image replacement, independent synthetic review, audited withdrawal, denial, catalogue integrity and cleanup. API ingress was local; Supabase Auth, database and Storage were hosted. |
| A — Verified in browser with staging data | Authenticated editor search and edit dialog at 375, 768 and 1440 px. All 19 published product detail routes, placeholders and enquiry prefills on a clean second run. |
| B — Implemented, external configuration pending | Single-instance Linux web service, static packaging, staging target guard, closed-by-default editor, existing supported content fields, client-encrypted backup workflow, retention and scheduled recovery verification. |
| C — Owner action | Approve staging compute and release access, independent backup destination and key custody, and the separate permanent manager/reviewer identities. |
| D — Outside existing content schema | Hero, About and footer text are source-managed. There is no arbitrary hosted content editor or approval to create new public contact details. |
| E — External acceptance blocked | Public HTTPS host deployment and ingress tests, independent account backup/restore, real custodian recovery and ordinary hosted editor activation. |

## Consolidated owner decision

Use the [final owner configuration plan](PROMPT_11_FINAL_OWNER_CONFIGURATION_PLAN.md) for the single decision list, region and cost estimates, environment variable names, role assignments and external acceptance checks. GitHub source handoff is complete. The remaining blockers are approval and configuration of the Render service, a verified B2 recovery through the independent custodian, and assignment of the permanent manager and reviewer.

After provisioning, test through the public staging HTTPS boundary and restore from the independent account with the custodian. Enable normal hosted editor access only after those checks pass. There is no pending migration. [Implementation](PRODUCT_MANAGEMENT_FINAL_IMPLEMENTATION_REPORT.md) · [Test results](PRODUCT_MANAGEMENT_FINAL_TEST_REPORT.md) · [Hosting](PRODUCT_IMAGE_HOSTING_FINAL_REPORT.md) · [Backup](PRODUCT_IMAGE_BACKUP_FINAL_REPORT.md) · [Rights workflow](PRODUCT_RIGHTS_APPROVAL_WORKFLOW.md)

## Current checkpoint on 23 November 2026

**PARTIALLY COMPLETE.** Fresh checks passed for 48 Node tests, all 19 staging catalogue payloads and placeholders, 42 original archive hashes and a local restic restore with two negative integrity checks. Previously passed browser and disposable database workflows retain their original test dates and scope. Hosted Render ingress, independent B2 recovery, scheduled alerts and permanent role assignments remain open.

The latest pushed docs commit triggered Vercel and GitHub Pages. The Vercel Production environment and active branch controls remain unverified. Documentation updates are held locally while the owner reviews both publishing paths. The owner requested preparation only for one Singapore instance with a proposed US$10/month maximum. The [single approval sheet](PROMPT_11_FINAL_OWNER_CONFIGURATION_PLAN.md) records the read-only evidence, billing limits, proposed US West B2 arrangement and minimum permissions for each of the five responsibilities.
