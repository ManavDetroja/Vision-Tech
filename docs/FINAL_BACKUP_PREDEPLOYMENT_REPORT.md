# VisionTech backup predeployment report

9 December 2026 · **NOT READY**

On a native disposable PostgreSQL 17.12 cluster built from all ten project migrations, the exact provisioning logic aborted before commit. The reader and reference roles both inherited PUBLIC EXECUTE on two security-definer trigger functions. Both had the required sequence privilege. The verifier treated the callable routines as a blocker, as designed. A second, explicitly qualified rehearsal showed the backup, independent receipt, fresh restore and rollback can work after narrowing those two routine ACLs in the disposable database. No change to either routine, the package SQL or hosted settings is included in this report.

## Commissioning results

| Result | Check | Observed evidence |
| --- | --- | --- |
| PASS | Staging target guards | All three original psql files refused a loopback connection. The harness then checked source login, database name, loopback address and the server's actual data directory before substituting a local preamble in temporary copies. |
| FAIL | Provisioning on the project migration baseline | The internal verify.sql check raised an exception. Neither package role, the private schema nor a vt_backup policy remained. The full logical source dump matched before and after the abort. |
| PASS | SQL syntax and conditional provisioning | On a separate synthetic baseline with the two PUBLIC grants revoked, PostgreSQL executed the provision, verify and rollback bodies. Both roles started NOLOGIN. A second provisioning attempt refused the existing installation. |
| PASS | Restricted reader and full visibility | The separate fixture used direct logins for the non-bypass reader and dedicated bypass reference. Twelve populated public tables, complete ledger rows and limited Storage projections were captured. Direct raw Storage table read by the reference role was denied. |
| PASS | Snapshot identity and lifetime | The actual reference service exported the snapshot. Reader inventory and both dumps consumed it. New reader sessions imported it successfully through Restic publication and read-back. Import failed after the reference session closed. The local test invoked the service with in-process control streams and distinct real DB sessions. |
| PASS | Completeness failures | The regression fixture hid one of two enquiry notes from the reader. Capture refused the partial data before writing a completion manifest. Missing reference, mismatched archive digest, missing object, corrupted dump and post-restore data divergence also exercised rejection paths. |
| PASS | Encrypted restore and independent receipt | Restic backed up to an rclone local backend, performed a full read and restored to fresh scratch. The separately stored issuance receipt matched SHA-256 of restored reference.json, project, release and snapshot. The trusted verifier checked the fresh recovery DB against that reference. Receipt and worker were on one workstation under this drill. Independent host custody remains a hosted acceptance item. |
| PASS | Restored sequence, ledger and object integrity | All 12 public table fingerprints matched. Ten complete ledger rows matched. Sequence last_value was 321 and is_called was true. The regression suite verified 231 bytes across two synthetic objects, one linked enquiry/product/assignee, and publication followed by withdrawal. |
| PASS | Write denials | The original recovery suite passed 45 no-row INSERT/UPDATE/DELETE denials under the restricted reader on its named local clone. The conditional package drill additionally observed SQLSTATE 42501 for all six product write probes, three per actual login in explicit read-write transactions. |
| PASS | Rollback containment on the conditional baseline | Rollback rejected the live reference session and later rejected dependencies in the disposable recovery DB. Its transaction preserved both login roles on failure. After removing only the recovery DB created by this harness, rollback removed its two roles and schema. The full source schema/data/ACL dump was byte-identical to the pre-provisioning **conditional** baseline. |
| BLOCKED | Linux reference host, actual forced command, host-key pin and OS credential separation | WSL failed to enumerate; zero distributions were registered. No Docker, Podman, Multipass, VirtualBox, QEMU or Hyper-V PowerShell command was found by the tool inventory. Windows OpenSSH client availability proves no Linux server behavior. |
| PASS | Reference failure logic | Offline tests rejected a dead transport and suppressed upload or retention on a lost reference. DB snapshot expiry was exercised with real local PostgreSQL. |
| BLOCKED | Live SSH interruption and deployment boundary | Unix-socket integration was skipped by Windows Python. The forced-command server, wrong-host-key rejection, failure during SSH-backed publication and custody of separate credentials need a real Linux rehearsal. |
| FAIL | Checked-in Storage Auth implementation | capture.py requires the exact signed JWT role visiontech_storage_reader issued by staging Auth. Only a commented hook example exists in local config. The final package creates two SQL roles, neither of which supplies this JWT. No checked-in custom hook or Storage policy for the HTTP role was found. |
| BLOCKED | Actual hosted configuration, private HTTP GET, Auth login and Drive recovery | No Supabase instance or real Drive destination was contacted. Hosted hook settings, grants, private-byte retrieval, consent, delivery of failure alerts and off-site recovery remain unverified. |

