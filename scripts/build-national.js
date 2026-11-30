'use strict';

/**
 * Stage 1 + 3 of the national pipeline.
 *
 * Pulls every open public middle and high school in the 50 states + DC from the
 * CCD, assigns each one a unique slug on the ladder documented in docs/slugs.md,
 * and writes two artifacts:
 *
 *   data/national/<ST>.json        the manifest, one file per state, for humans
 *                                  and for the enrichment tooling to read
 *   data/national/index/<nn>.json  64 slug shards, the serving format: the only
 *                                  thing bundled into the function, and only one
 *                                  shard is ever read to answer a request
 *
 * The 174 enriched records in data/schools.json are reserved before any Tier 0
 * slug is handed out, so an enriched school always keeps the slug that is
 * already out in Kevin's sent mail.
 *
 *   node scripts/build-national.js
 */

const fs = require('fs');
const path = require('path');
const { YEAR, LEVELS, LIVE_STATUS, STATES, CACHE_DIR, fetchStateLevel } = require('./ccd');
const { slugify, abbreviate } = require('../lib/slug');

/**
 * How long a slug may be.
 *
 * An NFC chip is confirmed to hold https://joinmoov.com/example/west-hempstead-high,
 * 48 characters; the /example/ prefix takes 29, leaving 19. The base is
 * abbreviated to 3 short of that so a rung-2 "-ct" suffix still fits. Rungs 3
 * and 4 append a town or an id and will overrun -- they are the small minority
 * and there is nowhere left to take the characters from.
 */
const SLUG_BUDGET = 'https://joinmoov.com/example/west-hempstead-high'.length
  - 'https://joinmoov.com/example/'.length;
const { shardFor, SHARD_COUNT } = require('../lib/shard');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'data', 'national');
const INDEX_OUT = path.join(OUT, 'index');

const enriched = require('../data/schools.json');
let NAME_FIXES = {};
try { NAME_FIXES = require('../data/national/name-fixes.json').fixes; } catch (_) { /* none */ }

/** Tidy the CCD's shouty-but-inconsistent casing without mangling real names. */
function cleanName(raw) {
  let s = String(raw || '').trim().replace(/\s+/g, ' ');
  // The CCD mixes "HIGH SCHOOL" and "High School". Title-case only the all-caps.
  if (s === s.toUpperCase()) {
    s = s.toLowerCase().replace(/\b([a-z])/g, (m, c) => c.toUpperCase());
  }
  // Lower-case the words title-casing should not have touched.
  s = s.replace(/\b(Of|The|And|For|At|In|On|To)\b/g, (m) => m.toLowerCase());
  s = s.replace(/^([a-z])/, (m, c) => c.toUpperCase());
  return s;
}

function cleanCity(raw) {
  return cleanName(raw);
}

/** Is this Tier 0 row the same school as an already-reserved enriched record? */
function sameSchool(row, reserved) {
  if (reserved.nces && row.nces) return reserved.nces === row.nces;
  if (slugify(reserved.name) !== slugify(row.name)) return false;
  // An enriched record without a state (the hand-made Long Island set) is
  // trusted on the name alone; one with a state must match it.
  return !reserved.state || reserved.state === row.state;
}

