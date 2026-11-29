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
console.log(JSON.stringify(stats, null, 1));
