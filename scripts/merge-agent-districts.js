'use strict';

/**
 * Turn the branding agents' results into a state's promote file.
 *
 * New Jersey was branded by research agents working from plain web search, not
 * Context.dev (whose credits were capped). Each agent wrote out-<n>.json with
 * districts keyed by LEA id: domain, url, colours, logo, evidence, and an SIS
 * where the parent-portal link proved it. This merges them into
 * data/districts/<ST>-promote.json -- the shape promote-districts.js reads -- and
 * keeps the agents' SIS answers, with their evidence, in
 * data/districts/<ST>-agent-sis.json for build-sis-by-leaid.js.
 *
 * Logos that need processing (SVG, crop) and per-school mascots go to
 * data/districts/<ST>-agent-logo-picks.json for scripts/card/apply_logo_picks.py.
 *
 *   node scripts/merge-agent-districts.js NJ <out-1.json> [<out-2.json> ...]
 */

const fs = require('fs');
const path = require('path');

const [st, ...files] = process.argv.slice(2);
if (!st || !files.length) {
  console.error('usage: node scripts/merge-agent-districts.js <ST> <out.json>...');
  process.exit(1);
}
const ROOT = path.join(__dirname, '..');
const ST = st.toUpperCase();
const HEX = /^#[0-9a-f]{6}$/i;

const districts = {}, unresolved = {}, sis = {};
// Logos that need work before use (SVG, a mark to crop out of a lockup) and
// per-school mascots, in the shape scripts/card/apply_logo_picks.py reads.
const picks = {};
const natSchools = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${ST}.json`), 'utf8')).schools;
const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function slugFor(leaid, nameOrSlug) {
  const inDistrict = natSchools.filter((x) => x.leaid === leaid);
  return (inDistrict.find((x) => x.slug === nameOrSlug)
    || inDistrict.find((x) => norm(x.name) === norm(nameOrSlug))
    || inDistrict.find((x) => norm(nameOrSlug).startsWith(norm(x.name)) || norm(x.name).startsWith(norm(nameOrSlug))) || {}).slug;
}
const kindOf = (url, note) => {
  const n = String(note || '').toLowerCase();
  if (/crop[^a-z]*(mark is )?(on the )?left|crop-left/.test(n)) return 'crop-left';
  if (/crop[^a-z]*(mark is )?(on the )?top|crop-top/.test(n)) return 'crop-top';
  if (/\.svg(\?|$)/i.test(url || '') || /\bsvg\b/.test(n)) return 'svg';
  return 'raster';
};
const stats = { files: 0, districts: 0, withLogo: 0, noLogo: 0, unresolved: 0, sis: 0, rejected: 0 };
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  stats.files++;
  for (const [leaid, d] of Object.entries(j.districts || {})) {
    const colors = d.colors && HEX.test(d.colors.primary || '')
      ? { primary: d.colors.primary.toLowerCase(),
          secondary: HEX.test(d.colors.secondary || '') ? d.colors.secondary.toLowerCase() : null }
      : null;
    if (!d.domain || !colors) { stats.rejected++; unresolved[leaid] = 'no domain or colours'; continue; }
    districts[leaid] = {
      district: d.district,
      state: ST,
      domain: d.domain,
      url: d.url || `https://${d.domain}/`,
      colors,
      logo: d.logo || null,
      logoNote: d.logoNote || null,
      evidence: d.evidence || [],
      source: 'agent',
    };
    stats.districts++;
    if (d.logo) stats.withLogo++; else stats.noLogo++;
    const k = d.logo ? kindOf(d.logo, d.logoNote) : null;
    const schoolLogos = {};
    for (const [nm, v] of Object.entries(d.schoolLogos || {})) {
      const url = typeof v === 'string' ? v : v && v.logo;
      const slug = slugFor(leaid, nm);
      if (url && slug) schoolLogos[slug] = { logo: url, kind: kindOf(url, typeof v === 'object' ? v.note : ''), note: `school logo: ${nm}` };
      else if (url) console.error(`no school matches "${nm}" in ${d.district}`);
    }
    if ((k && k !== 'raster') || Object.keys(schoolLogos).length) {
      picks[leaid] = { ...(k && k !== 'raster' ? { logo: d.logo, kind: k, note: d.logoNote || '' } : {}), schoolLogos };
      if (k && k !== 'raster') districts[leaid].logo = null;   // until processed
    }
    if (d.sis && d.sisEvidence) { sis[leaid] = { sis: d.sis, evidence: d.sisEvidence }; stats.sis++; }
  }
  for (const [leaid, why] of Object.entries(j.unresolved || {})) { unresolved[leaid] = why; stats.unresolved++; }
}

const outDir = path.join(ROOT, 'data', 'districts');
fs.writeFileSync(path.join(outDir, `${ST}-promote.json`), JSON.stringify({
  state: ST,
  note: 'Branded by research agents from the districts\' own sites (scripts/merge-agent-districts.js); every logo still goes through scripts/card/logo_qa.py.',
  districts, unresolved,
}, null, 1) + '\n');
fs.writeFileSync(path.join(outDir, `${ST}-agent-sis.json`), JSON.stringify(sis, null, 1) + '\n');
fs.writeFileSync(path.join(outDir, `${ST}-agent-logo-picks.json`), JSON.stringify(picks, null, 1) + '\n');
stats.logoPicks = Object.keys(picks).length;
console.log(JSON.stringify(stats, null, 1));
