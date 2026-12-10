# Supabase migration plan

Phase 1 · 24 November 2026 · **Implementation proposal only.** Move application compute while preserving the existing staging project and all ten applied migration versions.

## Verified facts

The Supabase management API identified VisionTech-Staging in Sydney, healthy, ref `fszrsispjxunckknphaw`. The Edge Function inventory was empty. Read-only SQL returned 19/19 visible products, zero retired products, zero media attachments/products with attached IDs, zero registry and published-media rows, a private product-media bucket with zero objects, zero profiles and zero enquiries. No ordinary public application tables lacked RLS. Neither `pg_cron` nor `pg_net` was installed on this staging database. These checks say nothing about backups or a live production project.

| Applied version | File suffix | Dependency to preserve |
| --- | --- | --- |
| 202611120001 | secure_admin.sql | Auth profile trigger, base tables, RLS and RPCs |
| 202611120002 | enquiry_lifecycle.sql | Assignment, follow-up/status and enquiry activity |
| 20261112170000 | security_hardening.sql | Hardened roles, grants and enquiry controls |
| 20261116130000 | enquiry_sequence_privileges.sql | Enquiry sequence permissions |
| 20261116130100 | optional_enquiry_email.sql | Contact submission with optional email |
| 20261122000100 | staff_activity_access.sql | Restrictive active-account activity policy |
| 20261122000150 | atomic_enquiry_updates.sql | Atomic authorization on status/follow-up writes |
| 20261122000200 | notification_delivery.sql | Notification isolation, queue, leases, retry and follow-up deduplication |
| 20261122000300 | product_editor.sql | Versioned product save and protected lifecycle |
| 20261123000100 | product_media_security.sql | Private objects, rights review, registry and public projection |

The ordered ledger matched local version prefixes. No byte-level remote SQL comparison was performed. Preserve mixed historical prefix lengths, row IDs, sequences, model codes, archive flags and enquiry references. [Original migrations](../supabase/migrations) · [Earlier staging product verification](PRODUCT_MANAGEMENT_STAGING_VERIFICATION_REPORT.md)

## Code-based observations

KEEP existing Auth, relational schema, RPCs, RLS, private Storage, JS UI and tests. REPLACE transport, session persistence, process-local throttles and polling. VERIFY a bounded Edge image decoder and multi-instance session refresh. BLOCKED items include independent recovery and operator/administrator decisions. REMOVE the local importer from hosted distribution only. Detailed disposition and tests per operation are in the [dependency inventory](RENDER_DEPENDENCY_INVENTORY.md).

## Recommended implementation sequence and acceptance gates

1. **Establish the recovery point and release boundary.** Record a fresh read-only inventory of ledger, grants, policies, model set, row counts, media hashes and bucket privacy. Export a consistent database snapshot including needed identities, profiles, sequences, ledger information, grants and audit data using a supported operator workflow. Pair it with a private Storage byte manifest. Explicitly inventory managed Auth/Storage schemas and external settings that default dumps exclude. Encrypt and restore on an isolated same-version Supabase instance with mail/schedulers disabled. Verify model links, auth/profile relationships, rights and negative authorization. Keep an independent restic repository/key and name a custodian. Record measured recovery time and maximum acceptable data loss. Until this passes, avoid a hosted cutover.
2. **Create an isolated Pages shell and API routing contract.** Fix the known static packaging defects. Scope previews, noindex, route matching, error handling, editor gate and trusted client headers. Use a fixed allowlisted upstream and protect direct Edge invocation. Validate a public health/read path first. Keep the current Git production publishing paths separate.
3. **Move identity and abuse controls.** Prototype plain-JS Supabase Edge handlers backed by private durable session and rate state. Store only a digest of the high-entropy opaque browser ID. Encrypt provider refresh/access material with a server-held key, bound lifetimes and atomic refresh/revocation. Enforce exact trusted origin, active profile and user-JWT RLS on every protected request. Define separate invite, recovery and admin session purposes. Require explicit review of any new schema, grants and secret rotation plan before deployment. Run auth/staff tests with parallel isolates and direct-to-Edge denials.
4. **Move business APIs in bounded groups.** First public product/service/settings reads and idempotent enquiry intake, then private enquiry operations, staff, overview, activity, notifications and catalogue/content CRUD. Keep existing JSON response envelopes and database transactions. Compare results against the Node implementation on disposable fixtures. Test server-validated fields, assignment races, duplicate submissions, all roles, redactions, signed-out/disabled access and stale edits. An import/seed is unnecessary.
5. **Replace scheduled processing.** Review a staging-only schedule and credential plan for Cron plus an authenticated bounded Edge mail worker. Keep queue claiming and result recording in PostgreSQL. Select polling cadence from required reminder latency and monthly invocation budget. Authorize provider mailbox/domain and test actual receipt separately from provider acceptance. Verify leases, failure/retry, deduplication, missed schedule alerts and paused-project recovery. Disable the previous poller before enabling the replacement.
6. **Prove media parity.** Benchmark a reviewed server-side WASM implementation for JPEG/PNG/WebP at the existing limits. Preserve orientation, frame and pixel checks, original bytes, immutable hashes and publication checks. Keep the editor disabled on benchmark failure. A trusted independently operated processor may reuse Pillow if the owner accepts its cost/uptime. Verify separate reviewer, withdrawal, per-request cache behavior, partial registration, retries and orphan reconciliation. Do not approve real photos to test this.
7. **Run the handover and release rehearsal.** On a staging HTTPS origin, exercise all roles and the full customer-to-staff workflow, check all 19 detail/enquiry links and mobile/tablet/desktop layouts, run quota and failure drills, and restore matching DB plus image bytes with the custodian. Demonstrate an ADMIN completing routine catalogue/service/enquiry operations, an independent SUPER_ADMIN reviewing synthetic media and an operator recovering from failure. Record access, alerts, billing owner, acceptance evidence and cleanup. Obtain separate approval before any production DNS, Git deployment change or editor activation.

## Untested assumptions and blockers

The proposed same-origin adapter, new durable session store, Cron invocation, codec and account-specific quotas have no hosted parity evidence. No permanent manager/reviewer profiles currently exist. Hero, About, footer and the service definition taxonomy are still source-managed. Agree whether staff need day-to-day editing of those surfaces before declaring handover complete.

For recovery from a failed cutover, stop new writers and mail consumers, preserve any queued work and determine which component last acknowledged writes. Re-route to a previously verified compatible application deployment only under release authorization. Never roll the database back over newly accepted enquiries to reverse an API deployment. Validate unique event IDs, sessions and catalogue state before resuming writes; retain old source and historical migrations.
