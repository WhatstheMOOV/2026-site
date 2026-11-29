"""Snapshot which schools are on the quahog booth roster, and which have been
printed, for tools/coverage.html.

Reads the live schedule docs through moov-print's signed-in store and writes
data/quahog-status.json with only what the dashboard needs: slug, display
name, and when the card was printed. Chip UIDs are deliberately left out --
moov-print keeps its own backups of them out of git for the same reason.

Run with moov-print's interpreter, since it needs that login:
    ~/Desktop/moov-print/.venv/bin/python scripts/quahog-status.py
"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

MOOV_PRINT = Path.home() / "Desktop" / "moov-print"
sys.path.insert(0, str(MOOV_PRINT))
from moovprint.__main__ import _store  # noqa: E402
from moovprint.config import load_config  # noqa: E402

SCHOOL = "quahog"
OUT = Path(__file__).resolve().parents[1] / "data" / "quahog-status.json"


def printed_at(v):
    """cardPrintedAt arrives as a Firestore timestamp; keep an ISO date."""
    if isinstance(v, dict) and "timestampValue" in v:
        return v["timestampValue"][:10]
    if isinstance(v, dict) and "_seconds" in v:
        return datetime.fromtimestamp(v["_seconds"], timezone.utc).strftime("%Y-%m-%d")
    return None


def main() -> int:
    store, _ = _store(load_config())
    body = {"structuredQuery": {"from": [{"collectionId": "schedules"}], "limit": 5000}}
    r = store._req("POST", f"{SCHOOL}/data:runQuery", json=body)
    if not r["ok"]:
        print("could not read the roster:", r["error"])
        return 1
    out = []
    for row in r["data"]:
        doc = row.get("document")
        if not doc:
            continue
        f = doc.get("fields", {})
        out.append({
            "slug": doc["name"].rsplit("/", 1)[-1],
            "name": (f.get("displayName") or {}).get("stringValue"),
            "conferenceCard": bool((f.get("conferenceCard") or {}).get("booleanValue")),
            "hasTapUrl": bool((f.get("tapUrl") or {}).get("stringValue")),
            "printedAt": printed_at(f.get("cardPrintedAt")),
            "district": (f.get("district") or {}).get("stringValue"),
            "districtId": (f.get("districtId") or {}).get("stringValue"),
            "state": (f.get("state") or {}).get("stringValue"),
            "sis": (f.get("sis") or {}).get("stringValue"),
        })
    OUT.write_text(json.dumps({
        "school": SCHOOL,
        "snapshotAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "records": sorted(out, key=lambda x: x["slug"]),
    }, indent=1) + "\n")
    printed = sum(1 for x in out if x["printedAt"])
    print(f"{len(out)} records on {SCHOOL}, {printed} printed -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
