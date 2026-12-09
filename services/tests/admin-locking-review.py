"""Side-by-side review suite. Run only on an offline, schema-only local template."""

import argparse
import json
import os
import re
import sys
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.types.json import Jsonb

TEMPLATE = "vt_lock_template"
DRAFT = (
    Path(__file__).resolve().parents[2] / "supabase/migrations/20261209000100_admin_authorization_locking.sql"
)
DIGEST = "2997c97da1c94384e7c8aa3929a96ae3030feca0addd543ecabd06d6ad5ad82b"
NOTE = "public.admin_add_enquiry_note(uuid,text)"
STAFF = "public.admin_set_staff(uuid,uuid,text,text,text,text)"


def connect(database):
    return psycopg.connect(
        host="127.0.0.1",
        hostaddr="127.0.0.1",
        port=args.port,
        dbname=database,
        user="postgres",
        sslmode="disable",
        connect_timeout=3,
        autocommit=True,
        options="-c lock_timeout=8s -c statement_timeout=12s",
    )


def one(conn, query, values=()):
    return conn.execute(query, values).fetchone()[0]


def candidate_present(conn):
    if sha256(DRAFT.read_bytes()).hexdigest() != DIGEST:
        raise RuntimeError("Review draft digest changed")
    bodies = re.findall(r"\nas \$\$(.*?)\$\$;", DRAFT.read_text(), re.DOTALL)
    if len(bodies) != 2:
        raise RuntimeError("Could not identify both reviewed function bodies")
    return all(
        one(conn, "select prosrc from pg_proc where oid=%s::regprocedure", (sig,)).replace("\r\n", "\n")
        == body
        for sig, body in zip((NOTE, STAFF), bodies)
    )


