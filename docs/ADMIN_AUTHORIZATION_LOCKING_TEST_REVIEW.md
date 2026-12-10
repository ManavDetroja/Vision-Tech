# Admin authorization locking tests — review results

## Authorized disposable migration run · 9 December 2026

**95 PASS, 0 FAIL, 0 BLOCKED, 0 skipped.** This run supersedes the earlier pre-installation results below. It verifies the reviewed draft on local PostgreSQL. Hosted deployment remains a separate decision.

| Executed suite | PASS | FAIL | BLOCKED |
| --- | ---: | ---: | ---: |
| Python authorization and concurrency tests | 20 | 0 | 0 |
| `001_rls_security_test.sql` | 21 | 0 | 0 |
| `002_enquiry_api_security_test.sql` | 18 | 0 | 0 |
| `003_staff_permissions_test.sql` | 12 | 0 | 0 |
| `004_notification_delivery_test.sql` | 9 | 0 | 0 |
| `005_admin_authorization_locking_test.sql` | 15 | 0 | 0 |

### Template and migration integrity

A new PostgreSQL 17.12 cluster listened only on `127.0.0.1:51230`. The harness verified the actual server data directory before creating `vt_lock_template`. It loaded 75 SQL migrations from the pinned GoTrue v2.197.0 source and all ten original VisionTech migrations in filename order. A local platform fixture supplied the Auth claim helpers, API roles, default privileges and Storage metadata tables required by those migrations. The historical media migration installed its private bucket configuration. The run used no hosted services, business seeding, external notification worker or real accounts.

The sole candidate applied to this template was `20261209000100_admin_authorization_locking.sql`, passed directly to `psql -X -w -v ON_ERROR_STOP=1 -1 -f` in one transaction. Its SHA-256 before and after the run was `2997c97da1c94384e7c8aa3929a96ae3030feca0addd543ecabd06d6ad5ad82b`. Test 005 retained SHA-256 `290c3a8cc1eecc56d65b1331831e60d6dbb2363beb0a55c6af766ca0a3787a2e`.

| Function | Exact stored body matches draft | Owner | SECURITY DEFINER | Effective EXECUTE among API roles |
| --- | --- | --- | --- | --- |
| `public.admin_add_enquiry_note(uuid,text)` | PASS | postgres | Yes | authenticated and service_role |
| `public.admin_set_staff(uuid,uuid,text,text,text,text)` | PASS | postgres | Yes | service_role only |

For each signature the harness compared the actual `pg_proc.prosrc` with the corresponding dollar-quoted body. Before/after catalog snapshots also matched on OID, argument names and types, return type, owner, full stored ACL, security-definer flag, configuration and effective execution privileges. Both search paths were `pg_catalog, public, auth, pg_temp`. The full ACLs contained only the owner and the API roles shown above, with no PUBLIC entry.

### Concurrency and authorization findings

All eight combinations of competing operation, first lock holder and commit or rollback passed against the installed draft. At READ COMMITTED the observer saw the expected blocker PID in every case. A committed reassignment denied the former assignee's note. A committed manager deactivation denied that manager's staff update. In both denial cases the client observed the expected aborted transaction and recovered after rollback. When the authorized operation took the lock first, the competing operation waited. Final state and fixture-specific audit entries matched the commit or rollback in each case. No tested schedule deadlocked or timed out.

The Python runner exited 0. All five pgTAP files ran unmodified against separate clean clones with pgTAP 1.3.3. Each exited 0, produced its full declared plan and returned only passing TAP assertions.

### Individual results

| Python test | Result |
| --- | --- |
| `test_assignment_and_note_fixture_contract` | PASS |
| `test_auth_metadata_and_trigger` | PASS |
| `test_disabled_targets_and_protected_chief` | PASS |
| `test_fixture_assignment` | PASS |
| `test_invalid_staff_inputs` | PASS |
| `test_minimal_auth_insert` | PASS |
| `test_note_audit_requires_one_event_per_fixture_note` | PASS |
| `test_note_authorization_first_commit` | PASS |
| `test_note_authorization_first_rollback` | PASS |
| `test_note_boundaries` | PASS |
| `test_note_competitor_first_commit` | PASS |
| `test_note_competitor_first_rollback` | PASS |
| `test_rpc_permissions` | PASS |
| `test_staff_authorization_first_commit` | PASS |
| `test_staff_authorization_first_rollback` | PASS |
| `test_staff_boundaries` | PASS |
| `test_staff_competitor_first_commit` | PASS |
| `test_staff_competitor_first_rollback` | PASS |
| `test_two_session_abort_and_connection_reuse` | PASS |
| `test_two_session_observer_and_rollback` | PASS |

