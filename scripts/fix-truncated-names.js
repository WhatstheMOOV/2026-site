'use strict';

/**
 * Put back the school names the CCD cut at 60 characters (data/national/name-fixes.json).
 * Rewrites the name in data/national/<ST>.json, in the slug's index shard, and in any
 * promoted record (data/schools-district.json). Slugs don't change. Idempotent.
 *
 *   node scripts/fix-truncated-names.js
 */
const fs = require('fs');
const path = require('path');
const { shardFor } = require('../lib/shard');

const ROOT = path.join(__dirname, '..');
const NAT = path.join(ROOT, 'data', 'national');
const fixes = JSON.parse(fs.readFileSync(path.join(NAT, 'name-fixes.json'), 'utf8')).fixes;
let n = 0;
for (const f of fs.readdirSync(NAT).filter((x) => /^[A-Z]{2}\.json$/.test(x))) {
  const file = path.join(NAT, f);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = false;
  for (const s of j.schools) if (fixes[s.slug] && s.name !== fixes[s.slug]) { s.name = fixes[s.slug]; changed = true; n++; }
  if (changed) fs.writeFileSync(file, JSON.stringify(j, null, 1) + '\n');
}
for (const [slug, name] of Object.entries(fixes)) {
  const sf = path.join(NAT, 'index', String(shardFor(slug)).padStart(2, '0') + '.json');
  const shard = JSON.parse(fs.readFileSync(sf, 'utf8'));
  if (shard[slug] && shard[slug].name !== name) { shard[slug].name = name; fs.writeFileSync(sf, JSON.stringify(shard) + '\n'); }
}
const dfile = path.join(ROOT, 'data', 'schools-district.json');
const d = JSON.parse(fs.readFileSync(dfile, 'utf8'));
for (const [slug, name] of Object.entries(fixes)) if (d.schools[slug]) d.schools[slug].name = name;
fs.writeFileSync(dfile, JSON.stringify(d, null, 1) + '\n');
console.log(`${n} names fixed in the state files; shards and promoted records updated`);
