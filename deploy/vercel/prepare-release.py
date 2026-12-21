"""Materialize verified, LF-preserving SQL from the reviewed Git tree for offline review.

No remote, credentials, Supabase link or SQL execution. The output is deliberately
outside the checkout. Review the manifest again before any deployment approval.
"""
from hashlib import sha256
from pathlib import Path
import re
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[2]
REVIEWED = "98c56022e076caa666927dcd08bf5318178fb713"
MANIFEST = Path(__file__).with_name("release.sha256")


def reviewed_files(lines):
    files = {}
    for line in lines:
        match = re.fullmatch(
            r"([0-9a-f]{64})  ((?:deploy/vercel/)?supabase/migrations/(\d{12,14}_[a-z0-9_]+\.sql))",
            line,
        )
        if not match:
            raise ValueError("Invalid manifest entry")
        digest, path, name = match.groups()
        if name in files or name.startswith("20261210000100_"):
            raise ValueError("Duplicate file or historical email verification draft")
        body = subprocess.check_output(["git", "show", f"{REVIEWED}:{path}"], cwd=ROOT)
        if sha256(body).hexdigest() != digest:
            raise ValueError(f"Digest mismatch for {name}")
        files[name] = body
    versions = [name.split("_", 1)[0] for name in files]
    if (len(files) != 12 or versions != sorted(set(versions))
            or versions[-2:] != ["20261209000100", "20261216122416"]):
        raise ValueError("Unexpected release size, versions or ordering")
    return files


def prepare():
    files = reviewed_files(MANIFEST.read_text(encoding="ascii").splitlines())
    base = Path(tempfile.gettempdir()).resolve()
    if base.is_relative_to(ROOT):
        raise ValueError("Use a temporary directory outside the checkout")
    workspace = Path(tempfile.mkdtemp(prefix="vt-review-only-", dir=base))
    migrations = workspace / "supabase" / "migrations"
    migrations.mkdir(parents=True)
    for name, body in files.items():
        with (migrations / name).open("xb") as dest:
            dest.write(body)
    if {p.name: p.read_bytes() for p in migrations.iterdir()} != files:
        raise ValueError("Release output does not match reviewed files")
    print(f"Verified {len(files)} offline SQL files in {migrations}")


if __name__ == "__main__":
    prepare()
