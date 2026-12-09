"""Build a private, consistent recovery set. Never print SQL rows, URLs or credentials."""
import base64
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener


import backup_scope as scope
from backup_scope import Stop, require


REF = "fszrsispjxunckknphaw"
BUCKET = "visiontech-product-media"
PUBLIC = set(scope.COLUMNS)
ROOT = Path(__file__).resolve().parents[2]
HEX = re.compile(r"[a-f0-9]{64}")
RECOVERY_FILES = ("deploy/backup/backup_scope.py", "deploy/backup/drive.py", "deploy/backup/capture.py", "deploy/backup/repository.py", "deploy/backup/heartbeat.py",
                  "deploy/backup/test_recovery.py", ".github/workflows/complete-backup.yml",
                  "docs/BACKUP_OPERATING_GUIDE.md", "docs/COMPLETE_BACKUP_ARCHITECTURE.md")


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def save(path, value):
    with path.open("x", encoding="utf8") as out:
        json.dump(value, out, sort_keys=True, separators=(",", ":"))


def pg_env(principal="visiontech_backup_reader"):
    require(principal in {"visiontech_backup_reader", "visiontech_backup_reference"}, "Unexpected principal")
    host, user = os.environ["PGHOST"], os.environ["PGUSER"]
    pooler = re.fullmatch(r"aws-[0-9]+-[a-z0-9-]+\.pooler\.supabase\.com", host)
    require((host == f"db.{REF}.supabase.co" and user == principal) or
            (pooler and user == f"{principal}.{REF}"), "Unexpected source host or backup principal")
    env = {k: os.environ[k] for k in ("PATH", "PGPASSWORD", "PGSSLROOTCERT", "PGHOST", "PGUSER")}
    return dict(env, PGPORT="5432", PGDATABASE="postgres", PGSSLMODE="verify-full",
                PGCONNECT_TIMEOUT="20", PGOPTIONS="-c default_transaction_read_only=on -c row_security=on")


@contextmanager
def session(env, snapshot=None):
    # Import an independently exported snapshot before the first inventory query.
    with subprocess.Popen(["psql", "-XqAtw", "-v", "ON_ERROR_STOP=1"], env=env, text=True,
                          encoding="utf8", stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL) as proc:
        def query(sql):
            # json_agg(composite) can span multiple physical lines. JSONB text
            # normalizes whitespace and escapes embedded newlines in row values.
            proc.stdin.write("SELECT coalesce(jsonb_agg(q.value),'[]')::text FROM (" + sql + ") q(value);\n")
            proc.stdin.flush()
            line = proc.stdout.readline()
            require(line, "Snapshot inventory query failed")
            rows = json.loads(line)
            require(len(rows) == 1, "Expected exactly one snapshot inventory result")
            return rows[0]
        try:
            proc.stdin.write("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\n")
            if snapshot is not None:
                require(scope.SNAPSHOT.fullmatch(snapshot), "Invalid snapshot identifier")
                proc.stdin.write(f"SET TRANSACTION SNAPSHOT '{snapshot}';\n")
            proc.stdin.write("SET LOCAL row_security=on; SET LOCAL TimeZone='UTC'; SET LOCAL DateStyle='ISO, YMD'; "
                             "SET LOCAL search_path=pg_catalog;\n")
            yield query
        finally:
            proc.stdin.close()
            proc.wait(timeout=30)


def inventory(query, *, reference=False):
    schema = "vt_backup_private" if reference else "storage"
    # PostgreSQL checks column grants even when there are no rows.
    buckets = query(f"""SELECT coalesce(jsonb_agg(b ORDER BY b.id),'[]') FROM
        (SELECT id,name,public,file_size_limit,allowed_mime_types FROM {schema}.buckets WHERE id='{BUCKET}') b""")
    require(len(buckets) == 1 and buckets[0]["id"] == BUCKET and buckets[0]["public"] is False,
            "Storage scope or bucket privacy changed")
    objects = query(f"""SELECT coalesce(jsonb_agg(o ORDER BY o.name COLLATE "C"),'[]') FROM
        (SELECT bucket_id,name,metadata,version,owner_id,user_metadata FROM {schema}.objects WHERE bucket_id='{BUCKET}') o""")
    return {"buckets": buckets, "objects": objects}


