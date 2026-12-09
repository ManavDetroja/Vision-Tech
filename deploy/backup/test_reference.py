"""Offline protocol, credential boundary and retention tests. No DB, SSH or Drive connection."""
import contextlib
import io
import json
import os
import tempfile
import socket
import sys
import time
from concurrent.futures import ThreadPoolExecutor
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import backup_scope as scope
import capture
import reference
import repository


class ReferenceTest(unittest.TestCase):
    release = "a" * 40

    def exercise(self, request="ping\nclose\n", alive=True, columns=None, send_release=None):
        query = Mock(side_effect=lambda sql: ("00000001-00000002-1" if "pg_export_snapshot" in sql
                                             else alive if sql == "SELECT 1" else True))
        sink = io.StringIO()
        with tempfile.TemporaryDirectory() as tmp, contextlib.ExitStack() as stack:
            stack.enter_context(patch.dict(os.environ, VT_APPROVED_RELEASE=self.release,
                                           VT_APPROVED_LEDGER_COLUMNS="version", VT_REFERENCE_SCRATCH=tmp,
                                           VT_REFERENCE_RECEIPTS=tmp))
            stack.enter_context(patch.object(capture, "pg_env", return_value={}))
            stack.enter_context(patch.object(capture, "session", return_value=contextlib.nullcontext(query)))
            stack.enter_context(patch.object(scope, "check_scope", return_value=columns or ["version"]))
            stack.enter_context(patch.object(scope, "database_state", return_value={"tables": dict.fromkeys(scope.TABLES)}))
            inventory = stack.enter_context(patch.object(capture, "inventory", return_value={}))
            dumps = stack.enter_context(patch.object(scope, "dump_archive",
                side_effect=lambda env,snap,schema,path: path.write_bytes(b"fixture")))
            stack.enter_context(patch.object(scope, "archive_digest", return_value="0"*64))
            reference.serve(io.StringIO((send_release or self.release) + "\n" + request), sink)
            receipt, = Path(tmp).iterdir()
            self.assertEqual(json.loads(receipt.read_bytes())["sha256"],
                             scope.metadata_digest(json.loads(sink.getvalue().splitlines()[0])))
            inventory.assert_called_once_with(query, reference=True)
            self.assertEqual([c.args[1:3] for c in dumps.call_args_list],
                             [("00000001-00000002-1", s) for s in scope.ARCHIVES.values()])
        return sink.getvalue().splitlines()

    def test_reference_handshake(self):
        ref, ack = self.exercise()
        scope.check_reference(json.loads(ref), capture.REF, self.release)
        self.assertEqual(ack, "ok")

    def test_refuses_release_ledger_and_protocol_drift(self):
        for kwargs in ({"send_release":"b"*40}, {"columns":["unexpected"]}, {"request":"other\n"},
                       {"alive":False}):
            with self.subTest(kwargs=kwargs), self.assertRaises(scope.Stop):
                self.exercise(**kwargs)

    @unittest.skipUnless(hasattr(socket, "AF_UNIX"), "requires local Unix-domain sockets")
    def test_live_holder_over_local_pipes(self):
        ref = dict(format=1, project=capture.REF, release=self.release, snapshot="00000001-00000002-1",
                   issued_at=time.time(), database={"tables":dict.fromkeys(scope.TABLES)}, archives=scope.ARCHIVES)
        # Actual subprocess, pipes, private file and socket. Replace only the SSH transport.
        program = ("import sys; sys.stdin.readline(); print(" + repr(json.dumps(ref)) + ",flush=True)\n"
                   "for line in sys.stdin:\n"
                   " if line=='close\\n': break\n"
                   " if line!='ping\\n': sys.exit(1)\n"
                   " print('ok',flush=True)\n")
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ, VT_REFERENCE_SSH_KEY="fixture",
                VT_REFERENCE_KNOWN_HOSTS="fixture", VT_REFERENCE_HOST="fixture", GITHUB_SHA=self.release), \
                patch.object(reference, "ssh_command", return_value=[sys.executable,"-B","-u","-c",program]):
            directory = Path(tmp) / "ref"
            with ThreadPoolExecutor(1) as pool:
                holder = pool.submit(reference.hold, directory)
                try:
                    for _ in range(200):
                        if holder.done():
                            holder.result()
                        if (directory / "lease.sock").exists():
                            break
                        time.sleep(.02)
                    reference.probe(directory)
                    self.assertEqual(json.loads((directory / "reference.json").read_bytes()),ref)
                    self.assertFalse((directory / "key").exists())
                finally:
                    if (directory / "lease.sock").exists():
                        reference.probe(directory, finish=True)
                holder.result(timeout=10)

    def test_transport_loss(self):
        p = Mock(stdin=io.StringIO(), stdout=io.StringIO(""))
        with self.assertRaises(scope.Stop):
            reference.ping(p)

    def test_reference_connection_scope(self):
        with patch.dict(os.environ, PGHOST="db." + capture.REF + ".supabase.co", PGUSER=reference.ROLE,
                        PGPASSWORD="fixture", PGSSLROOTCERT="fixture", VT_DRIVE_OAUTH="fixture"):
            env = capture.pg_env(reference.ROLE)
            self.assertEqual(env["PGSSLMODE"], "verify-full")
            self.assertNotIn("VT_DRIVE_OAUTH", env)
            with self.assertRaises(scope.Stop):
                capture.pg_env()
            os.environ["PGHOST"] = "db.other.supabase.co"
            with self.assertRaises(scope.Stop):
                capture.pg_env(reference.ROLE)
        args = reference.ssh_command(Path("scratch"), "ref.example.invalid")
        self.assertIn("StrictHostKeyChecking=yes", args)
        self.assertIn("IdentitiesOnly=yes", args)
        with self.assertRaises(scope.Stop):
            reference.ssh_command(Path("scratch"), "-oBadOption")

    def test_dead_reference_prevents_upload(self):
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "bundle"
            bundle.mkdir()
            with patch.object(repository, "verify_set", return_value={"format":3}), \
                 patch.object(repository, "restic") as restic, self.assertRaises(scope.Stop):
                repository.publish(bundle, "id", lease=Mock(side_effect=scope.Stop("expired")))
            restic.assert_not_called()

    def test_quota_or_lease_loss_preserves_history(self):
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "bundle"
            bundle.mkdir()
            (bundle / "manifest.json").write_bytes(b"fixture")
            snap = "a" * 64
            def restic(args, cwd=None):
                if args[0] == "backup":
                    return json.dumps({"message_type":"summary","snapshot_id":snap}).encode()
                if args[0] == "snapshots":
                    return json.dumps([{"id":snap}]).encode()
                if args[0] == "dump":
                    return b"fixture"
                if args[0] == "forget":
                    self.assertIn("--dry-run", args)
                    return json.dumps([{"keep":[{"id":snap}],"remove":[{"id":"old"}]}]).encode()
                self.assertEqual(args[0], "check")
                return b""
            for fail_quota in (True, False):
                lease = Mock(side_effect=[None, None if fail_quota else scope.Stop("lease")])
                capacity = Mock(side_effect=[None,None,scope.Stop("quota") if fail_quota else None])
                with self.subTest(fail_quota=fail_quota), patch.object(repository,"verify_set",return_value={"format":3}), \
                     patch.object(repository,"confirm_repo"), patch.object(repository,"restic",side_effect=restic), \
                     self.assertRaises(scope.Stop):
                    repository.publish(bundle, "id", retain=True, capacity=capacity, lease=lease)


if __name__ == "__main__":
    unittest.main(verbosity=2)