class BoundaryTests(unittest.TestCase):
    def setUp(self):
        self.name = "vt_lock_" + uuid4().hex
        self.control = connect("postgres")
        self.addCleanup(self.control.close)
        self.assertEqual(Path(one(self.control, "show data_directory")).resolve(), args.cluster.resolve())
        self.control.execute(
            sql.SQL("create database {} template {}").format(
                sql.Identifier(self.name), sql.Identifier(TEMPLATE)
            )
        )
        self.addCleanup(self.drop_clone)
        self.db = self.session()
        # A schema-only clone prevents notification fan-out to pre-existing people.
        for table in (
            "auth.users",
            "public.profiles",
            "public.enquiries",
            "public.admin_activity",
            "public.admin_notifications",
            "public.notification_delivery",
            "public.enquiry_notes",
        ):
            self.assertFalse(one(self.db, "select exists(select from " + table + ")"))

    def drop_clone(self):
        self.control.execute(sql.SQL("drop database {}").format(sql.Identifier(self.name)))
        self.assertFalse(
            one(self.control, "select exists(select from pg_database where datname=%s)", (self.name,))
        )

    def session(self):
        conn = connect(self.name)
        self.addCleanup(conn.close)
        return conn

    def user(self, role=None, state="ACTIVE", metadata=True):
        uid = uuid4()
        email = str(uid) + "@example.invalid"
        if metadata:
            self.db.execute(
                "insert into auth.users(id,email,raw_user_meta_data) values(%s,%s,%s)",
                (uid, email, Jsonb({"full_name": "Review fixture"})),
            )
        else:
            self.db.execute("insert into auth.users(id,email) values(%s,%s)", (uid, email))
        self.assertEqual(
            self.db.execute(
                "select role,account_state,full_name,notification_email from public.profiles where id=%s",
                (uid,),
            ).fetchall(),
            [("STAFF", "DISABLED", "Review fixture" if metadata else "", email)],
        )
        if role:
            self.db.execute(
                "update public.profiles set role=%s,account_state=%s where id=%s", (role, state, uid)
            )
        return uid

    def enquiry(self, assignee):
        eid = uuid4()
        self.db.execute(
            """insert into public.enquiries(id,enquiry_code,idempotency_key,customer_name,
            customer_email,customer_phone,enquiry_type,customer_message,consented_at,assigned_to)
            values(%s,%s,%s,'Review fixture','','2025550147','GENERAL_ENQUIRY','Local fixture',now(),%s)""",
            (eid, "VT-" + eid.hex, uuid4(), assignee),
        )
        return eid

    def test_minimal_auth_insert(self):
        self.user(metadata=False)

    def test_auth_metadata_and_trigger(self):
        self.assertTrue(
            one(
                self.db,
                """select exists(select from pg_trigger where
            tgrelid='auth.users'::regclass and tgname='auth_user_profile_created'
            and tgfoid='public.create_disabled_profile()'::regprocedure and tgenabled='O' and tgtype=5)""",
            )
        )
        self.user()

    def test_fixture_assignment(self):
        uid = self.user("STAFF")
        eid = self.enquiry(uid)
        self.assertEqual(one(self.db, "select assigned_to from public.enquiries where id=%s", (eid,)), uid)

    def blocked_pair(self, first, second, first_op, second_op, rollback=False, denial=False):
        first_op(first)
        with ThreadPoolExecutor(max_workers=1) as pool:
            pending = pool.submit(second_op, second)
            try:
                until = time.monotonic() + 5
                while not one(
                    self.db,
                    "select %s::int = any(pg_blocking_pids(%s))",
                    (first.info.backend_pid, second.info.backend_pid),
                ):
                    if pending.done():
                        pending.result()
                        self.fail("Second operation completed before the first released its lock")
                    if time.monotonic() >= until:
                        self.fail("Expected blocker PID was never observed")
                    time.sleep(0.025)
            finally:
                first.execute("rollback" if rollback else "commit")
            if denial:
                with self.assertRaises(psycopg.errors.RaiseException) as caught:
                    pending.result(timeout=10)
                self.assertEqual(caught.exception.diag.message_primary, "Forbidden")
                with self.assertRaises(psycopg.errors.InFailedSqlTransaction):
                    second.execute("select 1")
                second.execute("rollback")
            else:
                pending.result(timeout=10)
                second.execute("commit")
        self.assertEqual(one(second, "select 1"), 1)

    def test_two_session_observer_and_rollback(self):
        self.db.execute("create table public.review_lock_probe(id integer primary key, value integer)")
        self.db.execute("insert into public.review_lock_probe values(1,0)")
        a, b = self.session(), self.session()
        for c in (a, b):
            c.execute("begin isolation level read committed")
        self.blocked_pair(
            a,
            b,
            lambda c: c.execute("update public.review_lock_probe set value=9 where id=1"),
            lambda c: c.execute("update public.review_lock_probe set value=value+1 where id=1"),
            rollback=True,
        )
        self.assertEqual(one(self.db, "select value from public.review_lock_probe where id=1"), 1)

    def test_two_session_abort_and_connection_reuse(self):
        # Exercise the harness's denial path independently of the pending RPCs.
        self.db.execute("create table public.review_lock_probe(id integer primary key, allowed boolean)")
        self.db.execute("insert into public.review_lock_probe values(1,true)")
        a, b = self.session(), self.session()
        for c in (a, b):
            c.execute("begin isolation level read committed")

        def read_allowed(c):
            c.execute("""do $$ begin
                perform 1 from public.review_lock_probe where id=1 and allowed for share;
                if not found then raise exception 'Forbidden'; end if;
            end $$""")

        self.blocked_pair(
            a,
            b,
            lambda c: c.execute("update public.review_lock_probe set allowed=false where id=1"),
            read_allowed,
            denial=True,
        )
        self.assertFalse(one(self.db, "select allowed from public.review_lock_probe where id=1"))

    def reviewed(self):
        if not candidate_present(self.db):
            self.skipTest("BLOCKED: reviewed RPC bodies absent from disposable template")

    def begin(self, conn, role, actor=None):
        conn.execute("begin isolation level read committed")
        conn.execute(sql.SQL("set local role {}").format(sql.Identifier(role)))
        if actor:
            one(conn, "select set_config('request.jwt.claim.sub',%s,true)", (str(actor),))
            one(
                conn,
                "select set_config('request.jwt.claims',%s,true)",
                (json.dumps({"sub": str(actor), "role": "authenticated"}),),
            )

    @contextmanager
    def acting(self, role, actor=None):
        c = self.session()
        self.begin(c, role, actor)
        try:
            yield c
            c.execute("commit")
        except BaseException:
            c.execute("rollback")
            raise
        finally:
            c.close()

    def note(self, c, eid, text):
        return one(c, "select id from public.admin_add_enquiry_note(%s,%s)", (eid, text))

    def edit(self, c, actor, target, role="STAFF", state="ACTIVE"):
        c.execute(
            "select public.admin_set_staff(%s,%s,%s,%s,%s,%s)",
            (actor, target, role, state, "Reviewed fixture", str(target) + "@example.invalid"),
        )

    def notes(self, eid, expected):
        rows = self.db.execute(
            "select id,author_id,note from public.enquiry_notes where enquiry_id=%s", (eid,)
        ).fetchall()
        self.assertCountEqual([(actor, note) for _, actor, note in rows], expected)
        events = self.db.execute(
            """select actor_id,entity_type,details from public.admin_activity
            where entity_id=%s and action='ENQUIRY_NOTE_ADDED'""",
            (eid,),
        ).fetchall()
        self.assertCountEqual(events, [(actor, "ENQUIRY", {"noteId": str(nid)}) for nid, actor, _ in rows])

    def staff_events(self, target, expected):
        records = self.db.execute(
            """select actor_id,entity_type,details from public.admin_activity
            where entity_id=%s and action='STAFF_SETTINGS_CHANGED'""",
            (target,),
        ).fetchall()
        self.assertCountEqual(
            records, [(actor, "STAFF", {"role": role, "state": state}) for actor, role, state in expected]
        )

    def test_invalid_staff_inputs(self):
        self.reviewed()
        manager, target = self.user("ADMIN"), self.user("STAFF")
        before = self.db.execute("select * from public.profiles where id=%s", (target,)).fetchone()
        for role, state in ((None, "ACTIVE"), ("STAFF", None)):
            with self.assertRaises(psycopg.errors.RaiseException) as caught, self.acting("service_role") as c:
                self.edit(c, manager, target, role, state)
            self.assertEqual(caught.exception.diag.message_primary, "Invalid staff settings")
        self.assertEqual(
            self.db.execute("select * from public.profiles where id=%s", (target,)).fetchone(), before
        )
        self.staff_events(target, [])

    def test_rpc_permissions(self):
        self.reviewed()
        for sig, grants in ((NOTE, (False, True, True)), (STAFF, (False, False, True))):
            self.assertEqual(
                self.db.execute(
                    """select proowner='postgres'::regrole,prosecdef,proconfig
                from pg_proc where oid=%s::regprocedure""",
                    (sig,),
                ).fetchone(),
                (True, True, ["search_path=pg_catalog, public, auth, pg_temp"]),
            )
            self.assertEqual(
                tuple(
                    one(self.db, "select has_function_privilege(%s,%s,'EXECUTE')", (r, sig))
                    for r in ("anon", "authenticated", "service_role")
                ),
                grants,
            )

    def test_assignment_and_note_fixture_contract(self):
        # These sequential contracts are shared by the baseline and the draft.
        manager, worker, other = [self.user(r) for r in ("ADMIN", "STAFF", "STAFF")]
        eid = self.enquiry(worker)
        with self.acting("authenticated", worker) as c:
            self.note(c, eid, "  first  ")
        with self.acting("authenticated", manager) as c:
            c.execute("select public.admin_assign_enquiry(%s,%s)", (eid, other))
        with (
            self.assertRaises(psycopg.errors.RaiseException) as caught,
            self.acting("authenticated", worker) as c,
        ):
            self.note(c, eid, "denied")
        self.assertEqual(caught.exception.diag.message_primary, "Forbidden")
        self.notes(eid, [(worker, "first")])

    def test_note_audit_requires_one_event_per_fixture_note(self):
        worker = self.user("STAFF")
        eid, unrelated = self.enquiry(worker), self.enquiry(worker)
        with self.acting("authenticated", worker) as c:
            note_id = self.note(c, eid, "same text")
            self.note(c, unrelated, "same text")
        expected = [(worker, "same text")]
        self.notes(eid, expected)
        # A repeated event for this note must fail even with a valid note elsewhere.
        self.db.execute("begin")
        try:
            self.db.execute(
                """insert into public.admin_activity(actor_id,action,entity_type,entity_id,details)
                   values(%s,'ENQUIRY_NOTE_ADDED','ENQUIRY',%s,%s)""",
                (worker, eid, Jsonb({"noteId": str(note_id)})),
            )
            with self.assertRaises(AssertionError):
                self.notes(eid, expected)
        finally:
            self.db.execute("rollback")
        self.notes(eid, expected)

    def test_disabled_targets_and_protected_chief(self):
        chief, manager, worker = self.user("SUPER_ADMIN"), self.user("ADMIN"), self.user("STAFF", "DISABLED")
        with self.acting("service_role") as c:
            self.edit(c, manager, worker)
            self.edit(c, chief, worker, "ADMIN", "DISABLED")
            self.edit(c, chief, worker, "ADMIN", "ACTIVE")
        before = self.db.execute("select * from public.profiles where id=%s", (chief,)).fetchone()
        for actor, reason in (
            (worker, "Staff profile not found or protected"),
            (self.user("STAFF"), "Forbidden"),
        ):
            with self.assertRaises(psycopg.errors.RaiseException) as caught, self.acting("service_role") as c:
                self.edit(c, actor, chief)
            self.assertEqual(caught.exception.diag.message_primary, reason)
        self.assertEqual(
            self.db.execute("select * from public.profiles where id=%s", (chief,)).fetchone(), before
        )
        self.assertEqual(
            self.db.execute(
                "select role,account_state from public.profiles where id=%s", (worker,)
            ).fetchone(),
            ("ADMIN", "ACTIVE"),
        )
        self.staff_events(chief, [])
        self.staff_events(
            worker, [(manager, "STAFF", "ACTIVE"), (chief, "ADMIN", "DISABLED"), (chief, "ADMIN", "ACTIVE")]
        )

    def test_note_boundaries(self):
        self.reviewed()
        worker, other, manager, chief, disabled = (
            self.user(r, s)
            for r, s in (
                ("STAFF", "ACTIVE"),
                ("STAFF", "ACTIVE"),
                ("ADMIN", "ACTIVE"),
                ("SUPER_ADMIN", "ACTIVE"),
                ("ADMIN", "DISABLED"),
            )
        )
        eid = self.enquiry(worker)
        for actor, message in ((worker, "assigned"), (manager, "manager"), (chief, "chief")):
            with self.acting("authenticated", actor) as c:
                self.note(c, eid, " " + message + " ")
        for actor, target, text, reason in (
            (other, eid, "unassigned", "Forbidden"),
            (disabled, eid, "disabled", "Forbidden"),
            (worker, uuid4(), "missing", "Forbidden"),
            (worker, eid, " ", "Forbidden or invalid note"),
        ):
            with (
                self.assertRaises(psycopg.errors.RaiseException) as caught,
                self.acting("authenticated", actor) as c,
            ):
                self.note(c, target, text)
            self.assertEqual(caught.exception.diag.message_primary, reason)
        self.notes(eid, [(worker, "assigned"), (manager, "manager"), (chief, "chief")])

    def test_staff_boundaries(self):
        self.reviewed()
        chief, manager, worker = [self.user(r) for r in ("SUPER_ADMIN", "ADMIN", "STAFF")]
        target = self.user("STAFF", "DISABLED")
        with self.acting("service_role") as c:
            self.edit(c, manager, target)
            self.edit(c, chief, target, "ADMIN", "DISABLED")
            self.edit(c, chief, target, "ADMIN", "ACTIVE")

        def profile(uid):
            return self.db.execute("select * from public.profiles where id=%s", (uid,)).fetchone()

        for actor, uid, role, reason in (
            (worker, target, "STAFF", "Forbidden"),
            (manager, target, "STAFF", "Staff profile not found or protected"),
            (manager, worker, "ADMIN", "Only a super administrator may manage administrator accounts"),
            (chief, chief, "STAFF", "Staff profile not found or protected"),
            (manager, chief, "STAFF", "Staff profile not found or protected"),
            (self.user("SUPER_ADMIN"), chief, "ADMIN", "Staff profile not found or protected"),
            (self.user("ADMIN", "DISABLED"), worker, "STAFF", "Forbidden"),
        ):
            before = profile(uid)
            with self.assertRaises(psycopg.errors.RaiseException) as caught, self.acting("service_role") as c:
                self.edit(c, actor, uid, role)
            self.assertEqual(caught.exception.diag.message_primary, reason)
            self.assertEqual(profile(uid), before)
        with (
            self.assertRaises(psycopg.errors.InsufficientPrivilege),
            self.acting("authenticated", chief) as c,
        ):
            self.edit(c, chief, worker)
        self.assertEqual(
            self.db.execute(
                "select role,account_state from public.profiles where id=%s", (target,)
            ).fetchone(),
            ("ADMIN", "ACTIVE"),
        )
        self.staff_events(
            target, [(manager, "STAFF", "ACTIVE"), (chief, "ADMIN", "DISABLED"), (chief, "ADMIN", "ACTIVE")]
        )
        for uid in (worker, chief):
            self.staff_events(uid, [])

    def race(self, kind, competitor_first, rollback):
        self.reviewed()
        chief, manager, worker, other = [self.user(r) for r in ("SUPER_ADMIN", "ADMIN", "STAFF", "STAFF")]
        eid = self.enquiry(worker)
        op, competitor = self.session(), self.session()
        if kind == "note":
            self.begin(op, "authenticated", worker)
            self.begin(competitor, "authenticated", manager)

            def operation(c):
                self.note(c, eid, "race note")

            def competing(c):
                c.execute("select public.admin_assign_enquiry(%s,%s)", (eid, other))
        else:
            self.begin(op, "service_role")
            self.begin(competitor, "service_role")

            def operation(c):
                self.edit(c, manager, worker, "STAFF", "DISABLED")

            def competing(c):
                self.edit(c, chief, manager, "ADMIN", "DISABLED")

        denied = competitor_first and not rollback
        if competitor_first:
            self.blocked_pair(competitor, op, competing, operation, rollback, denied)
        else:
            self.blocked_pair(op, competitor, operation, competing, rollback)
        changed = not denied and (competitor_first or not rollback)
        competed = not competitor_first or not rollback
        if kind == "note":
            self.notes(eid, [(worker, "race note")] if changed else [])
            self.assertEqual(
                one(self.db, "select assigned_to from public.enquiries where id=%s", (eid,)),
                other if competed else worker,
            )
            events = self.db.execute(
                "select actor_id,entity_type,details from public.admin_activity "
                "where entity_id=%s and action='ENQUIRY_ASSIGNED'",
                (eid,),
            ).fetchall()
            self.assertEqual(events, [(manager, "ENQUIRY", {"assignedTo": str(other)})] if competed else [])
        else:
            for uid, actor, role, applied in (
                (worker, manager, "STAFF", changed),
                (manager, chief, "ADMIN", competed),
            ):
                self.assertEqual(
                    one(self.db, "select account_state from public.profiles where id=%s", (uid,)),
                    "DISABLED" if applied else "ACTIVE",
                )
                self.staff_events(uid, [(actor, role, "DISABLED")] if applied else [])


