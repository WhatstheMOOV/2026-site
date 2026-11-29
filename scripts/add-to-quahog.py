#!/usr/bin/env python3
"""
Put schools on the quahog conference roster: render each card, upload it to
Storage, and create its doc in quahog/data/schedules -- the same shape as the
67 Florida docs already there.

    python3 scripts/add-to-quahog.py stamford-high-school            # dry run
    python3 scripts/add-to-quahog.py stamford-high-school --live

Needs a write-capable service account for whatsthemoov-app, base64-encoded
JSON, in MOOV_FIREBASE_RW_KEY. The read-only MOOV_FIRESTORE_RO_KEY cannot
write. Never paste the key into a chat; add it in the environment's settings.

Docs are created, never overwritten: a slug already on the roster is skipped,
because its doc may carry cardPrintedAt / chipUid from a real print.
"""
import base64, json, os, subprocess, sys, tempfile, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT = "whatsthemoov-app"
BUCKET = "whatsthemoov-app.appspot.com"
DOCS = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents"
SITE = "https://joinmoov.com"

args = [a for a in sys.argv[1:] if not a.startswith("--")]
LIVE = "--live" in sys.argv
GRAD = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--grad-year=")), "2029")
if not args:
    sys.exit(__doc__)

schools = json.load(open(os.path.join(ROOT, "data", "schools.json")))
try:
    district = json.load(open(os.path.join(ROOT, "data", "schools-district.json")))["schools"]
except Exception:
    district = {}


def image_url(slug):
    path = urllib.parse.quote(f"public/conferences/{slug}.png", safe="")
    return f"https://firebasestorage.googleapis.com/v0/b/{BUCKET}/o/{path}?alt=media"


def doc_for(slug):
    rec = schools.get(slug) or district.get(slug)
    if not rec:
        sys.exit(f"{slug}: no record in schools.json or schools-district.json")
    img = image_url(slug)
    return {"fields": {
        "exampleUrl": {"stringValue": f"{SITE}/example/{slug}"},
        "conferenceCard": {"booleanValue": True},
        "displayName": {"stringValue": rec["name"]},
        "slug": {"stringValue": slug},
        "gradYear": {"integerValue": GRAD},
        "cardImage": {"stringValue": img},
        "image": {"stringValue": img},
    }}


out = tempfile.mkdtemp(prefix="quahog-")
r = subprocess.run(["node", os.path.join(ROOT, "scripts", "make-conference-cards.js"),
                    "--slugs", ",".join(args), "--out", out],
                   capture_output=True, text=True)
report = json.loads(r.stdout)
if report["failed"] or report["blurryLogo"]:
    sys.exit("not adding: cards failed or held as blurry\n" + json.dumps(report, indent=1))

if not LIVE:
    for s in args:
        print(json.dumps({"path": f"quahog/data/schedules/{s}", "png": f"{out}/{s}.png",
                          **{k: list(v.values())[0] for k, v in doc_for(s)["fields"].items()}}, indent=1))
    print("dry run -- add --live to upload and create")
    sys.exit(0)

import requests
from google.oauth2 import service_account
from google.auth.transport.requests import Request

raw = os.environ.get("MOOV_FIREBASE_RW_KEY")
if not raw:
    sys.exit("MOOV_FIREBASE_RW_KEY is not set")
cred = service_account.Credentials.from_service_account_info(
    json.loads(base64.b64decode(raw)),
    scopes=["https://www.googleapis.com/auth/cloud-platform"])
cred.refresh(Request())
H = {"Authorization": "Bearer " + cred.token}

for s in args:
    if requests.get(f"{DOCS}/quahog/data/schedules/{s}", headers=H, timeout=30).status_code == 200:
        print(f"{s}: already on the roster, left as is")
        continue
    with open(f"{out}/{s}.png", "rb") as f:
        up = requests.post(
            f"https://storage.googleapis.com/upload/storage/v1/b/{BUCKET}/o",
            params={"uploadType": "media", "name": f"public/conferences/{s}.png"},
            headers={**H, "Content-Type": "image/png"}, data=f.read(), timeout=60)
    if not up.ok:
        sys.exit(f"{s}: upload failed {up.status_code} {up.text[:200]}")
    cr = requests.post(f"{DOCS}/quahog/data/schedules", params={"documentId": s},
                       headers=H, json=doc_for(s), timeout=30)
    if not cr.ok:
        sys.exit(f"{s}: doc create failed {cr.status_code} {cr.text[:200]}")
    # Confirm the image the doc points at actually serves.
    ok = requests.get(image_url(s), timeout=30).status_code
    print(f"{s}: uploaded and added (image serves: {ok})")
