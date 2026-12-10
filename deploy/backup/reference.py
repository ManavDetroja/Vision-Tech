"""Private SSH snapshot protocol. The forced-command host holds the reference DB credential."""
import json
import os
import re
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import backup_scope as scope
import capture

ROLE = "visiontech_backup_reference"
LIMIT = 65536


def serve(source, sink):
    # Exactly one reviewed release per host. Never accept a command, SQL or path from the runner.
    release = source.readline(64).strip()
    scope.require(re.fullmatch("[0-9a-f]{40}", release) and release == os.environ["VT_APPROVED_RELEASE"],
                  "Reference release not approved")
    env = capture.pg_env(ROLE)
    with capture.session(env) as query:
        scope.require(query("""SELECT current_user=session_user AND current_user='visiontech_backup_reference'
            AND rolbypassrls AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication)
            FROM pg_roles WHERE rolname=current_user"""), "Invalid reference login")
        snapshot = query("SELECT pg_export_snapshot()")
        ledger = scope.check_scope(query, reader=False)
        scope.require(ledger == os.environ["VT_APPROVED_LEDGER_COLUMNS"].split(","),
                      "Managed migration columns differ from approved list")
        reference = {"format": 1, "project": capture.REF, "release": release, "snapshot": snapshot,
                     "issued_at": time.time(), "ledger_columns": ledger, "database": scope.database_state(query),
                     "storage_sha256": scope.metadata_digest(capture.inventory(query, reference=True)), "archives": {}}
        with tempfile.TemporaryDirectory(dir=os.environ["VT_REFERENCE_SCRATCH"]) as tmp:
            for name, schema in scope.ARCHIVES.items():
                path = Path(tmp) / (name + ".dump")
                scope.dump_archive(env, snapshot, schema, path)
                reference["archives"][name] = scope.archive_digest(path, env)
                path.unlink()
        # An issuance receipt lets the recovery custodian authenticate the reference
        # in a restored bundle independently of the GitHub runner and Drive.
        receipt = Path(os.environ["VT_REFERENCE_RECEIPTS"]) / f"{release}-{snapshot}-{time.time_ns()}.json"
        capture.save(receipt, {"project": capture.REF, "release": release, "snapshot": snapshot,
                               "issued_at": reference["issued_at"], "sha256": scope.metadata_digest(reference)})
        print(json.dumps(reference, separators=(",", ":")), file=sink, flush=True)
        while True:
            line = source.readline(16)
            if line == "close\n" or not line:
                return
            scope.require(line == "ping\n" and query("SELECT 1") == 1, "Reference lease lost")
            print("ok", file=sink, flush=True)


def ssh_command(directory, host):
    scope.require(re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,251}", host), "Invalid reference hostname")
    return ["ssh", "-F", "/dev/null", "-T", "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes",
            "-o", "StrictHostKeyChecking=yes", "-o", "GlobalKnownHostsFile=/dev/null",
            "-o", "UserKnownHostsFile=" + str(directory / "hostkeys"), "-o", "ClearAllForwardings=yes",
            "-o", "ForwardAgent=no", "-o", "ConnectionAttempts=1", "-o", "ConnectTimeout=15",
            "-o", "ServerAliveInterval=10", "-o", "ServerAliveCountMax=2", "-i", str(directory / "key"),
            "vtref@" + host]


def ping(proc):
    proc.stdin.write("ping\n")
    proc.stdin.flush()
    scope.require(proc.stdout.readline(8) == "ok\n", "Reference transaction no longer live")


def hold(directory):
    directory.mkdir(mode=0o700)
    for name, variable in [("key","VT_REFERENCE_SSH_KEY"), ("hostkeys","VT_REFERENCE_KNOWN_HOSTS")]:
        (directory / name).write_text(os.environ.pop(variable).strip() + "\n", encoding="ascii")
    release = os.environ["GITHUB_SHA"]
    with subprocess.Popen(ssh_command(directory, os.environ["VT_REFERENCE_HOST"]), env={"PATH": os.environ["PATH"]},
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                          text=True, encoding="ascii") as proc:
        try:
            proc.stdin.write(release + "\n")
            proc.stdin.flush()
            line = proc.stdout.readline(LIMIT)
            scope.require(line.endswith("\n"), "Reference handshake failed")
            reference = json.loads(line)
            scope.check_reference(reference, capture.REF, release)
            ping(proc)
            (directory / "key").unlink()
            capture.save(directory / "reference.json", reference)
            with socket.socket(socket.AF_UNIX) as server:
                server.bind(str(directory / "lease.sock"))
                server.listen(1)
                server.settimeout(8)
                while True:
                    try:
                        client, _ = server.accept()
                    except socket.timeout:
                        ping(proc)
                        continue
                    with client:
                        client.settimeout(5)
                        with client.makefile("rb") as stream:
                            request = stream.readline(16).rstrip(b"\n")
                        scope.require(request in (b"check", b"finish"), "Invalid lease request")
                        ping(proc)
                        if request == b"finish":
                            proc.stdin.write("close\n")
                            proc.stdin.flush()
                            scope.require(proc.wait(timeout=10) == 0, "Reference did not close cleanly")
                        client.sendall(b"ok\n")
                        if request == b"finish":
                            return
        finally:
            proc.kill()


def probe(directory, finish=False):
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(20)
        client.connect(str(directory / "lease.sock"))
        client.sendall(b"finish\n" if finish else b"check\n")
        with client.makefile("rb") as stream:
            scope.require(stream.readline(8) == b"ok\n", "Live independent reference required")


if __name__ == "__main__":
    try:
        os.umask(0o077)
        mode, = sys.argv[1:]
        if mode == "serve":
            serve(sys.stdin, sys.stdout)
        else:
            directory = Path(os.environ["VT_SCRATCH"]) / "reference"
            if mode == "hold":
                hold(directory)
            elif mode in ("check", "finish"):
                probe(directory, mode == "finish")
            else:
                raise scope.Stop("Unknown reference operation")
    except Exception:
        sys.exit("Independent reference unavailable or validation failed")
