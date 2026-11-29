#!/usr/bin/env python3
"""
Generate a school-style ID card PNG from JSON input.

Usage:
    python generate_id_card.py --json card.json --output card.png

The card layout mirrors the reference design at 2026-site/example:
    +-----------------------------------------------+
    |  [PHOTO]            SCHOOL TITLE              |
    |                                               |
    |          [ 2026   (LOGO)   2027 ]             |
    |                                               |
    |  STUDENT NAME              [BARCODE]          |
    |  --------------------------------------       |
    |  [logo] footerText           Date Issued: ... |
    +-----------------------------------------------+

See examples/sample.json for the full input schema.
"""

import argparse
import hashlib
import json
import os
import random
import sys
import tempfile
import urllib.request
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

# -----------------------------------------------------------------------------
# Paths
# -----------------------------------------------------------------------------
SCRIPT_DIR = Path(__file__).resolve().parent
SKILL_DIR = SCRIPT_DIR.parent
# Vendored here, assets sit beside the script; in the original plugin layout
# they sat one level up. Check both so either arrangement works.
ASSETS_DIR = next(
    (d for d in (SCRIPT_DIR / "assets", SKILL_DIR / "assets") if d.is_dir()),
    SCRIPT_DIR / "assets",
)
DEFAULT_PHOTO = ASSETS_DIR / "bart.png"

# Font search order (first existing wins). SF Pro Rounded is preferred on macOS;
# bundled Nunito gives a similar rounded look on other platforms; Inter is the
# final fallback.
FONT_SEARCH = [
    "/System/Library/Fonts/SFNSRounded.ttf",
    "/System/Library/Fonts/SF-Pro-Rounded-Black.otf",
    "/System/Library/Fonts/SF-Pro-Rounded.otf",
    "/Library/Fonts/SF-Pro-Rounded.otf",
    str(ASSETS_DIR / "Nunito-Variable.woff2"),
    str(ASSETS_DIR / "Inter-Variable.woff2"),
]

# Cache directory for downloaded URLs (logos, backgrounds, etc.)
URL_CACHE = Path(tempfile.gettempdir()) / "id_card_generator_cache"


# -----------------------------------------------------------------------------
# Color helpers
# -----------------------------------------------------------------------------
def hex_to_rgb(h):
    if not isinstance(h, str):
        return (17, 17, 17)
    h = h.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return (17, 17, 17)
    try:
        return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    except ValueError:
        return (17, 17, 17)


def darken(rgb, factor):
    return tuple(max(0, min(255, int(c * factor))) for c in rgb)


def rgba(rgb, a=255):
    if len(rgb) == 4:
        return rgb
    return (rgb[0], rgb[1], rgb[2], a)


# -----------------------------------------------------------------------------
# Font loading
# -----------------------------------------------------------------------------
def _candidate_fonts(font_override):
    """Yield font paths in priority order."""
    if font_override:
        yield Path(font_override)
    for p in FONT_SEARCH:
        yield Path(p)


