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

// What the reviewers decided (shared with the dashboard): a later review
// supersedes an earlier one.
const { reviewStatus } = require('./review-status');
const status = reviewStatus(ROOT, ST);

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'school-bg-'));
const todo = [];
for (const slug of Object.keys(photos.photos)) {
  // Only photos a reviewer approved: an unreviewed one is not published.
  if (status.get(slug) !== 'ok') continue;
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
