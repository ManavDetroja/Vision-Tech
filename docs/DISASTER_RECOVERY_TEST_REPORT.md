# Disaster recovery test report

## Stage 3 reader and restore drill

Local only, 28 November 2026. The harness initialized a loopback-only PostgreSQL 17.12 cluster, applied the ten existing SQL migrations to the synthetic platform fixture, and installed the proposed reader grants in that cluster. All twelve application tables contained records. The PostgreSQL sessions used an ephemeral local trust configuration. The harness used public fixture constants for the local Restic and mocked HTTP tests. No real credentials were required.

| Result | Check | Observation |
| --- | --- | --- |
| PASS | Source visibility and full recovery | A separately authenticated owner exported a live snapshot and prepared reference fingerprints. The direct non-owner reader captured the two INSERT archives. After encrypted local Restic/rclone recovery, both archives restored to a fresh database and all 13 relation fingerprints matched the owner, including the ten complete migration rows. The enquiry sequence restored as 321 with is_called true. Relationship, restored Auth trigger, Storage policy and publication/withdrawal assertions passed. |
| PASS | One hidden row | The owner saw two synthetic enquiry notes. A restrictive policy let the reader see only one. The independent comparison rejected capture before a completion manifest existed. Missing reference and mismatched archive digest controls also prevented acceptance. |
| PASS | Required objects and columns | On a separate clone, renaming the enquiry notes table, sequence, migration table, customer phone column, migration version column or Storage user_metadata column caused verification to fail. |
| PASS | Restricted privileges | The reader lacked Auth schema usage. The clone-only verification SQL required SQLSTATE 42501 for 45 no-row INSERT, UPDATE and DELETE statements across 15 relations in a read-write transaction. Successful execution of the block requires every denial. |
| PASS | Storage projections | Two in-scope objects and the private bucket used the approved fields. The fixture included an unrelated bucket/object and an extra ungranted column on each Storage table. Direct SELECT on each internal field was denied. The reader captured 231 synthetic image bytes. |
| PASS | Restore rejection | Withdrawing media changed the target's business data. The same database verifier that had accepted the fresh restore rejected the changed target. Truncated archive, missing object, incorrect local Restic key and damaged ciphertext regressions also passed. |
| PASS | Existing recovery suite | The encrypted read-back, local transport failure, retention and second restore tests passed. Drive quota and HTTP access tests used simulated services. The test stopped its PostgreSQL server and checked removal of its temporary directory. |
| BLOCKED | Hosted operation | No Supabase or Drive connection was made. Hosted role and ledger configuration, an independently operated reference service, real Auth/Storage recovery, hosted digest reproducibility and end-to-end costs remain unverified. |

Final run: four test methods passed in **79.263 seconds**, exit 0. The synthetic bundle was **288,550 bytes**, the encrypted local repository **96,732 bytes**, and the application dump **110,204 bytes**. These sizes include the release and runbook files bundled during the drill. Actionlint 1.7.7 exited 0 and Python parsed all six backup modules.