#### 001_rls_security_test.sql

| Assertion | Result |
| --- | --- |
| 1. anonymous can read published products only | PASS |
| 2. anonymous cannot read profiles | PASS |
| 3. anonymous cannot read enquiries | PASS |
| 4. anonymous cannot read private notes | PASS |
| 5. anonymous cannot read activity | PASS |
| 6. anonymous cannot read notifications | PASS |
| 7. anonymous cannot read email outbox | PASS |
| 8. staff sees assigned enquiry only | PASS |
| 9. staff sees notes for assigned enquiry only | PASS |
| 10. staff sees own notifications only | PASS |
| 11. staff sees assigned enquiry event and own actor event only | PASS |
| 12. staff cannot modify profile role directly | PASS |
| 13. staff cannot update product records | PASS |
| 14. admin can read all enquiries | PASS |
| 15. admin can read hidden and published products | PASS |
| 16. admin can update product data through the authorized RPC | PASS |
| 17. anonymous role cannot execute staff administration RPC | PASS |
| 18. authenticated role cannot execute service-only staff administration RPC | PASS |
| 19. admin cannot elevate a staff account | PASS |
| 20. failed admin escalation leaves the staff role unchanged | PASS |
| 21. super administrator can grant an administrator role | PASS |

#### 002_enquiry_api_security_test.sql

| Assertion | Result |
| --- | --- |
| 1. anon cannot advance sequence | PASS |
| 2. anon cannot modify sequence | PASS |
| 3. anon cannot read sequence | PASS |
| 4. authenticated cannot advance sequence | PASS |
| 5. authenticated cannot modify sequence | PASS |
| 6. authenticated cannot read sequence | PASS |
| 7. backend cannot directly advance sequence | PASS |
| 8. backend cannot directly modify sequence | PASS |
| 9. backend cannot directly read sequence | PASS |
| 10. service RPC creates enquiry through owner sequence privileges | PASS |
| 11. absent email stored as empty text | PASS |
| 12. new status preserved | PASS |
| 13. transaction created outbox | PASS |
| 14. idempotent retry created no duplicate | PASS |
| 15. supplied invalid email still rejected in database | PASS |
| 16. RLS preserved | PASS |
| 17. anonymous still cannot execute service RPC | PASS |
| 18. authenticated still cannot execute service RPC | PASS |

#### 003_staff_permissions_test.sql

| Assertion | Result |
| --- | --- |
| 1. active staff can read own activity | PASS |
| 2. direct authenticated staff administration is denied | PASS |
| 3. disabled staff cannot read old private activity | PASS |
| 4. disabled profile has no operational role | PASS |
| 5. ADMIN cannot promote STAFF | PASS |
| 6. ADMIN cannot edit self | PASS |
| 7. last SUPER_ADMIN is protected | PASS |
| 8. ADMIN can activate STAFF | PASS |
| 9. activation persisted | PASS |
| 10. SUPER_ADMIN can promote STAFF to ADMIN | PASS |
| 11. successful changes audited transactionally | PASS |
| 12. activity RLS remains enabled | PASS |

#### 004_notification_delivery_test.sql

| Assertion | Result |
| --- | --- |
| 1. one durable new-enquiry job | PASS |
| 2. administrator cannot read assignee inbox entry | PASS |
| 3. authenticated accounts cannot claim mail | PASS |
| 4. authenticated accounts cannot inspect mail queue | PASS |
| 5. repeating assignment produces one inbox entry | PASS |
| 6. repeated scheduler ticks create one reminder | PASS |
| 7. reminders stay in the private inbox | PASS |
| 8. assignment mail queued once | PASS |
| 9. disabled account loses access to its inbox history | PASS |

#### 005_admin_authorization_locking_test.sql

