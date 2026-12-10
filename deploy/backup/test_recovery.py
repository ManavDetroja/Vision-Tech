"""Local-only integration drill. Requires native PG17 clients/server and restic on PATH."""
import base64
import hashlib
import io
import json
import os
import re
import time
import shutil
import socket
import subprocess
import tempfile
import unittest
from contextlib import closing, contextmanager
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

import drive
import backup_scope as scope
import capture
import heartbeat
import repository


PLATFORM = """
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
CREATE TABLE auth.identities(id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
CREATE SCHEMA storage;
CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[], opaque_internal text);
CREATE TABLE storage.objects(bucket_id text REFERENCES storage.buckets, name text, metadata jsonb, version text, owner_id text, user_metadata jsonb, opaque_internal text, PRIMARY KEY(bucket_id,name));
ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
CREATE EXTENSION pgcrypto;
"""
IMAGES = {
    "original": base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVR4nGM8wMDEwAAAA9IAxFdNYBEAAAAASUVORK5CYII="),
    "jpeg": base64.b64decode("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAACAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AQH//2Q==")
}
MODEL = "SYNTHETIC-DR"
UPLOADER = "10000000-0000-4000-8000-000000000001"
REVIEWER = "10000000-0000-4000-8000-000000000002"
MEDIA = "20000000-0000-4000-8000-000000000003"


def command(*args, sql=None, env=None):
    cmd = subprocess.run(args, input=sql, text=True, capture_output=True, env=env)
    if cmd.returncode:
        # This harness creates every identity, DB and object locally.
        raise AssertionError(f"{Path(args[0]).name} failed: {cmd.stderr[-1000:]}")
    return cmd.stdout.strip()


def query(sql, env):
    return command("psql", "-XqAtw", "-v", "ON_ERROR_STOP=1", sql=sql, env=env)


def fixture(env):
    objects = {}
    hashes = {}
    for kind, data in IMAGES.items():
        sums = hashlib.sha256(data).hexdigest()
        hashes[kind] = sums
        key = f"{MODEL}/{kind}/{sums}"
        objects[key] = data
        query(f"""INSERT INTO storage.objects VALUES ('{capture.BUCKET}','{key}','{{"size":{len(data)}}}')""", env)
    query(f"""
      INSERT INTO auth.users(id,email) VALUES ('{UPLOADER}','u@example.invalid'),('{REVIEWER}','r@example.invalid');
      INSERT INTO auth.identities VALUES (gen_random_uuid(),'{UPLOADER}');
      UPDATE public.profiles SET role='ADMIN',account_state='ACTIVE' WHERE id='{UPLOADER}';
      UPDATE public.profiles SET role='SUPER_ADMIN',account_state='ACTIVE' WHERE id='{REVIEWER}';
      INSERT INTO public.product_media(id,model,original_sha,jpeg_sha,original_type,original_bytes,jpeg_bytes,width,height,uploaded_by)
      VALUES ('{MEDIA}','{MODEL}','{hashes["original"]}','{hashes["jpeg"]}','image/png',{len(IMAGES["original"])},{len(IMAGES["jpeg"])},2,2,'{UPLOADER}');
      SELECT set_config('request.jwt.claim.sub','{REVIEWER}',false);
      SELECT public.review_product_media('{MEDIA}',true,'Synthetic drawing made for the local drill');
      SELECT set_config('request.jwt.claim.sub','',false);
      INSERT INTO public.products(id,model,category_id,record,is_visible) VALUES ('dr','{MODEL}','test','{{"mediaIds":["{MEDIA}"]}}',true);
      INSERT INTO public.enquiries(enquiry_code,idempotency_key,customer_name,customer_phone,customer_email,enquiry_type,customer_message,consented_at,product_model,assigned_to)
      VALUES ('SYNTHETIC',gen_random_uuid(),'Synthetic fixture','0000000000','test@example.invalid','GENERAL_ENQUIRY','Local fixture',now(),'{MODEL}','{UPLOADER}');
    """, env)
    query(f"""
      INSERT INTO public.enquiry_notes(enquiry_id,author_id,note)
          SELECT id,'{UPLOADER}',E'A synthetic note\\nINSERT INTO is just text' FROM public.enquiries;
      INSERT INTO public.enquiry_notes(enquiry_id,author_id,note)
          SELECT id,'{UPLOADER}','visible-note' FROM public.enquiries;
      INSERT INTO public.submission_rate_limits VALUES ('fixture',now(),2);
      INSERT INTO public.service_content(id,record) VALUES ('dr','{{"id":"dr"}}');
      SELECT setval('public.enquiry_number_seq',321,true);
      INSERT INTO storage.buckets(id,name,public) VALUES ('other','other',false);
      INSERT INTO storage.objects(bucket_id,name,metadata) VALUES ('other','outside-scope','{{}}');
      UPDATE storage.objects SET version='v1',owner_id='synthetic',user_metadata='{{"source":"local"}}';
    """,env)
    return objects


