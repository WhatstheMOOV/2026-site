#!/usr/bin/env python3
"""
Copy each school's building photo into Firebase Storage, so the site and the
cards read it from our own bucket instead of a third-party page that can move
or vanish.

    python3 scripts/upload-photos.py FL                 # dry run
    python3 scripts/upload-photos.py FL --live
    python3 scripts/upload-photos.py FL --live --slugs apopka-high

Reads data/photos/<ST>.json. For every photo that has a sourceUrl but no
Storage copy yet, it downloads the source, re-encodes it as a JPEG (longest
side capped at 1600px -- the card is 1360 wide and the OG image 1200), and
uploads it to public/school-bg/<slug>.jpg, the same place the hand-made
records keep theirs. The Storage URL is then written back to
data/photos/<ST>.json and to data/schools-district.json, which is what the
site and make-conference-cards.js read.

fetch-photos.js --upload does the same through gcloud, which only works where
gcloud is signed in. This uses the write key instead, so it runs in a cloud
session: MOOV_FIREBASE_RW_KEY, a base64 service-account JSON for
whatsthemoov-app. Never paste the key into a chat.

An existing object at the destination is never replaced.
"""
import base64, io, json, os, sys, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUCKET = "whatsthemoov-app.appspot.com"
PREFIX = "public/school-bg"
MAX_SIDE = 1600

argv = sys.argv[1:]
if not argv or argv[0].startswith("--"):
    sys.exit(__doc__)
ST = argv[0].upper()
LIVE = "--live" in argv
ONLY = set()
if "--slugs" in argv:
    ONLY = set(argv[argv.index("--slugs") + 1].split(","))

photos_path = os.path.join(ROOT, "data", "photos", f"{ST}.json")
district_path = os.path.join(ROOT, "data", "schools-district.json")
photos = json.load(open(photos_path))
district = json.load(open(district_path))


def storage_url(slug):
    obj = urllib.parse.quote(f"{PREFIX}/{slug}.jpg", safe="")
    return f"https://firebasestorage.googleapis.com/v0/b/{BUCKET}/o/{obj}?alt=media"


todo = [(slug, p) for slug, p in photos["photos"].items()
        if p.get("sourceUrl") and not p.get("backgroundImage")
        and (not ONLY or slug in ONLY)]
if not todo:
    print("nothing to upload")
    sys.exit(0)

if not LIVE:
    for slug, p in todo:
        print(f"{slug}\n  from {p['sourceUrl']}\n  to   gs://{BUCKET}/{PREFIX}/{slug}.jpg")
    print(f"dry run: {len(todo)} photo(s) -- add --live to upload")
    sys.exit(0)

import requests
from PIL import Image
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
OBJ = f"https://storage.googleapis.com/storage/v1/b/{BUCKET}/o/"
# Some hosts refuse requests without a browser-like agent.
UA = {"User-Agent": "Mozilla/5.0 (compatible; photo-copy)"}

done, failed = [], []
for slug, p in todo:
    name = f"{PREFIX}/{slug}.jpg"
    if requests.get(OBJ + urllib.parse.quote(name, safe=""), headers=H, timeout=30).status_code == 200:
        p["backgroundImage"] = storage_url(slug)       # already there: just record it
        done.append(slug)
        continue
    try:
        src = requests.get(p["sourceUrl"], headers=UA, timeout=60)
        src.raise_for_status()
        im = Image.open(io.BytesIO(src.content)).convert("RGB")
    except Exception as e:
        failed.append(f"{slug}: download failed ({str(e)[:100]})")
        continue
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=85, optimize=True, progressive=True)
    up = requests.post(
        f"https://storage.googleapis.com/upload/storage/v1/b/{BUCKET}/o",
        params={"uploadType": "media", "name": name, "ifGenerationMatch": "0"},
        headers={**H, "Content-Type": "image/jpeg"}, data=buf.getvalue(), timeout=120)
    if not up.ok:
        failed.append(f"{slug}: upload failed {up.status_code} {up.text[:120]}")
        continue
    if requests.get(storage_url(slug), timeout=30).status_code != 200:
        failed.append(f"{slug}: uploaded but the public URL does not serve")
        continue
    p["backgroundImage"] = storage_url(slug)
    done.append(slug)

for slug in done:
    if slug in district.get("schools", {}):
        district["schools"][slug]["backgroundImage"] = photos["photos"][slug]["backgroundImage"]

with open(photos_path, "w") as f:
    json.dump(photos, f, indent=1)
    f.write("\n")
with open(district_path, "w") as f:
    json.dump(district, f, indent=1)
    f.write("\n")

print(json.dumps({"uploaded": done, "failed": failed}, indent=1))
