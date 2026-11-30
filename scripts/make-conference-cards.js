'use strict';

/**
 * Print-ready conference cards, one PNG per school, for the quahog demo roster.
 *
 * quahog's template binds the whole printed card to a single image
 * (`background: "{fields[cardImage]}"`), so each school needs one finished PNG
 * named by its slug — exactly what conference_roster.py expects to find in
 * Storage under public/conferences/.
 *
 * Cards are rendered at 1360px wide. moov-print prints at 1013x638
 * (CARD_W/CARD_H in moovprint/render/artwork.py, standard CR80 at 1.588:1),
 * and 1360 keeps the same ratio with headroom to downsample cleanly rather
 * than upscale.
 *
 *   node scripts/make-conference-cards.js --slugs a,b,c --out <dir>
 *   node scripts/make-conference-cards.js --state FL --out <dir>
 *
 * Records are read with the same precedence the site uses: hand-made
 * data/schools.json first, then district-enriched, then Tier 0.
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const argv = process.argv.slice(2);
const val = (f, d) => { const i = argv.indexOf('--' + f); return i >= 0 ? argv[i + 1] : d; };

/**
 * The renderer is vendored into scripts/card/ rather than called out to the
 * id-card-generator plugin. These cards are a MOOV deliverable and needed
 * changes the plugin does not expose — the card's base colour, how the school
 * title is placed, and the number under the barcode are all hard-coded in it.
 * A vendored copy keeps those changes in version control and safe from a
 * plugin re-sync.
 */
const GEN = path.join(__dirname, 'card', 'render_card.py');
if (!fs.existsSync(GEN)) {
  console.error('missing renderer: ' + GEN);
  process.exit(1);
}

const OUT = val('out', path.join(process.env.TMPDIR || '/tmp', 'conference-cards'));
const SLUGS = (val('slugs', '') || '').split(',').filter(Boolean);
const STATE = (val('state', '') || '').toUpperCase();
const STUDENT = val('student', 'Bart Simpson');
const YEAR_L = val('year-left', '2029');          // graduating class
const YEAR_R = val('year-right', 'JOINMOOV.COM');
const YEAR_LABEL = val('year-label', 'Class of');
const WIDTH = Number(val('width', 1360));
/**
 * Where the card's QR points. The booth prints a card, the prospect scans it
 * and lands on their own school's page. Override with --site for staging.
 */
const SITE = (val('site', 'https://joinmoov.com') || '').replace(/\/$/, '');

const enriched = require('../data/schools.json');
let promoted = {};
try { promoted = require('../data/schools-district.json').schools || {}; } catch (_) {}

// Hand-made records indexed by NCES id. Their slugs predate abbreviation
// (greenwich-high-school), so the short Tier 0 slug for the same school
// (greenwich-hs) never matches one by name. Without this the print card used
// the auto-enriched record and its photo while the web page, whose lookup
// expands -hs, showed the hand-checked one -- the same school, two cards.
const enrichedByNces = {};
for (const [k, v] of Object.entries(enriched)) if (v && v.nces) enrichedByNces[v.nces] = k;

const nationalCache = {};
function nationalFor(st) {
  if (!nationalCache[st]) {
    nationalCache[st] = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${st}.json`), 'utf8')).schools;
  }
  return nationalCache[st];
}

/** Same precedence as lib/schools.js: hand-made, then district, then Tier 0. */
function recordFor(slug) {
  if (enriched[slug]) return { ...enriched[slug], slug, tier: 1 };
  // The NCES id can come from the district-promoted record or, for a school
  // that was never promoted, from the state's national manifest -- otherwise
  // a hand-made school outside a promoted district printed as a plain card.
  let nces = (promoted[slug] && promoted[slug].nces) || null;
  if (!nces && STATE) {
    const s = nationalFor(STATE).find((x) => x.slug === slug);
    nces = s ? s.nces : null;
  }
  if (nces && enrichedByNces[nces]) {
    // Keep the short slug: it is the one that fits the chip and the QR.
    return { ...enriched[enrichedByNces[nces]], slug, tier: 1 };
  }
  if (promoted[slug]) return { ...promoted[slug], slug, tier: 0.5 };
  if (STATE) {
    const nat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${STATE}.json`), 'utf8'));
    const s = nat.schools.find((x) => x.slug === slug);
    if (s) return { ...s, tier: 0 };
  }
  return null;
}

