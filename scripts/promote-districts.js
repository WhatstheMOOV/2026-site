'use strict';

/**
 * Turn accepted district enrichment into school records: Tier 0.5.
 *
 * Reads data/districts/<ST>-promote.json (high-confidence districts only) and
 * writes one record per school in those districts into
 * data/schools-district.json.
 *
 * Why a separate file rather than merging into data/schools.json:
 *
 *  - schools.json is hand-made and hand-checked, and it is edited by Kevin.
 *    Appending a few thousand machine-generated records to it would bury the
 *    174 records that someone actually looked at, and collide with his edits.
 *  - The precedence is then unambiguous in one place, in lib/schools.js:
 *    hand-made beats district-enriched beats Tier 0. A hand correction can
 *    never be clobbered by a later pipeline run.
 *  - It can be regenerated from scratch at any time. schools.json cannot.
 *
 * A Tier 0.5 record has the district's colours and logo but no building photo:
 * photos are per-school and are the expensive, error-prone part (about 9% of
 * auto-sourced ones are marginal), so they stay a per-campaign job.
 *
 *   node scripts/promote-districts.js CT [RI ...]
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'schools-district.json');

const enriched = require('../data/schools.json');

const states = process.argv.slice(2).map((s) => s.toUpperCase());
if (!states.length) {
  console.error('usage: node scripts/promote-districts.js <ST> [ST ...]');
  process.exit(1);
}

// Start from whatever is already promoted, so running one state does not drop
// the others.
let out = {};
if (fs.existsSync(OUT)) out = JSON.parse(fs.readFileSync(OUT, 'utf8')).schools || {};

const summary = {};

for (const ST of states) {
  const pFile = path.join(ROOT, 'data', 'districts', `${ST}-promote.json`);
  const nFile = path.join(ROOT, 'data', 'national', `${ST}.json`);
  if (!fs.existsSync(pFile)) { console.error(`no promote file for ${ST}, skipping`); continue; }

  const promote = JSON.parse(fs.readFileSync(pFile, 'utf8')).districts || {};
  const nat = JSON.parse(fs.readFileSync(nFile, 'utf8')).schools;
  // Published building photos (scripts/upload-photos.js), so the website shows
  // the same photo the printed card does.
  let published = {};
  try {
    published = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'photos', `${ST}.json`), 'utf8')).photos || {};
  } catch (_) { /* none yet */ }
  // Square marks picked by eye for the circular badge, where the district's
  // own logo is a wide wordmark. Keyed by page slug, so a high school can get
  // its mascot and the middle school the district mark.
  let logoOverrides = {};
  try {
    logoOverrides = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'districts', `${ST}-logo-overrides.json`), 'utf8')).overrides || {};
  } catch (_) { /* none */ }

  const review = require('./review-status').reviewStatus(ROOT, ST);

  // The logo gate (scripts/card/logo_qa.py): tile logos come back as discs.
  let logoQa = {};
  try {
    logoQa = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'logos', `${ST}.json`), 'utf8')).schools || {};
  } catch (_) { /* not checked yet */ }

  // Drop this state's previous rows first, so a re-run after a rules change
  // removes records for districts that are no longer accepted.
  for (const [slug, rec] of Object.entries(out)) {
    if (rec.state === ST) delete out[slug];
  }

  let added = 0, skippedHand = 0, noColor = 0;
  for (const s of nat) {
    const d = promote[s.leaid];
    if (!d) continue;
    if (enriched[s.slug]) { skippedHand++; continue; }   // hand-made wins; do not shadow it
    if (!d.colors && !d.logo) { noColor++; continue; }   // nothing to add over Tier 0
    const logoUrl = s.slug in logoOverrides ? logoOverrides[s.slug] : d.logo;

    out[s.slug] = {
      name: s.name,
      nces: s.nces,
      state: s.state,
      city: s.city,
      district: s.district,
      enrollment: s.enrollment,
      level: s.level,
      domain: d.domain,
      url: d.url,
      colors: d.colors || null,
      // Only raster logos: the OG image is rendered by satori + resvg, which
      // will not load a remote SVG, and a broken logo there is worse than none.
      // MaxPreps serves PNGs as ...mascot.gif?...&format=png: the format param counts.
      logo: logoUrl && (/\.(png|jpg|jpeg|webp)(\?|$)/i.test(logoUrl) || /[?&]format=(png|jpe?g|webp)\b/i.test(logoUrl)) ? logoUrl : null,
      logoAny: logoUrl || null,          // kept for the HTML page, which can use SVG
      // Only a photo whose latest review approves it: a photo rejected after it
      // was published (say at the final card check) comes off the card.
      backgroundImage: (published[s.slug] && review.get(s.slug) === 'ok' && published[s.slug].firebaseUrl) || null,
      backgroundImageSource: (published[s.slug] && review.get(s.slug) === 'ok' && published[s.slug].sourceUrl) || null,
      showColors: Boolean(d.colors),
      showLogo: Boolean(logoUrl),
      ...(logoQa[s.slug] && logoQa[s.slug].fill && logoQa[s.slug].logo === logoUrl
        ? { logo: logoQa[s.slug].fill, logoSource: logoUrl, logoFill: true } : {}),
      tier: 0.5,
      source: 'district-enrichment',
    };
    added++;
  }
  summary[ST] = { added, skippedHand, noColor, districts: Object.keys(promote).length };
  console.error(`${ST}: +${added} schools from ${Object.keys(promote).length} districts `
    + `(${skippedHand} left to hand-made records, ${noColor} had nothing to add)`);
}

const sorted = {};
for (const k of Object.keys(out).sort()) sorted[k] = out[k];

fs.writeFileSync(OUT, JSON.stringify({
  note: 'Generated by scripts/promote-districts.js. Hand-made data/schools.json always wins.',
  builtAt: new Date().toISOString().slice(0, 10),
  count: Object.keys(sorted).length,
  schools: sorted,
}, null, 1) + '\n');

console.log(JSON.stringify({ total: Object.keys(sorted).length, byState: summary }, null, 2));
