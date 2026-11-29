'use strict';

/**
 * Aggregate what is done into data/coverage.json, which tools/coverage.html
 * renders. Re-run after any resolver run.
 *
 *   node scripts/build-coverage.js
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const NAT = path.join(ROOT, 'data', 'national');
const DIS = path.join(ROOT, 'data', 'districts');

const CREDITS_PER_DISTRICT = 8.1;         // measured over Connecticut's 145

/**
 * What an NFC chip can hold, measured from the longest URL confirmed to fit:
 * https://joinmoov.com/example/west-hempstead-high — 48 characters, of which
 * the /example/ prefix eats 29, leaving 19 for the slug. 68% of slugs are
 * longer than that, which is why chips carry the /e/<nces> form instead
 * (always 35 characters). The dashboard tracks both so the gap stays visible.
 */
const CHIP_URL_BUDGET = 'https://joinmoov.com/example/west-hempstead-high'.length;
const READABLE_PREFIX = 'https://joinmoov.com/example/';
const SHORT_PREFIX = 'https://joinmoov.com/e/';

const enriched = require('../data/schools.json');
let promoted = {};
try { promoted = require('../data/schools-district.json').schools || {}; } catch (_) {}

// SIS, as the page resolves it (lib/schools.js): a hand-made record's own SIS
// wins, otherwise the district's from Kevin's tracker, by LEA id.
let sisByLeaid = {};
try { sisByLeaid = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', 'sis-by-leaid.json'), 'utf8')); } catch (_) {}
const handSisByNces = new Map();
for (const v of Object.values(require('../data/schools.json'))) {
  if (v && v.nces && v.sis) handSisByNces.set(v.nces, v.sis);
}
const sisOf = (nces) => handSisByNces.get(nces) || sisByLeaid[String(nces || '').slice(0, 7)] || '';
const sisVendors = {};

// quahog booth roster and moov-print status, from scripts/quahog-status.py.
let quahog = null;
try { quahog = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'quahog-status.json'), 'utf8')); } catch (_) {}
const slugState = new Map();
for (const f of fs.readdirSync(NAT).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
  for (const sc of JSON.parse(fs.readFileSync(path.join(NAT, f), 'utf8')).schools) slugState.set(sc.slug, sc.state);
}
for (const [k, v] of Object.entries(enriched)) if (!slugState.has(k)) slugState.set(k, (v.state || 'NY').toUpperCase());
const quahogByState = {}, printedByState = {};
let quahogOther = 0, printedOther = 0;
for (const r of (quahog && quahog.records) || []) {
  const st = slugState.get(r.slug);
  if (!st) { quahogOther++; if (r.printedAt) printedOther++; continue; }
  quahogByState[st] = (quahogByState[st] || 0) + 1;
  if (r.printedAt) printedByState[st] = (printedByState[st] || 0) + 1;
}

const tier05ByState = {};
for (const r of Object.values(promoted)) {
  const st = (r.state || '').toUpperCase();
  if (st) tier05ByState[st] = (tier05ByState[st] || 0) + 1;
}
const meta = JSON.parse(fs.readFileSync(path.join(NAT, 'meta.json'), 'utf8'));

const tier1ByState = {};
for (const r of Object.values(enriched)) {
  const st = (r.state || '').toUpperCase();
  if (!st) continue;
  tier1ByState[st] = (tier1ByState[st] || 0) + 1;
}

const states = [];
let totals = {
  schools: 0, districts: 0, tier1Schools: Object.keys(enriched).length,
  resolvedDistricts: 0, accepted: 0, review: 0, blocked: 0, unresolved: 0,
  withColors: 0, creditsSpent: 0,
  tier05Schools: Object.keys(promoted).length,
  brandedSchools: 0,
  onQuahog: quahog ? quahog.records.length : 0,
  printed: quahog ? quahog.records.filter((r) => r.printedAt).length : 0,
  quahogWithTapUrl: quahog ? quahog.records.filter((r) => r.hasTapUrl).length : 0,
  quahogWithSis: quahog ? quahog.records.filter((r) => r.sis).length : 0,
  quahogOther, printedOther,
  quahogSnapshotAt: quahog ? quahog.snapshotAt : null,
  slugs: 0,
  slugsOverChipBudget: 0,
};