@contextmanager
def trusted_reference(work, env):
    # The fixture owner can see every row. No owner credentials go to the reader.
    with capture.session(env) as oracle:
        assert oracle("SELECT rolsuper FROM pg_roles WHERE rolname=current_user")
        snapshot = oracle("SELECT pg_export_snapshot()")
        archives = {}
        for name, schema in scope.ARCHIVES.items():
            path = work / ("oracle-" + name + ".dump")
            scope.dump_archive(env, snapshot, schema, path)
            archives[name] = scope.archive_digest(path, env)
        yield {"format": 1, "project": capture.REF, "release": "local-test", "snapshot": snapshot,
               "issued_at": time.time(), "ledger_columns": scope.check_scope(oracle, reader=False),
               "database": scope.database_state(oracle), "archives": archives,
               "storage_sha256": scope.metadata_digest(capture.inventory(oracle))}


class RecoveryTest(unittest.TestCase):
    def test_local_full_pipeline(self):
        self.with_cluster(self.drill)

    def test_final_sql_package(self):
        self.with_cluster(self.rehearse_package)

    def with_cluster(self, drill):
        with tempfile.TemporaryDirectory(prefix="visiontech-offline-") as tmp, patch.dict(os.environ, clear=False):
            work = Path(tmp)
            for key in list(os.environ):
                if key.startswith(("PG", "RESTIC_", "RCLONE_")):
                    del os.environ[key]
            cfg = work / "rclone.conf"
            cfg.write_text("[fixture]\ntype = local\n".replace(chr(10), chr(10)))
            os.environ.update(RCLONE_CONFIG=str(cfg))
            location = "rclone:fixture:" + (work / "repository").as_posix()
            os.environ.update(RESTIC_REPOSITORY=location, RESTIC_PASSWORD="public-disposable-restic-fixture",
                              RESTIC_CACHE_DIR=str(work / "cache"))
            with closing(socket.socket()) as sock:
                sock.bind(("127.0.0.1",0))
                port = str(sock.getsockname()[1])
            env = dict(os.environ, PGHOST="127.0.0.1", PGPORT=port, PGUSER="dr_fixture", PGDATABASE="postgres",
                       PGSSLMODE="disable", PGCLIENTENCODING="UTF8")
            cluster = str(work / "pg")
            command("initdb", "-D", cluster, "-U", env["PGUSER"], "--auth=trust",
                    "--encoding=UTF8", "--locale=C", env=env)
            # Synthetic cluster bound to loopback, with no real credentials or data.
            (Path(cluster) / "pg_hba.conf").write_text(
                "host all dr_fixture,visiontech_backup_reader,visiontech_backup_reference 127.0.0.1/32 trust\n",
                encoding="ascii")
            # On Windows a background server inherits captured pipe handles.
            subprocess.run(["pg_ctl", "-D", cluster, "-w", "-l", str(work / "pg.log"), "-o",
                            "-p " + port + " -c listen_addresses=127.0.0.1", "start"], env=env,
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
            try:
                drill(work, env)
            finally:
                command("pg_ctl", "-D", cluster, "-w", "-m", "fast", "stop", env=env)
        self.assertFalse(work.exists())

    def source_fixture(self, env):
        migrations = capture.ROOT / "supabase/migrations"
        query("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role; CREATE DATABASE recovered;", env)
        query(PLATFORM, env)
        query("CREATE SCHEMA supabase_migrations; CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY, name text, statements text[]);", env)
        for migration in sorted(migrations.glob("*.sql")):
            command("psql","-Xqw","-v","ON_ERROR_STOP=1","-f",str(migration), env=env)
            version = migration.name.split("_")[0]
            query(f"INSERT INTO supabase_migrations.schema_migrations VALUES ('{version}','fixture',ARRAY['local'])", env)
        return migrations, fixture(env)

    def rehearse_package(self, work, env):
        # Never accept an external target. Certify the live data directory belongs
        # to the newly initialized fixture before replacing the psql hostname guard.
        self.assertEqual(env["PGHOST"], "127.0.0.1")
        self.assertEqual(query("SELECT current_user,current_database(),inet_server_addr()", env),
                         "dr_fixture|postgres|127.0.0.1")
        self.assertEqual(Path(query("SHOW data_directory", env)).resolve(), (work / "pg").resolve())
        migrations, objects = self.source_fixture(env)
        folder = capture.ROOT / "deploy/backup/sql"
        for name in ("provision", "verify", "rollback"):
            script = (folder / (name + ".sql")).read_text(encoding="utf8")
            guard, body = script.split("\\endif\n", 1)
            self.assertIn("db." + capture.REF + ".supabase.co", guard)
            (work / (name + ".sql")).write_text("\\set ON_ERROR_STOP on\n" + body, encoding="utf8")
        def run(name):
            return command("psql","-Xqw","-v","ON_ERROR_STOP=1","-f",str(work / (name + ".sql")),env=env)
        run("provision")
        run("verify")
        with self.assertRaises(AssertionError):
            run("provision")
        query("ALTER ROLE visiontech_backup_reference LOGIN; ALTER ROLE visiontech_backup_reader LOGIN", env)
        reference_env = dict(env, PGUSER="visiontech_backup_reference")
        reader_env = dict(env, PGUSER="visiontech_backup_reader")
        for login in (reference_env, reader_env):
            with self.assertRaisesRegex(AssertionError, "permission denied"):
                query("DELETE FROM public.products WHERE false",login)
        with self.assertRaisesRegex(AssertionError, "permission denied"):
            query("SELECT name FROM storage.objects", reference_env)
        import reference
        release = "a" * 40
        class Sink(io.StringIO):
            def flush(inner):
                if inner.getvalue().count("\n") == 1:
                    ref = json.loads(inner.getvalue())
                    capture.capture(work / "verified", reader_env, lambda key: io.BytesIO(objects[key]),
                                    migrations, release, ref)
        with patch.dict(os.environ,VT_APPROVED_RELEASE=release,VT_APPROVED_LEDGER_COLUMNS="version,name,statements",
                        VT_REFERENCE_SCRATCH=str(work), VT_REFERENCE_RECEIPTS=str(work)), \
                patch.object(capture,"pg_env",return_value=reference_env):
            reference.serve(io.StringIO(release+"\nping\nclose\n"), Sink())
        run("rollback")
        self.assertEqual(query("SELECT to_regnamespace('vt_backup_private') IS NULL AND "
            "to_regrole('visiontech_backup_reader') IS NULL AND to_regrole('visiontech_backup_reference') IS NULL", env), "t")

    def drill(self, work, env):
        migrations, objects = self.source_fixture(env)
        bundle = work / "bundle"
        proposal = (capture.ROOT / "docs/BACKUP_READER_ROLE_REVIEW.sql").read_text(encoding="utf8").strip()
        self.assertTrue(proposal.endswith("ROLLBACK;"))
        query(proposal.removesuffix("ROLLBACK;") + "COMMIT;", env)
        reader = dict(env, PGUSER="visiontech_backup_reader", PGOPTIONS="-c row_security=on")
        self.assertEqual(query("SELECT current_user,has_schema_privilege('auth','USAGE')", reader),
                         "visiontech_backup_reader|f")
        verify_sql = (capture.ROOT / "docs/BACKUP_READER_VERIFY.sql").read_text(encoding="utf8")
        query("CREATE DATABASE vt_backup_acl_drill TEMPLATE postgres;", env)
        negative = verify_sql[verify_sql.index("BEGIN READ WRITE;"):]
        query(negative, dict(reader, PGDATABASE="vt_backup_acl_drill"))
        self.verify_schema_failures(env, reader)
        for table in ["buckets", "objects"]:
            with self.assertRaisesRegex(AssertionError, "permission denied"):
                query(f"SELECT opaque_internal FROM storage.{table}", reader)
        with trusted_reference(work, env) as ref:
            self.assertTrue(all(item["count"] > 0 for item in ref["database"]["tables"].values()))
            self.assertEqual(ref["database"]["sequence"], {"last_value": 321, "is_called": True})
            with self.assertRaises(capture.Stop):
                capture.capture(work / "no-reference", reader, None, migrations, "local-test", None)
            with self.assertRaisesRegex(capture.Stop, "archive differs"):
                altered = dict(ref, archives=dict(ref["archives"], application="0"*64))
                capture.capture(work / "wrong-archive", reader, None, migrations, "local-test", altered)
            self.assertFalse((work / "wrong-archive/manifest.json").exists())
            capture.capture(bundle, reader, lambda key: io.BytesIO(objects[key]), migrations, "local-test", ref)
            state = json.loads((bundle / "storage.json").read_bytes())
            self.assertEqual(set(state["buckets"][0]), {"id","name","public","file_size_limit","allowed_mime_types"})
            self.assertEqual({o["name"] for o in state["objects"]}, set(objects))
            for obj in state["objects"]:
                self.assertEqual(set(obj), {"bucket_id","name","metadata","version","owner_id","user_metadata"})
                self.assertEqual((obj["bucket_id"], obj["version"], obj["owner_id"], obj["user_metadata"]),
                                 (capture.BUCKET, "v1", "synthetic", {"source": "local"}))
            with self.assertRaises(KeyError):
                capture.capture(work / "missing", reader, lambda key: io.BytesIO({}[key]), migrations, "local-test", ref)
            self.assertFalse((work / "missing/manifest.json").exists())
        query("CREATE POLICY hide_one ON public.enquiry_notes AS RESTRICTIVE FOR SELECT "
              "TO visiontech_backup_reader USING (note=\'visible-note\')", env)
        with trusted_reference(work, env) as ref:
            self.assertEqual(ref["database"]["tables"]["public.enquiry_notes"]["count"], 2)
            self.assertEqual(query("SELECT count(*) FROM public.enquiry_notes", reader), "1")
            with self.assertRaisesRegex(capture.Stop, "differ from independent reference"):
                capture.capture(work / "partial", reader, lambda key: io.BytesIO(objects[key]), migrations, "local-test", ref)
            self.assertFalse((work / "partial/manifest.json").exists())
        command("restic","init","--repository-version","2")
        repo_id = json.loads(command("restic","cat","config"))["id"]
        stats = repository.publish(bundle, repo_id, full_read=True)
        recovered = work / "verification-restore/bundle"
        target = dict(env, PGDATABASE="recovered")
        query(PLATFORM, target)
        # Synthetic stand-in for the separately recovered Auth UUIDs.
        query(f"INSERT INTO auth.users(id) VALUES ('{UPLOADER}'),('{REVIEWER}')", target)
        self.assertFalse((recovered / "identities.dump").exists())
        for name in ("application", "ledger"):
            archive = str(recovered / (name + ".dump"))
            # Fresh PostgreSQL already owns a public schema. Preserve its creation
            # and restore the archive's individual objects and ACLs.
            toc = command("pg_restore","--list",archive,env=target)
            entries = [line for line in toc.splitlines() if not re.match(r"^\d+; \d+ \d+ SCHEMA - public ",line)]
            selected = work / "restore.toc"
            selected.write_text("\n".join(entries) + "\n", encoding="utf8")
            command("pg_restore","-d","recovered","--exit-on-error","--single-transaction","--use-list",str(selected),archive,env=target)
        command("psql","-Xqw","-v","ON_ERROR_STOP=1","-f",str(recovered / "platform-attachments.sql"),env=target)
        self.assertEqual(query("SELECT count(*) FROM pg_policies WHERE schemaname='storage' AND policyname='product_media_no_client_objects'",target),"1")
        self.assertEqual(query("SELECT count(*) FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND tgname='auth_user_profile_created'",target),"1")
        repository.verify_restored_database(recovered, target)
        for table in repository.verify_set(recovered)["database"]["row_counts"]:
            compare = f"SELECT md5(coalesce(string_agg(s,'|' ORDER BY s),'')) FROM (SELECT row_to_json(t)::text s FROM {table} t) a"
            self.assertEqual(query(compare, env),query(compare, target), table)
        self.assertEqual(query("SELECT p.model FROM public.products p JOIN public.enquiries e ON e.product_model=p.model JOIN public.profiles s ON s.id=e.assigned_to WHERE s.role='ADMIN'",target), MODEL)
        self.assertEqual(query("SET ROLE anon; SELECT count(*) FROM public.published_product_media",target),"1")
        query(f"SELECT set_config('request.jwt.claim.sub','{REVIEWER}',false); SELECT public.review_product_media('{MEDIA}',false,'Synthetic withdrawal')",target)
        self.assertEqual(query("SET ROLE anon; SELECT count(*) FROM public.published_product_media",target),"0")
        with self.assertRaisesRegex(capture.Stop, "differs from the independent reference"):
            repository.verify_restored_database(recovered, target)
        original = recovered / "application.dump"
        damaged_dump = work / "truncated.dump"
        damaged_dump.write_bytes(original.read_bytes()[:80])
        with self.assertRaises(capture.Stop):
            scope.archive_digest(damaged_dump,env)
        with patch.dict(os.environ, RESTIC_PASSWORD="wrong-public-fixture"):
            with self.assertRaises(capture.Stop):
                repository.confirm_repo(repo_id)
        original_repo = work / "repository"
        stored = sum(f.stat().st_size for f in original_repo.rglob("*") if f.is_file())
        damaged_repo = work / "damaged"
        shutil.copytree(original_repo,damaged_repo)
        pack = next(p for p in (damaged_repo/"data").rglob("*") if p.is_file())
        with pack.open("r+b") as data:
            b = data.read(1)
            data.seek(0)
            data.write(bytes([b[0] ^ 1]))
        with patch.dict(os.environ,RESTIC_REPOSITORY="rclone:fixture:"+damaged_repo.as_posix()):
            with self.assertRaises(capture.Stop):
                repository.restic(["check","--read-data"])
        repository.restic(["check","--read-data"])
        # A repository write failure must propagate before any retention or success report.
        calls = []
        real = repository.restic
        def denied(args, cwd=None):
            calls.append(args[0])
            if args[0] == "backup":
                raise capture.Stop("Simulated destination write rejection")
            return real(args, cwd)
        with patch.object(repository,"restic",denied), self.assertRaises(capture.Stop):
            repository.publish(bundle, repo_id, retain=True)
        self.assertEqual(calls,["cat","backup"])
        # Lose the rclone transport only at the point an upload is attempted.
        def disconnected(args, cwd=None):
            if args[0] == "backup":
                return real([*args, "-o", "rclone.program=nonexistent-visiontech-test-transport"], cwd)
            return real(args, cwd)
        prior = json.loads(real(["snapshots", "--json"]))
        with patch.object(repository, "restic", disconnected), self.assertRaises(capture.Stop):
            repository.publish(bundle, repo_id)
        self.assertEqual(json.loads(real(["snapshots", "--json"])), prior)
        # Restic can retain the oldest point when fewer than 30 days exist.
        real(["backup", *repository.GROUP, "bundle"], cwd=work)
        second = repository.publish(bundle, repo_id, retain=True)
        survivors = json.loads(real(["snapshots", "--json"]))
        self.assertIn(second["snapshot_id"], {item["id"] for item in survivors})
        self.assertLess(len(survivors), 3)
        real(["restore", second["snapshot_id"], "--target", str(work / "after-retention")])
        repository.verify_set(work / "after-retention/bundle", decode=True)
        print("Local PG17 + Restic: passed. Plain bundle bytes",stats["payload_bytes"],
              "encrypted repository bytes",stored,"dump bytes",original.stat().st_size,
              "verified Storage bytes",sum(map(len,objects.values())))

    def verify_schema_failures(self, owner, reader):
        # Isolate each catalog failure from the actual source and restore target.
        query("CREATE DATABASE drift TEMPLATE postgres", owner)
        owner = dict(owner, PGDATABASE="drift")
        reader = dict(reader, PGDATABASE="drift")
        for change, undo in [
            ("ALTER TABLE public.enquiry_notes RENAME TO missing", "ALTER TABLE public.missing RENAME TO enquiry_notes"),
            ("ALTER SEQUENCE public.enquiry_number_seq RENAME TO missing", "ALTER SEQUENCE public.missing RENAME TO enquiry_number_seq"),
            ("ALTER TABLE supabase_migrations.schema_migrations RENAME TO missing",
             "ALTER TABLE supabase_migrations.missing RENAME TO schema_migrations"),
            ("ALTER TABLE public.enquiries RENAME COLUMN customer_phone TO missing",
             "ALTER TABLE public.enquiries RENAME COLUMN missing TO customer_phone"),
            ("ALTER TABLE supabase_migrations.schema_migrations RENAME COLUMN version TO missing",
             "ALTER TABLE supabase_migrations.schema_migrations RENAME COLUMN missing TO version"),
        ]:
            query(change, owner)
            with capture.session(reader) as check, self.assertRaises(capture.Stop):
                scope.check_scope(check)
            query(undo, owner)
        query("ALTER TABLE storage.objects RENAME COLUMN user_metadata TO missing", owner)
        with capture.session(reader) as check, self.assertRaises(capture.Stop):
            capture.inventory(check)

    def test_drive_configuration_and_quota(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, clear=False):
            os.environ.update(VT_SCRATCH=directory, VT_DRIVE_FOLDER_ID="synthetic-folder",
                              RESTIC_REPOSITORY="rclone:"+drive.REPOSITORY,
                              VT_DRIVE_OAUTH=json.dumps({"client_id":"fixture","client_secret":"fixture",
                                                        "token":{"refresh_token":"fixture","access_token":"fixture"}}))
            drive.configure()
            self.assertIn("visiontech-drive:", command("rclone", "listremotes"))
            folder = {"id":"synthetic-folder","mimeType":"application/vnd.google-apps.folder",
                      "ownedByMe":True,"shared":False,"trashed":False}
            child = dict(folder,id="child")
            def response(request, timeout):
                info = folder if "/files/synthetic-folder?" in request.full_url else {"files":[child]}
                return io.BytesIO(json.dumps(info).encode())
            with patch.object(drive, "usage", side_effect=lambda cmd, remote:
                              {"total":15*drive.GB,"free":15*drive.GB,"used":0} if cmd=="about" else {"bytes":1}), \
                 patch.object(drive, "build_opener") as opener:
                opener.return_value.open.side_effect = response
                drive.check_capacity(64_000_000)
                child["shared"] = True
                with self.assertRaises(capture.Stop):
                    drive.check_capacity(0)
            os.environ["RESTIC_REPOSITORY"]="rclone:other:wrong"
            with self.assertRaises(capture.Stop):
                drive.configure()
        drive.allow({"total":15*drive.GB,"used":8*drive.GB,"free":7*drive.GB}, 1234, 0)
        for about, reserve in [({"total":15*drive.GB,"used":9*drive.GB,"free":6*drive.GB},drive.GB),
                               ({"total":15*drive.GB,"used":0,"free":4*drive.GB},0), ({},0)]:
            with self.assertRaises(capture.Stop):
                drive.allow(about, 0, reserve)

    def test_run_outcomes(self):
        sent = []
        class Reply(io.BytesIO):
            status = 200
        def send(url, timeout):
            sent.append(url)
            return Reply()
        url = "https://hc-ping.com/00000000-0000-0000-0000-000000000000"
        for result in ("failure","cancelled","success"):
            heartbeat.report(url,result,send)
        self.assertEqual(sent,[url+"/fail",url+"/fail",url])
        with self.assertRaises(capture.Stop):
            heartbeat.report("", "failure",send)
        with self.assertRaises(OSError):
            heartbeat.report(url,"success",lambda *a,**kw: (_ for _ in ()).throw(OSError()))

    def test_private_download_contract(self):
        # No external connection. Exercise the actual URL/header builder at its HTTP boundary.
        origin = "https://" + capture.REF + ".supabase.co"
        key = MODEL + "/original/" + hashlib.sha256(IMAGES["original"]).hexdigest()
        role = "visiontech_storage_reader"
        def respond(request, timeout):
            self.assertEqual(request.get_header("Apikey"), "sb_publishable_fixture")
            if request.full_url == origin + "/auth/v1/token?grant_type=password":
                self.assertEqual(request.get_method(),"POST")
                payload = base64.urlsafe_b64encode(json.dumps({"role":role,"iss":origin+"/auth/v1"}).encode()).decode()
                return io.BytesIO(json.dumps({"access_token":"fixture."+payload+".fixture"}).encode())
            self.assertEqual(request.get_method(),"GET")
            self.assertTrue(request.get_header("Authorization").startswith("Bearer fixture."))
            if request.full_url == origin + "/storage/v1/object/authenticated/" + capture.BUCKET + "/" + key:
                return io.BytesIO(IMAGES["original"])
            raise HTTPError(request.full_url,404,"missing",{},None)
        class Adapter:
            open = staticmethod(respond)
        with patch.dict(os.environ,VT_PUBLISHABLE_KEY="sb_publishable_fixture",VT_READER_EMAIL="reader@example.invalid",
                        VT_READER_PASSWORD="public-fixture"):
            read = capture.storage_reader(Adapter())
            with read(key) as image:
                self.assertEqual(image.read(), IMAGES["original"])
            with self.assertRaises(HTTPError):
                read(key+"-missing")
            role = "service_role"
            with self.assertRaises(capture.Stop):
                capture.storage_reader(Adapter())


if __name__ == "__main__":
    unittest.main(verbosity=2)
