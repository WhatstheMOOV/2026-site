"""Logo quality gate: every logo is checked before a card is made with it.

Kevin kept catching logos that printed badly, one screenshot at a time:
16px favicons blown up into a blur, wide wordmarks shrunk to nothing inside
the circular badge, app-icon tiles sitting as a square inside the circle,
SVGs neither card can draw. This finds all of them up front, so the cards that
follow are clean by construction rather than by someone spotting them.

For every school in a state it takes the logo that actually renders (a
hand-made record wins over the district one, as on the page and the card),
measures it after trimming transparent and white margins, and records:

  issues   what stops the card being made: missing, svg, unreadable,
           small (long side under MIN_PX), wide (aspect outside 0.42-2.4)
  fill     a tile logo (mark on a solid square) cropped to a disc, so it fills
           the badge instead of sitting in it as a square. Not an issue: it
           is fixed here, published with --upload, and both cards use it.

data/logos/<ST>.json is read by make-conference-cards.js (blocked cards are
not rendered), promote-districts.js (fill logos), build-coverage.js (a school
is only complete when its logo passes) and, via the records, the web card.
data/logos/accept.json lists by-eye exceptions: {"<slug>": "why"}.

    ~/Desktop/moov-print/.venv/bin/python scripts/card/logo_qa.py CT [--upload] [--apply]

--apply writes fill logos onto hand-made records in data/schools.json; the
district ones are picked up by promote-districts.js.
"""
import hashlib
import io
import json
import os
import statistics
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
MIN_PX = 100          # the badge prints ~0.4in wide: 100px is ~250dpi, below that it blurs
# A mark up to ~2.4:1 (Hartford's sprout, Stamford's S, Waterbury's cap) reads
# fine inside the circle; wordmarks run wider (Windsor 2.6, Woodland 3.3).
WIDE = (0.42, 2.4)
BUCKET = "whatsthemoov-app.appspot.com"
FILL_PREFIX = "public/school-logos/fill"
TOKEN = "f7150f52-3c80-4bc1-9e66-551b7409a7cd"   # as the hand-made records use
CACHE = Path(os.environ.get("LOGO_CACHE") or Path(tempfile.gettempdir()) / "logo-qa")
CACHE.mkdir(parents=True, exist_ok=True)


def fill_url(key):
    return (f"https://firebasestorage.googleapis.com/v0/b/{BUCKET}/o/"
            + f"{FILL_PREFIX}/{key}.png".replace("/", "%2F") + f"?alt=media&token={TOKEN}")


def fetch(url):
    p = CACHE / hashlib.md5(url.encode()).hexdigest()
    if not p.exists():
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        p.write_bytes(urllib.request.urlopen(req, timeout=20).read())
    return p


def trim(im):
    """Crop to the mark: drop transparent and near-white margins, ignoring specks
    (a stray light pixel on the edge used to stop RHAM's margin being trimmed)."""
    from PIL import ImageFilter
    flat = Image.new("RGBA", im.size, (255, 255, 255, 255))
    flat.alpha_composite(im)
    rgb = flat.convert("RGB")
    # content: clearly not white, and not (mostly) transparent
    diff = rgb.point(lambda v: 255 - v).convert("L").point(lambda v: 255 if v > 30 else 0)
    alpha = im.getchannel("A").point(lambda a: 255 if a > 40 else 0)
    mask = Image.composite(diff, Image.new("L", im.size, 0), alpha)
    bb = mask.filter(ImageFilter.MinFilter(3)).getbbox() or mask.getbbox()
    return im.crop(bb) if bb else im


def is_tile(t):
    """A mark on a solid, non-white square: its edges are opaque and one colour."""
    w, h = t.size
    if not 0.85 <= w / h <= 1.18:
        return False
    px = t.load()
    e = max(1, int(min(w, h) * 0.015))      # just inside the antialiased edge
    samples = []
    for i in range(4, 17):
        f = i / 20
        samples += [px[int(f * (w - 1)), e], px[int(f * (w - 1)), h - 1 - e],
                    px[e, int(f * (h - 1))], px[w - 1 - e, int(f * (h - 1))]]
    opaque = [s for s in samples if s[3] > 200]
    if len(opaque) < 0.9 * len(samples):
        return False
    coloured = [s for s in opaque if min(s[:3]) < 225]
    if len(coloured) < 0.9 * len(opaque):
        return False
    spread = sum(statistics.pstdev([s[i] for s in coloured]) for i in range(3)) / 3
    return spread <= 28