Run `python -B deploy/backup/test_recovery.py` with PostgreSQL 17.12, Python 3.12.14, Restic 0.18.1 and rclone 1.73.0 on PATH. This rehearsal uses synthetic platform tables. Review SQL separately before provisioning a hosted reader. [Restore commands](BACKUP_OPERATING_GUIDE.md#stage-3-capture-and-restore)

## Phase 2C • Google Drive destination replacement • 28 November 2026

**PASS — local implementation. BLOCKED — hosted acceptance.** Used native PostgreSQL 17.12, Restic 0.18.1 and rclone 1.73.0. Restic communicated with an actual rclone subprocess backed by an isolated local directory. Google OAuth and provider responses were synthetic. No account authorization, real Drive traffic, staging export or cloud upload was part of the drill.

| Status | Check | Evidence |
| --- | --- | --- |
| PASS | Remote configuration and capacity | Generated a private rclone OAuth config using synthetic inputs, and rclone listed the named remote offline. The validator rejected the wrong destination, a shared repository folder, incomplete quota metrics, projected 10 GB usage and a breached 5 GB reserve. The warning path ran at 8 GB. Google folder and quota responses were simulated. |
| PASS | Snapshots, list, integrity and restore | Initialized a disposable Restic v2 repository, backed up the application and ledger archives plus two verified image objects, read back the new manifest, checked encrypted data and restored the full bundle into fresh scratch. Decoded the recovered DB archives and compared every included table's row digest after fresh-target import. |
| PASS | Password, corruption and missing object | Wrong Restic password was rejected. A flipped encrypted pack byte failed the full read of an isolated damaged copy. The original passed. A truncated DB archive failed decoding. A missing registered object prevented the completion manifest. |
| PASS | Failed upload and alert logic | Interrupted the rclone transport at the real Restic backup invocation. The operation failed and the existing snapshot list stayed identical. An injected destination write failure stopped processing before retention. Failure/cancel and success signals were tested against an adapter. Hosted alert delivery remains untested. |
| PASS | Retention | Multiple synthetic same-day snapshots exercised the approved removal branch. The worker previewed the keep list and fully verified repository data before removal. The latest snapshot survived and restored successfully to a second fresh directory. Real 30-day growth and operator pruning remain untested. |
| PASS | Workflow and cleanup | actionlint 1.7.7 exited 0. Four test methods and their integration assertions passed in 40.120 seconds, exit 0. The local PG cluster was stopped and the harness verified its disposable data directory was removed. |
| NOT TESTED | Actual OAuth configured | No owner authorization supplied. Token renewal, real granted scope, private-folder metadata and shared quota still require an approved trial. |
| NOT TESTED | Real Google Drive upload / restoration | Neither operation ran. Verify independently from a second trusted machine with custodian access. |
| NOT TESTED | Supabase Auth recovery | No Auth identity archive was produced. Synthetic UUIDs were supplied separately in the target to exercise application foreign keys. No hosted migration, actual password sign-in or token restoration was claimed. |
| NOT TESTED | Private Supabase Storage API recovery | Original and derivative fixture bytes matched, and the simulated private HTTP adapter passed. Actual hosted object upload, private read and withdrawal still require the designated disposable project. |

**Measured Phase 2C fixture.** Cleartext bundle **255,685 B**, application archive **104,460 B**, two images **231 B** combined and encrypted repository **84,231 B** after the first verified point. No real Drive usage or sustained hosted cost has been measured.

The first attempts identified an unsupported Python file-opening argument and a test assumption that Restic always drops the oldest same-day snapshot. Both were corrected before the final run. An initial PG startup also preceded completion of portable client extraction. No migration files or existing backup repositories were changed.

### Historical Phase 2B and Phase 2 evidence

The S3 and identity-archive results below apply to older runs only.


## Phase 2B local implementation verification — 24 November 2026

**Result: PASS for the local backup and restore pipeline. BLOCKED for independent off-site and hosted Supabase recovery.** The owner recorded infrastructure and custody selection as pending. No hosted backup, staging row export, cloud upload, production change, commit or push was part of this run.

| Status | Check | Observed evidence |
| --- | --- | --- |
| PASS | Native database and recovery-set capture | The checked-in-path harness started a fresh native PostgreSQL 17.12 loopback cluster with synthetic identities, an enquiry, product, role assignments and a synthetic media review. Applied the ten original migration files inside that disposable cluster. Separate PG17 archives shared one exported snapshot. A second database received the restored application, identity rows, ledger and two cross-schema protections. Every table listed in the manifest matched the source by ordered row digest. |
| PASS | Business relationships and publication | SQL joined the restored enquiry to the intended product and its ADMIN assignee. The anonymous publication view returned one approved attachment. After withdrawal by the distinct synthetic SUPER_ADMIN, it returned zero. Restored Auth profile trigger and private-object policy both existed. This was SQL-level verification. |
| PASS | Image and encrypted-file integrity | The worker verified real SHA-256 digests and lengths for the synthetic PNG and JPEG (231 bytes combined), then read the newly written manifest back by snapshot ID, fully read the encrypted repository and restored all archived files to a new directory. A loopback S3 server also accepted the encrypted snapshot and served a fresh read-back/restore. |
| PASS | Local failure detection | Restic rejected the wrong key. A corrupted data pack in a disposable copy failed its full read; the untouched test repository passed. A truncated application archive failed decode. A required missing object prevented the capture completion manifest. The source HTTP adapter correctly propagated a simulated 404 and rejected a service-role token. |
| PASS | Destination refusal and failure reporting | A loopback S3 service returned HTTP 403 on the final snapshot write. The real Restic operation failed, the previously verified snapshot list was preserved and the caller received a failure. An additional injected write error stopped processing before retention. The heartbeat adapter routed failed/cancelled jobs to the failure path, sent successful jobs to the success path, and propagated missing configuration or transport failures. |
| PASS | Workflow and cleanup | actionlint 1.7.7 exited 0 for the new workflow. All four Python modules parsed successfully. The full optional S3 test was enabled. Three unittest methods completed successfully in 36.326 seconds, exit 0. The harness stopped the loopback PG server, shut down the emulator and asserted the temporary drill tree no longer existed. |
| NOT TESTED | Hosted worker, failure delivery and scheduling | GitHub Actions, the Healthchecks service and actual alert receipt were not exercised. Missed cron, inactivity suspension, account quotas, delivery latency, monthly retention/prune behavior and recovery after loss of the original worker remain to be tested. |
| BLOCKED | Native Supabase service recovery | The test platform modeled managed Auth/Storage tables. Private HTTP download paths and role guards were tested at an injected boundary. No real GoTrue password login, native Storage upload/private read, API-level rights withdrawal, managed grants reconciliation or provider/MFA sign-in was tested in a separate hosted Supabase environment. |
| BLOCKED | Independent off-site recovery | S3 traffic stayed on loopback. No private B2 destination, credential scopes, independent recovery custodian or designated disposable Supabase project was provided. The unrelated inactive project was left alone. |

**Final measured synthetic set.** Full cleartext bundle **259,356 B**; application archive **104,463 B**; all encrypted local repository files **86,212 B**; listed S3-emulator object bytes after the success and denied-write checks **86,171 B**. Separate Restic repositories have distinct encrypted metadata and pack layouts. These are actual local filesystem and emulator measurements. Hosted data volume, minutes, egress, RPO, RTO and recurring cost are unmeasured.

**Reproduction.** The [test harness](../deploy/backup/test_recovery.py) exercises the actual capture and repository modules. Native PostgreSQL 17.12 came from EDB’s portable distribution. Restic 0.18.1 and actionlint 1.7.7 archives matched their publishers’ checksum lists. The S3 emulator used Moto 5.1.17, Flask 3.1.2 and flask-cors 6.0.2. The source Storage adapter and Auth models were explicitly synthetic. The integration test requires no VisionTech keys or customer data. [Operating instructions](BACKUP_OPERATING_GUIDE.md)

**Earlier unsuccessful local attempts.** A Windows background-process pipe held the disposable start command open. A fixture omitted the required stored email field. Archive verification under the stripped Windows subprocess environment failed. A restore initially attempted to create the pre-existing empty public schema twice. The optional S3 test initially lacked flask-cors. These were corrected and the full disposable run was repeated. The final restore preserves the public schema, replays its contents and privileges, and restores the application trigger and policy attached to managed tables. No historical migration was edited.

## Earlier Phase 2 evidence

24 November 2026 · **PASS — isolated PostgreSQL application recovery. BLOCKED — complete independent Supabase disaster recovery.** Nothing was deployed or restored to staging or production.

## Execution evidence

| Result | Test and observed result |
| --- | --- |
| PASS | Verified the intended staging project by ID and name. Read metadata, aggregate counts, table definitions, constraints, indexes, policies, trigger definitions and routine body fingerprints. No remote row dump, Auth credential extraction, queue consumer or Storage transfer occurred. |
| BLOCKED | Native Supabase rehearsal on this workstation. No usable Docker executable/engine pipe, installed native PostgreSQL client/server or registered WSL distribution was found. No service installation, remote test project or paid resource was used. |
| PASS | Ran two isolated source→fresh-target logical restores. Primary rehearsal used PGlite 0.3.16, PostgreSQL 17.5 and pglite-tools 0.2.21 (staging major 17). Second engine used PGlite 0.6.0, PostgreSQL 19.0 and pglite-tools 0.5.0. Package archives matched registry SHA-512. restic 0.18.1 for Windows matched the published release checksum. |
| PASS | Built fixture databases from catalog metadata. Matched all 30 application function bodies to checked-in definitions against staging fingerprints, allowing equivalent line endings. Assembled local DDL only. Modeled the minimum Auth/Storage relations and roles required by application FKs and triggers. No migration file was executed or changed. |
| PASS | Created two synthetic models (one archived), three synthetic principals, an assigned enquiry and note, a synthetic rights decision, service/settings and rate records. Triggers populated activity, notifications and queue rows. Copied ten migration files and eleven non-secret configuration/template/docs files. Generated a 96×64 drawing as PNG and JPEG. |
| PASS | The bundled pg_dump produced a logical SQL dump with INSERTs. Restic encrypted the recovery set locally using a fresh high-entropy key kept in process memory. Full repository read succeeded. Restored into a fresh directory, matched SHA-256 for all 27 files, created a new database, restored from the recovered dump and compared per-table row counts and deterministic ordered row digests. |
| PASS | All application tables contained data and matched. The assignee, note author, customer enquiry and product linked correctly. ADMIN uploader and a distinct SUPER_ADMIN reviewer linked to the approved and attached photo. Anonymous SELECT exposed only the visible fixture product and the approved image projection. Next enquiry sequence value was 38 after recovering state 37/called. |
| PASS | Compared source/restore metadata: 30 application function bodies (line-ending normalized), definer flags, owners, search paths and effective execute grants for three roles; 12 public table RLS settings; 13 policy definitions including the bucket restriction; 10 noninternal triggers; 30 public indexes; 54 PG17 constraint catalog entries; 485 column-privilege result rows. All matched in the fixture. PG19 exposed 127 constraint catalog entries, matching its own source. Managed platform objects/roles are outside those totals. |
| PASS | Existing project snapshot verifier accepted the recovered media manifest. Original PNG (289 bytes) and JPEG (1,014 bytes) matched database size/hash metadata and synthetic object keys. Both approval attribution and model/attachment relationships survived. |
| PASS | Tried a restore with a different randomly generated key. Restic exited **12**; no restored DB dump was present in that destination. Flipped one ciphertext byte in a data pack of a separate repository copy. Full-data check failed and attempted restore exited **1**. The untouched original still passed its full read. A partial output from a failed restore is never eligible for recovery. |
| PASS | Independent final staging SELECT returned the ten ledger entries, 19 products, one settings row, zero identities/profiles, enquiries, media and private-bucket objects. No test data was created there. Removed the validated temporary directory and confirmed it was absent, including tools, plaintext fixture exports, damaged copies, synthetic data and encrypted repositories. No operational backup was retained. |

### Database record comparison

| Result | Relation | Source = restored |
| --- | --- | ---: |
| PASS | products | 2 |
| PASS | profiles | 3 |
| PASS | enquiries | 1 |
| PASS | enquiry_notes | 1 |
| PASS | admin_activity | 2 |
| PASS | admin_notifications | 5 |
| PASS | email_outbox | 1 |
| PASS | notification_delivery | 4 |
| PASS | product_media | 1 |
| PASS | service_content | 1 |
| PASS | site_settings | 1 |
| PASS | submission_rate_limits | 1 |
| PASS | Synthetic auth.users / storage.buckets / storage.objects | 3 / 1 / 2 |
| PASS | published_product_media view | 1 |

### Harness findings and scope

**FAIL — preliminary verification attempts.** The first comparator treated a sequence as a composite table row (42809). The next used an empty post-dump search path (42P01). A subsequent anonymous read inherited pg_dump's row-security-off session setting (42501). Comparing raw function-body text also flagged four routines. The final verifier used explicit sequence fields, a normal application search path and enabled RLS for the role test. Raw text differences disappeared after CRLF/LF normalization; original backup files were independently byte-compared. Both final engine runs passed. No hosted permissions or policies were adjusted.

**PASS — measured sizes.** PG17 logical SQL 93,747 bytes; complete fixture payload 209,376 bytes; encrypted repository files including metadata 67,195 bytes. PG19 logical SQL 93,749 bytes; payload 209,378 bytes; encrypted repository 67,239 bytes. These are sums of logical file sizes for each successful snapshot, excluding tool binaries and disposable negative-test copies. [Retention and bandwidth model](BACKUP_COST_AND_LIMITATIONS.md)

**NOT TESTED — managed-service behavior.** These databases used a simplified identity table, UID/role helpers and Storage key/bucket tables. They did not run GoTrue, a real object service, PostgREST, native PG17.11, the application browser, email delivery or hosted Auth settings. Synthetic bytes were restored to a filesystem. The dump omitted owner-changing commands and precreated fixture roles; equal local ownership does not prove reconstruction of provider-managed ownership. Full role memberships, extension catalog, sequence ACLs, default privileges, platform event triggers and a real migration-history import were not independently proven. One fixture attachment was exercised; bulk inventories and long-running restores remain untested.

**BLOCKED — independent recovery.** No owner-approved off-site repository/worker or recovery custodian was available. The same machine and ephemeral fixture key powered the successful drill. Retrieval after loss of that machine/account, monthly alert delivery, real operator recovery time and the proposed 24-hour recovery point remain open. No real credentials or customer records were exported.


## Documentation recovery verification

**PASS — original execution records located.** The two completed tool runs below were checked against the table counts and sizes in this report. Both exited 0. The two nonzero exits in each row are the expected results of separate negative restore tests. Times identify the original runs on 24 November 2026.

| PostgreSQL | Execution record (UTC) | Files | SQL dump bytes | Recovery set bytes | Encrypted repository bytes | Wrong key exit | Damaged repository restore exit |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 17.5 | 09:02:41.202 | 27 | 93,747 | 209,376 | 67,195 | 12 | 1 |
| 19.0 | 09:01:24.544 | 27 | 93,749 | 209,378 | 67,239 | 12 | 1 |

**PASS — historical staging evidence.** The separate read-only query result at 09:04:09.899 UTC recorded ten migrations, 19 products, zero Auth users, zero target-bucket objects and a private bucket. This documentation check made no staging request.

**PASS — implementation evidence.** The maintained [restic wrapper](../deploy/staging/backup.sh), [media exporter](../services/product-media-backup.mjs) and [snapshot verifier](../deploy/staging/verify-snapshot.mjs) cover media bytes and attachment integrity. The complete-system SQL dump and restore ran in the temporary synthetic drill. The maintained timer still invokes the media-only wrapper.

**NOT TESTED — fresh reproduction during documentation recovery.** The original fixture dumps, encrypted repositories and test images were removed after the drill. The retained run results support the historical successful assertions. There are no Phase 2 image bytes in that drill directory to re-hash today. The earlier media-only test used different fixtures.

**BLOCKED — independent off-site recovery. NOT TESTED — actual Supabase Auth sign-in and Storage API recovery in Phase 2.** Neither is established by the two local execution records.
