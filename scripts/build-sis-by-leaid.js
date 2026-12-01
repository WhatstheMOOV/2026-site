'use strict';

/**
 * Join Kevin's District SIS Tracker (data/sis-by-district.json, keyed
 * "ST|District Name") to the CCD districts behind every page, and write
 * data/national/sis-by-leaid.json: { "<7-digit LEA id>": "<SIS>" }.
 *
 * Only the 174 hand-made records used to carry an SIS, so every other page
 * fell back to the generic headline even when the tracker knew the answer:
 * Lyman Memorial's district is "Lebanon School District" in the CCD and
 * "Lebanon Public Schools" in the tracker. Names are matched within the state
 * only (a Lebanon in Ohio is not one in Connecticut) after dropping the
 * generic words districts dress their names in. Values that are not a product
 * name ("For Review", "District has its own SIS") are skipped. A name that matches two
 * tracker rows is left out -- a wrong vendor in the headline costs more than
 * the generic one. "For Review" rows are not an answer and are skipped.
 *
 * A school's NCES id begins with its district's LEA id, so the page can look
 * this up for any school, hand-made, promoted or Tier 0.
 *
 *   node scripts/build-sis-by-leaid.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const tracker = require('../data/sis-by-district.json');
const NAT = path.join(ROOT, 'data', 'national');

const GENERIC = new Set([
  'public', 'schools', 'school', 'district', 'districts', 'sd', 'isd', 'usd',
  'the', 'of', 'dist', 'system', 'corporation', 'corp', 'department', 'dept',
  'education', 'board', 'unit', 'no', 'number',
]);

function norm(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !GENERIC.has(w))
    .map((w) => (/^\d+$/.test(w) ? String(Number(w)) : w))   // "08" == "8"
    .join(' ');
}

// A looser second key: district-type words and numbers dropped as well, so
// "Amityville UFSD" meets "Amityville Union Free School District" and
// "Alexandria Public Schools ISD 206" meets "Alexandria Public School District".
// It is only trusted when it is unique on BOTH sides within the state, so a
// City and a County district that loosen to the same word are never confused.
const LOOSE = new Set(['ufsd', 'union', 'free', 'csd', 'central', 'community', 'unified',
  'consolidated', 'city', 'county', 'area', 'regional', 'reg', 'cusd', 'hsd', 'esd',
  'elementary', 'high', 'joint', 'independent', 'enlarged', 'ccsd', 'cisd', 'r']);
function loose(name) {
  return norm(name).split(' ').filter((w) => w && !LOOSE.has(w) && !/^\d+$/.test(w)).join(' ');
}
// What the loose key threw away that still tells two districts apart: whether
// it is a city or a county district (Fayette County is not Fayette City), and
// its number (Bowbells 14 is not Bowbells #6). Either side may lack them; when
// both have them they must agree.
function marks(name) {
  const w = norm(name).split(' ');
  return {
    kind: w.includes('city') ? 'city' : w.includes('county') ? 'county' : '',
    nums: w.filter((x) => /^\d+$/.test(x)).join(' '),
  };
}
function compatible(a, b) {
  const x = marks(a), y = marks(b);
  return (!x.kind || !y.kind || x.kind === y.kind) && (!x.nums || !y.nums || x.nums === y.nums);
}

// state -> key -> Set of SIS, for each strictness
const strict = new Map(), relaxed = new Map(), relaxedName = new Map();
let skippedReview = 0;
const add = (map, st, k, sis) => {
  if (!k) return;
  if (!map.has(st)) map.set(st, new Map());
  const m = map.get(st);
  if (!m.has(k)) m.set(k, new Set());
  m.get(k).add(sis);
};
for (const [key, sis] of Object.entries(tracker)) {
  const [st, name] = key.split('|');
  // Only a product name can go in the headline: "For Review" is not an answer,
  // and "District has its own SIS" would read "...manually in District has its
  // own SIS?".
  if (!sis || /review|own sis/i.test(sis)) { skippedReview++; continue; }
  add(strict, st, norm(name), sis);
  add(relaxed, st, loose(name), sis);
  relaxedName.set(`${st}|${loose(name)}`, name);
}
// Tracker rows that collide on the loose key (two different districts) are
// not trusted even if they happen to share a vendor.
const relaxedRows = new Map();
for (const key of Object.keys(tracker)) {
  const [st, name] = key.split('|');
  const k = `${st}|${loose(name)}`;
  relaxedRows.set(k, (relaxedRows.get(k) || 0) + 1);
}

const out = {};
const stats = { districts: 0, matched: 0, matchedLoose: 0, ambiguous: 0 };
for (const f of fs.readdirSync(NAT).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
  const st = f.slice(0, 2);
  const seen = new Map();
  for (const s of JSON.parse(fs.readFileSync(path.join(NAT, f), 'utf8')).schools) {
    if (s.leaid && !seen.has(s.leaid)) seen.set(s.leaid, s.district);
  }
  const looseCount = new Map();
  for (const d of seen.values()) looseCount.set(loose(d), (looseCount.get(loose(d)) || 0) + 1);
  const sm = strict.get(st) || new Map(), rm = relaxed.get(st) || new Map();
  for (const [leaid, district] of seen) {
    stats.districts++;
    let hit = sm.get(norm(district));
    if (hit) {
      if (hit.size > 1) { stats.ambiguous++; continue; }
      out[leaid] = [...hit][0]; stats.matched++; continue;
    }
    const lk = loose(district);
    hit = lk && rm.get(lk);
    if (!hit) continue;
    if (hit.size > 1 || looseCount.get(lk) > 1 || relaxedRows.get(`${st}|${lk}`) > 1
        || !compatible(district, relaxedName.get(`${st}|${lk}`))) { stats.ambiguous++; continue; }
    out[leaid] = [...hit][0]; stats.matchedLoose++;
  }
}

// Research agents' answers (data/districts/<ST>-agent-sis.json), for districts
// the tracker doesn't cover. Trusted only when the evidence link's hostname
// names the vendor, or it is a parent-portal host serving the vendor's path --
// a /genesis path on the district's main website is not proof.
// The tracker still wins wherever it has an answer.
const VENDOR = [
  [/genesis/i, 'Genesis'], [/powerschool/i, 'PowerSchool'], [/infinitecampus/i, 'Infinite Campus'],
  [/realtime/i, 'RealTime'], [/oncourse/i, 'OnCourse'], [/skyward/i, 'Skyward'],
  [/myfollett|aspen/i, 'Aspen/X2'], [/schooltool/i, 'SchoolTool'], [/synergy|edupoint/i, 'Synergy'],
];
stats.fromAgents = 0;
stats.agentRejected = 0;
const DIS = path.join(ROOT, 'data', 'districts');
for (const f of fs.readdirSync(DIS).filter((x) => /-agent-sis\.json$/.test(x))) {
  for (const [leaid, a] of Object.entries(JSON.parse(fs.readFileSync(path.join(DIS, f), 'utf8')))) {
    if (out[leaid]) continue;
    let host = '', pth = '';
    try { const u = new URL(a.evidence); host = u.hostname; pth = u.pathname; } catch (_) { /* not a URL */ }
    // A district running the vendor on its own parent-portal host
    // (parents.edison.k12.nj.us/genesis/sis/view) counts as well.
    const portalHost = /^(parents|students|portal|parentportal|sis)\./i.test(host);
    const hit = VENDOR.find(([re]) => re.test(host)) || (portalHost && VENDOR.find(([re]) => re.test(pth)));
    if (!hit || !new RegExp(hit[1].split(/[ /]/)[0], 'i').test(a.sis)) { stats.agentRejected++; continue; }
    out[leaid] = hit[1];
    stats.fromAgents++;
  }
}

const sorted = {};
for (const k of Object.keys(out).sort()) sorted[k] = out[k];
fs.writeFileSync(path.join(NAT, 'sis-by-leaid.json'), JSON.stringify(sorted) + '\n');
console.log(JSON.stringify({ ...stats, trackerRowsForReview: skippedReview }, null, 1));