def load_font(size, weight=900, font_override=None):
    """Load a font at the given size and weight (100-900) with rounded preference.

    Priority: explicit fontPath > SF Pro Rounded (macOS) > Nunito (bundled) >
    Inter (bundled) > system fallbacks > PIL default.
    """
    for path in _candidate_fonts(font_override):
        if path and path.exists():
            try:
                f = ImageFont.truetype(str(path), size)
                # Variable font weight axis (silently ignored on static fonts)
                try:
                    f.set_variation_by_axes([weight])
                except Exception:
                    pass
                return f
            except Exception:
                continue

    # System fallbacks
    for sys_font in [
        "/System/Library/Fonts/Helvetica.ttc",
        "/Library/Fonts/Arial.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ]:
        if os.path.exists(sys_font):
            try:
                return ImageFont.truetype(sys_font, size)
            except Exception:
                pass

    return ImageFont.load_default()


# -----------------------------------------------------------------------------
# Image helpers
# -----------------------------------------------------------------------------
def _fetch_url(url):
    """Download a URL to the local cache, returning the cached file path."""
    URL_CACHE.mkdir(parents=True, exist_ok=True)
    key = hashlib.sha1(url.encode("utf-8")).hexdigest()
    # Best-effort extension from the URL path
    ext = ".img"
    for candidate in (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"):
        if candidate in url.lower():
            ext = candidate
            break
    cached = URL_CACHE / f"{key}{ext}"
    if cached.exists() and cached.stat().st_size > 0:
        return cached
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (compatible; id-card-generator)",
            },
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
        cached.write_bytes(data)
        return cached
    except Exception as e:
        print(f"WARNING: failed to fetch {url}: {e}", file=sys.stderr)
        return None


def load_image_safe(path_or_url):
    """Open an image to RGBA from a local path or http(s) URL. Returns None on failure."""
    if not path_or_url:
        return None
    src = str(path_or_url)
    if src.startswith("http://") or src.startswith("https://"):
        p = _fetch_url(src)
        if p is None:
            return None
    else:
        p = Path(src)
        if not p.exists():
            return None
    try:
        return Image.open(p).convert("RGBA")
    except Exception:
        return None


def cover_fit(img, target_w, target_h):
    """Resize image to cover the target box, cropping the overflow."""
    iw, ih = img.size
    scale = max(target_w / iw, target_h / ih)
    new_size = (int(iw * scale), int(ih * scale))
    img = img.resize(new_size, Image.LANCZOS)
    x = (new_size[0] - target_w) // 2
    y = (new_size[1] - target_h) // 2
    return img.crop((x, y, x + target_w, y + target_h))


def trim_transparent(img, threshold=8):
    """
    Crop fully-transparent margins off a logo.

    Brand logos routinely ship inside a large transparent canvas. Fitting that
    whole canvas into the card's logo circle scales the mark itself down to
    almost nothing -- Orange County's OCPS mark rendered as a few pixels in the
    middle of an otherwise empty circle. Trimming first means the circle is
    filled by the mark rather than by its padding.
    """
    if img.mode != "RGBA":
        return img
    alpha = img.getchannel("A")
    box = alpha.point(lambda a: 255 if a > threshold else 0).getbbox()
    if not box:
        return img
    w, h = img.size
    # Ignore a trim that would barely change anything.
    if box[2] - box[0] > w * 0.98 and box[3] - box[1] > h * 0.98:
        return img
    return img.crop(box)


# A logo enlarged by more than this prints visibly soft. Measured on the
# Connecticut set: 1.0x and under is crisp, Danbury's seal at 1.96x is blurry.
MAX_LOGO_STRETCH = 1.25


def trim_invisible_on_white(img, alpha_min=40, light=235):
    """
    Crop margins that would not show on the white logo badge.

    trim_transparent keeps any opaque pixel, including white ones. Danbury's
    logo is a seal beside a white wordmark on a transparent 283x75 canvas: on
    the white badge the wordmark vanishes but still counts as width, so the
    seal was fitted at a quarter of the badge and printed as a speck. Pixels
    that are transparent or near-white are both invisible here, so the bounding
    box is taken over everything else. Interior white detail is untouched --
    only the outer margins are cropped.
    """
    rgba = img if img.mode == "RGBA" else img.convert("RGBA")
    r, g, b, a = rgba.split()
    vis_alpha = a.point(lambda v: 255 if v > alpha_min else 0)
    lum = Image.merge("RGB", (r, g, b)).convert("L")
    not_light = lum.point(lambda v: 255 if v < light else 0)
    from PIL import ImageChops
    box = ImageChops.multiply(vis_alpha, not_light).getbbox()
    if not box:
        return img
    w, h = rgba.size
    if box[2] - box[0] > w * 0.98 and box[3] - box[1] > h * 0.98:
        return img
    return rgba.crop(box)


def is_knockout(img, threshold=200):
    """
    Is this a white/light logo meant for a dark background?

    Brand records often hand back the knockout version of a mark. Pasted on
    the card's white logo badge it simply vanishes -- Orange County's wordmark
    rendered as two small squares with invisible text beside them. Measure the
    mean luminance of the pixels that are actually opaque; if the mark is
    overwhelmingly light, the badge behind it has to be dark instead.
    """
    if img.mode != "RGBA":
        img = img.convert("RGBA")
    px = img.getdata()
    tot = n = 0
    for r, g, b, a in px:
        if a < 40:
            continue
        tot += 0.299 * r + 0.587 * g + 0.114 * b
        n += 1
    if n < 24:
        return False
    return (tot / n) > threshold


def contain_fit(img, target_w, target_h):
    """Resize image to fit inside the box, preserving aspect ratio."""
    iw, ih = img.size
    scale = min(target_w / iw, target_h / ih)
    new_size = (max(1, int(iw * scale)), max(1, int(ih * scale)))
    return img.resize(new_size, Image.LANCZOS)


# -----------------------------------------------------------------------------
# Barcode generation (Code 128-style visual; not a real scannable barcode
# unless a barcode image path is supplied in the JSON)
# -----------------------------------------------------------------------------
def make_nfc_mark(size, color=(0, 0, 0, 255)):
    """
    The contactless/NFC mark: four arcs radiating to the right.

    Drawn rather than shipped as an asset so it scales to any card width and
    takes the card's own ink colour. Geometry follows the EMV contactless
    symbol -- arcs of increasing radius sharing a centre off the left edge,
    each spanning roughly +/-48 degrees.
    """
    ss = size * 4                      # supersample, then downscale for edges
    img = Image.new("RGBA", (ss, ss), (255, 255, 255, 0))
    d = ImageDraw.Draw(img)
    cx = ss * 0.10                     # centre sits off to the left
    cy = ss / 2
    stroke = max(2, int(ss * 0.085))
    for i in range(4):
        r = ss * (0.20 + 0.22 * i)
        d.arc([cx - r, cy - r, cx + r, cy + r], start=-48, end=48,
              fill=color, width=stroke)
    return img.resize((size, size), Image.LANCZOS)


def make_qr(text, size):
    """
    A real, scannable QR carrying `text`, rendered `size` x `size`.

    This replaces the mock barcode on conference cards: the bars were a visual
    prop with no information in them, whereas the QR takes a prospect straight
    to that school's own /example page from the booth.

    Error correction is M -- a card gets handled, and a URL this short has
    plenty of room spare at that level.
    """
    import qrcode
    from qrcode.constants import ERROR_CORRECT_M

    q = qrcode.QRCode(version=None, error_correction=ERROR_CORRECT_M,
                      box_size=10, border=1)
    q.add_data(text)
    q.make(fit=True)
    img = q.make_image(fill_color="black", back_color="white").convert("RGBA")
    return img.resize((size, size), Image.NEAREST)   # keep the modules crisp


def _mix(c, other, amount):
    """Blend colour `c` toward `other` by `amount` (0 = c, 1 = other)."""
    return tuple(int(c[i] + (other[i] - c[i]) * amount) for i in range(3)) + (255,)


def make_barcode(text, width, height):
    """Generate a visual barcode-like image. Deterministic for given text."""
    img = Image.new("RGBA", (width, height), (255, 255, 255, 0))
    draw = ImageDraw.Draw(img)

    seed = int(hashlib.md5(text.encode("utf-8")).hexdigest()[:8], 16)
    rng = random.Random(seed)

    bar_h = height          # no numeric line: bars use the whole block
    margin_x = max(2, width // 60)
    avail = width - 2 * margin_x

    # Generate 50-80 bars of varying widths
    bars = []
    total = 0
    while total < avail:
        w = rng.choice([1, 1, 1, 2, 2, 3])
        bars.append(w)
        total += w
    # Trim
    while total > avail and bars:
        total -= bars.pop()

    x = margin_x
    for i, w in enumerate(bars):
        if i % 2 == 0:  # alternating: black, white
            draw.rectangle([x, 0, x + w - 1, bar_h], fill=(0, 0, 0, 255))
        x += w

    # No numeric line beneath the bars.
    return img


# -----------------------------------------------------------------------------
# Text helpers
# -----------------------------------------------------------------------------
def text_size(draw, text, font):
    bbox = draw.textbbox((0, 0), text, font=font)
    return bbox[2] - bbox[0], bbox[3] - bbox[1]


def fit_font_size(draw, text, max_w, start_size, weight, font_override, min_size=10):
    """Shrink the font size until text fits in max_w."""
    size = start_size
    while size > min_size:
        f = load_font(size, weight=weight, font_override=font_override)
        w, _ = text_size(draw, text, f)
        if w <= max_w:
            return f
        size -= 2
    return load_font(min_size, weight=weight, font_override=font_override)


def wrap_to_width(draw, text, font, max_w):
    """Wrap text to multiple lines so each line fits in max_w."""
    words = text.split()
    if not words:
        return [text]
    lines = []
    current = words[0]
    for w in words[1:]:
        trial = current + " " + w
        tw, _ = text_size(draw, trial, font)
        if tw <= max_w:
            current = trial
        else:
            lines.append(current)
            current = w
    lines.append(current)
    return lines


def fit_block_text(draw, text, max_w, max_h, max_lines, weight, font_override,
                   start_size, min_size, line_spacing=1.12):
    """Find the largest font size where wrapping `text` fits in (max_w, max_h)
    with at most `max_lines` lines. Returns (font, lines, line_height)."""
    best = None
    size = start_size
    while size >= min_size:
        font = load_font(size, weight=weight, font_override=font_override)
        lines = wrap_to_width(draw, text, font, max_w)
        # If any single word still overflows the width, this size is too big
        overflow = any(text_size(draw, ln, font)[0] > max_w for ln in lines)
        if not overflow and len(lines) <= max_lines:
            # Compute total height
            _, sample_h = text_size(draw, "Mg", font)
            line_h = int(sample_h * line_spacing)
            total_h = line_h * len(lines)
            if total_h <= max_h:
                best = (font, lines, line_h)
                break
        size -= 2
    if best is None:
        font = load_font(min_size, weight=weight, font_override=font_override)
        lines = wrap_to_width(draw, text, font, max_w)[:max_lines]
        _, sample_h = text_size(draw, "Mg", font)
        line_h = int(sample_h * line_spacing)
        best = (font, lines, line_h)
    return best


# -----------------------------------------------------------------------------
# Drawing primitives
# -----------------------------------------------------------------------------
def height_fit(img, target_h):
    """Resize image so its height matches target_h, preserving aspect ratio."""
    iw, ih = img.size
    scale = target_h / ih
    new_size = (max(1, int(iw * scale)), target_h)
    return img.resize(new_size, Image.LANCZOS)


def draw_photo_box(card, x, y, size, border_w, photo_path, photo_fit="height",
                   box_w=None):
    """Draw the bordered photo box, with the photo (or default Bart) inside.

    photo_fit: "height" (default) scales the image to box height, centered
               horizontally, with whitespace on the sides for portrait shots.
               "cover" fills the entire box, cropping overflow.
    box_w:     width of the box; defaults to `size`, i.e. square. A school ID
               photo is a portrait crop, so a narrower box both looks right and
               hands the width back to the title and the year row.
    """
    draw = ImageDraw.Draw(card)
    box_w = size if box_w is None else box_w
    # White fill + black border
    draw.rectangle([x, y, x + box_w, y + size],
                   fill=(255, 255, 255, 255),
                   outline=(17, 17, 17, 255),
                   width=border_w)

    inner = size - 2 * border_w             # inner height
    inner_w = box_w - 2 * border_w          # inner width
    inner_x = x + border_w
    inner_y = y + border_w

    # Try the JSON-supplied photo, then fall back to the bundled default
    photo = load_image_safe(photo_path)
    if photo is None and DEFAULT_PHOTO.exists():
        photo = load_image_safe(DEFAULT_PHOTO)

    if photo is not None:
        if photo_fit == "cover":
            photo = cover_fit(photo, inner_w, inner)
            card.paste(photo, (inner_x, inner_y), photo)
        else:
            # "height" — scale height to inner, center horizontally, then clip
            # to the inner box so wide images don't escape the frame.
            photo = height_fit(photo, inner)
            pw, ph = photo.size

            # Build a clip the size of the inner box and paste with proper alpha
            clip = Image.new("RGBA", (inner_w, inner), (255, 255, 255, 0))
            clip.paste(photo, ((inner_w - pw) // 2, 0), photo)
            card.paste(clip, (inner_x, inner_y), clip)
    else:
        # Placeholder: gray with "PHOTO" text
        draw.rectangle((inner_x, inner_y, inner_x + inner_w, inner_y + inner),
                       fill=(220, 220, 220, 255))
        f = load_font(max(14, size // 8), weight=700)
        tw, th = text_size(draw, "PHOTO", f)
        tx = inner_x + (inner - tw) // 2
        ty = inner_y + (inner - th) // 2
        draw.text((tx, ty), "PHOTO", font=f, fill=(140, 140, 140, 255))


def draw_stroked_text(draw, xy, text, font, fill, stroke_color, stroke_w, anchor="la"):
    """Draw text with a fat stroke (mimics CSS text-shadow stroke trick)."""
    draw.text(xy, text, font=font, fill=fill,
              stroke_width=stroke_w, stroke_fill=stroke_color, anchor=anchor)


def draw_year_strip(card, top, left, right, height, strip_color,
                    year_left, year_right, year_color,
                    logo_img, logo_border_color, font_override,
                    show_logo_circle=True, safe_inset=0, year_label="",
                    right_logo=None, initials="", initials_color=None,
                    max_logo_stretch=MAX_LOGO_STRETCH):
    """Draw the year strip with an oversized logo circle that overflows it.

    `safe_inset` keeps the year text away from the strip's left and right
    edges so it doesn't get clipped by print bleed.
    """
    draw = ImageDraw.Draw(card)
    width = right - left
    # Strip background (extends to the supplied bounds — bleed-friendly)
    draw.rectangle([left, top, right, top + height], fill=strip_color)

    cx = left + width // 2
    cy = top + height // 2
    border_w = max(3, height // 22)

    # Logo badge slightly overlaps the strip top/bottom.
    #
    # A circle is the preferred shape and the logo chooser picks a near-square
    # mark where the brand offers one. The pill is the fallback for brands that
    # only publish a wide wordmark -- Orange County's OCPS logo is 321x70,
    # 4.6:1, and inside a circle it occupies a fifth of the height. The
    # threshold is deliberately high so the circle wins wherever it can.
    diameter = int(height * 1.10) if show_logo_circle else 0
    badge_w = diameter
    logo_trimmed = trim_transparent(logo_img) if logo_img is not None else None
    # A knockout logo gets a dark badge and keeps its light pixels; anything
    # else sits on white, where light margins are as empty as transparent ones.
    if logo_trimmed is not None and not is_knockout(logo_trimmed):
        logo_trimmed = trim_invisible_on_white(logo_trimmed)
    if show_logo_circle and logo_trimmed is not None:
        lw0, lh0 = logo_trimmed.size
        aspect = lw0 / max(1, lh0)
        if aspect > 3.2:          # only a genuinely wide wordmark
            # Cap the pill so it cannot crowd out the years.
            # Capped tighter than it once was: the right slot now carries a
            # word rather than a four-digit year, and a 0.46 pill left
            # JOINMOOV.COM jammed against the badge.
            badge_w = min(int(diameter * min(aspect / 1.9, 2.1)), int(width * 0.30))

    # ---- layout ----------------------------------------------------------
    # The slots are measured from their contents rather than split evenly
    # around a centred badge. Centring the badge worked while both sides held
    # a four-digit year; the moment the right side carried JOINMOOV.COM plus a
    # mark, the right slot was ~148px for a 12-character word and the text ran
    # off the card. So: size both blocks first, then put the badge in whatever
    # space is left between them.
    gap = max(14, width // 22)
    stroke_w = max(1, height // 120)
    text_left = left + safe_inset
    text_right = right - safe_inset
    span = text_right - text_left

    # Left block: optional caption stacked over the year.
    year_font = fit_font_size(
        draw, year_left, max_w=int(span * 0.26),
        start_size=int(height * 0.55), weight=900,
        font_override=font_override, min_size=int(height * 0.22),
    )
    yw, yh = text_size(draw, year_left, year_font)
    label_font = lw_ = lh_ = None
    if year_label:
        label_font = fit_font_size(
            draw, year_label, max_w=int(span * 0.26),
            start_size=int(height * 0.20), weight=700,
            font_override=font_override, min_size=int(height * 0.10),
        )
        lw_, lh_ = text_size(draw, year_label, label_font)
    left_w = max(yw, lw_ or 0)

    # Right block: optional mark, then its text. The mark is sized to the
    # text's own cap height so the two read as one lockup -- done in two
    # passes, because the mark's width is only known once its height is, and
    # the text can only be fitted once that width is reserved.
    gap_r = max(6, height // 14) if right_logo is not None else 0
    right_font = fit_font_size(
        draw, year_right, max_w=max(20, int(span * 0.40)),
        start_size=int(height * 0.52), weight=900,
        font_override=font_override, min_size=int(height * 0.13),
    )
    right_mark = None
    if right_logo is not None:
        _, cap_h = text_size(draw, year_right, right_font)
        right_mark = contain_fit(trim_transparent(right_logo), cap_h, cap_h)
        right_font = fit_font_size(
            draw, year_right,
            max_w=max(20, int(span * 0.34) - right_mark.size[0] - gap_r),
            start_size=right_font.size, weight=900,
            font_override=font_override, min_size=int(height * 0.13),
        )
    mark_w = right_mark.size[0] if right_mark is not None else 0
    rtw, rth = text_size(draw, year_right, right_font)
    right_w = mark_w + gap_r + rtw

    # The badge takes the middle, clamped to what is actually free.
    free = span - left_w - right_w - 2 * gap
    badge_w = max(int(height * 0.6), min(badge_w, free))
    # The clamp narrows the badge but nothing narrowed its height, so a
    # circle squeezed by JOINMOOV.COM printed as a tall oval. Keep it round:
    # a badge no wider than the circle sets the circle's size.
    # Capped at the strip's height too: a circle a pixel or two taller than
    # the strip poked its outline out above it as a small nub.
    if badge_w < diameter:
        diameter = badge_w = min(badge_w, height)
    badge_cx = text_left + left_w + gap + badge_w // 2

    # ---- draw ------------------------------------------------------------
    left_cx = text_left + left_w // 2
    if year_label:
        # Centre the pair on the ink they actually make. Anchoring by the
        # font's ascender leaves the block sitting high, because the ascender
        # sits well above the top of "Class of" and of the digits.
        gap_lbl = max(2, height // 40)
        lb = draw.textbbox((0, 0), year_label, font=label_font)
        yb = draw.textbbox((0, 0), year_left, font=year_font)
        ink_h = (lb[3] - lb[1]) + gap_lbl + (yb[3] - yb[1])
        top_ink = cy - ink_h // 2
        draw_stroked_text(draw, (left_cx, top_ink - lb[1]), year_label,
                          label_font, year_color, (0, 0, 0, 255),
                          max(1, stroke_w // 2), anchor="ma")
        y2 = top_ink + (lb[3] - lb[1]) + gap_lbl
        draw_stroked_text(draw, (left_cx, y2 - yb[1]), year_left, year_font,
                          year_color, (0, 0, 0, 255), stroke_w, anchor="ma")
    else:
        draw_stroked_text(draw, (left_cx, cy), year_left, year_font,
                          year_color, (0, 0, 0, 255), stroke_w, anchor="mm")

    rx = text_right - right_w
    if right_mark is not None:
        mw, mh = right_mark.size
        card.paste(right_mark, (rx, cy - mh // 2), right_mark)
    draw_stroked_text(draw, (text_right, cy), year_right, right_font,
                      year_color, (0, 0, 0, 255), stroke_w, anchor="rm")

    cx = badge_cx

    if show_logo_circle:
        badge_box = [cx - badge_w // 2, cy - diameter // 2,
                     cx + badge_w // 2, cy + diameter // 2]
        # A knockout logo needs a dark badge or it disappears into the white.
        badge_fill = (255, 255, 255, 255)
        if logo_trimmed is not None and is_knockout(logo_trimmed):
            badge_fill = strip_color if strip_color[:3] != (255, 255, 255) else (17, 17, 17, 255)
            # A badge in the strip's own colour has no visible edge -- NFA's
            # white wordmark floated on the strip with no circle at all. The
            # school's primary colour gives the circle an edge, provided white
            # still reads on it (relative luminance under ~0.45).
            if initials_color is not None:
                r_, g_, b_ = [c / 255 for c in initials_color[:3]]
                lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
                       for c in (r_, g_, b_)]
                if 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2] < 0.45:
                    badge_fill = tuple(initials_color[:3]) + (255,)
        if badge_w > diameter:
            draw.rounded_rectangle(badge_box, radius=diameter // 2,
                                   fill=badge_fill,
                                   outline=logo_border_color, width=border_w)
        else:
            draw.ellipse(badge_box, fill=badge_fill,
                         outline=logo_border_color, width=border_w)

        inner_w = int(badge_w * (0.84 if badge_w > diameter else 0.72))
        inner_h = int(diameter * 0.72)
        stretch = 0.0
        if logo_trimmed is not None:
            iw, ih = logo_trimmed.size
            stretch = min(inner_w / iw, inner_h / ih)
            # Reported on every render so the caller can gate on it; a blurry
            # logo is a printed card that looks cheap, which is worse than none.
            print(f"LOGO_STRETCH {stretch:.2f}", file=sys.stderr)
        blurry = stretch > max_logo_stretch
        if logo_trimmed is not None and not (blurry and initials):
            logo = contain_fit(logo_trimmed, inner_w, inner_h)
            lw, lh = logo.size
            card.paste(logo, (cx - lw // 2, cy - lh // 2), logo)
        elif initials:
            # Last resort, and only when the card asks for it: the school's
            # initials in its own colour, never an upscaled smear.
            if blurry:
                print("LOGO_FALLBACK initials", file=sys.stderr)
            f = fit_font_size(draw, initials, max_w=inner_w, start_size=inner_h,
                              weight=900, font_override=font_override,
                              min_size=max(10, inner_h // 4))
            draw.text((cx, cy), initials, font=f,
                      fill=initials_color or logo_border_color, anchor="mm")


def draw_footer(card, x, y, w, h, footer_logo, date_text, font_override):
    """Draw the bottom row: optional logo on the left, date on the right.

    The promotional `footerText` is drawn separately, centered under the
    student name (see render_card).
    """
    draw = ImageDraw.Draw(card)
    font_size = max(10, int(h * 0.55))
    f = load_font(font_size, weight=500, font_override=font_override)

    text_color = (50, 50, 50, 255)
    pad_x = max(6, h // 2)
    cy = y + h // 2

    # Left side: logo (no text)
    cur_x = x + pad_x
    if footer_logo is not None:
        logo_size = int(h * 0.85)
        logo = contain_fit(trim_transparent(footer_logo), logo_size, logo_size)
        lw, lh = logo.size
        ly = y + (h - lh) // 2
        card.paste(logo, (cur_x, ly), logo)

    # Right side: date_text
    if date_text:
        draw.text((x + w - pad_x, cy), date_text, font=f, fill=text_color, anchor="rm")


# -----------------------------------------------------------------------------
# Main render
# -----------------------------------------------------------------------------
def _pick(data, *keys):
    """Return the first non-empty value among the named keys."""
    for k in keys:
        v = data.get(k)
        if v:
            return v
    return None


def render_card(data, output_path):
    # Canvas
    width = int(data.get("width", 1360))   # default 2x of the 680px reference
    height = int(width / 1.586)            # aspect ratio from the reference CSS

    # Colors
    colors = data.get("colors", {}) or {}
    primary = hex_to_rgb(colors.get("primary", "#111111"))
    secondary = hex_to_rgb(colors.get("secondary", "#666666"))  # noqa: F841
    show_colors = bool(data.get("showColors", True))
    dark_primary = darken(primary, 0.35)

    school_name = str(data.get("schoolName", "SCHOOL NAME")).upper()
    student_name = str(data.get("studentName", "STUDENT NAME")).upper()
    year_left = str(data.get("yearLeft", "2026"))
    year_right = str(data.get("yearRight", "2027"))
    date_issued = data.get("dateIssued", "")
    footer_text = data.get("footerText", "")
    barcode_value = str(data.get("barcodeValue", student_name))
    font_override = data.get("fontPath")

    # Base canvas
    # The card used to start life as flat #d4d4d4, which is why every card
    # without a building photo came out grey. When we know the school's
    # colours, tint the card with them instead: a light vertical wash from the
    # primary, so an un-photographed card still looks like the school's card.
    if show_colors:
        card = Image.new("RGBA", (width, height), (255, 255, 255, 255))
        _top = _mix(rgba(primary), (255, 255, 255, 255), 0.90)
        _bot = _mix(rgba(primary), (255, 255, 255, 255), 0.72)
        _wash = ImageDraw.Draw(card)
        for _y in range(height):
            _t = _y / max(1, height - 1)
            _wash.line(
                [(0, _y), (width, _y)],
                fill=tuple(int(_top[_i] + (_bot[_i] - _top[_i]) * _t) for _i in range(3)) + (255,),
            )
    else:
        card = Image.new("RGBA", (width, height), (212, 212, 212, 255))

    # Background image (35% opacity, cover) — accepts path or URL
    bg = load_image_safe(_pick(data, "backgroundImagePath", "backgroundImageUrl",
                               "backgroundImage"))
    if bg is not None:
        bg = cover_fit(bg, width, height)
        alpha = bg.split()[3].point(lambda p: int(p * 0.35))
        bg.putalpha(alpha)
        card.alpha_composite(bg)

    draw = ImageDraw.Draw(card)

    # ---------- Student photo ----------
    photo_x = int(width * 0.04)
    photo_y = int(height * 0.05)
    photo_size = int(width * 0.36)
    photo_w = int(photo_size * 0.78)        # portrait, not square
    photo_border = max(3, width // 170)
    draw_photo_box(card, photo_x, photo_y, photo_size, photo_border,
                   _pick(data, "photoPath", "photoUrl", "photo"),
                   photo_fit=data.get("photoFit", "height"),
                   box_w=photo_w)
    # Everything to the right of the photo starts just past it.
    content_left = photo_x + photo_w

    # ---------- School title (top right) — adaptive ----------
    title_color = rgba(primary) if show_colors else (17, 17, 17, 255)
    # The title owns the whole open space to the right of the photo and above
    # the year row, and is centred in it both ways with equal padding. It used
    # to sit in a box pinned to fixed fractions of the card, which left it
    # crowding the row.
    strip_top = int(height * 0.34)
    title_pad_x = int(width * 0.03)
    title_pad_y = int(height * 0.075)
    title_left = content_left + title_pad_x
    title_right = width - title_pad_x
    title_top = title_pad_y
    title_max_w = title_right - title_left
    title_bottom_limit = strip_top - title_pad_y
    title_max_h = title_bottom_limit - title_top

    title_font, title_lines, title_line_h = fit_block_text(
        draw, school_name,
        max_w=title_max_w,
        max_h=title_max_h,
        max_lines=3,
        weight=900,
        font_override=font_override,
        start_size=int(height * 0.18),
        min_size=int(width * 0.022),
        line_spacing=1.05,
    )

    stroke_w = max(1, width // 300)
    # Centred in its box, horizontally and vertically, rather than pinned to
    # the top-right corner: a one-line name and a three-line name then sit in
    # the same optical place.
    title_cx = (title_left + title_right) // 2
    block_h = title_line_h * len(title_lines)
    cur_y = title_top + max(0, (title_max_h - block_h) // 2)
    for line in title_lines:
        draw_stroked_text(draw, (title_cx, cur_y), line, title_font,
                          title_color, (255, 255, 255, 255), stroke_w,
                          anchor="ma")
        cur_y += title_line_h

    # ---------- Year strip ----------
    # The row butts up against the photo rather than floating clear of it.
    strip_left = content_left
    strip_right = width
    strip_height = int(height * 0.24)
    if show_colors:
        strip_bg = rgba(dark_primary)
        year_color = rgba(primary)
        circle_border = rgba(dark_primary)
    else:
        strip_bg = (0, 0, 0, 128)
        year_color = (255, 255, 255, 255)
        circle_border = (17, 17, 17, 255)

    logo_img = load_image_safe(_pick(data, "logoPath", "logoUrl", "logo"))
    show_logo = bool(data.get("showLogo", True))
    # Print-safe inset: keep year text away from the card's bleed edges
    safe_inset = int(width * 0.03)
    draw_year_strip(card, strip_top, strip_left, strip_right, strip_height,
                    strip_bg, year_left, year_right, year_color,
                    logo_img, circle_border, font_override,
                    show_logo_circle=show_logo,
                    safe_inset=safe_inset,
                    year_label=str(data.get("yearLabel", "")),
                    right_logo=load_image_safe(
                        _pick(data, "yearRightLogoPath", "yearRightLogoUrl",
                              "yearRightLogo")),
                    initials=str(data.get("initials", "") or ""),
                    initials_color=year_color,
                    max_logo_stretch=float(data.get("maxLogoStretch",
                                                    MAX_LOGO_STRETCH)))

    # ---------- Student name (bottom left) ----------
    name_color = rgba(primary) if show_colors else (17, 17, 17, 255)
    name_left = int(width * 0.04)
    name_max_w = int(width * 0.55)
    name_bottom_target = int(height * (1 - 0.18))
    name_start_size = int(width * 0.075)  # ~ 3rem
    name_font = fit_font_size(draw, student_name, name_max_w,
                              name_start_size, 900, font_override,
                              min_size=int(width * 0.030))
    # Use anchor="ld" (left, descender) so xy[1] is the descender baseline,
    # giving us a predictable bottom edge regardless of which glyphs are used.
    name_bbox = draw.textbbox((name_left, name_bottom_target), student_name,
                              font=name_font, anchor="ld")
    name_left_px, name_top_px, name_right_px, name_bottom_px = name_bbox
    draw_stroked_text(draw, (name_left, name_bottom_target), student_name,
                      name_font, name_color, (255, 255, 255, 255),
                      max(1, width // 350), anchor="ld")
    name_visual_bottom = name_bottom_px

    # ---------- Promotional footerText — centered under the name ----------
    if footer_text:
        msg_size = max(12, int(width * 0.032))
        msg_font = load_font(msg_size, weight=700, font_override=font_override)
        msg_color = (0, 0, 0, 255)
        # Left-aligned with the student's name, not centred under it, so the
        # icon starts on the same vertical as the "B" of BART SIMPSON.
        msg_x = name_left_px
        msg_y = name_visual_bottom + max(16, int(height * 0.05))

        # A mark sits to the left of the line, and the pair is centred as one
        # block so the text does not drift off-centre when the mark is added.
        # The contactless mark, not a brand logo: the line is an instruction
        # about tapping the card, so the icon should say "tap", not "MOOV".
        mark = load_image_safe(_pick(data, "messageLogoPath", "messageLogoUrl",
                                     "messageLogo"))
        if mark is None and data.get("messageIcon", "nfc") == "nfc":
            mark = make_nfc_mark(max(16, int(msg_size * 1.25)), msg_color)
        tw, th = text_size(draw, footer_text, msg_font)
        if mark is not None:
            mark_h = int(msg_size * 1.25)
            mark = contain_fit(trim_transparent(mark), mark_h, mark_h)
            mw, mh = mark.size
            gap_mark = max(6, msg_size // 3)
            card.paste(mark, (msg_x, msg_y + (th - mh) // 2), mark)
            draw.text((msg_x + mw + gap_mark, msg_y), footer_text,
                      font=msg_font, fill=msg_color, anchor="lt")
        else:
            draw.text((msg_x, msg_y), footer_text, font=msg_font,
                      fill=msg_color, anchor="lt")

    # ---------- Barcode (bottom right) — on a white pad ----------
    barcode = load_image_safe(_pick(data, "barcodePath", "barcodeUrl", "barcode"))
    qr_text = _pick(data, "qrUrl", "qrValue", "qr")

    pad = max(4, height // 80)          # white margin inside the plate
    pad_radius = max(4, pad)

    if qr_text and barcode is None:
        # The QR sits in the bottom-right corner with the same gap on all three
        # open sides: card right edge, card bottom, and the underside of the
        # year strip. The plate is therefore square, sized by whatever vertical
        # room is left between the strip and the bottom of the card, and the QR
        # is inset within it.
        gap = int(height * 0.055)
        strip_bottom = int(height * 0.34) + int(height * 0.24)
        plate = (height - strip_bottom) - 2 * gap
        plate_right = width - gap
        plate_bottom = height - gap
        pad_box = (plate_right - plate, plate_bottom - plate,
                   plate_right, plate_bottom)
        bc_w = bc_h = plate - 2 * pad
        bc_x = pad_box[0] + pad
        bc_y = pad_box[1] + pad
    else:
        bc_w = int(width * 0.32)
        bc_h = int(height * 0.16)
        bc_x = width - int(width * 0.04) - bc_w
        bc_y = int(height * (1 - 0.12)) - bc_h
        pad_box = (bc_x - pad, bc_y - pad, bc_x + bc_w + pad, bc_y + bc_h + pad)

    # White plate so the code stays legible over a photo background
    ImageDraw.Draw(card).rounded_rectangle(
        pad_box, radius=pad_radius, fill=(255, 255, 255, 255))

    if barcode is not None:
        bw, bh = barcode.size
        new_h = int(bh * (bc_w / bw))
        barcode = barcode.resize((bc_w, new_h), Image.LANCZOS)
        card.paste(barcode, (bc_x, bc_y + (bc_h - new_h)), barcode)
    elif qr_text:
        qr_img = make_qr(str(qr_text), bc_w)
        card.paste(qr_img, (bc_x, bc_y), qr_img)
    else:
        bc_img = make_barcode(barcode_value, bc_w, bc_h)
        card.paste(bc_img, (bc_x, bc_y), bc_img)

    # ---------- Footer ----------
    footer_h = int(height * 0.08)
    footer_y = height - footer_h
    footer_logo = load_image_safe(_pick(data, "footerLogoPath", "footerLogoUrl",
                                        "footerLogo"))
    draw_footer(card, 0, footer_y, width, footer_h,
                footer_logo, date_issued, font_override)

    # ---------- Round corners ----------
    radius = int(width * 0.024)
    mask = Image.new("L", (width, height), 0)
    mdraw = ImageDraw.Draw(mask)
    mdraw.rounded_rectangle([0, 0, width, height], radius=radius, fill=255)
    out = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    out.paste(card, (0, 0), mask)

    # Save
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    out.save(output_path, "PNG")
    return output_path


def main():
    parser = argparse.ArgumentParser(description="Render an ID card PNG from JSON.")
    parser.add_argument("--json", required=True, help="Path to JSON input file.")
    parser.add_argument("--output", required=True,
                        help="Output PNG path (or directory).")
    args = parser.parse_args()

    json_path = Path(args.json)
    if not json_path.exists():
        print(f"ERROR: JSON file not found: {json_path}", file=sys.stderr)
        sys.exit(1)

    with open(json_path) as f:
        data = json.load(f)

    out = Path(args.output)
    if out.is_dir() or str(out).endswith(os.sep):
        safe_name = "".join(c if c.isalnum() else "_"
                            for c in str(data.get("studentName", "id_card")))
        out = out / f"{safe_name}.png"

    result = render_card(data, out)
    print(json.dumps({"output": str(result)}))


if __name__ == "__main__":
    main()