for (const f of fs.readdirSync(NAT).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
  const st = f.replace('.json', '');
  const nat = JSON.parse(fs.readFileSync(path.join(NAT, f), 'utf8'));
  const districtIds = new Set(nat.schools.map((s) => s.leaid).filter(Boolean));
  const slugBudget = CHIP_URL_BUDGET - READABLE_PREFIX.length;
  const slugsOver = nat.schools.filter((s) => s.slug.length > slugBudget).length;

  const row = {
    state: st,
    schools: nat.count,
    districts: districtIds.size,
    tier1Schools: tier1ByState[st] || 0,
    tier05Schools: tier05ByState[st] || 0,
    onQuahog: quahogByState[st] || 0,
    printed: printedByState[st] || 0,
    resolved: 0, accepted: 0, review: 0, blocked: 0, unresolved: 0,
    withColors: 0, withLogo: 0, credits: 0,
    slugs: nat.schools.length,
    slugsOverChipBudget: slugsOver,
    sisSchools: 0, sisDistricts: 0,
    status: 'not started',
  };

  const dFile = path.join(DIS, `${st}.json`);
  if (fs.existsSync(dFile)) {
    const d = JSON.parse(fs.readFileSync(dFile, 'utf8'));
    row.resolved = d.districts.length;
    row.accepted = d.high || 0;
    row.review = d.low || 0;
    row.blocked = d.blocked || 0;
    row.unresolved = d.unresolved || 0;
    row.withColors = d.withColors || 0;
    row.withLogo = d.withLogo || 0;
    row.credits = (d.spend && d.spend.credits) || 0;
    row.resolvedAt = d.resolvedAt || null;
    row.status = 'resolved';
    // Follow-up work on districts the first pass could not confirm.
    const fFile = path.join(DIS, `${st}-followup.json`);
    if (fs.existsSync(fFile)) {
      for (const x of JSON.parse(fs.readFileSync(fFile, 'utf8'))) {
        if (x.outcome !== 'confirmed' && x.outcome !== 'wrong-before') continue;
        row.accepted++;
        const prev = (d.districts.find((y) => y.leaid === x.leaid) || {}).confidence;
        if (prev === 'low') row.review--; else if (prev === 'blocked') row.blocked--;
        else if (prev === 'unresolved') row.unresolved--;
      }
    }
  }
  const sisLeas = new Set();
  for (const sc of nat.schools) {
    const v = sisOf(sc.nces);
    if (!v) continue;
    row.sisSchools++;
    sisLeas.add(sc.leaid);
    sisVendors[v] = (sisVendors[v] || 0) + 1;
  }
  row.sisDistricts = sisLeas.size;
  row.estCreditsToDo = row.status === 'resolved'
    ? 0 : Math.round(row.districts * CREDITS_PER_DISTRICT);

  states.push(row);
  totals.schools += row.schools;
  totals.districts += row.districts;
  totals.resolvedDistricts += row.resolved;
  totals.accepted += row.accepted;
  totals.review += row.review;
  totals.blocked += row.blocked;
  totals.unresolved += row.unresolved;
  totals.withColors += row.withColors;
  totals.slugs += row.slugs;
  totals.sisSchools = (totals.sisSchools || 0) + row.sisSchools;
  totals.sisDistricts = (totals.sisDistricts || 0) + row.sisDistricts;
  totals.slugsOverChipBudget += row.slugsOverChipBudget;

}

// Credits actually spent are recorded per run, but a cached re-run reports 0,
// so the honest total is tracked by hand here rather than inferred.
const SPEND_LOG = [
  { what: 'Rhode Island, first pass', credits: 350 },
  { what: 'Rhode Island, one re-run', credits: 12 },
  { what: 'endpoint probe', credits: 1 },
  { what: 'Connecticut, first pass', credits: 1168 },
  { what: 'Connecticut, re-runs after rule changes', credits: 13 },
  { what: 'Florida, five campaign districts', credits: 51 },
  { what: 'Connecticut follow-up agent, 50 hard districts', credits: 380 },
];
totals.sisVendors = Object.fromEntries(Object.entries(sisVendors).sort((a, b) => b[1] - a[1]));
totals.creditsSpent = SPEND_LOG.reduce((a, b) => a + b.credits, 0);
// Counted globally, not as a sum over states: the 74 hand-made Long Island
// records carry no `state` field, so a per-state sum silently loses them.
// promote-districts.js never shadows a hand-made record, so there is no overlap.
totals.brandedSchools = Object.keys(enriched).length + Object.keys(promoted).length;

// "Complete" is the only status that matters to Kevin: a page is finished when
// it has colours, a logo AND a building photo. Branding without a photo is
// work in progress, not a tier of its own.
// A photo can live on the record (hand-made) or in data/photos/<ST>.json
// (fetched by scripts/fetch-photos.js), so check both.
const photoSlugs = new Set();
const PH = path.join(ROOT, 'data', 'photos');
if (fs.existsSync(PH)) {
  for (const f of fs.readdirSync(PH).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
    try { Object.keys(JSON.parse(fs.readFileSync(path.join(PH, f), 'utf8')).photos || {}).forEach((k) => photoSlugs.add(k)); } catch (_) {}
  }
}
const isComplete = (r, slug) => Boolean(
  r && r.colors && (r.logo || r.logoAny) && (r.backgroundImage || photoSlugs.has(slug)),
);
totals.completeSchools = [
  ...Object.entries(enriched), ...Object.entries(promoted),
].filter(([slug, r]) => isComplete(r, slug)).length;
totals.awaitingPhoto = totals.brandedSchools - totals.completeSchools;
totals.estCreditsRemaining = states
  .filter((s) => s.status !== 'resolved')
  .reduce((a, s) => a + s.estCreditsToDo, 0);

