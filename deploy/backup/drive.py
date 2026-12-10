"""Configure the dedicated Drive remote on volatile scratch and check its quota."""
import configparser
import json
import os
import re
import subprocess
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, build_opener

from capture import NoRedirect, require

REMOTE = "visiontech-drive:"
REPOSITORY = REMOTE + "VisionTech-Encrypted-Backups"
GB = 1_000_000_000


def configure():
    require(os.environ["RESTIC_REPOSITORY"] == "rclone:" + REPOSITORY, "Unexpected Drive repository")
    folder = os.environ["VT_DRIVE_FOLDER_ID"]
    require(re.fullmatch(r"[A-Za-z0-9_-]{10,200}", folder), "Invalid private parent folder ID")
    credential = json.loads(os.environ.pop("VT_DRIVE_OAUTH"))
    token = credential["token"]
    require(isinstance(token, dict) and token.get("refresh_token"), "Renewable Drive OAuth authorization required")
    remote = {"type": "drive", "scope": "drive.file", "root_folder_id": folder,
              "token": json.dumps(token, ensure_ascii=True, separators=(",", ":"))}
    for k in ("client_id", "client_secret"):
        value = credential[k]
        require(isinstance(value, str) and value and value.isascii() and value.isprintable(), "Invalid OAuth client configuration")
        remote[k] = value
    config = configparser.ConfigParser(interpolation=None)
    config["visiontech-drive"] = remote
    location = Path(os.environ["VT_SCRATCH"]) / "rclone.conf"
    with open(location, "x", encoding="utf8", opener=lambda p,f: os.open(p,f,0o600)) as stream:
        config.write(stream)
    os.environ["RCLONE_CONFIG"] = str(location)


def usage(*args):
    response = subprocess.run(["rclone", *args, "--json"], capture_output=True)
    require(response.returncode == 0, "Drive usage check failed")
    return json.loads(response.stdout)


def allow(about, size, reserve):
    require(all(type(v) is int and v >= 0 for v in (about.get("total"), about.get("free"),
                about.get("used"), size, reserve)), "Unavailable Drive usage metrics")
    total, free = about["total"], about["free"]
    used = max(about["used"], total - free, size)
    print("Drive repository bytes:", size, "account bytes used:", used, "account bytes free:", free)
    if used + reserve >= 8 * GB:
        print("::warning::Google storage usage or projected usage reached 8 decimal GB.")
    require(used + reserve < 10 * GB and free - reserve >= 5 * GB,
            "Drive capacity limit reached: preserve recovery points and review usage")


def check_capacity(reserve):
    about = usage("about", REMOTE)
    # rclone about refreshes an expired access token in the private, writable config.
    config = configparser.ConfigParser(interpolation=None)
    config.read(os.environ["RCLONE_CONFIG"])
    access = json.loads(config["visiontech-drive"]["token"])["access_token"]
    folder = os.environ["VT_DRIVE_FOLDER_ID"]
    def metadata(path, fields):
        url = "https://www.googleapis.com/drive/v3/files" + path + "?" + urlencode(fields)
        req = Request(url, headers={"Authorization": "Bearer " + access})
        with build_opener(NoRedirect()).open(req, timeout=30) as reply:
            return json.load(reply)
    fields = "id,mimeType,ownedByMe,shared,trashed"
    parent = metadata("/" + folder, {"fields": fields})
    children = metadata("", {"q": f"'{folder}' in parents and name='VisionTech-Encrypted-Backups' and trashed=false",
                            "fields": "nextPageToken,files(" + fields + ")"})
    require(parent.get("id") == folder and not children.get("nextPageToken") and len(children["files"]) == 1,
            "Expected a unique existing repository folder")
    for info in (parent, children["files"][0]):
        require(info.get("mimeType") == "application/vnd.google-apps.folder" and info.get("ownedByMe") is True
                and info.get("shared") is False and info.get("trashed") is False,
                "Backup folders must be owned and private")
    allow(about, usage("size", REPOSITORY)["bytes"], reserve)
