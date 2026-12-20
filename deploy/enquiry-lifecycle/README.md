# Separate Resolved from Closed

This is an optional, **unapplied** database change for review. The app uses the
existing direct submission RPC. The historical OTP draft revokes that path.
Never push the root migration directory as a way to enable this change.

## Before approval

1. Confirm the intended non-production project, its migration ledger and the
   read-only baseline. Compare the definitions and access of the three functions
   in the guard, including owner, SECURITY DEFINER, grants and search paths.
   Verify the existing status enum, resolved_at, closed_at, RLS policies and
   the separate authorization-locking fix. Stop on any drift.
2. Verify a recoverable backup, the approved file hash, and an isolated migration
   directory that reproduces the actual ledger plus only this new file. A CLI
   dry run must propose exactly 20261220075328_resolved_enquiries.sql. Do not
   run a blind push from this directory either.
3. Test with a disposable database first. With Git LF source, the pinned Auth
   checkout, PostgreSQL 17, pgTAP, Node dependencies and Playwright installed,
   run services/tests/rehearse-local-migrations.py with --pg, --auth and
   --pgtap-archive. Set VT_PLAYWRIGHT_MODULE and VT_BROWSER_EXECUTABLE for the
   browser drill. Require its explicit PASS line. The drill uses a separate
   direct-save clone before applying historical OTP tests in another database.

## Only after separate authorization

Use the verified migration runner in a single transaction. Stop on failure.
Confirm exactly one new ledger entry, unchanged grants, role restrictions,
and independent counts for Resolved, Converted and Closed. The new enum value
can only be used after commit. Existing rows retain their statuses.

Before the change, the dashboard hides Resolved and the API rejects that
transition. If an issue occurs after commit, pause mutations. Retain the enum
and any rows using it. Inspect status and audit counts before a reviewed
forward correction. Reverting readers that cannot display Resolved once it
has been used would hide state. Do not drop or rebuild the enum, rewrite
historical records, repair the ledger or replay earlier migrations.