states.sort((a, b) => b.schools - a.schools);

// ---- every school, per state, for the dashboard's Schools table --------------
// Written as data/coverage/<ST>.json so the page loads one state at a time.
// Each row: slug, name, city, district, nces, and the school's status:
//   b  branded: real colours (hand-made, or from its district)
//   l  has a logo
//   p  photo: 'published' (on the website), 'approved' (reviewed, not yet
//      published), 'flagged', or '' (none)
//   q  on the quahog booth roster
//   t  printed in moov-print (date)
//   le the district's 7-digit LEA id (CCD)
//   si the SIS the page names (hand-made, else the district's from the tracker)
//   h  has a hand-made record (its slug, which the page serves)
const { reviewStatus } = require('./review-status');
const quahogBySlug = new Map(((quahog && quahog.records) || []).map((r) => [r.slug, r]));
const handByNces = new Map(Object.entries(enriched).filter(([, v]) => v && v.nces).map(([k, v]) => [v.nces, k]));
const COVDIR = path.join(ROOT, 'data', 'coverage');
fs.mkdirSync(COVDIR, { recursive: true });
for (const f of fs.readdirSync(NAT).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
  const st = f.replace('.json', '');
  const schools = JSON.parse(fs.readFileSync(path.join(NAT, f), 'utf8')).schools;
  let photoFile = {};
  try { photoFile = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'photos', `${st}.json`), 'utf8')).photos || {}; } catch (_) {}
  const review = reviewStatus(ROOT, st);
  // The logo gate (scripts/card/logo_qa.py): where a state has been checked, a
  // logo only counts once it passes, so "complete" means a card can be made.
  let logoQa = null;
  try { logoQa = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'logos', `${st}.json`), 'utf8')).schools; } catch (_) {}
  const rows = schools.map((sc) => {
    const hk = enriched[sc.slug] ? sc.slug : handByNces.get(sc.nces);
    const hand = hk ? enriched[hk] : null;
    const pr = promoted[sc.slug];
    // Judge by the record that actually renders: a hand-made one wins outright,
    // so its gaps are not covered by the district record underneath it.
    const src = hand || pr;
    const branded = Boolean(src && src.colors && src.colors.primary && src.showColors !== false);
    // raster only: neither card can draw a remote SVG
    const hasLogo = Boolean(src && src.logo && src.showLogo !== false);
    const qa = logoQa && logoQa[sc.slug];
    const logoIssues = logoQa ? (qa ? qa.issues : (hasLogo ? ['unchecked'] : [])) : [];
    const logo = hasLogo && !logoIssues.length;
    let photo = '';
    if ((hand && hand.backgroundImage) || (pr && pr.backgroundImage) || (photoFile[sc.slug] && photoFile[sc.slug].firebaseUrl)) photo = 'published';
    else if (review.get(sc.slug) === 'flagged') photo = 'flagged';
    else if (photoFile[sc.slug]) photo = 'approved';
    const q = quahogBySlug.get(sc.slug) || (hk && quahogBySlug.get(hk));
    return {
      s: sc.slug, n: sc.name, c: sc.city, d: sc.district, le: sc.leaid, x: sc.nces,
      b: branded ? 1 : 0, l: logo ? 1 : 0, p: photo,
      ...(logoIssues.length ? { li: logoIssues.join(',') } : {}),
      q: q ? 1 : 0, t: (q && q.printedAt) || '', h: hk && hk !== sc.slug ? hk : '',
      ...(sisOf(sc.nces) ? { si: sisOf(sc.nces) } : {}),
    };
  });
  fs.writeFileSync(path.join(COVDIR, `${st}.json`), JSON.stringify(rows));
}

const out = {
  builtAt: new Date().toISOString().slice(0, 10),
  ccdYear: meta.year,
  creditsPerDistrict: CREDITS_PER_DISTRICT,
  chip: {
    budgetChars: CHIP_URL_BUDGET,
    readablePrefix: READABLE_PREFIX,
    slugBudgetChars: CHIP_URL_BUDGET - READABLE_PREFIX.length,
    shortPrefix: SHORT_PREFIX,
    shortUrlChars: SHORT_PREFIX.length + 12,
  },
  totals,
  spendLog: SPEND_LOG,
  states,
};
fs.writeFileSync(path.join(ROOT, 'data', 'coverage.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(totals, null, 2));