| Assertion | Result |
| --- | --- |
| 1. both RPCs retain the reviewed owner, definer mode and search path | PASS |
| 2. note RPC effective grants match the reviewed application roles | PASS |
| 3. staff RPC is service-only among the application roles | PASS |
| 4. assigned active staff may add a note | PASS |
| 5. blank notes are rejected | PASS |
| 6. missing enquiry is indistinguishable from unassigned for STAFF | PASS |
| 7. former assignee cannot append a note | PASS |
| 8. active manager may add a note without assignment | PASS |
| 9. null role rejected by validation | PASS |
| 10. null state rejected by validation | PASS |
| 11. active manager may disable STAFF | PASS |
| 12. disabled manager cannot append a note | PASS |
| 13. disabled manager cannot update staff | PASS |
| 14. each accepted note has its matching author and audit event | PASS |
| 15. only the successful staff mutation was audited | PASS |

### Cleanup verification

Separate database connections checked the template before and after the draft and again after testing. Each pgTAP clone also had zero rows in the checked tables after its test transaction ended. The eleven checked relations were `auth.users`, `public.profiles`, `public.enquiries`, `public.enquiry_notes`, `public.admin_activity`, `public.admin_notifications`, `public.email_outbox`, `public.notification_delivery`, `public.products`, `public.product_media`, `storage.objects`. The runner independently checked each Python clone's removal. After dropping the baseline and template, the fresh cluster contained only `postgres`, `template0` and `template1`. The postmaster stopped, its PID file disappeared, `pg_isready` returned 2 (no response), and the fresh cluster directory was removed. The previous stopped rehearsal was left untouched.

## Earlier review before local installation

On 9 December 2026 the local suite ran 20 tests on PostgreSQL 17.12. **8 passed, 0 failed, 0 skipped for other reasons, 12 blocked.** The runner returned exit code 2 to keep a partially exercised suite from passing a deployment gate. The proposed migration was never executed. Staging, production and the existing administrator account were untouched.

## What ran

| Local checks | Result | Evidence |
| --- | --- | --- |
| Minimal Auth insert and metadata-bearing Auth insert | 2 passed | The exact two-column insert used by 005 creates one profile with the same UUID and email, an empty name, role STAFF and state DISABLED. Supplying a synthetic full name copies it. The enabled row-level AFTER INSERT trigger points to `public.create_disabled_profile()`. |
| Enquiry fixture and assignment | 1 passed | A new enquiry references its generated STAFF profile. |
| Sequential note and assignment RPCs | 1 passed | Assigned STAFF added a trimmed note. ADMIN reassigned the enquiry. The former assignee received `Forbidden`. The original note had exactly one matching audit event. |
| Disabled targets and protected SUPER_ADMIN | 1 passed | ADMIN reactivated disabled STAFF. SUPER_ADMIN promoted the target to disabled ADMIN and reactivated that ADMIN. An ADMIN could not edit the separate synthetic SUPER_ADMIN. STAFF was denied staff management. Target state and audit events matched. |
| Audit assertion control | 1 passed | Two enquiries used the same author and note text. An extra event referencing the first note made the assertion fail as expected. Rolling back that extra event restored the expected match. |
| Two-session test infrastructure | 2 passed | A third connection observed the exact blocking PID. One probe verified that rolling back the holder unblocked the waiter and preserved the expected value. The other verified rejection after the holder committed, SQLSTATE `25P02` until rollback, and successful reuse of the connection. Both used a disposable probe table. |
| Reviewed function permissions, note boundaries, staff boundaries and invalid inputs | 4 blocked | The database contained the earlier function bodies. The runner checked both signatures against the reviewed source before trying these cases. |
| Reviewed RPC concurrency | 8 blocked | Two races × two first-lock holders × commit or rollback. The draft RPCs were absent. |

The template used all 75 upstream Auth SQL migrations for the project's cached GoTrue version `v2.197.0`, and the first eight historical VisionTech migrations through `20261122000200_notification_delivery.sql`. The two later product migrations do not redefine the fixture tables, trigger or either reviewed RPC. Local SQL helpers supplied request claims. The fixture tests exercise database inserts and triggers. GoTrue login, PostgREST, email delivery and hosted role defaults are outside this run. [Pinned Supabase Auth schema source](https://github.com/supabase/auth/tree/4eee58f296d9698a1c2c0ae14d7a0b379c7622d3/migrations)

## Fixture isolation and audit evidence

Each case clones the idle, schema-only local database `vt_lock_template` into a new UUID-named database. The runner verifies loopback, the local postmaster port and the server data directory. It checks that the clone's Auth users, profiles, enquiries, notes, activity and notification tables are empty before fixture writes. Each insert gets a new UUID, each email ends in `@example.invalid`, and enquiry codes and idempotency keys are unique. Profile updates use IDs from successful inserts in that clone. A duplicate Auth ID fails the insert. Fixture notifications and outbox rows stay inside the clone. Run this only on an offline test cluster with no worker attached.

