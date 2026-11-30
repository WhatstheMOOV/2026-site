"""Apply a logo-gap pass: logos agents found for districts the logo gate blocked.

Each agent returns, per district (LEA id), a district logo and/or per-school logos,
each with a kind:
  raster      use as is
  svg         rasterise with rsvg-convert (neither card can draw a remote SVG)
  crop-left   a lockup with the mark on the left: cut the mark out
  crop-top    a lockup with the mark on top: cut the mark out
Every logo (raster too, since signed and CMS URLs expire) is fetched, trimmed,
processed as needed, published to
public/school-logos/<st>/<key>.png, and referenced by that URL.

District logos are written into data/districts/<ST>-promote.json; school logos into
data/districts/<ST>-logo-overrides.json (keyed by page slug). Run the logo gate and
promote-districts.js afterwards.

    ~/Desktop/moov-print/.venv/bin/python scripts/card/apply_logo_picks.py NJ logos-1.json [...]
"""
import hashlib
import json
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BUCKET = "whatsthemoov-app.appspot.com"
TOKEN = "f7150f52-3c80-4bc1-9e66-551b7409a7cd"
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 "
      "(KHTML, like Gecko) Version/17.0 Safari/605.1.15")


def fetch(url, dest):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        dest.write_bytes(urllib.request.urlopen(req, timeout=30).read())
    except urllib.error.URLError as e:
        # Python's bundled CA list misses some school sites' issuers; curl uses
        # the system store and still verifies the certificate.
        if "CERTIFICATE_VERIFY_FAILED" not in str(e):
            raise
        subprocess.run(["curl", "-sSfL", "-A", UA, "-o", str(dest), url], check=True, timeout=60)


def trim(im):
    bb = im.getchannel("A").getbbox()
    im = im.crop(bb) if bb else im
    flat = Image.new("RGBA", im.size, (255, 255, 255, 255))
    flat.alpha_composite(im)
    bb = flat.convert("L").point(lambda v: 255 if v < 235 else 0).getbbox()
    return im.crop(bb) if bb else im


def content_mask(im):
    """What is mark, as opposed to background. A transparent logo: its opaque
    pixels (white artwork included, as Hingham's). An opaque one: pixels unlike
    its corner colour (Littleton's mark sits on a navy panel)."""
    alpha = im.getchannel("A")
    if alpha.getextrema()[0] < 200:
        return alpha.point(lambda a: 255 if a > 40 else 0)
    rgb = im.convert("RGB")
    w, h = im.size
    corners = [rgb.getpixel(p) for p in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1))]
    bg = tuple(sorted(c[i] for c in corners)[1] for i in range(3))
    px = rgb.load()
    m = Image.new("L", im.size, 0)
    mp = m.load()
    for y in range(h):
        for x in range(w):
            p = px[x, y]
            if abs(p[0] - bg[0]) + abs(p[1] - bg[1]) + abs(p[2] - bg[2]) > 90:
                mp[x, y] = 255
    return m


