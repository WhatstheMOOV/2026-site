'use strict';

/**
 * Guard for the failure mode that has silently broken production art twice:
 * a functions.includeFiles glob in vercel.json that matches nothing, because
 * the directory it names exists locally under a different path, or was renamed,
 * or was never committed.
 *
 * Also asserts the Tier 0 contract the loader depends on: that the shard a
 * slug hashes to is the shard the slug is actually stored in. Change the hash
 * in lib/shard.js without rebuilding and this is what catches it.
 *
 *   node scripts/check-bundle.js
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const { shardName, SHARD_COUNT } = require('../lib/shard');

let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL  ' + msg); };
const pass = (msg) => console.log('ok    ' + msg);

// ---- 1. every includeFiles glob matches at least one real file --------------
const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
for (const [fn, cfg] of Object.entries(vercel.functions || {})) {
  if (!fs.existsSync(path.join(ROOT, fn))) fail(`vercel.json names ${fn}, which does not exist`);
  const spec = cfg.includeFiles;
  if (!spec) continue;
  // Expand the one glob shape used here: an optional {a,b,c} brace list.
  const parts = /^\{(.*)\}$/.test(spec.trim())
    ? spec.trim().slice(1, -1).split(',')
    : [spec.trim()];
  for (const raw of parts) {
    const pattern = raw.trim();
    if (!pattern) continue;
    const dir = path.join(ROOT, path.dirname(pattern));
    const base = path.basename(pattern);
    let matches = 0;
    if (fs.existsSync(dir)) {
      const rx = new RegExp('^' + base.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      matches = fs.readdirSync(dir).filter((f) => rx.test(f)).length;
    }
    if (matches === 0) fail(`${fn}: includeFiles "${pattern}" matches no file on disk`);
    else pass(`${fn}: includeFiles "${pattern}" -> ${matches} file(s)`);
  }
}

// ---- 2. the Tier 0 index is present, complete and correctly sharded --------
const INDEX = path.join(ROOT, 'data', 'national', 'index');
if (!fs.existsSync(INDEX)) {
  fail('data/national/index is missing; run node scripts/build-national.js');
} else {
  const files = fs.readdirSync(INDEX).filter((f) => f.endsWith('.json'));
  if (files.length !== SHARD_COUNT) fail(`expected ${SHARD_COUNT} shards, found ${files.length}`);
  else pass(`${SHARD_COUNT} shards present`);

  let total = 0, misplaced = 0;
  for (const f of files) {
    const nn = f.replace('.json', '');
    const shard = JSON.parse(fs.readFileSync(path.join(INDEX, f), 'utf8'));
    for (const slug of Object.keys(shard)) {
      total++;
      if (shardName(slug) !== nn) misplaced++;
    }
  }
  if (misplaced) fail(`${misplaced} slug(s) are stored in the wrong shard — rebuild the index`);
  else pass(`${total} Tier 0 slugs, all in the shard lib/shard.js sends them to`);

  // The per-state manifests and the serving index must agree.
  const OUT = path.join(ROOT, 'data', 'national');
  const stateFiles = fs.readdirSync(OUT).filter((f) => /^[A-Z]{2}\.json$/.test(f));
  let manifestTotal = 0;
  for (const f of stateFiles) manifestTotal += JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')).count;
  if (manifestTotal !== total) fail(`manifests hold ${manifestTotal} schools, index holds ${total}`);
  else pass(`${stateFiles.length} state manifests agree with the index`);
}

// ---- 3. no enriched slug has been stolen by a Tier 0 record ----------------
const enriched = require('../data/schools.json');
const { getSchool } = require('../lib/schools');
(async () => {
  let stolen = [];
  for (const slug of Object.keys(enriched)) {
    const hit = await getSchool(slug);
    if (!hit || hit.tier !== 1 || hit.canonical !== slug) stolen.push(slug);
  }
  if (stolen.length) fail(`enriched slug(s) no longer resolve to the enriched record: ${stolen.join(', ')}`);
  else pass(`all ${Object.keys(enriched).length} enriched slugs still win over Tier 0`);

  // ---- 4. the committed git tree has the index, not just the working dir ----
  try {
    const tracked = execFileSync('git', ['ls-files', 'data/national/index'], { cwd: ROOT })
      .toString().trim().split('\n').filter(Boolean).length;
    if (tracked !== SHARD_COUNT) fail(`git tracks ${tracked} shard files, expected ${SHARD_COUNT}`);
    else pass('all shards are tracked by git');
  } catch (_) { console.log('skip  git check (not a git tree)'); }

  console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
  process.exit(failures ? 1 : 0);
})();