def race_case(kind, competitor_first, rollback):
    def test(self):
        self.race(kind, competitor_first, rollback)

    return test


for kind in ("note", "staff"):
    for first in ("authorization", "competitor"):
        for outcome in ("commit", "rollback"):
            setattr(
                BoundaryTests,
                f"test_{kind}_{first}_first_{outcome}",
                race_case(kind, first == "competitor", outcome == "rollback"),
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cluster", type=Path, required=True, help="Local disposable PGDATA")
    parser.add_argument("--port", type=int, required=True)
    args = parser.parse_args()
    for key in tuple(os.environ):
        if key.startswith("PG"):
            del os.environ[key]
    pid_file = (args.cluster / "postmaster.pid").read_text().splitlines()
    if int(pid_file[3]) != args.port or Path(pid_file[1]).resolve() != args.cluster.resolve():
        sys.exit("Local postmaster identity mismatch")
    result = unittest.TextTestRunner(verbosity=2).run(
        unittest.defaultTestLoader.loadTestsFromTestCase(BoundaryTests)
    )
    blocked = sum(reason.startswith("BLOCKED:") for _, reason in result.skipped)
    failed = len(result.errors) + len(result.failures)
    print(
        f"passed={result.testsRun - failed - len(result.skipped)} failed={failed} "
        f"skipped={len(result.skipped) - blocked} blocked={blocked}"
    )
    sys.exit(1 if failed else 2 if blocked else 0)