def first_block(im, axis):
    """Cut the first block of content along x (axis 0) or y (axis 1), ending at the
    first clear gap wide enough to separate a mark from its wordmark."""
    m = content_mask(im)
    w, h = im.size
    px = m.load()
    length, other = (w, h) if axis == 0 else (h, w)
    gap, started = 0, False
    need = max(3, length // 200)   # Boston and Hingham leave narrow gaps between mark and wordmark
    for i in range(length):
        filled = any(px[(i, j) if axis == 0 else (j, i)] for j in range(0, other, 2))
        if filled:
            if started and gap >= need and i > other * 0.3:
                end = i - gap
                box = (0, 0, end, h) if axis == 0 else (0, 0, w, end)
                return trim(im.crop(box))
            started, gap = True, 0
        elif started:
            gap += 1
    return im


def process(url, kind, work):
    """Return a published URL for a processed logo, or the original URL for raster."""
    # Raster logos are mirrored too: signed Google Sites links and CMS URLs
    # expire, and a card whose logo won't load now fails instead of printing.
    key = hashlib.md5(f"{url}|{kind}".encode()).hexdigest()[:16]
    src = work / f"{key}.src"
    fetch(url, src)
    head = src.read_bytes()[:400].lstrip()
    # Decide by what the file is, not what the note says: an agent's "svg" note
    # sometimes sits on a PNG.
    is_svg = head.startswith((b"<svg", b"<?xml")) or (b"<svg" in head)
    if is_svg:
        # An SVG (or a crop whose source is an SVG): rasterise first, wide enough
        # that a cropped mark keeps plenty of pixels.
        png = work / f"{key}.svg.png"
        subprocess.run(["rsvg-convert", "-w", "1600", "--keep-aspect-ratio", str(src), "-o", str(png)], check=True)
        im = Image.open(png).convert("RGBA")
    else:
        im = Image.open(src).convert("RGBA")
    im = trim(im)
    if kind and ":" in kind:
        # An explicit cut, as a fraction of the trimmed width/height, for lockups
        # whose mark touches its wordmark (Boston's runner, Triton's Viking).
        side, frac = kind.split(":", 1)
        f = float(frac)
        box = (0, 0, int(im.width * f), im.height) if side == "crop-left" else (0, 0, im.width, int(im.height * f))
        im = trim(im.crop(box))
    elif kind == "crop-left":
        im = first_block(im, 0)
    elif kind == "crop-top":
        im = first_block(im, 1)
    out = work / f"{key}.png"
    im.save(out)
    return out


def main():
    st = sys.argv[1].upper()
    files = sys.argv[2:]
    work = Path(tempfile.mkdtemp(prefix="logo-picks-"))
    promote_f = ROOT / f"data/districts/{st}-promote.json"
    promote = json.loads(promote_f.read_text())
    ov_f = ROOT / f"data/districts/{st}-logo-overrides.json"
    ov = json.loads(ov_f.read_text()) if ov_f.exists() else {"note": "", "overrides": {}}
    staged, refs, nd, ns = [], [], 0, 0

    def publish(url, kind):
        r = process(url, kind, work)
        if isinstance(r, Path):
            staged.append(r)
            return (f"https://firebasestorage.googleapis.com/v0/b/{BUCKET}/o/"
                    f"public%2Fschool-logos%2F{st.lower()}%2F{r.name}?alt=media&token={TOKEN}")
        return r

    for f in files:
        for leaid, pick in json.loads(Path(f).read_text()).items():
            if not isinstance(pick, dict):
                continue
            d = promote["districts"].get(leaid)
            try:
                if d and pick.get("logo"):
                    d["logo"] = publish(pick["logo"], pick.get("kind"))
                    d["logoNote"] = f"gap pass: {pick.get('note', '')}"
                    nd += 1
                for slug, sp in (pick.get("schoolLogos") or {}).items():
                    if sp and sp.get("logo"):
                        ov["overrides"][slug] = publish(sp["logo"], sp.get("kind"))
                        ns += 1
            except Exception as e:  # noqa: BLE001 -- one bad pick shouldn't stop the rest
                print(f"skip {leaid}: {e}", file=sys.stderr)

    if staged:
        subprocess.run(["gcloud", "storage", "cp", *map(str, staged),
                        f"gs://{BUCKET}/public/school-logos/{st.lower()}/",
                        "--content-type=image/png"], check=True, capture_output=True)
    promote_f.write_text(json.dumps(promote, indent=1) + "\n")
    ov["overrides"] = dict(sorted(ov["overrides"].items()))
    ov_f.write_text(json.dumps(ov, indent=1) + "\n")
    print(json.dumps({"districtLogos": nd, "schoolLogos": ns, "processedAndPublished": len(staged)}))


if __name__ == "__main__":
    main()
