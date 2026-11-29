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
const { spawnSync } = require('child_process');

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
 * A logo stretched past the renderer's limit prints soft. Such a card is held
 * back in <out>/_blurry/ rather than written beside the good ones, so it
 * cannot be uploaded by accident. --initials-fallback re-renders it with the
 * school's initials instead -- a last resort, used only when no sharper logo
 * can be found.
 */
const INITIALS_FALLBACK = argv.includes('--initials-fallback');

/** The record's own abbreviation where it has one, else the name's capitals. */
function initialsFor(rec) {
  if (rec.abbreviation) return String(rec.abbreviation).toUpperCase().slice(0, 4);
  return String(rec.name || '')
    .split(/[\s\-]+/).filter((w) => /^[A-Za-z]/.test(w) && !/^(of|the|and|at)$/i.test(w))
    .map((w) => w[0].toUpperCase()).join('').slice(0, 4);
}

function render(jf, png) {
  // execFileSync only returns stdout; spawnSync gives the stderr the
  // renderer reports the logo's stretch on.
  const r = spawnSync('python3', [GEN, '--json', jf, '--output', png], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || 'render failed');
  const m = /LOGO_STRETCH ([\d.]+)/.exec(r.stderr || '');
  return { stretch: m ? Number(m[1]) : null, fellBack: /LOGO_FALLBACK initials/.test(r.stderr || '') };
}
const MAX_STRETCH = 1.25;   // keep in step with MAX_LOGO_STRETCH in render_card.py
/**
 * Where the card's QR points. The booth prints a card, the prospect scans it
 * and lands on their own school's page. Override with --site for staging.
 */
const SITE = (val('site', 'https://joinmoov.com') || '').replace(/\/$/, '');

const enriched = require('../data/schools.json');
/** Card-only sharper logos, for schools whose stored logo prints blurry. */
let logoOverrides = {};
try { logoOverrides = require('../data/card-logo-overrides.json'); } catch (_) {}

let promoted = {};
try { promoted = require('../data/schools-district.json').schools || {}; } catch (_) {}

/** Same precedence as lib/schools.js: hand-made, then district, then Tier 0. */
function recordFor(slug) {
  if (enriched[slug]) return { ...enriched[slug], slug, tier: 1 };
  if (promoted[slug]) return { ...promoted[slug], slug, tier: 0.5 };
  if (STATE) {
    const nat = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${STATE}.json`), 'utf8'));
    const s = nat.schools.find((x) => x.slug === slug);
    if (s) return { ...s, tier: 0 };
  }
  return null;
}

function cardJson(rec) {
  const logo = (logoOverrides[rec.slug] && logoOverrides[rec.slug].logo) || rec.logo || rec.logoAny || null;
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
  if (rec.backgroundImage) j.backgroundImageUrl = rec.backgroundImage;
  return j;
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

  const made = [], missing = [], plain = [], blurry = [], initialsUsed = [];
  for (const slug of slugs) {
    const rec = recordFor(slug);
    if (!rec) { missing.push(slug); continue; }
    if (!rec.colors) plain.push(slug);

    const jf = path.join(tmp, `${slug}.json`);
    fs.writeFileSync(jf, JSON.stringify(cardJson(rec), null, 1));
    let png = path.join(OUT, `${slug}.png`);
    try {
      let res = render(jf, png);
      if (res.stretch != null && res.stretch > MAX_STRETCH) {
        if (INITIALS_FALLBACK) {
          const j = JSON.parse(fs.readFileSync(jf, 'utf8'));
          j.initials = initialsFor(rec);
          fs.writeFileSync(jf, JSON.stringify(j, null, 1));
          res = render(jf, png);
          initialsUsed.push({ slug, initials: j.initials, stretch: res.stretch });
        } else {
          const held = path.join(OUT, '_blurry');
          fs.mkdirSync(held, { recursive: true });
          const to = path.join(held, `${slug}.png`);
          fs.renameSync(png, to);
          png = to;
          blurry.push({ slug, stretch: res.stretch, logo: rec.logo || rec.logoAny });
          continue;
        }
      }
      made.push({ slug, png, tier: rec.tier, colors: Boolean(rec.colors), logo: Boolean(rec.logo || rec.logoAny), stretch: res.stretch });
    } catch (err) {
      missing.push(slug + ' (render failed: ' + String(err.stderr || err.message).slice(0, 120) + ')');
    }
  }

  console.log(JSON.stringify({
    out: OUT,
    made: made.length,
    withColors: made.filter((m) => m.colors).length,
    withLogo: made.filter((m) => m.logo).length,
    plainCards: plain.length,
    // Held back in _blurry/: find a sharper logo, or re-run with --initials-fallback.
    blurryLogo: blurry,
    initialsFallback: initialsUsed,
    failed: missing,
  }, null, 2));
}

main();