// The logo gate (scripts/card/logo_qa.py): per state, which logos pass and
// which tiles were turned into discs. A card is only made from a clean logo.
const qaCache = {};
function logoQa(st) {
  if (!st) return null;
  if (!(st in qaCache)) {
    try {
      qaCache[st] = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'logos', `${st}.json`), 'utf8')).schools;
    } catch (_) { qaCache[st] = null; }
  }
  return qaCache[st];
}

// --preview-photos <dir>: render with a local photo (<dir>/<slug>.jpg) that has
// been checked by eye but not published yet, so a new state can be shown before
// its photo review is finished. Preview cards are for looking at, not quahog.
const PREVIEW_PHOTOS = val('preview-photos', '');
const previewPhoto = (slug) => {
  if (!PREVIEW_PHOTOS) return null;
  const f = path.join(PREVIEW_PHOTOS, `${slug}.jpg`);
  return fs.existsSync(f) ? f : null;
};

/** Why this card should not be made, or [] when it is clean. */
let cardHolds = {};
try { cardHolds = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cards', 'holds.json'), 'utf8')).holds || {}; } catch (_) {}

function blockers(slug, rec) {
  const why = [];
  if (cardHolds[slug]) why.push('held: ' + cardHolds[slug]);
  if (!rec.colors || !rec.colors.primary) why.push('no colours');
  if (!rec.backgroundImage && !previewPhoto(slug)) why.push('no approved photo');
  const qa = logoQa(rec.state || STATE);
  if (!qa) why.push(`no logo check for ${rec.state || STATE} -- run scripts/card/logo_qa.py`);
  else if (!qa[slug]) why.push('logo not checked');
  else why.push(...qa[slug].issues.map((i) => 'logo ' + i));
  return why;
}

function cardJson(rec) {
  const qa = (logoQa(rec.state || STATE) || {})[rec.slug] || {};
  // A tile logo goes on as the disc the gate cut from it, filling the badge.
  const logo = qa.fill || rec.logo || rec.logoAny || null;
  const j = {
    schoolName: rec.name,
    studentName: STUDENT,
    yearLeft: YEAR_L,
    yearRight: YEAR_R,
    yearLabel: YEAR_LABEL,
    // The footer line gets the contactless mark (drawn by the renderer); the
    // MOOV logo sits beside JOINMOOV.COM in the year row instead.
    // The contactless mark sits on the tap line. Nothing sits beside
    // JOINMOOV.COM -- the wordmark carries itself.
    messageLogoPath: path.join(ROOT, 'images', 'nfc-icon.png'),
    qrUrl: `${SITE}/example/${rec.slug}`,
    footerText: 'TAP THIS ID TO YOUR PHONE!',
    width: WIDTH,
    showColors: Boolean(rec.colors),
    showLogo: Boolean(logo),
  };
  if (rec.colors) {
    j.colors = { primary: rec.colors.primary, secondary: rec.colors.secondary || '#666666' };
  }
  if (logo) j.logoUrl = logo;
  if (qa.fill) j.logoFill = true;
  if (rec.backgroundImage) j.backgroundImageUrl = rec.backgroundImage;
  else if (previewPhoto(rec.slug)) j.backgroundImagePath = previewPhoto(rec.slug);
  return j;
}

let sisByLeaid = {};
try {
  sisByLeaid = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', 'sis-by-leaid.json'), 'utf8'));
} catch (_) { /* not built */ }

const natCache = {};
function natBySlug(st, slug) {
  if (!st) return null;
  if (!natCache[st]) {
    natCache[st] = new Map();
    try {
      for (const x of JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${st}.json`), 'utf8')).schools) {
        natCache[st].set(x.slug, x);
      }
    } catch (_) { /* no manifest for that state */ }
  }
  return natCache[st].get(slug) || null;
}

function main() {
  let slugs = SLUGS;
  if (!slugs.length && STATE) {
    const nat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${STATE}.json`), 'utf8'));
    slugs = nat.schools.map((s) => s.slug);
  }
  if (!slugs.length) {
    console.error('usage: --slugs a,b,c  or  --state FL   [--out <dir>]');
    process.exit(1);
  }

  fs.mkdirSync(OUT, { recursive: true });
  const tmp = path.join(OUT, '.json');
  fs.mkdirSync(tmp, { recursive: true });

  const made = [], missing = [], plain = [], blocked = {};
  for (const slug of slugs) {
    const rec = recordFor(slug);
    if (!rec) { missing.push(slug); continue; }
    if (!rec.colors) plain.push(slug);
    // All or nothing: a card with a blurry, squashed or missing logo, no
    // colours or no photo is not made at all. --force overrides, by hand.
    const why = blockers(slug, rec);
    if (why.length && !argv.includes('--force')) { blocked[slug] = why; continue; }

    const jf = path.join(tmp, `${slug}.json`);
    fs.writeFileSync(jf, JSON.stringify(cardJson(rec), null, 1));
    const png = path.join(OUT, `${slug}.png`);
    try {
      execFileSync('python3', [GEN, '--json', jf, '--output', png], { stdio: 'pipe' });
      made.push({ slug, png, tier: rec.tier, colors: Boolean(rec.colors), logo: Boolean(rec.logo || rec.logoAny) });
    } catch (err) {
      missing.push(slug + ' (render failed: ' + String(err.stderr || err.message).slice(0, 120) + ')');
    }
  }

  // A manifest beside the PNGs, for moov-print's conference_roster.py. The
  // roster used to derive the booth's display name from the filename, which
  // stopped working once slugs were abbreviated to fit the chip:
  // greenwich-hs.png would show in the booth search as "Greenwich Hs".
  const manifest = {};
  for (const m of made) {
    const rec = recordFor(m.slug);
    // The district travels with the card, so the booth roster (and anyone
    // reading it) knows which district each school belongs to. The CCD record
    // is the authority: hand-made records don't all carry a district id.
    const nat = natBySlug(rec.state || STATE, m.slug) || {};
    manifest[m.slug] = {
      name: rec.name,
      nces: rec.nces || nat.nces || null,
      state: rec.state || nat.state || STATE || null,
      district: nat.district || rec.district || null,
      districtId: nat.leaid || (rec.nces ? String(rec.nces).slice(0, 7) : null),
      // The SIS the school's page names: its own (hand-made), else its
      // district's from Kevin's tracker (data/national/sis-by-leaid.json).
      sis: rec.sis || sisByLeaid[String(rec.nces || nat.nces || '').slice(0, 7)] || null,
      tapUrl: `${SITE}/example/${m.slug}`,
    };
  }
  const mfile = path.join(OUT, 'manifest.json');
  let prior = {};
  try { prior = JSON.parse(fs.readFileSync(mfile, 'utf8')); } catch (_) {}
  fs.writeFileSync(mfile, JSON.stringify({ ...prior, ...manifest }, null, 1) + '\n');

  console.log(JSON.stringify({
    out: OUT,
    manifest: mfile,
    made: made.length,
    withColors: made.filter((m) => m.colors).length,
    withLogo: made.filter((m) => m.logo).length,
    plainCards: plain.length,
    blocked: Object.keys(blocked).length,
    blockedWhy: blocked,
    failed: missing,
  }, null, 2));
}

main();