def _ring(t, f):
    """Pixels on the square ring a fraction `f` in from the edge, middles of the sides."""
    w, h = t.size
    px = t.load()
    x0, y0, x1, y1 = int(f * w), int(f * h), int((1 - f) * w) - 1, int((1 - f) * h) - 1
    out = []
    for i in range(5, 16):
        g = i / 20
        x, y = int(x0 + g * (x1 - x0)), int(y0 + g * (y1 - y0))
        out += [px[x, y0], px[x, y1], px[x0, y], px[x1, y]]
    return out


def _median(c):
    return tuple(int(statistics.median(v[i] for v in c)) for i in range(3))


def _far(a, b, d=60):
    return sum(abs(a[i] - b[i]) for i in range(3)) > d


def disc(t, size=600):
    """Turn a tile into a disc that fills the badge without cutting the mark.

    The disc is the tile's own background colour; the tile is scaled so the
    furthest point of the mark sits just inside the circle. A mark that fits
    the inscribed circle (Fairfield's lighthouse) comes out as a plain crop; one
    reaching into the corners (New Canaan's NCPS) is shrunk until it fits. A
    frame around the tile, a ring of a different colour, is cut off first.
    """
    s = min(t.size)
    t = t.crop(((t.width - s) // 2, (t.height - s) // 2,
                (t.width - s) // 2 + s, (t.height - s) // 2 + s))
    for _ in range(3):
        outer = _median(_ring(t, 0.01))
        # A thin outer band unlike what is just inside it is a frame: New
        # Canaan's black edge, East Hampton's blue line around a white mat.
        if not any(_far(outer, _median(_ring(t, f))) for f in (0.05, 0.09)):
            break
        cut = int(t.width * 0.07)
        t = t.crop((cut, cut, t.width - cut, t.height - cut))
    bg = _median(_ring(t, 0.02))
    # The corners outside a rounded tile are white or transparent; paint them the
    # tile colour so they are not mistaken for part of the mark.
    flat = Image.new("RGBA", t.size, bg + (255,))
    flat.alpha_composite(t)
    t = flat
    for corner in ((0, 0), (t.width - 1, 0), (0, t.height - 1), (t.width - 1, t.height - 1)):
        if _far(t.getpixel(corner), bg, 60):
            ImageDraw.floodfill(t, corner, bg + (255,), thresh=220)
    w = t.width
    c = (w - 1) / 2
    # The mark: pixels well away from the tile colour, eroded so hairlines (a
    # tile's faint outline, antialiased corners) drop out and only real strokes
    # count towards how far the mark reaches.
    mask = Image.new("L", t.size, 0)
    mp, px = mask.load(), t.load()
    for y in range(w):
        for x in range(w):
            p = px[x, y]
            if p[3] > 128 and _far(p, bg, 250):    # a faint tile outline is ~230 off
                mp[x, y] = 255
    from PIL import ImageFilter
    mask = mask.filter(ImageFilter.MinFilter(5))
    reach = 0.0
    bb = mask.getbbox()
    if bb:
        mp = mask.load()
        step = max(1, w // 200)
        for y in range(bb[1], bb[3], step):
            for x in range(bb[0], bb[2], step):
                if mp[x, y]:
                    reach = max(reach, ((x - c) ** 2 + (y - c) ** 2) ** 0.5)
    reach = max(reach * 1.06, w * 0.25)
    scale = (size / 2) / reach
    tw = max(1, int(w * scale))
    tile = t.resize((tw, tw), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), bg + (255,))
    off = (size - tw) // 2
    canvas.alpha_composite(tile, (off, off)) if off >= 0 else canvas.alpha_composite(
        tile.crop((-off, -off, -off + size, -off + size)))
    mask = Image.new("L", (size * 4, size * 4), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, size * 4 - 1, size * 4 - 1), fill=255)
    mask = mask.resize((size, size), Image.LANCZOS)
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(canvas, (0, 0), mask)
    return out


def check(url):
    if not url:
        return {"issues": ["missing"]}
    if url.lower().split("?")[0].endswith(".svg"):
        return {"issues": ["svg"]}
    try:
        im = Image.open(fetch(url))
        im.load()
        t = trim(im.convert("RGBA"))
    except Exception as e:  # noqa: BLE001 -- any failure means the card can't use it
        return {"issues": ["unreadable"], "error": str(e)[:120]}
    w, h = t.size
    a = w / max(1, h)
    out = {"w": w, "h": h, "aspect": round(a, 2), "issues": []}
    # The long side is what fills the badge, so it decides sharpness.
    if max(w, h) < MIN_PX:
        out["issues"].append("small")
    if not WIDE[0] <= a <= WIDE[1]:
        out["issues"].append("wide")
    if is_tile(t):
        key = hashlib.md5(url.encode()).hexdigest()[:16]
        d = disc(t)
        d.save(CACHE / f"fill-{key}.png")
        out["fill"] = fill_url(key)
        out["fillKey"] = key
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    upload = "--upload" in sys.argv
    apply = "--apply" in sys.argv
    if not args:
        print(__doc__)
        return 1
    st = args[0].upper()
    hand = json.loads((ROOT / "data/schools.json").read_text())
    promoted = json.loads((ROOT / "data/schools-district.json").read_text())["schools"]
    nat = json.loads((ROOT / f"data/national/{st}.json").read_text())["schools"]
    hand_by_nces = {v.get("nces"): k for k, v in hand.items() if v.get("nces")}
    try:
        accept = json.loads((ROOT / "data/logos/accept.json").read_text())
    except FileNotFoundError:
        accept = {}
    try:
        blocked = json.loads((ROOT / "data/logos/blocked.json").read_text())["blocked"]
    except FileNotFoundError:
        blocked = {}

    rows = {}
    for s in nat:
        hk = s["slug"] if s["slug"] in hand else hand_by_nces.get(s["nces"])
        rec = hand[hk] if hk else promoted.get(s["slug"])
        if not rec:
            continue                      # Tier 0: no branding, no card
        logo = rec.get("logo") if rec.get("showLogo", True) is not False else None
        # a fill logo we made earlier is judged by its source
        src = rec.get("logoSource") or logo
        rows[s["slug"]] = {"hand": hk, "logo": src}

    urls = sorted({r["logo"] for r in rows.values() if r["logo"]})
    with ThreadPoolExecutor(12) as pool:
        results = dict(zip(urls, pool.map(check, urls)))
    results[None] = {"issues": ["missing"]}

    out, fills = {}, {}
    for slug, r in sorted(rows.items()):
        res = dict(results[r["logo"]])
        if r["logo"] in blocked:      # a logo a person rejected: NFL marks, other schools' seals, clipart
            res["issues"] = list(res.get("issues", [])) + ["blocked"]
        issues = [i for i in res.get("issues", []) if not (slug in accept or (r["hand"] and r["hand"] in accept))]
        out[slug] = {"logo": r["logo"], "issues": issues,
                     **{k: res[k] for k in ("w", "h", "aspect", "fill") if k in res}}
        if r["hand"]:
            out[slug]["hand"] = r["hand"]
        if "fill" in res:
            fills[res["fillKey"]] = res["fill"]

    if upload and fills:
        stage = Path(tempfile.mkdtemp(prefix="logo-fill-"))
        for key in fills:
            (stage / f"{key}.png").write_bytes((CACHE / f"fill-{key}.png").read_bytes())
        subprocess.run(["gcloud", "storage", "cp", str(stage / "*.png"),
                        f"gs://{BUCKET}/{FILL_PREFIX}/", "--content-type=image/png"], check=True)

    if apply:
        n = 0
        for slug, r in out.items():
            hk = r.get("hand")
            if hk and r.get("fill") and hand[hk].get("logo") != r["fill"]:
                hand[hk]["logoSource"] = r["logo"]
                hand[hk]["logo"] = r["fill"]
                hand[hk]["logoFill"] = True
                n += 1
        if n:
            (ROOT / "data/schools.json").write_text(json.dumps(hand, indent=2, ensure_ascii=False) + "\n")
        print(f"{n} hand-made records switched to their fill logo")

    dest = ROOT / f"data/logos/{st}.json"
    dest.parent.mkdir(exist_ok=True)
    dest.write_text(json.dumps({"state": st, "minPx": MIN_PX, "schools": out}, indent=1) + "\n")

    from collections import Counter
    c = Counter(i for r in out.values() for i in r["issues"])
    ok = sum(1 for r in out.values() if not r["issues"])
    print(f"{st}: {len(out)} branded schools, {ok} logos pass, "
          f"{sum(1 for r in out.values() if r.get('fill'))} tiles made into discs; issues {dict(c)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
