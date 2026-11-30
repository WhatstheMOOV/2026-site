'use strict';

/**
 * Last-resort background photos: an aerial of the school's town (Kevin, 2026-11-29).
 *
 * Only for schools that still have no approved photo after the review, the
 * choose-by-eye round and the second search. One SerpAPI search per town
 * ("<town> <State> aerial view", cached in <PHOTO_CACHE>/serp-town/), then a
 * shortlist per town for agents to choose from by eye -- an aerial or skyline of
 * THAT town. The chosen image is applied to every remaining school in the town with
 * scripts/apply-chosen-photos.js, its note saying "town aerial".
 *
 *   PHOTO_CACHE=... node scripts/town-aerials.js NJ --slugs a,b,c --out <dir>
 *
 * Writes <dir>/towns.json: [{town, state, slugs, candidates:[{i,thumb,original,title,source,link,w,h}]}].
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const argv = process.argv.slice(2);
const val = (f, d) => { const i = argv.indexOf('--' + f); return i >= 0 ? argv[i + 1] : d; };
const ST = (argv[0] || '').toUpperCase();
const SLUGS = (val('slugs', '') || '').split(',').filter(Boolean);
const OUT = val('out', '');
const CACHE = process.env.PHOTO_CACHE;
if (!ST || !SLUGS.length || !OUT || !CACHE) {
  console.error('usage: PHOTO_CACHE=... node scripts/town-aerials.js <ST> --slugs a,b --out <dir>');
  process.exit(1);
}
const ROOT = path.join(__dirname, '..');
const STATE_NAMES = { CT: 'Connecticut', NJ: 'New Jersey', MA: 'Massachusetts', NY: 'New York', FL: 'Florida',
  RI: 'Rhode Island', PA: 'Pennsylvania', NH: 'New Hampshire', VT: 'Vermont', ME: 'Maine' };

function serpKey() {
  const f = path.join(os.homedir(), '.moov-serpapi-key');
  return fs.readFileSync(f, 'utf8').trim();
}

async function main() {
  const nat = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${ST}.json`), 'utf8'))
    .schools.map((s) => [s.slug, s]));
  const towns = new Map();
  for (const slug of SLUGS) {
    const s = nat.get(slug);
    if (!s) continue;
    if (!towns.has(s.city)) towns.set(s.city, []);
    towns.get(s.city).push(slug);
  }
  const dir = path.join(CACHE, 'serp-town');
  fs.mkdirSync(dir, { recursive: true });
  const key = serpKey();
  let searches = 0;
  const out = [];
  for (const [town, slugs] of towns) {
    const f = path.join(dir, `${ST}-${town.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`);
    let j;
    if (fs.existsSync(f)) j = JSON.parse(fs.readFileSync(f, 'utf8'));
    else {
      const q = `${town} ${STATE_NAMES[ST] || ST} aerial view`;
      const res = await fetch('https://serpapi.com/search.json?engine=google_images'
        + `&q=${encodeURIComponent(q)}&api_key=${key}`);
      searches++;
      if (!res.ok) { console.error(`search failed for ${town}: ${res.status}`); continue; }
      j = await res.json();
      fs.writeFileSync(f, JSON.stringify(j));
    }
    const cands = [];
    for (const r of j.images_results || []) {
      const w = Number(r.original_width || 0), h = Number(r.original_height || 0);
      if (!r.original || !/\.(jpg|jpeg|png|webp)(\?|$)/i.test(r.original)) continue;
      if (w < 1000 || !h || w / h < 1.2 || w / h > 2.6) continue;
      cands.push({ i: cands.length, thumb: r.thumbnail, original: r.original, title: r.title,
        source: r.source, link: r.link, w, h });
      if (cands.length === 16) break;
    }
    out.push({ town, state: ST, slugs, candidates: cands });
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'towns.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ towns: out.length, schools: SLUGS.length, searches }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
