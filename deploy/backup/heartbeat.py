"""Send only the outcome. The monitor's deadline detects jobs that never ran."""
import os
import re
import sys
from urllib.request import build_opener
from capture import NoRedirect, require


def report(url, result, send):
    require(re.fullmatch(r"https://hc-ping\.com/[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}", url),
            "Missing or invalid heartbeat address")
    with send(url if result == "success" else url + "/fail", timeout=15) as reply:
        require(reply.status == 200, "Deadline monitor rejected the report")


if __name__ == "__main__":
    try:
        report(os.environ.get("VT_HEARTBEAT_URL", ""), os.environ["JOB_RESULT"], build_opener(NoRedirect()).open)
    except Exception:
        sys.exit("Independent deadline monitor did not acknowledge the backup job")
    print("Independent monitor acknowledged job status:", os.environ["JOB_RESULT"])