Each note check compares the complete list of fixture notes with the expected authors and text. It then compares all note-added events for that enquiry with the individual note UUIDs, actors, entity types and payloads, including multiplicities. Staff checks compare the complete event list for each target. Denials and rolled-back operations must leave the expected final rows and event counts.

Every clone was dropped and its absence checked. A separate connection after the final run found zero review clones. The template contained zero rows in each of Auth users, profiles, enquiries, notes, admin activity, admin notifications, notification delivery and email outbox. The disposable server was stopped.

Automatic execution policy blocked recursive removal of two test-created directories outside the project. The stopped cluster and test dependencies remain under `%TEMP%\vt-auth-review-1796813755556`. The public upstream Auth source checkout remains under `%TEMP%\vt-auth-schema-e329e11cf5b24a15be41ed72bb902aa4`.

## How to run the two-session review

Use an **already prepared, schema-only, offline** native PostgreSQL test cluster with a database named `vt_lock_template`. For all 20 cases it must already contain both reviewed RPC bodies, the original assignment RPC, project triggers and grants matching the reviewed Supabase environment. Close connections to the template. The runner accepts no remote URL and contains no migration installation step.

From the project root on a machine with Python, psycopg 3 and a working local libpq, run the following PowerShell commands. Supply the data directory of that disposable cluster.

```powershell
$testCluster = Read-Host 'Disposable local PostgreSQL data directory'
$testPort = [int](Get-Content -LiteralPath (Join-Path $testCluster 'postmaster.pid'))[3]
python services/tests/admin-locking-review.py --cluster $testCluster --port $testPort
$LASTEXITCODE
```

The test process connects as the local PostgreSQL bootstrap role using loopback test authentication. It uses `SET LOCAL ROLE authenticated` with a transaction-scoped synthetic subject for note and assignment RPCs, and `SET LOCAL ROLE service_role` for the staff RPC. The latter also receives the synthetic actor UUID. Exit 0 requires a fully passing run, exit 1 reports failures and exit 2 reports blocked coverage. The runner uses Python's unittest skip mechanism for prerequisites and breaks out blocked cases in its final totals.

| First transaction | Second transaction (must wait) | First commits | First rolls back |
| --- | --- | --- | --- |
| Assigned STAFF adds note | ADMIN reassigns enquiry | Both effects persist in that order | Only reassignment persists |
| ADMIN reassigns enquiry | Former assignee adds note | Note rejected, only reassignment persists | Note persists under original assignment |
| ADMIN disables STAFF | SUPER_ADMIN deactivates that ADMIN | Both changes persist in that order | Only manager deactivation persists |
| SUPER_ADMIN deactivates ADMIN | That ADMIN disables STAFF | Staff edit rejected, only deactivation persists | Staff edit persists, manager remains active |

The holder deliberately leaves its transaction open. A second backend invokes the competing RPC. An independent observer must see the holder in `pg_blocking_pids(waiter)` before releasing it. Success requires the specified final data and audit events. An expected denial must return `P0001 / Forbidden`, leave the transaction aborted, and permit a new query after rollback. A premature completion, missing observed lock, deadlock, lock timeout, unexpected SQLSTATE or leaked write fails the case. These checks use READ COMMITTED. They do not establish a general absence of deadlocks for arbitrary multi-operation transactions. [PostgreSQL 17 row locking](https://www.postgresql.org/docs/17/explicit-locking.html)

## Files and review boundary

- Added `services/tests/admin-locking-review.py` as a separate review runner outside Supabase's pgTAP discovery. It can coordinate committed fixtures across sessions. The original transaction-scoped 005 remains available.
- Added this report. Ruff passed on the new runner.
- Original migration SHA-256 before and after the work: `2997c97da1c94384e7c8aa3929a96ae3030feca0addd543ecabd06d6ad5ad82b`.
- Original 005 SHA-256 before and after the work: `290c3a8cc1eecc56d65b1331831e60d6dbb2363beb0a55c6af766ca0a3787a2e`.

The local fixture and synchronization mechanism are verified. Staging readiness remains unverified until the same runner passes against a separately authorized disposable installation of the exact draft.