## Commands and selected output

The initial native tool cache held six PostgreSQL executables without the required DLLs. Both database tests initially failed at initdb. Each executable exited with Windows status -1073741515 (0xC0000135). The fresh portable distribution was taken from the official EDB download endpoint. Its six executables matched the cached copies byte-for-byte. Only the bin, lib and share directories were extracted into a new temporary tools directory. The suite used Python 3.12.14, PostgreSQL 17.12, Restic 0.18.1 and rclone 1.73.0. [PostgreSQL Windows distributions](https://www.postgresql.org/download/windows/)

The verified invocation, from PowerShell:

```powershell
Set-Location 'C:\Vision Tech\deploy\backup'
$vtTools = Join-Path $env:TEMP 'vt2c-cdbea82db43e42fbbb9ac03e245389fb'
$vtNative = Join-Path $env:TEMP 'vt-commission-pg-7dd40a5c17c5485fbb17637a4bb5dad6'
$env:Path = "$vtNative\pgsql\bin;$vtTools;$env:Path"
$py = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
& $py -B -m unittest -v test_reference test_recovery
& $py -B -m unittest -v test_recovery.RecoveryTest.test_final_sql_package
& $py -B rehearse_commissioning.py
Set-Location 'C:\Vision Tech'
& "$vtTools\lint\actionlint.exe" .github/workflows/complete-backup.yml
Get-FileHash deploy/backup/sql/*.sql -Algorithm SHA256
```

The fresh binary archive URL was `https://get.enterprisedb.com/postgresql/postgresql-17.12-1-windows-x64-binaries.zip`. Temporary tool paths above identify this run. Point PATH at a complete PG17 distribution when repeating elsewhere. All test DBs used fresh local ports, synthetic data, and loopback-bound processes. The harness used fixture constants for local Restic and mocked HTTP authentication.

```text
Ran 12 tests in 47.334s
FAILED (failures=1, skipped=1)
test_final_sql_package ... FAIL
test_live_holder_over_local_pipes ... skipped 'requires local Unix-domain sockets'
test_local_full_pipeline ... ok
Local PG17 + Restic: passed. Plain bundle bytes 300891 encrypted repository bytes 101010 dump bytes 110205 verified Storage bytes 231
```

Ten tests passed. The single-test rerun reproduced the same failure in 6.408 seconds. Actionlint exited 0. The failing psql process identified the local copy of the verification script:

```text
ERROR:  Missing sequence or callable definer routine requires review for visiontech_backup_reader
CONTEXT:  PL/pgSQL function inline_code_block line 55 at RAISE
```

A separate fixture queried both sequence SELECT grants and the effective routine grants inside the failed transaction, then checked the state after disconnect. Catalog inspection independently identified the PUBLIC grants and the actual trigger bindings.

```text
visiontech_backup_reader|t
visiontech_backup_reference|t
visiontech_backup_reader|public|public.create_disabled_profile()|trigger|dr_fixture
visiontech_backup_reader|public|public.on_enquiry_created()|trigger|dr_fixture
visiontech_backup_reference|public|public.create_disabled_profile()|trigger|dr_fixture
visiontech_backup_reference|public|public.on_enquiry_created()|trigger|dr_fixture
after abort roles, schema, policies: 0|0|0
create_disabled_profile()|t|EXECUTE
on_enquiry_created()|t|EXECUTE
auth_user_profile_created|auth.users|create_disabled_profile()
enquiry_created_events|enquiries|on_enquiry_created()
```

The additional [commissioning drill](../deploy/backup/rehearse_commissioning.py) first reproduces the original failure, then performs this **fixture-only** diagnostic change: `REVOKE EXECUTE ON FUNCTION public.create_disabled_profile(), public.on_enquiry_created() FROM PUBLIC`. This changes a database-wide grantee. Reviewing callers, trigger creation/recreation, existing app and Auth workflows and explicit intended grants is necessary before recommending a real ACL change. The finding establishes that the package rejects these privileges. It does not demonstrate an exploitable write path or a hosted exposure. The checkout's original package test checks for a table permission error without requesting a read-write transaction. Correct that test probe when addressing the baseline issue. The role's read-only transaction default can otherwise mask the actual ACL result. The additional drill explicitly requires 42501.

```text
Original target guards rejected loopback; original package refused baseline; full logical state preserved.
Conditional baseline: provision, verify, repeat refusal and both logins' six DML denials passed.
Separate receipt matched restored file. All 12 public tables and 10 ledger rows matched; sequence 321|t.
Snapshot usable through encrypted publication and read-back; import failed after exporter close.
Rollback refused live use and external dependencies; final roles absent and full source dump byte-identical.
Disposable cluster stopped and its test directory removed.
```

## Final SQL review

| File | SHA-256 | Behavior and boundary |
| --- | --- | --- |
| provision.sql | `96acccfeaf343de1546b369efd7da61292a8c225f54e12251827f46ac002953b` | One transaction. Explicit object grants to visiontech_backup_reader and visiontech_backup_reference, role-specific reader policies, conditional ledger policy and private reference views. No default future grants. Duplicate deployment is a safe refusal. The reference role's BYPASSRLS is global to the login; all accessible objects and PUBLIC privileges require review. |
| verify.sql | `d90dbd1683bc44cc650c5bcf9d161dc8f19ce956a4edf9615c482cfcb7e11bb4` | Read-only assertions on role attributes, memberships, object ownership, per-column ACLs, RLS, sequence, callable definer routines, Storage predicates and views. It checks the connected database and returns view definitions/owners for manual comparison. Restrictive policies and unexpected rows require an independent reference at capture time. |
| rollback.sql | `dcf5ddea5b2e7d6fc686302ba2d86a3b4fc83617e1852b21fb6f7c9030b6de56` | Explicit revocations and named drops inside a transaction, no CASCADE. Refuses active sessions, missing installation state or unreleased dependencies. A repeat after removal is a refusal. Confirm names and definitions before executing on a changed installation. |

All hashes matched the reviewed runbook. The public relations covered are profiles, products, enquiries, enquiry_notes, admin_activity, admin_notifications, email_outbox, notification_delivery, product_media, service_content, site_settings and submission_rate_limits. The other data objects are public.enquiry_number_seq and supabase_migrations.schema_migrations. The reader policies are vt_backup_full_read on the 12 public tables (also on an RLS-enabled ledger), vt_backup_bucket_read and vt_backup_bucket_boundary on storage.buckets, and vt_backup_object_read and vt_backup_object_boundary on storage.objects. The reference reads vt_backup_private.buckets and vt_backup_private.objects. Its raw Storage read was denied. The fixture used a ledger without RLS; the conditional ledger-policy branch and hosted object ownership still require coverage before approval. The original hostname/TLS guard was exercised only on its refusal path.

## Storage authentication and publication

**PASS — source trace.** The worker uses a publishable key and a dedicated user login, reads the token role and issuer, then GETs `/storage/v1/object/authenticated/visiontech-product-media/<key>`. The Storage service must authenticate the bearer and enforce authorization. Neither database login belongs in a user JWT. The migration's restrictive policy excludes this bucket for anon and authenticated. Merely adding a permissive policy to authenticated cannot override the restrictive one. The public image API consults published_product_media, which requires an approved photo, a visible product and the attached media ID. The approval RPC checks for a SUPER_ADMIN distinct from the uploader. [Worker](../deploy/backup/capture.py) · [Media migration](../supabase/migrations/20261123000100_product_media_security.sql) · [Delivery API](../services/api/product-media.mjs)

**BLOCKED — project-specific decision.** An authorized owner must inventory the existing Custom Access Token hook and effective policies before proposing any hosted change. If no equivalent hook exists, prepare a narrowly scoped hook that issues the dedicated role only for one owner-approved immutable Auth UUID and preserves all claims and business sign-ins for other users. Grant the service only the role-switch ability needed to serve this token. Give the role SELECT-only access to its private bucket. Review PUBLIC privileges, restrictive policy inheritance and direct database/API visibility. Keep the bucket private and protect the backup token as a credential capable of reading uncleared originals. Do not add approval or publication privileges to this role. [Supabase custom access token hooks](https://supabase.com/docs/guides/auth/auth-hooks/custom-access-token-hook) · [Storage access control](https://supabase.com/docs/guides/storage/security/access-control)

**BLOCKED — acceptance test.** Use synthetic objects in two private buckets in a separately authorized disposable Supabase environment. With the expected UUID, require the in-scope authenticated GET to return the known SHA-256, and the other bucket/key to remain inaccessible. Verify that anonymous users, ordinary staff and a different UUID cannot obtain the reader claim or raw original. Require write, overwrite and deletion denial. Confirm a hidden/unapproved photo remains unavailable through the public product route, and that approval and withdrawal still use the existing independent reviewer rules. Record status and hashes only. The mock HTTP regression and local publication-view query passed; live token issuance and these Storage API outcomes remain open.

## Windows and WSL follow-up

**BLOCKED — Linux.** The observed diagnostic was:

```text
wsl.exe --list --verbose
Class not registered
Error code: Wsl/CallMsi/Install/REGDB_E_CLASSNOTREG
WSL exit: -1
Registered distros: 0
```

On this Windows host, use an elevated PowerShell window for the owner-operated Windows feature changes below. Enable virtualization in firmware if disabled. Keep all rehearsal connections local.

```powershell
dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
```

Restart Windows. Install or repair the current signed WSL package using Microsoft's WSL installation page or its linked official MSI for this machine's architecture if registration still fails. In PowerShell, run:

```powershell
wsl.exe --update --web-download
wsl.exe --set-default-version 2
wsl.exe --install --web-download -d Ubuntu-24.04
wsl.exe --list --verbose
wsl.exe -d Ubuntu-24.04
```

Expect Ubuntu-24.04 with VERSION 2. Stop on the same registration error and repair Windows Installer/WSL with the workstation administrator. Do not unregister an existing distribution. [Microsoft WSL installation](https://learn.microsoft.com/en-us/windows/wsl/install)

Inside the new distribution use its unprivileged Linux user for tests. Install the official PostgreSQL apt repository to obtain major 17. Also install the **pinned Linux** Restic 0.18.1 and rclone 1.73.0 binaries using the download and SHA-256 checks in the existing workflow's preparation step (x86-64). Put them in a private user tools directory on PATH. The following commands are for that disposable machine:

```bash
sudo apt-get update
sudo apt-get install -y postgresql-common ca-certificates curl python3 openssh-server git bzip2 unzip
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt-get update
sudo apt-get install -y postgresql-17 postgresql-client-17
export PATH="/usr/lib/postgresql/17/bin:$HOME/.local/bin:$PATH"
cd '/mnt/c/Vision Tech/deploy/backup'
pg_dump --version
pg_restore --help | grep -- --restrict-key
restic version
rclone version
python3 -B -m unittest -v test_reference test_recovery
python3 -B rehearse_commissioning.py
```

The original suite is expected to remain red on the uncorrected baseline. The Unix socket regression uses real local pipes and a simulated SSH peer. For real SSH acceptance, use a disposable Linux service identity, loopback-only sshd, a locally pinned host key obtained from its console, and a disposable key with the runbook's exact forced-command restrictions. Use separate OS-owned credential directories and a reference release the service account cannot edit. Exercise a valid reference request, wrong release, mismatched host-key pin, refusal of arbitrary commands/forwarding, and shutdown of the reference process before publication. Verify failed completion, preservation of the prior snapshot and the independent receipt. Use a **test-only adapter** for capture.pg_env restricted to the independently attested loopback cluster as in the commissioning drill. The shipped reference executable pins a hosted staging endpoint; invoking that production entry point unmodified would violate the offline rehearsal boundary. A real sshd-to-local-DB fixture adapter still needs integration. Never remove the production allowlist to run this test. [Reference program](../deploy/backup/reference.py) · [Forced-command recipe and pinned tool checks](FINAL_BACKUP_DEPLOYMENT_RUNBOOK.md) · [PostgreSQL Ubuntu packages](https://www.postgresql.org/download/linux/ubuntu/)

## Decision

1. Review the two trigger-function grants and their actual application and Auth dependencies. Prepare an explicit correction or a narrowly justified change to the verifier for separate review. Re-run the unmodified-baseline package suite, trigger regressions and conditional-ledger test against the proposed release.
2. Complete the Linux SSH tests and confirm independently held receipts and enforced credentials across separate OS identities.
3. Resolve the Storage Auth hook and role using the disposable two-bucket tests. Keep hosted scheduling, retention and provisioning on hold.

Only local synthetic resources were used. No staging or production connection, hosted policy change, real account, Drive transfer, GitHub secret, commit or push occurred.

**NOT READY**
