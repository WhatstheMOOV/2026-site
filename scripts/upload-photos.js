'use strict';

/**
 * Put reviewed building photos where the website can use them.
 *
 * fetch-photos.js leaves images in a local cache, which is enough for the
 * printed card but not for the /example page, which needs a public URL. This
 * copies every approved photo to Firebase Storage at
 * public/school-bg/<slug>.jpg -- the same place the hand-made records' photos
 * live -- and records the URL in data/photos/<ST>.json as firebaseUrl, which
 * promote-districts.js then puts on the record as backgroundImage.
 *
 * A photo is approved unless its slug is FLAGGED in a review file; the review
 * files are data/photos/<ST>-photo-review*.md. Run after the reviews, never
 * before -- this is the step that makes a photo public.
 *
 *   PHOTO_CACHE=... node scripts/upload-photos.js CT [--dry-run]
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ST = (process.argv[2] || '').toUpperCase();
const DRY = process.argv.includes('--dry-run');
if (!ST) { console.error('usage: node scripts/upload-photos.js <ST> [--dry-run]'); process.exit(1); }

const CACHE = process.env.PHOTO_CACHE;
if (!CACHE) { console.error('set PHOTO_CACHE to the fetch-photos cache'); process.exit(1); }

const BUCKET = 'whatsthemoov-app.appspot.com';
const PREFIX = 'public/school-bg';
const TOKEN = 'f7150f52-3c80-4bc1-9e66-551b7409a7cd';     // as the hand-made records use
const urlFor = (slug) => `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/`
  + encodeURIComponent(`${PREFIX}/${slug}.jpg`) + `?alt=media&token=${TOKEN}`;

const photosFile = path.join(ROOT, 'data', 'photos', `${ST}.json`);
const photos = JSON.parse(fs.readFileSync(photosFile, 'utf8'));

// Flagged slugs from every review file. The LATEST review wins: a school
// flagged in round 1 and passed in round 2 is approved.
const reviews = fs.readdirSync(path.dirname(photosFile))
  .filter((f) => new RegExp(`^${ST}-photo-review.*\\.md$`).test(f)).sort();
const status = new Map();
for (const f of reviews) {
  const md = fs.readFileSync(path.join(path.dirname(photosFile), f), 'utf8');
  // Parse by section: table rows under a "Flagged"/"Still flagged" heading,
  // the comma-separated list under an "OK" heading. Matching loosely across
  // the whole file could pick up a stray "OK" in a reason column.
  for (const sec of md.split(/^##\s+/m).slice(1)) {
    const head = sec.split('\n', 1)[0].toLowerCase();
    const body = sec.slice(head.length);
    if (/flag/.test(head)) {
      for (const m of body.matchAll(/^\|\s*`?([a-z0-9][a-z0-9-]*)`?\s*\|/gm)) status.set(m[1], 'flagged');
    } else if (/^ok\b/.test(head)) {
      for (const sl of body.split(/[\s,]+/).filter((x) => /^[a-z0-9][a-z0-9-]*$/.test(x))) status.set(sl, 'ok');
    }
  }
}

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'school-bg-'));
const todo = [];
for (const slug of Object.keys(photos.photos)) {
  if (status.get(slug) === 'flagged') continue;
  const img = path.join(CACHE, 'img', `${slug}.jpg`);
  if (!fs.existsSync(img)) continue;
  fs.copyFileSync(img, path.join(stage, `${slug}.jpg`));
  todo.push(slug);
}
console.log(`${todo.length} approved photos to publish (${[...status.values()].filter((v) => v === 'flagged').length} flagged held back)`);
if (DRY || !todo.length) { fs.rmSync(stage, { recursive: true, force: true }); process.exit(0); }

execFileSync('gcloud', ['storage', 'cp', path.join(stage, '*.jpg'), `gs://${BUCKET}/${PREFIX}/`,
  '--content-type=image/jpeg'], { stdio: 'inherit' });
fs.rmSync(stage, { recursive: true, force: true });

for (const slug of todo) photos.photos[slug].firebaseUrl = urlFor(slug);
fs.writeFileSync(photosFile, JSON.stringify(photos, null, 1) + '\n');
console.log(`recorded firebaseUrl for ${todo.length} schools in ${path.relative(ROOT, photosFile)}`);
