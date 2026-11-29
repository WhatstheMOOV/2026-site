'use strict';

/**
 * Old slug -> current slug, so links already sent keep working.
 *
 * Slugs were shortened to fit the NFC chip after the national manifest had
 * already been live on staging and production, so the earlier long forms
 * (lincoln-high-school-ne) may be sitting in sent mail. This builds a map from
 * every slug a school used to have to the one it has now, sharded 64 ways by
 * the old slug like the main index, and lib/schools.js consults it before any
 * fuzzy matching.
 *
 * It refuses to write if any old slug is now a different school's slug: that
 * link would silently open the wrong school, the failure this project fears
 * most. (On the first run: 31,151 changed, 0 such collisions.)
 *
 *   node scripts/build-legacy-slugs.js <git-ref-with-the-old-manifests>
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { shardFor, SHARD_COUNT } = require('../lib/shard');

const ROOT = path.join(__dirname, '..');
const REF = process.argv[2];
if (!REF) { console.error('usage: node scripts/build-legacy-slugs.js <old-ref>'); process.exit(1); }

const NAT = path.join(ROOT, 'data', 'national');
const OUT = path.join(NAT, 'legacy');
const states = fs.readdirSync(NAT).filter((f) => /^[A-Z]{2}\.json$/.test(f));

// Keep any earlier mapping too, so a second shortening does not orphan the first.
const map = {};
if (fs.existsSync(OUT)) {
  for (const f of fs.readdirSync(OUT)) Object.assign(map, JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')));
}

const now = new Map();          // nces -> current slug
const owner = new Map();        // current slug -> nces
for (const f of states) {
  for (const s of JSON.parse(fs.readFileSync(path.join(NAT, f), 'utf8')).schools) {
    now.set(s.nces, s.slug); owner.set(s.slug, s.nces);
  }
}

let changed = 0;
const hazards = [];
for (const f of states) {
  let old;
  try { old = JSON.parse(execFileSync('git', ['show', `${REF}:data/national/${f}`], { cwd: ROOT, maxBuffer: 1 << 28 })).schools; }
  catch (_) { continue; }
  for (const s of old) {
    const cur = now.get(s.nces);
    if (!cur || cur === s.slug) continue;
    const o = owner.get(s.slug);
    if (o && o !== s.nces) { hazards.push(`${s.slug} was ${s.nces}, is now ${o}`); continue; }
    map[s.slug] = cur; changed++;
  }
}
// Chase chains (a -> b -> c) to their end, and drop anything that is a live slug.
for (const k of Object.keys(map)) {
  let v = map[k]; const seen = new Set([k]);
  while (map[v] && !seen.has(v)) { seen.add(v); v = map[v]; }
  map[k] = v;
  if (owner.has(k)) delete map[k];
}

if (hazards.length) {
  console.error(`refusing to write: ${hazards.length} old slug(s) now belong to a different school`);
  hazards.slice(0, 20).forEach((h) => console.error('  ' + h));
  process.exit(1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const shards = Array.from({ length: SHARD_COUNT }, () => ({}));
for (const [k, v] of Object.entries(map)) shards[shardFor(k)][k] = v;
shards.forEach((sh, i) => fs.writeFileSync(path.join(OUT, String(i).padStart(2, '0') + '.json'), JSON.stringify(sh) + '\n'));
console.log(`${changed} changed this run; ${Object.keys(map).length} legacy slugs mapped in ${SHARD_COUNT} shards`);
