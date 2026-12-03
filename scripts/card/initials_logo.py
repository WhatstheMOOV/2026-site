"""Last-resort logo: the school's initials on a disc in its own colours.

Kevin, 2026-11-29: "if the logo is really incredibly difficult use the school
initials... less than 1% of cases... don't expend extraordinary effort." So this
runs only after the logo gate and every logo gap pass, for schools whose logo is
still missing / small / wide / SVG-only / unreadable (never for one a person
blocked), and only when the school has real brand colours.

Matching each school's own typeface would be the extraordinary effort; the badge
uses one collegiate slab face (Rockwell Bold) in the school's primary colour with
a secondary-colour ring. Initials skip generic words: "Discovery Charter School"
-> DCS, "Neeta School" -> N, at most 3 letters.

Publishes public/school-logos/<st>/initials/<slug>.png, sets it as the school's
logo override, and lists every school that got one in data/logos/<ST>-initials.json
so the count stays visible. Run the logo gate and promote-districts.js afterwards.

    ~/Desktop/moov-print/.venv/bin/python scripts/card/initials_logo.py NJ [--dry-run]
"""
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
BUCKET = "whatsthemoov-app.appspot.com"
TOKEN = "f7150f52-3c80-4bc1-9e66-551b7409a7cd"
FONT = ("/System/Library/Fonts/Supplemental/Rockwell.ttc", 2)   # index 2: Rockwell Bold (1 is Italic)
FIXABLE = {"missing", "small", "wide", "svg", "unreadable"}
GENERIC = {"the", "of", "and", "for", "at", "in", "on", "a", "school", "schools", "high",
           "middle", "junior", "senior", "jr", "sr", "intermediate", "elementary", "upper",
           "lower", "campus", "center", "centre", "no", "number"}


def initials(name):
    words = [w for w in "".join(c if c.isalnum() else " " for c in name).split()
             if w.lower() not in GENERIC and w[0].isalpha()]
    out = "".join(w[0].upper() for w in words)[:3]
    return out or name.strip()[:1].upper()


def hex_rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])


def contrast(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def badge(text, primary, secondary, size=600):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    ring = secondary if secondary and contrast(secondary, primary) >= 1.6 else (255, 255, 255)
    d.ellipse((0, 0, size - 1, size - 1), fill=ring + (255,))
    inset = int(size * 0.07)
    d.ellipse((inset, inset, size - 1 - inset, size - 1 - inset), fill=primary + (255,))
    ink = (255, 255, 255) if contrast((255, 255, 255), primary) >= contrast((17, 17, 17), primary) else (17, 17, 17)
    box = size * (0.62 if len(text) <= 2 else 0.68)
    fs = int(size * 0.6)
    while fs > 20:
        f = ImageFont.truetype(FONT[0], fs, index=FONT[1])
        l, t, r, b = d.textbbox((0, 0), text, font=f)
        if r - l <= box and b - t <= size * 0.5:
            break
        fs -= 6
    l, t, r, b = d.textbbox((0, 0), text, font=f)
    d.text(((size - (r - l)) / 2 - l, (size - (b - t)) / 2 - t), text, font=f, fill=ink + (255,))
    return img


def main():
    st = sys.argv[1].upper()
    dry = "--dry-run" in sys.argv
    # --slugs a,b: badges for schools the card check rejected (clipped crop, stock-looking
    # mark, a high school's mascot on a middle school) even though the gate passed them.
    only = set(sys.argv[sys.argv.index("--slugs") + 1].split(",")) if "--slugs" in sys.argv else None
    qa = json.loads((ROOT / f"data/logos/{st}.json").read_text())["schools"]
    hand = json.loads((ROOT / "data/schools.json").read_text())
    promoted = json.loads((ROOT / "data/schools-district.json").read_text())["schools"]
    nat = {s["slug"]: s for s in json.loads((ROOT / f"data/national/{st}.json").read_text())["schools"]}
    picks = {}
    for slug, r in qa.items():
        issues = set(r.get("issues", []))
        if only is not None:
            if slug not in only:
                continue
            issues = issues or {"card-check"}
        elif not issues or not issues <= FIXABLE:
            continue
        rec = hand.get(r.get("hand")) if r.get("hand") else promoted.get(slug)
        colors = (rec or {}).get("colors") or {}
        if not colors.get("primary"):
            continue
        name = (rec or {}).get("name") or nat[slug]["name"]
        picks[slug] = {"initials": initials(name), "name": name,
                       "primary": colors["primary"], "secondary": colors.get("secondary"),
                       "why": sorted(issues)}
    print(f"{st}: {len(picks)} schools get an initials badge "
          f"({100 * len(picks) / max(1, len(nat)):.1f}% of the state's schools)")
    if dry or not picks:
        for s, p in list(picks.items())[:12]:
            print(f"  {p['initials']:4} {p['name']}  ({', '.join(p['why'])})")
        return

    work = Path(tempfile.mkdtemp(prefix="initials-"))
    for slug, p in picks.items():
        b = badge(p["initials"], hex_rgb(p["primary"]), hex_rgb(p["secondary"]) if p.get("secondary") else None)
        b.save(work / f"{slug}.png")
    subprocess.run(["gcloud", "storage", "cp", str(work / "*.png"),
                    f"gs://{BUCKET}/public/school-logos/{st.lower()}/initials/",
                    "--content-type=image/png"], check=True, capture_output=True)
    ov_f = ROOT / f"data/districts/{st}-logo-overrides.json"
    ov = json.loads(ov_f.read_text()) if ov_f.exists() else {"note": "", "overrides": {}}
    for slug in picks:
        ov["overrides"][slug] = (f"https://firebasestorage.googleapis.com/v0/b/{BUCKET}/o/"
                                 f"public%2Fschool-logos%2F{st.lower()}%2Finitials%2F{slug}.png"
                                 f"?alt=media&token={TOKEN}")
    ov["overrides"] = dict(sorted(ov["overrides"].items()))
    ov_f.write_text(json.dumps(ov, indent=1) + "\n")
    ini_f = ROOT / f"data/logos/{st}-initials.json"
    prev = json.loads(ini_f.read_text())["schools"] if ini_f.exists() else {}
    # Merge: a later run (or a --slugs run) must not drop badges an earlier run made.
    keep = {s: p for s, p in prev.items() if "initials%2F" + s + ".png" in ov["overrides"].get(s, "")}
    ini_f.write_text(json.dumps(
        {"note": "Schools given a generated initials badge as a last resort (scripts/card/initials_logo.py).",
         "schools": dict(sorted({**keep, **picks}.items()))}, indent=1) + "\n")
    print(f"published {len(picks)} badges to public/school-logos/{st.lower()}/initials/")


if __name__ == "__main__":
    main()