def check_legacy_copy_archive(path, counts, env):
    # Read/decompress every data block, then compare actual COPY rows with the MVCC snapshot.
    # No restored SQL or user-supplied text is forwarded to logs.
    with subprocess.Popen(["pg_restore", "--exit-on-error", "--data-only", "--file=-", str(path)],
                          env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        seen, table = {}, None
        for line in proc.stdout:
            if table is not None:
                if line.rstrip(b"\r\n") == b"\\.":
                    table = None
                else:
                    seen[table] += 1
            elif line.startswith(b"COPY "):
                table = line.split(b" ", 2)[1].decode("ascii").replace('"', '')
                require(table not in seen, "Duplicate COPY section")
                seen[table] = 0
        require(proc.wait() == 0, f"pg_restore failed while decoding {path.name}")
        require(table is None and seen == counts, f"Incomplete COPY data in {path.name}")


def export_db(query, env, out, migrations, reference):
    version = query("SELECT current_setting('server_version_num')::int")
    require(version // 10000 == 17, "Review PostgreSQL major version")
    ledger_columns = scope.check_scope(query)
    require(ledger_columns == reference["ledger_columns"], "Migration ledger columns differ from reference")
    observed = scope.database_state(query)
    require(observed == reference["database"], "Database rows or sequence differ from independent reference")
    ledger = query("SELECT json_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations")
    files = sorted(migrations.glob("*.sql"))
    require(files and ledger == [f.name.split("_", 1)[0] for f in files], "Migration ledger differs from release")
    # pg_dump --schema=public does not include application objects attached to
    # platform-owned tables. Preserve these two without dumping platform DDL.
    trigger = query("""SELECT pg_get_triggerdef(t.oid) FROM pg_trigger t
        JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace
        JOIN pg_proc f ON f.oid=t.tgfoid JOIN pg_namespace fn ON fn.oid=f.pronamespace
        WHERE n.nspname='auth' AND c.relname='users' AND t.tgname='auth_user_profile_created'
        AND fn.nspname='public' AND f.proname='create_disabled_profile' AND f.pronargs=0
        AND t.tgenabled='O' AND t.tgtype=5 AND t.tgqual IS NULL AND t.tgnargs=0
        AND t.tgconstraint=0 AND NOT t.tgisinternal""")
    policy = query("""SELECT jsonb_build_object('qual',qual,'check',with_check,'roles',to_jsonb(roles),
        'command',cmd,'mode',permissive) FROM pg_policies WHERE schemaname='storage'
        AND tablename='objects' AND policyname='product_media_no_client_objects'""")
    require(trigger and policy["mode"] == "RESTRICTIVE" and policy["command"] == "ALL"
            and set(policy["roles"]) == {"anon", "authenticated"} and policy["qual"] and policy["check"],
            "Expected cross-schema protections missing")
    (out / "platform-attachments.sql").write_text(trigger + ";\n" +
        "CREATE POLICY product_media_no_client_objects ON storage.objects AS RESTRICTIVE FOR ALL TO anon, authenticated "
        + "USING (" + policy["qual"] + ") WITH CHECK (" + policy["check"] + ");\n", encoding="utf8")
    for name, schema in scope.ARCHIVES.items():
        path = out / (name + ".dump")
        scope.dump_archive(env, reference["snapshot"], schema, path)
        require(scope.archive_digest(path, env) == reference["archives"][name],
                name + " archive differs from independent reference")
    (out / "migrations").mkdir()
    for item in files:
        shutil.copyfile(item, out / "migrations" / item.name)
    return {"server_version_num": version, "row_counts": {name: row["count"] for name, row in observed["tables"].items()}, "versions": ledger}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def storage_reader(opener=None):
    # The owner's Auth hook must issue a dedicated SELECT-only role. Ordinary staff
    # and service-role credentials are deliberately ineligible for this worker.
    if opener is None:
        opener = build_opener(NoRedirect())
    origin = f"https://{REF}.supabase.co"
    key = os.environ["VT_PUBLISHABLE_KEY"]
    require(key.startswith("sb_publishable_"), "A publishable API key is required")
    credentials = {"email": os.environ["VT_READER_EMAIL"], "password": os.environ["VT_READER_PASSWORD"]}
    req = Request(origin + "/auth/v1/token?grant_type=password", json.dumps(credentials).encode(),
                  headers={"apikey": key, "Content-Type": "application/json"}, method="POST")
    with opener.open(req, timeout=30) as response:
        token = json.load(response)["access_token"]
    payload = token.split(".")[1]
    claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    require(claims.get("role") == "visiontech_storage_reader" and claims.get("iss") == origin + "/auth/v1",
            "Storage identity lacks the expected read-only role")
    def read(key_path):
        path = "/storage/v1/object/authenticated/" + BUCKET + "/" + quote(key_path, safe="/")
        return opener.open(Request(origin + path, headers={"apikey": key, "Authorization": "Bearer " + token}),
                           timeout=60)
    return read


def collect_objects(state, media, products, out, read):
    keys = {}
    by_id = {row["id"]: row["model"] for row in media}
    for product in products:
        require(all(by_id.get(mid) == product["model"] for mid in product["ids"]),
                "Product attachment has no matching media record")
    for row in media:
        for kind in ("original", "jpeg"):
            key = f"{row['model']}/{kind}/{row[kind + '_sha']}"
            size = row[kind + "_bytes"]
            require(key not in keys or keys[key] == size, "Conflicting media lengths")
            keys[key] = size
    objects = state["objects"]
    require(keys.keys() <= {o["name"] for o in objects}, "Registered image missing from Storage inventory")
    target = out / "objects"
    target.mkdir()
    for obj in objects:
        key = obj["name"]
        require(obj["bucket_id"] == BUCKET and re.fullmatch(r"[A-Z0-9][A-Z0-9-]{0,99}/(original|jpeg)/[a-f0-9]{64}", key),
                "Unexpected object needs a reviewed capture rule")
        expected = key.split("/")[-1]
        size = int(obj["metadata"]["size"])
        require(0 < size <= 8388608 and keys.get(key, size) == size, "Object length conflicts with registry or bucket limit")
        # Fetch each key independently even if two objects contain identical bytes.
        with read(key) as stream:
            data = stream.read(size + 1)
        require(len(data) == size and hashlib.sha256(data).hexdigest() == expected, "Storage content failed verification")
        file = target / expected
        if not file.exists():
            file.write_bytes(data)
    save(out / "storage.json", state)


def capture(out, env, read, migrations, release, reference):
    scope.check_reference(reference, REF, release)
    out.mkdir(mode=0o700)
    with session(env, reference["snapshot"]) as query:
        db = export_db(query, env, out, migrations, reference)
        platform = {
            "extensions": query("SELECT jsonb_object_agg(extname,extversion) FROM pg_extension"),
            "schema_names": query("SELECT jsonb_agg(nspname ORDER BY nspname) FROM pg_namespace WHERE nspname !~ '^pg_(temp|toast)'"),
            "application_owners": query("SELECT jsonb_agg(DISTINCT pg_get_userbyid(relowner)) FROM pg_class WHERE relnamespace='public'::regnamespace")
        }
        state = inventory(query)
        require(scope.metadata_digest(state) == reference["storage_sha256"], "Storage differs from independent reference")
        media = query("SELECT coalesce(json_agg(m),'[]') FROM public.product_media m")
        products = query("SELECT coalesce(json_agg(p),'[]') FROM (SELECT model, coalesce(record->'mediaIds','[]') ids FROM public.products) p")
    collect_objects(state, media, products, out, read)
    with session(env) as query:
        require(inventory(query) == state, "Storage inventory changed during capture")
        require(query("SELECT jsonb_build_object('last_value',last_value,'is_called',is_called) FROM " + scope.SEQ)
                == reference["database"]["sequence"], "Enquiry sequence changed during capture")
    save(out / "reference.json", reference)
    save(out / "platform.json", platform)
    for name in (*RECOVERY_FILES, "deploy/backup/reference.py"):
        target = out / "release" / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, target)
    files = {p.relative_to(out).as_posix(): digest(p) for p in sorted(out.rglob("*")) if p.is_file()}
    save(out / "manifest.json", {"format": 3, "project": REF, "captured_at": datetime.now(timezone.utc).isoformat(),
         "release": release, "files": files, "database": db, "object_count": len(state["objects"])})


if __name__ == "__main__":
    try:
        os.umask(0o077)
        from reference import probe
        directory = Path(os.environ["VT_SCRATCH"]) / "reference"
        probe(directory)
        reference = json.loads((directory / "reference.json").read_bytes())
        scope.check_reference(reference, REF, os.environ["GITHUB_SHA"])
        env = pg_env()
        capture(Path(sys.argv[1]), env, storage_reader(), ROOT / "supabase/migrations", os.environ["GITHUB_SHA"], reference)
    except Exception as error:
        # Provider errors can include customer keys, paths and credentials.
        detail = str(error) if isinstance(error, Stop) else type(error).__name__
        sys.exit("Capture failed: " + detail)