async function main() {
  const rows = [];
  const perState = new Map();

  for (const [st, fips] of STATES) {
    const seen = new Set();
    const list = [];
    for (const level of Object.keys(LEVELS)) {
      const raw = await fetchStateLevel(st, fips, Number(level));
      for (const r of raw) {
        if (!LIVE_STATUS.has(r.school_status)) continue;
        if (!r.school_name || !r.ncessch) continue;
        if (seen.has(r.ncessch)) continue;        // a school listed at both levels
        seen.add(r.ncessch);
        const name = cleanName(r.school_name);
        if (!slugify(name)) continue;
        list.push({
          name,
          nces: String(r.ncessch),
          state: st,
          city: cleanCity(r.city_location || r.city_mailing || ''),
          district: cleanName(r.lea_name || ''),
          leaid: String(r.leaid || ''),
          // Kept in the manifest but NOT in the serving shards: the enrichment
          // resolver uses the district's own ZIP and area code as its in-state
          // signal, which beats any hand-written state table.
          zip: String(r.zip_location || r.zip_mailing || '').trim().slice(0, 5),
          phone: String(r.phone || '').trim(),
          enrollment: typeof r.enrollment === 'number' && r.enrollment > 0 ? r.enrollment : null,
          level: LEVELS[level],
        });
      }
    }
    list.sort((a, b) => a.nces.localeCompare(b.nces));
    perState.set(st, list);
    rows.push(...list);
    process.stderr.write(`${st} ${list.length}\n`);
  }

  // ---- slug assignment ------------------------------------------------------
  // Reserve the enriched slugs first; they are already in sent mail.
  const taken = new Map();                       // slug -> row or reserved marker
  for (const [slug, rec] of Object.entries(enriched)) {
    taken.set(slug, { reserved: true, name: rec.name, nces: rec.nces, state: rec.state });
  }

  const byName = new Map();                      // base slug -> count nationally
  const byNameState = new Map();                 // base|ST -> count
  const byNameCity = new Map();                  // base|ST|city -> count
  for (const r of rows) {
    r.base = abbreviate(slugify(r.name), SLUG_BUDGET - 3);
    byName.set(r.base, (byName.get(r.base) || 0) + 1);
    const ks = `${r.base}|${r.state}`;
    byNameState.set(ks, (byNameState.get(ks) || 0) + 1);
    const kc = `${ks}|${slugify(r.city)}`;
    byNameCity.set(kc, (byNameCity.get(kc) || 0) + 1);
  }

  const stats = { rung1: 0, rung2: 0, rung3: 0, rung4: 0, kept: 0 };

  // Deterministic order so a rerun assigns identical slugs: name, then state,
  // then NCES id. Without this, two builds could swap which Lincoln gets the
  // bare slug and silently break emailed links.
  const ordered = rows.slice().sort((a, b) =>
    a.base.localeCompare(b.base) || a.state.localeCompare(b.state) || a.nces.localeCompare(b.nces));

  /** base36 of the NCES id, right-most `n` chars: short, stable, collision-rare. */
  const idTag = (nces, n) => {
    let v = 0n;
    for (const ch of String(nces)) v = v * 10n + BigInt(ch.charCodeAt(0) - 48);
    return v.toString(36).slice(-n).padStart(n, '0');
  };

  for (const r of ordered) {
    const st = r.state.toLowerCase();
    const city = slugify(r.city);

    // Every rung is built to land inside SLUG_BUDGET. The last one is not a
    // heuristic: it truncates the name and appends a tag derived from the
    // NCES id, widening the tag until the slug is free. That is what makes
    // "every slug fits" a guarantee rather than an aspiration.
    const withSuffix = (suffix) => {
      const room = SLUG_BUDGET - suffix.length - 1;
      const head = abbreviate(r.base, room).slice(0, Math.max(1, room))
        .replace(/-+$/, '');
      return slugify(`${head}-${suffix}`);
    };

    const ladder = [
      [abbreviate(r.base, SLUG_BUDGET), byName.get(r.base) === 1, 'rung1'],
      [withSuffix(st), byNameState.get(`${r.base}|${r.state}`) === 1, 'rung2'],
      [withSuffix(`${city.slice(0, 6).replace(/-+$/, '')}-${st}`),
        byNameCity.get(`${r.base}|${r.state}|${city}`) === 1, 'rung3'],
    ];

    let assigned = null;
    for (const [slug, unique, rung] of ladder) {
      if (!slug || slug.length > SLUG_BUDGET) continue;
      const holder = taken.get(slug);
      if (holder) {
        if (holder.reserved && sameSchool(r, holder)) {
          assigned = slug; stats[rung]++; stats.kept++; break;
        }
        continue;
      }
      if (!unique) continue;
      assigned = slug; stats[rung]++; break;
    }

    if (!assigned) {
      // Guaranteed rung: widen the id tag until something is free. Four
      // base36 characters give 1.7m values against 39,715 schools, so this
      // settles at 3 or 4 in practice.
      for (let n = 3; n <= 8 && !assigned; n++) {
        const cand = withSuffix(idTag(r.nces, n));
        if (cand.length <= SLUG_BUDGET && !taken.has(cand)) assigned = cand;
      }
      stats.rung4++;
    }
    if (!assigned) throw new Error(`could not fit a unique slug for ${r.nces} ${r.name}`);

    taken.set(assigned, r);
    r.slug = assigned;
  }

  // ---- write artifacts ------------------------------------------------------
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(INDEX_OUT, { recursive: true });

  const shards = Array.from({ length: SHARD_COUNT }, () => ({}));
  // A second index keyed by NCES id, for the short URL the NFC chips carry.
  // A slug cannot be made short enough: 68% of them exceed the 19 characters
  // a chip leaves after https://joinmoov.com/example/. An NCES id is always
  // 12 digits, so https://joinmoov.com/e/<nces> is a fixed 35 characters.
  const ncesShards = Array.from({ length: SHARD_COUNT }, () => ({}));
  let total = 0;

  const summary = {};
  for (const [st, list] of perState) {
    const out = list
      .slice()
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map((r) => ({
        slug: r.slug,
        // The CCD cuts names at 60 characters; data/national/name-fixes.json
        // has the full ones ("...High School Campu" -> "...Campus").
        name: NAME_FIXES[r.slug] || r.name,
        nces: r.nces,
        state: r.state,
        city: r.city,
        district: r.district,
        leaid: r.leaid,
        zip: r.zip,
        phone: r.phone,
        enrollment: r.enrollment,
        level: r.level,
      }));
    fs.writeFileSync(path.join(OUT, `${st}.json`),
      JSON.stringify({ state: st, year: YEAR, count: out.length, schools: out }, null, 1) + '\n');
    summary[st] = out.length;
    total += out.length;

    for (const r of out) {
      // The shard carries exactly what the page renders. No leaid: enrichment
      // reads the per-state manifest, not the serving index.
      shards[shardFor(r.slug)][r.slug] = {
        name: r.name,
        nces: r.nces,
        state: r.state,
        city: r.city,
        district: r.district,
        enrollment: r.enrollment,
        level: r.level,
        tier: 0,
      };
      ncesShards[shardFor(r.nces)][r.nces] = r.slug;
    }
  }

  shards.forEach((shard, i) => {
    const file = path.join(INDEX_OUT, String(i).padStart(2, '0') + '.json');
    fs.writeFileSync(file, JSON.stringify(shard) + '\n');
  });

  const NCES_OUT = path.join(OUT, 'by-nces');
  fs.mkdirSync(NCES_OUT, { recursive: true });
  ncesShards.forEach((shard, i) => {
    fs.writeFileSync(path.join(NCES_OUT, String(i).padStart(2, '0') + '.json'),
      JSON.stringify(shard) + '\n');
  });

  const sizes = fs.readdirSync(INDEX_OUT).map((f) => fs.statSync(path.join(INDEX_OUT, f)).size);
  const meta = {
    year: YEAR,
    builtAt: new Date().toISOString().slice(0, 10),
    source: 'NCES Common Core of Data via Urban Institute Education Data API',
    levels: ['middle', 'high'],
    total,
    shardCount: SHARD_COUNT,
    shardBytes: { min: Math.min(...sizes), max: Math.max(...sizes), total: sizes.reduce((a, b) => a + b, 0) },
    slugBudget: SLUG_BUDGET,
    slugLadder: stats,
    byState: summary,
  };
  fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify(meta, null, 2) + '\n');

  console.log(JSON.stringify(meta, null, 2));
}

main().catch((err) => { console.error(err); process.exit(1); });
