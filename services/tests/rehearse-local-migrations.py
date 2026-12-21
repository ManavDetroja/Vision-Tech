"""Test the direct-submission release and historical drafts separately on a new loopback PostgreSQL 17 cluster.

Use local binaries, a clean copy of the pinned Auth migration sources and pgTAP.
There is no existing-cluster option. Nothing reads a project .env or downloads dependencies.
"""
import argparse
import hashlib
import os
import re
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
AUTH_COMMIT = "4eee58f296d9698a1c2c0ae14d7a0b379c7622d3"
DRAFTS = {
    "20261209000100_admin_authorization_locking.sql": "2997c97da1c94384e7c8aa3929a96ae3030feca0addd543ecabd06d6ad5ad82b",
    "20261210000100_enquiry_email_verification.sql": "8ebd447d420198bd184392ef550f895988850a62e93422d832913f89a95e149e",
}
TEMPLATE = "vt_lock_template"
TEST_DB = "vt_master_otp_test"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def rehearse(args, temp):
    env = {k: v for k, v in os.environ.items() if not k.startswith("PG")}
    def run(command, *, input=None, check=True):
        return subprocess.run(list(map(str, command)), input=input, capture_output=True, text=True,
                              encoding="utf8", errors="replace", env=env, check=check)

    auth = args.auth.resolve()
    require(run(["git", "-C", auth, "rev-parse", "HEAD"]).stdout.strip() == AUTH_COMMIT and
            not run(["git", "-C", auth, "status", "--porcelain"]).stdout, "Auth fixture checkout mismatch")
    migrations = sorted((ROOT / "supabase/migrations").glob("*.sql"))
    require(len(migrations) == 12 and [p.name for p in migrations[-2:]] == list(DRAFTS), "Migration set changed")
    session_sql = ROOT / "deploy/vercel/supabase/migrations/20261216122416_vercel_admin_sessions.sql"
    release = [*migrations[:-1], session_sql]
    manifest = (ROOT / "deploy/vercel/release.sha256").read_text("ascii").splitlines()
    require(manifest == [hashlib.sha256(p.read_bytes()).hexdigest() + "  " +
                         p.relative_to(ROOT).as_posix() for p in release],
            "Release files, ordering or hashes changed. Use a clean LF checkout.")
    for path in migrations[-2:]:
        require(hashlib.sha256(path.read_bytes()).hexdigest() == DRAFTS[path.name], "Review hash changed: " + path.name)

    pg = args.pg.resolve()
    if args.pgtap_archive:
        # Install SQL-only extension files into a private copy of the portable distribution.
        pg = Path(shutil.copytree(pg, temp / "pgsql"))
        with tarfile.open(args.pgtap_archive) as archive:
            for member in archive:
                if member.isfile() and "/17/extension/pgtap" in member.name:
                    (pg / "share/extension" / Path(member.name).name).write_bytes(archive.extractfile(member).read())
    bin_dir = pg / "bin"
    psql = bin_dir / ("psql.exe" if os.name == "nt" else "psql")
    env["PATH"] = str(bin_dir) + os.pathsep + env["PATH"]
    require(" 17." in run([psql, "--version"]).stdout, "PostgreSQL 17 required")
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    data = temp / "data"
    run([bin_dir / "initdb", "-D", data, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--locale=C"])
    (data / "pg_hba.conf").write_text("host all postgres 127.0.0.1/32 trust\n")
    ctl = [bin_dir / "pg_ctl", "-D", data, "-w"]
    def sql(db, query=None, file=None):
        return run([psql, "-XAtqw", "-h", "127.0.0.1", "-p", port, "-U", "postgres", "-d", db,
                    "-v", "ON_ERROR_STOP=1", *(["-1"] if file in migrations or file == session_sql else []), "-f", file or "-"], input=query)

    # On Windows the background postmaster can inherit captured pipes and keep the parent waiting for EOF.
    subprocess.run([*ctl, "-l", temp / "postgres.log", "-o", f"-p {port} -c listen_addresses=127.0.0.1", "start"],
                   env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    try:
        require(Path(sql("postgres", "show data_directory").stdout.strip()).resolve() == data, "PGDATA mismatch")
        require(sql("postgres", "select inet_server_addr(),inet_server_port()").stdout.strip() == f"127.0.0.1|{port}",
                "Server address mismatch")
        sql("postgres", "create database vt_lock_template;")
        sql(TEMPLATE, """create role anon; create role authenticated; create role service_role bypassrls;
          create role supabase_auth_admin; create schema auth; create schema extensions;
          grant usage on schema auth,extensions to anon,authenticated,service_role;
          create extension "uuid-ossp"; alter role postgres set search_path to "$user",public,extensions;
          alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
          alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
          alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;""")
        auth_files = sorted((auth / "migrations").glob("*.up.sql"))
        require(len(auth_files) == 75, "Incomplete Auth fixture")
        for path in auth_files:
            body = re.sub(r'\{\{\s*index .Options "Namespace"\s*\}\}', "auth", path.read_text("utf8"))
            sql(TEMPLATE, "set search_path to auth,public,extensions;\n" + body)
        sql(TEMPLATE, """create or replace function auth.uid() returns uuid language sql stable as $$
          select coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),
            nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
          create or replace function auth.role() returns text language sql stable as $$
          select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),
            nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role') $$;""")
        fixture = (ROOT / "deploy/backup/test_recovery.py").read_text("utf8")
        sql(TEMPLATE, fixture[fixture.index("CREATE SCHEMA storage;"):fixture.index("CREATE EXTENSION pgcrypto;")])
        for path in migrations:
            if path.name == next(iter(DRAFTS)):
                # Complete the release on its own clone, without the OTP or RESOLVED drafts.
                sql("postgres", "create database vt_direct_submission_test template vt_lock_template;")
                sql("vt_direct_submission_test", file=path)
                sql("vt_direct_submission_test", file=session_sql)
                print("PASS 12 pinned release files in order (baseline, locking, sessions)", flush=True)
                review = (ROOT / "deploy/vercel/check-readiness.sql").read_text()
                inventory, count, _ = review.split(";", 2)
                checks = sql("vt_direct_submission_test", inventory).stdout
                require("missing" not in checks and "RLS OFF" not in checks and "visiontech_admin_sessions" in checks,
                        "Unexpected application schema or RLS during read-only inventory")
                require(sql("vt_direct_submission_test", count).stdout.strip() == "0",
                        "Unexpected initial active administrator")
                print("PASS read-only schema/permission inventory and aggregate admin count")
                checks = sql("vt_direct_submission_test", """
                    begin;
                    select relrowsecurity from pg_class where oid='public.visiontech_admin_sessions'::regclass;
                    select not has_table_privilege(r, 'public.visiontech_admin_sessions',
                        'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                    from unnest(array['anon','authenticated']) roles(r);
                    select not has_table_privilege('service_role', 'public.visiontech_admin_sessions',
                        'UPDATE,TRUNCATE,REFERENCES,TRIGGER');
                    set local role service_role;
                    insert into public.visiontech_admin_sessions(session_hash,ciphertext)
                      values (repeat('a',64),repeat('x',80));
                    select count(*)=1 from public.visiontech_admin_sessions
                      where session_hash=repeat('a',64) and expires_at=now()+interval '30 minutes';
                    delete from public.visiontech_admin_sessions where session_hash=repeat('a',64);
                    select count(*)=0 from public.visiontech_admin_sessions;
                    rollback;
                """)
                require(checks.stdout.splitlines() == ["t"]*6, "Session store ACL, expiry or CRUD validation failed")
                print("PASS 6 Vercel session checks on the release clone (RLS, grants, service insert/read/delete, TTL)")
                env.update(VT_LOCAL_PSQL=str(psql), VT_LOCAL_PGPORT=str(port))
                print(run(["node", ROOT / "services/tests/enquiry-otp-postgres-local.mjs"]).stdout, end="")
                if env.get("VT_PLAYWRIGHT_MODULE"):
                    # Keep the historical OTP draft out of the browser verification database.
                    browser_db = "vt_admin_workflow_test"
                    sql("postgres", "create database vt_admin_workflow_test template vt_lock_template;")
                    sql(browser_db, file=path)
                    draft = ROOT / "deploy/enquiry-lifecycle/supabase/migrations/20261220075328_resolved_enquiries.sql"
                    privileges = """
                        select oid, proowner, prosecdef, proacl, proconfig from pg_proc
                        where pronamespace='public'::regnamespace and proname in
                        ('admin_dashboard_stats','admin_update_enquiry_status','enqueue_due_followups')
                        order by oid
                    """
                    before = sql(browser_db, privileges).stdout
                    sql(browser_db, "begin;\n" + draft.read_text("utf8") + "\ncommit;")
                    require(len(before.splitlines()) == 3 and before == sql(browser_db, privileges).stdout,
                            "Lifecycle function ownership, grants or configuration changed")
                    print("PASS three lifecycle function identities, owners, grants and search paths preserved")
                    env["VT_ADMIN_DB_DRILL"] = "1"
                    try:
                        drill = run(["node", "--test", "--test-reporter=tap", ROOT / "services/tests/core-host.test.mjs"])
                        require("# skipped 0" in drill.stdout and "# fail 0" in drill.stdout, "Incomplete browser drill")
                        print("PASS browser through hosted adapter and disposable PostgreSQL", flush=True)
                    finally:
                        env.pop("VT_ADMIN_DB_DRILL")
            sql(TEMPLATE, file=path)
            print("Applied to disposable template:", path.name, flush=True)
        sql(TEMPLATE, "create extension pgtap with schema extensions")
        print("PostgreSQL / pgTAP:", sql(TEMPLATE, "select version(),extversion from pg_extension where extname='pgtap'").stdout.strip())
        sql("postgres", "create database vt_master_otp_test template vt_lock_template;")
        for test in sorted((ROOT / "supabase/tests").glob("*.sql")):
            lines = sql(TEST_DB, file=test).stdout.splitlines()
            plan = [int(line[3:]) for line in lines if re.fullmatch(r"1\.\.\d+", line)]
            ok = [int(m[1]) for line in lines if (m := re.match(r"^ok (\d+)\b", line))]
            require(len(plan) == 1 and plan[0] > 0 and ok == list(range(1, plan[0]+1)) and
                    not any(re.search(r"^not ok|^Bail out|#\s*(SKIP|TODO)\b", line, re.I) for line in lines),
                    "Incomplete or failed pgTAP suite: " + test.name)
            print(f"PASS {test.name}: {plan[0]}", flush=True)
        notices = sql(TEST_DB, file=ROOT / "services/tests/enquiry-verification-local.sql").stderr
        require(len(re.findall(r"NOTICE:\s+PASS ", notices)) == 15, "Incomplete OTP SQL suite")
        tables = ["auth.users", "public.profiles", "public.enquiries", "public.admin_activity", "public.enquiry_notes",
                  "public.admin_notifications", "public.email_outbox", "public.notification_delivery",
                  "vt_verification.enquiry_email_challenges"]
        total = sql(TEST_DB, "select " + "+".join("(select count(*) from " + table + ")" for table in tables))
        require(total.stdout.strip() == "0", "Unexpected records after SQL fixture rollback")
        print("PASS 15 OTP SQL assertions; fixture rollback verified", flush=True)
        if args.locking_suite:
            command = [sys.executable]
            if os.name == "nt":
                bootstrap = ("import os,runpy,sys; dlls=os.add_dll_directory(sys.argv[1]); "
                             "sys.argv=sys.argv[2:]; runpy.run_path(sys.argv[0],run_name='__main__')")
                command += ["-c", bootstrap, bin_dir]
            print(run([*command, ROOT / "services/tests/admin-locking-review.py",
                       "--cluster", data, "--port", port]).stdout, end="")
            sql("postgres", "create database vt_enquiry_race_test template vt_lock_template;")
            print(run([sys.executable, ROOT / "services/tests/enquiry-concurrency-local.py",
                       "--cluster", data, "--port", port, "--psql", psql]).stdout, end="")
    finally:
        run([*ctl, "-m", "fast", "stop"])
        require(run([bin_dir / "pg_isready", "-h", "127.0.0.1", "-p", port], check=False).returncode == 2,
                "Disposable listener still reachable")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pg", required=True, type=Path, help="Local PostgreSQL 17 distribution with bin/")
    parser.add_argument("--auth", required=True, type=Path, help="Clean, pinned, local GoTrue checkout")
    parser.add_argument("--pgtap-archive", type=Path, help="Optional local Debian PG17 pgTAP data.tar.xz")
    parser.add_argument("--locking-suite", action="store_true", help="Also run the existing psycopg role/locking tests")
    try:
        with tempfile.TemporaryDirectory(prefix="vt-migration-rehearsal-") as directory:
            rehearse(parser.parse_args(), Path(directory).resolve())
        print("Verified disposable cluster stopped and directory removed.")
    except subprocess.CalledProcessError as exc:
        sys.exit(f"Local command failed ({exc.returncode}): {exc.stderr or exc.stdout}")
