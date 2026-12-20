"""Local PG17 commissioning drill. Run explicitly. All connections come from the synthetic cluster harness."""
import io
import json
import os
from pathlib import Path
from unittest.mock import patch

import backup_scope
import capture
import reference
import repository
import test_recovery as fixture


def rehearse(work, env):
    check = fixture.RecoveryTest()
    check.assertEqual(env["PGHOST"], "127.0.0.1")
    check.assertEqual(fixture.query("SELECT current_user,current_database(),inet_server_addr()", env),
                      "postgres|postgres|127.0.0.1")
    check.assertEqual(Path(fixture.query("SHOW data_directory", env)).resolve(), (work / "pg").resolve())
    migrations, objects = check.source_fixture(work, env)
    package = capture.ROOT / "deploy/backup/sql"
    def script(path, connection=env):
        return fixture.command("psql", "-Xqw", "-v", "ON_ERROR_STOP=1", "-f", str(path), env=connection)
    def fingerprint(name):
        path = work / (name + ".sql")
        fixture.command("pg_dump","-w","--restrict-key=FixtureComparison","--column-inserts",
                        "--file=" + str(path), env=env)
        return capture.digest(path)
    for name in ("provision", "verify", "rollback"):
        path = package / (name + ".sql")
        with check.assertRaisesRegex(AssertionError, "Unexpected target"):
            script(path)
        guard, body = path.read_text(encoding="utf8").split("\\endif\n", 1)
        check.assertIn("db." + capture.REF + ".supabase.co", guard)
        (work / path.name).write_text("\\set ON_ERROR_STOP on\n" + body, encoding="utf8")
    before = fingerprint("pristine")
    with check.assertRaisesRegex(AssertionError, "callable definer routine"):
        script(work / "provision.sql")
    check.assertEqual(before, fingerprint("after-abort"))
    def assert_absent():
        check.assertEqual(fixture.query("""SELECT to_regrole('visiontech_backup_reader') IS NULL AND
            to_regrole('visiontech_backup_reference') IS NULL AND to_regnamespace('vt_backup_private') IS NULL""",env),"t")
    assert_absent()
    print("Original target guards rejected loopback; original package refused baseline; full logical state preserved.")
    # Narrow a clone-only baseline. Never modify the SQL package or ignore its assertions.
    fixture.query("REVOKE EXECUTE ON FUNCTION public.create_disabled_profile(),public.on_enquiry_created() FROM PUBLIC",env)
    before = fingerprint("narrower-baseline")
    script(work / "provision.sql")
    script(work / "verify.sql")
    with check.assertRaisesRegex(AssertionError, "failed preflight"):
        script(work / "provision.sql")
    check.assertEqual(fixture.query("SELECT count(*) FROM pg_roles WHERE rolname IN "
        "('visiontech_backup_reader','visiontech_backup_reference') AND NOT rolcanlogin",env),"2")
    fixture.query("ALTER ROLE visiontech_backup_reader LOGIN; ALTER ROLE visiontech_backup_reference LOGIN",env)
    reader = dict(env, PGUSER="visiontech_backup_reader")
    oracle = dict(env, PGUSER="visiontech_backup_reference")
    for role_env in (reader,oracle):
        for stmt in ("DELETE FROM public.products WHERE false","UPDATE public.products SET id=id WHERE false",
                     "INSERT INTO public.products(id) SELECT id FROM public.products WHERE false"):
            with check.assertRaisesRegex(AssertionError,"42501:.*permission denied"):
                fixture.query("\\set VERBOSITY verbose\nBEGIN READ WRITE; "+stmt+"; ROLLBACK;",role_env)
    with check.assertRaisesRegex(AssertionError,"permission denied"):
        fixture.query("SELECT name FROM storage.objects",oracle)
    print("Conditional baseline: provision, verify, repeat refusal and both logins' six DML denials passed.")
    target = dict(env, PGDATABASE="recovered")
    release = "a"*40
    bundle = work / "bundle"
    receipts = work / "receipts"
    receipts.mkdir()
    class Sink(io.StringIO):
        ref = None
        def flush(self):
            if self.ref is not None:
                return
            self.ref = json.loads(self.getvalue())
            with check.assertRaisesRegex(AssertionError,"Stop backup sessions"):
                script(work / "rollback.sql")
            capture.capture(bundle,reader,lambda key:io.BytesIO(objects[key]),migrations,release,self.ref)
            fixture.command("restic","init","--repository-version","2")
            rid = json.loads(fixture.command("restic","cat","config"))["id"]
            def alive():
                with capture.session(reader,self.ref["snapshot"]) as q:
                    check.assertEqual(q("SELECT 1"),1)
            repository.publish(bundle,rid,full_read=True,lease=alive)
            alive()
    sink = Sink()
    with patch.dict(os.environ,VT_APPROVED_RELEASE=release,VT_APPROVED_LEDGER_COLUMNS="version,name,statements",
                    VT_REFERENCE_SCRATCH=str(work),VT_REFERENCE_RECEIPTS=str(receipts)), \
            patch.object(capture,"pg_env",return_value=oracle):
        reference.serve(io.StringIO(release+"\nping\nclose\n"),sink)
    check.assertEqual(sink.getvalue().splitlines()[-1],"ok")
    with check.assertRaises(capture.Stop):
        with capture.session(reader,sink.ref["snapshot"]) as q:
            q("SELECT 1")
    restored = work / "verification-restore/bundle"
    receipt_path, = receipts.glob("*.json")
    receipt = json.loads(receipt_path.read_bytes())
    check.assertEqual((receipt["sha256"],receipt["snapshot"],receipt["release"],receipt["project"]),
                      (capture.digest(restored/"reference.json"),sink.ref["snapshot"],release,capture.REF))
    fixture.query(fixture.PLATFORM,target)
    fixture.query(f"INSERT INTO auth.users(id) VALUES ('{fixture.UPLOADER}'),('{fixture.REVIEWER}')",target)
    for name in backup_scope.ARCHIVES:
        archive = str(restored/(name+".dump"))
        toc = fixture.command("pg_restore","--list",archive,env=target)
        entries = [l for l in toc.splitlines() if not fixture.re.match(r"^\d+; \d+ \d+ SCHEMA - public ",l)]
        selection = work/"restore.toc"
        selection.write_text("\n".join(entries)+"\n",encoding="utf8")
        fixture.command("pg_restore","--exit-on-error","--single-transaction","--use-list",str(selection),
                        "-d","recovered",archive,env=target)
    script(restored/"platform-attachments.sql",target)
    repository.verify_restored_database(restored,target)
    check.assertEqual(fixture.query("SELECT last_value,is_called FROM public.enquiry_number_seq",target),"321|t")
    versions = [path.name.split("_")[0] for path in sorted(migrations.glob("*.sql"))]
    check.assertEqual(fixture.query("SELECT version FROM supabase_migrations.schema_migrations ORDER BY version",
                                    target).splitlines(), versions)
    print(f"Separate receipt matched restored file. All 12 public tables and {len(versions)} ledger rows matched; sequence 321|t.")
    print("Snapshot usable through encrypted publication and read-back; import failed after exporter close.")
    # The fresh recovery DB temporarily retains ACL dependencies on the cluster-wide roles.
    with check.assertRaisesRegex(AssertionError,"depend"):
        script(work/"rollback.sql")
    check.assertEqual(fixture.query("SELECT count(*) FROM pg_roles WHERE rolname IN "
        "('visiontech_backup_reader','visiontech_backup_reference') AND rolcanlogin",env),"2")
    # source_fixture created this exact empty database inside the new, attested temporary cluster.
    fixture.query("DROP DATABASE recovered",env)
    script(work/"rollback.sql")
    assert_absent()
    check.assertEqual(fingerprint("after-rollback"),before)
    print("Rollback refused live use and external dependencies; final roles absent and full source dump byte-identical.")


if __name__ == "__main__":
    fixture.RecoveryTest().with_cluster(rehearse)
    print("Disposable cluster stopped and its test directory removed.")
