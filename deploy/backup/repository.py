"""Publish and read-verify a complete recovery set in a pre-initialized repository."""
import drive
import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import backup_scope as scope
from capture import session, check_legacy_copy_archive, BUCKET, HEX, PUBLIC, RECOVERY_FILES, REF, Stop, digest, require


GROUP = ["--host", "visiontech-staging", "--tag", "complete-system"]


def restic(arguments, cwd=None):
    proc = subprocess.run(["restic", *arguments], cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    require(proc.returncode == 0, f"Restic {arguments[0]} failed (exit {proc.returncode})")
    return proc.stdout


def verify_set(bundle, decode=False):
    manifest = json.loads((bundle / "manifest.json").read_bytes())
    require(manifest["format"] in (2, 3) and manifest["project"] == REF, "Unexpected recovery manifest")
    paths = {p.relative_to(bundle).as_posix() for p in bundle.rglob("*") if p.is_file()}
    files = manifest["files"]
    require(paths == set(files) | {"manifest.json"} and
            {"application.dump","ledger.dump","storage.json","platform-attachments.sql","platform.json"} <= paths
            and all("release/" + name in paths for name in RECOVERY_FILES
                    if manifest["format"] == 3 or name != "deploy/backup/backup_scope.py"),
            "Incomplete recovery set")
    versions = manifest["database"]["versions"]
    require(versions and versions == sorted(p.split("/")[1].split("_")[0] for p in paths if p.startswith("migrations/")),
            "Missing migration sources")
    for name, checksum in files.items():
        require(digest(bundle / name) == checksum, "Damaged recovery file")
    state = json.loads((bundle / "storage.json").read_bytes())
    require(len(state["buckets"]) == 1 and state["buckets"][0]["id"] == BUCKET and
            state["buckets"][0]["public"] is False and len(state["objects"]) == manifest["object_count"],
            "Invalid Storage coverage")
    for obj in state["objects"]:
        checksum = obj["name"].rsplit("/", 1)[-1]
        require(HEX.fullmatch(checksum) and ("objects/" + checksum) in files and
                files["objects/" + checksum] == checksum and
                (bundle / "objects" / checksum).stat().st_size == int(obj["metadata"]["size"]),
                "Missing or inconsistent Storage bytes")
    require("identities.dump" not in paths, "Unexpected identity archive")
    counts = manifest["database"]["row_counts"]
    require({"public." + t for t in PUBLIC} | {
            "supabase_migrations.schema_migrations"} <= counts.keys(), "Incomplete table inventory")
    env = {k: os.environ[k] for k in ("PATH","SystemRoot","TEMP","TMP") if k in os.environ}
    if manifest["format"] == 3:
        require("reference.json" in files, "Missing independent reference")
        ref = json.loads((bundle / "reference.json").read_bytes())
        require(ref["project"] == REF and ref["release"] == manifest["release"] and
                set(ref["archives"]) == set(scope.ARCHIVES) and set(counts) == set(scope.TABLES) and
                counts == {name: value["count"] for name, value in ref["database"]["tables"].items()} and
                scope.metadata_digest(state) == ref["storage_sha256"], "Incomplete reference coverage")
        if decode:
            for name in scope.ARCHIVES:
                require(scope.archive_digest(bundle / (name + ".dump"), env) == ref["archives"][name],
                        "Recovered archive differs from independent reference")
    elif decode:
        for archive, schema in scope.ARCHIVES.items():
            check_legacy_copy_archive(bundle / (archive + ".dump"),
                                      {t:n for t,n in counts.items() if t.startswith(schema + ".")}, env)
    return manifest


def confirm_repo(expected):
    require(HEX.fullmatch(expected) and json.loads(restic(["cat", "config"]))["id"] == expected,
            "Repository ID differs from owner-approved destination")


def publish(bundle, repository_id, full_read=False, retain=False, capacity=None, lease=None):
    require(bundle.name == "bundle", "Stable snapshot root required")
    require(verify_set(bundle, decode=True)["format"] == 3, "Publishing requires an attested Stage 3 bundle")
    payload = sum(p.stat().st_size for p in bundle.rglob("*") if p.is_file())
    if capacity:
        capacity(payload * 2 + 64_000_000)
    if lease:
        lease()
    confirm_repo(repository_id)
    output = restic(["backup", "--json", *GROUP, "bundle"], cwd=bundle.parent)
    summary = next((entry for entry in map(json.loads, output.splitlines()) if entry.get("message_type") == "summary"), {})
    short = summary.get("snapshot_id", "")
    require(re.fullmatch(r"[a-f0-9]{8,64}", short), "Backup did not return a snapshot ID")
    matches = json.loads(restic(["snapshots", "--json", *GROUP, short]))
    require(len(matches) == 1 and matches[0]["id"].startswith(short), "Uploaded snapshot cannot be located")
    snapshot = matches[0]["id"]
    manifest_bytes = restic(["dump", snapshot, "/bundle/manifest.json"])
    require(hashlib.sha256(manifest_bytes).hexdigest() == digest(bundle / "manifest.json"), "Snapshot read-back mismatch")
    restic(["check", *(["--read-data"] if full_read else [])])
    if full_read:
        destination = bundle.parent / "verification-restore"
        destination.mkdir(mode=0o700)
        restic(["restore", snapshot, "--target", str(destination)])
        verify_set(destination / "bundle", decode=True)
    if capacity:
        capacity(0)
    policy = ["forget", *GROUP, "--group-by", "host,tags", "--keep-daily", "30"]
    plan = json.loads(restic([*policy, "--dry-run", "--json"]))
    keep = {item["id"] for group in plan for item in group.get("keep") or []}
    require(snapshot in keep, "Retention preview did not preserve the verified snapshot")
    if retain and any(group.get("remove") for group in plan):
        if not full_read:
            restic(["check", "--read-data"])
        if capacity:
            capacity(0)
        if lease:
            lease()
        restic(policy)
        restic(["check"])
    return {"snapshot_id": snapshot, "payload_bytes": sum(p.stat().st_size for p in bundle.rglob("*") if p.is_file()),
            "bytes_added_packed": summary.get("data_added_packed"), "full_read": full_read}


def verify_restored_database(bundle, env):
    require(verify_set(bundle, decode=True)["format"] == 3, "Restore check requires an attested bundle")
    reference = json.loads((bundle / "reference.json").read_bytes())
    with session(env) as query:
        require(scope.check_scope(query, reader=False) == reference["ledger_columns"] and
                scope.database_state(query) == reference["database"],
                "Restored database differs from the independent reference")


if __name__ == "__main__":
    try:
        if sys.argv[1:2] == ["verify-restored-db"] and len(sys.argv) == 3:
            verify_restored_database(Path(sys.argv[2]), os.environ.copy())
            print("Restored application, ledger and sequence match the independent reference.")
            sys.exit(0)
        from reference import probe
        directory = Path(os.environ["VT_SCRATCH"]) / "reference"
        probe(directory)
        drive.configure()
        stats = publish(Path(sys.argv[1]), os.environ["VT_REPOSITORY_ID"],
                        os.environ.get("VT_FULL_READ") == "yes", os.environ.get("VT_RETENTION_APPROVED") == "yes",
                        capacity=drive.check_capacity, lease=lambda: probe(directory))
        probe(directory)
        # The hosted repository may be public. Emit aggregate sizes only.
        print("Snapshot verified. Payload bytes:", stats["payload_bytes"], "new packed bytes:", stats["bytes_added_packed"])
    except Exception as error:
        sys.exit("Repository verification failed: " + (str(error) if isinstance(error, Stop) else type(error).__name__))
