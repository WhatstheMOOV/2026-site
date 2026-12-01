'use strict';

/**
 * Apply photos that agents chose by eye from each school's cached search results.
 *
 * After two rounds where the automatic picker kept landing on event photos,
 * flyers and other schools, the schools still without an approved photo were
 * given to agents with a contact sheet of their cached candidates; each agent
 * chose one image (with its evidence) or none. This downloads each chosen
 * original into the photo cache, records it in data/photos/<ST>.json, and writes
 * data/photos/<ST>-photo-review-r3-chosen.md so the choices count as reviewed.
 * A pick whose original won't download (some news sites answer 402) is listed as
 * flagged instead: a thumbnail is too small for a card background.
 *
 *   PHOTO_CACHE=... node scripts/apply-chosen-photos.js NJ chosen-1.json [...]
 */

const fs = require('fs');
const path = require('path');

const [st, ...files] = process.argv.slice(2);
const CACHE = process.env.PHOTO_CACHE;
if (!st || !files.length || !CACHE) {
  console.error('usage: PHOTO_CACHE=... node scripts/apply-chosen-photos.js <ST> <chosen.json>...');
  process.exit(1);
}
const ST = st.toUpperCase();
const ROOT = path.join(__dirname, '..');
const photosFile = path.join(ROOT, 'data', 'photos', `${ST}.json`);
const photos = JSON.parse(fs.readFileSync(photosFile, 'utf8'));

async function main() {
  const chosen = {};
  for (const f of files) Object.assign(chosen, JSON.parse(fs.readFileSync(f, 'utf8')));
  const ok = [], failed = [], none = [];
  const entries = Object.entries(chosen);
  let i = 0;
  async function worker() {
    while (i < entries.length) {
      const [slug, c] = entries[i++];
      if (!c || !c.original) { none.push(slug); continue; }
      // Already downloaded on an earlier run: don't fetch it again.
      if (photos.photos[slug] && photos.photos[slug].sourceUrl === c.original
          && fs.existsSync(path.join(CACHE, 'img', `${slug}.jpg`))) {
        ok.push([slug, c.note || '']);
        continue;
      }
      try {
        // Wikimedia rate-limits (429): wait and retry a few times.
        let res;
        for (let attempt = 0; attempt < 4; attempt++) {
          res = await fetch(c.original, {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15' },
            signal: AbortSignal.timeout(Number(process.env.FETCH_TIMEOUT_MS) || 25000),
          });
          if (res.status !== 429 && res.status !== 503) break;
          await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length < 8000) throw new Error('too small');
        fs.writeFileSync(path.join(CACHE, 'img', `${slug}.jpg`), buf);
        const prev = photos.photos[slug] || {};
        photos.photos[slug] = {
          ...prev,
          backgroundImage: null,
          backgroundImageSource: 'serpapi',
          sourceUrl: c.original,
          chosenNote: c.note || null,
          firebaseUrl: null,          // re-published by upload-photos.js
        };
        ok.push([slug, c.note || '']);
        if (process.env.PAUSE_MS) await new Promise((r) => setTimeout(r, Number(process.env.PAUSE_MS)));
      } catch (e) {
        failed.push([slug, String(e.message || e), c.original]);
      }
    }
  }
  // CONCURRENCY=1 with a pause between downloads for rate-limited hosts.
  await Promise.all(Array.from({ length: Number(process.env.CONCURRENCY || 4) }, worker));

  fs.writeFileSync(photosFile, JSON.stringify(photos, null, 1) + '\n');
  ok.sort(); failed.sort(); none.sort();
  const md = [
    `# ${ST} building photos: chosen by eye from cached candidates`,
    '',
    'Each school below had no approved photo after two review rounds. An agent looked at a',
    'contact sheet of its cached search results and chose the one image that shows this',
    "school's building, with evidence (usually the building's own sign), or none.",
    '',
    '## Counts',
    `- Chosen and downloaded: ${ok.length}`,
    `- Chosen but the original would not download: ${failed.length}`,
    `- Nothing usable among the candidates: ${none.length}`,
    '',
    '## Flagged: chosen but not downloadable',
    '',
    '| Slug | Why | Source URL |',
    '|---|---|---|',
    ...failed.map(([s, why, u]) => `| ${s} | ${why} | ${u} |`),
    '',
    '## OK',
    '',
    ok.map(([s]) => s).join(', '),
    '',
    '## Evidence',
    '',
    ...ok.map(([s, n]) => `- ${s}: ${n.replace(/\n/g, ' ')}`),
    '',
  ].join('\n');
  // REVIEW_TAG names the round, so a later round doesn't overwrite an earlier one
  // (review files are read in name order; later rounds win).
  fs.writeFileSync(path.join(ROOT, 'data', 'photos', `${ST}-photo-review-${process.env.REVIEW_TAG || 'r3-chosen'}.md`), md);
  console.log(JSON.stringify({ chosen: ok.length, notDownloadable: failed.length, none: none.length }, null, 1));
}

main().catch((e) => { console.error(e); process.exit(1); });
