'use strict';

/**
 * Building photos, one per school, so a page is never finished without one.
 *
 * Colours and a logo come from the district and are shared by every school in
 * it: 13,265 lookups cover 39,715 schools. A photo cannot be inherited — every
 * building is different — so it is the only part that costs per school, and
 * the only reason a page is ever incomplete.
 *
 * Order, cheapest and safest first:
 *
 *   1. Street View metadata      free       does imagery exist at these coords?
 *   2. Street View static image  ~$0.007    the CCD's own lat/long
 *   3. SerpAPI Google Images     ~$0.015    only when Street View has nothing
 *   4. review queue              -          when neither produced anything
 *
 * Street View first because it cannot return the wrong school: it is pointed
 * at the coordinates NCES holds for that building, not at a name search. The
 * skill's image search is the opposite — "Lincoln High School building
 * exterior" has no idea which of the several hundred Lincolns is meant, which
 * is why that workflow needed a human on every school.
 *
 * Nothing is spent without --live. The default is a dry run that uses only the
 * free metadata endpoint and tells you what a real run would cost.
 *
 *   node scripts/fetch-photos.js CT                  # dry run, free
 *   node scripts/fetch-photos.js CT --live --limit 25
 *   node scripts/fetch-photos.js CT --live --upload  # also push to Firebase
 *
 * Credentials, never committed:
 *   GOOGLE_MAPS_API_KEY   Street View Static API, on whatsthemoov-app
 *   SERPAPI_KEY           read from the synced skill file if not in env
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ST = (process.argv[2] || '').toUpperCase();
const argv = process.argv.slice(3);
const has = (f) => argv.includes('--' + f);
const val = (f, d) => { const i = argv.indexOf('--' + f); return i >= 0 ? argv[i + 1] : d; };

const LIVE = has('live');
const UPLOAD = has('upload');
const LIMIT = Number(val('limit', 0));
/**
 * Where photos come from.
 *
 *   streetview  the CCD's coordinates, trusted only within SV_TRUST_METRES
 *   serpapi     Samera's original: a Google Images search per school
 *   auto        street view first, serpapi where it has nothing (default)
 *
 * serpapi finds a photo far more often, because it searches by name rather
 * than needing a camera to have driven past. The trade is that a name search
 * cannot know which "Lincoln High School" is meant, so every result is scoped
 * with the school's own city and state and still wants a human eye.
 */
const SOURCE = (val('source', 'auto') || 'auto').toLowerCase();
const SLUGS = (val('slugs', '') || '').split(',').filter(Boolean);
const MAX_USD = Number(val('max-usd', 25));

// Street View Static API caps a standard-plan image at 640x640. The OG card is
// 1200x630, so the photo is upscaled there. Worth knowing before judging the
// output: it is a real photo of the real building, not a crisp one.
const SV_SIZE = '640x400';
/**
 * Search radius in metres. The default is 50, which fails for more than half
 * of all schools: a school sits back from the road behind its own car park, so
 * the nearest panorama is further away than a shop front would be. Widening to
 * 150m recovered 78% of Connecticut's failures and took coverage from 47.5% to
 * about 88%, at no cost, because the metadata endpoint is free.
 */
const SV_RADIUS = 150;

/**
 * How close the panorama has to be before the photo can be trusted.
 *
 * Widening the radius to 150m takes Connecticut's coverage from 47.5% to 88.4%
 * — but coverage is not accuracy. Google returns the *nearest* panorama and
 * points the camera at the coordinates from there, so at 147m it photographs
 * whatever stands in between. Ansonia High School came back as a neighbouring
 * house and a lawn, which is exactly the kind of confident wrong answer that
 * must never reach a page.
 *
 * Measured over Connecticut's 342 panoramas:
 *
 *     <30m   45   11.6% of all schools
 *     <60m  151   39.0%      <- trusted
 *     <90m  232   59.9%
 *    <120m  296   76.5%
 *    <150m  342   88.4%
 *
 * So 60m is the line: close enough that the camera is looking at the school
 * grounds rather than across them. Anything further is still fetched, but it
 * is marked uncertain and goes to the review queue instead of the page.
 */
const SV_TRUST_METRES = Number(val('trust-metres', 60));

/** Metres between two lat/lng pairs. */
function metresBetween(aLat, aLng, bLat, bLng) {
  const R = 6371000;
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const USD_STREETVIEW = 0.007;
const USD_SERPAPI = 0.015;

const BUCKET = 'whatsthemoov-app.appspot.com';
const BG_PREFIX = 'public/school-bg';

if (!ST) {
  console.error('usage: node scripts/fetch-photos.js <ST> [--live] [--upload] [--limit N] [--max-usd N]');
  process.exit(1);
}

// The district's verified website, from the promoted records (agents or
// Context.dev), so the picker can prefer images the school itself published.
let promotedForDomain = {};
try { promotedForDomain = require('../data/schools-district.json').schools || {}; } catch (_) { /* none */ }
function ownDomain(slug) {
  const d = (promotedForDomain[slug] && promotedForDomain[slug].domain) || '';
  return d.toLowerCase().replace(/^www\./, '');
}

const STATE_NAMES = { CT: 'Connecticut', NJ: 'New Jersey', MA: 'Massachusetts', NY: 'New York', FL: 'Florida',
  RI: 'Rhode Island', PA: 'Pennsylvania', NH: 'New Hampshire', VT: 'Vermont', ME: 'Maine' };

const CACHE = process.env.PHOTO_CACHE
  || path.join(process.env.TMPDIR || '/tmp', 'school-photos');
fs.mkdirSync(path.join(CACHE, 'meta'), { recursive: true });
fs.mkdirSync(path.join(CACHE, 'img'), { recursive: true });

/**
 * The SerpAPI key, in order of preference:
 *
 *   1. SERPAPI_KEY in the environment
 *   2. ~/.moov-serpapi-key          <- a plain file holding only the key
 *   3. the synced moov-school-branding skill file
 *
 * (2) exists so a rotated key can be dropped in without editing a synced
 * skill file and without the key ever appearing in a chat transcript.
 */
function serpKey() {
  if (process.env.SERPAPI_KEY) return process.env.SERPAPI_KEY.trim();

  const keyFile = path.join(process.env.HOME, '.moov-serpapi-key');
  if (fs.existsSync(keyFile)) {
    const v = fs.readFileSync(keyFile, 'utf8').trim();
    if (v) return v;
  }

  const base = path.join(process.env.HOME, '.claude/skills/synced');
  if (!fs.existsSync(base)) return null;
  for (const dir of fs.readdirSync(base)) {
    const f = path.join(base, dir, 'moov-school-branding', 'SKILL.md');
    if (!fs.existsSync(f)) continue;
    const m = /SERPAPI_KEY=([^\s`"']+)/.exec(fs.readFileSync(f, 'utf8'));
    if (m) return m[1];
  }
  return null;
}

const MAPS_KEY = process.env.GOOGLE_MAPS_API_KEY || null;
const SERP_KEY = serpKey();

const spend = { metadata: 0, streetview: 0, serpapi: 0, usd: 0 };
let lastSerpUrl = null;
const budgetLeft = () => MAX_USD - spend.usd;

const key = (s) => String(s).replace(/[^a-z0-9._-]/gi, '_').slice(0, 160);

/** Free: does Street View have imagery near these coordinates? */
async function svMeta(school) {
  const f = path.join(CACHE, 'meta', key(school.nces) + '.json');
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!MAPS_KEY) return { status: 'NO_KEY' };

  const url = 'https://maps.googleapis.com/maps/api/streetview/metadata'
    + `?location=${school.latitude},${school.longitude}`
    + `&radius=${SV_RADIUS}&source=outdoor&key=${MAPS_KEY}`;
  const res = await fetch(url);
  const json = await res.json();
  spend.metadata++;                       // free, but worth counting
  fs.writeFileSync(f, JSON.stringify(json));
  return json;
}

/**
 * The paid image. `location` rather than `pano` so Google points the camera at
 * the building from whichever panorama is nearest, instead of facing down the
 * road.
 */
async function svImage(school) {
  const f = path.join(CACHE, 'img', key(school.slug) + '.jpg');
  if (fs.existsSync(f)) return f;
  if (!LIVE) return null;
  if (budgetLeft() < USD_STREETVIEW) return null;

  const url = 'https://maps.googleapis.com/maps/api/streetview'
    + `?size=${SV_SIZE}&location=${school.latitude},${school.longitude}`
    + `&radius=${SV_RADIUS}&fov=80&pitch=8&source=outdoor`
    + `&return_error_code=true&key=${MAPS_KEY}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 4000) return null;     // Google's "no imagery" grey tile
  fs.writeFileSync(f, buf);
  spend.streetview++; spend.usd += USD_STREETVIEW;
  return f;
}

/** The fallback, exactly as the skill did it, but only where Street View failed. */
/**
 * Samera's method, with a size and shape floor.
 *
 * The first round took the first image of any size, and 19 of 170 came back
 * too small for the card (website banner crops, Wikimedia thumbnails, Yelp
 * squares). SerpAPI reports each result's original_width/height, so the
 * picker now skips anything narrower than MIN_W or taller than it is wide
 * without downloading it, and skips any URL listed in --exclude (images a
 * reviewer already rejected). Search results are cached on disk, so a second
 * pass over the same school costs nothing.
 */
const MIN_W = Number(val('min-width', 800));
const EXCLUDE = new Set();
{
  const ex = val('exclude', '');
  if (ex && fs.existsSync(ex)) fs.readFileSync(ex, 'utf8').split('\n').map((x) => x.trim()).filter(Boolean).forEach((u) => EXCLUDE.add(u));
}
const REFETCH = has('refetch');

async function serpImage(school) {
  if (!LIVE || !SERP_KEY) return null;

  const f = path.join(CACHE, 'img', key(school.slug) + '.jpg');
  if (fs.existsSync(f) && !REFETCH) return f;

  // Samera's template, scoped with the town and state: "Lincoln High School
  // building exterior" has no idea which of several hundred Lincolns is meant.
  // --variant 2: a second, differently worded search for schools whose first
  // results never showed their building. "building exterior" pulls architects'
  // renderings and aerials; the plain quoted name and town pulls the school's
  // own and local-news photos. Cached separately (serp2/), so both pools exist.
  const VARIANT = Number(val('variant', 1));
  const q = VARIANT === 2
    ? `"${school.name}" ${school.city} ${STATE_NAMES[school.state] || school.state} school`
    : `${school.name} ${school.city} ${school.state} building exterior`;
  const sdir = path.join(CACHE, VARIANT === 2 ? 'serp2' : 'serp'); fs.mkdirSync(sdir, { recursive: true });
  const sfile = path.join(sdir, key(school.slug) + '.json');
  let j;
  if (fs.existsSync(sfile)) {
    j = JSON.parse(fs.readFileSync(sfile, 'utf8'));
  } else {
    if (budgetLeft() < USD_SERPAPI) return null;
    const url = 'https://serpapi.com/search.json?engine=google_images'
      + `&q=${encodeURIComponent(q)}&api_key=${SERP_KEY}`;
    const res = await fetch(url);
    spend.serpapi++; spend.usd += USD_SERPAPI;
    if (!res.ok) return null;
    j = await res.json();
    fs.writeFileSync(sfile, JSON.stringify(j));
  }

  // Real-estate sites attach school photos to listings and label them with the
  // wrong school: in New Jersey's first review, Homes.com alone accounted for 24
  // flagged photos, and HotPads/Zillow supplied apartment listings.
  const BLOCKED = /(^|\.)(homes|hotpads|zillow|trulia|realtor|redfin|apartments|apartmentguide|rent|rentcafe|loopnet)\.com$/i;
  const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch (_) { return ''; } };
  // The school's own district site is the best evidence an image shows the
  // right building; Wikipedia/Wikimedia next. Everything else keeps its order.
  const own = ownDomain(school.slug);
  // A district site also carries flyers and its other schools' photos (Burling
  // got Phifer Middle School's), so its images only go first when the title
  // names THIS school: its distinctive words, not "high"/"school"/"middle".
  const GENERIC = /^(the|of|and|high|middle|school|schools|junior|senior|jr|sr|elementary|intermediate|academy|regional|township|twp|memorial|public|hs|ms)$/i;
  const words = String(school.name || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/).filter((w) => w.length > 2 && !GENERIC.test(w));
  const namesSchool = (r) => {
    const t = String(r.title || '').toLowerCase();
    return words.length > 0 && words.every((w) => t.includes(w));
  };
  const rank = (r) => {
    const h = hostOf(r.link) || hostOf(r.original);
    if (own && (h === own || h.endsWith('.' + own)) && namesSchool(r)) return 0;
    if (/(^|\.)(wikipedia|wikimedia)\.org$/.test(h)) return 1;
    return 2;
  };
  const candidates = (j.images_results || []).filter((r) => r.original
    && /\.(jpg|jpeg|png|webp)(\?|$)/i.test(r.original)
    && !EXCLUDE.has(r.original)
    && !BLOCKED.test(hostOf(r.link)) && !BLOCKED.test(hostOf(r.original))
    && (!r.original_width || (r.original_width >= MIN_W
        && (!r.original_height || r.original_width / r.original_height >= 1.15))))
    .map((r, i) => [rank(r), i, r]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);

  for (const c of candidates.slice(0, 6)) {
    try {
      const img = await fetch(c.original, { headers: { 'User-Agent': 'moov-schools-pipeline/1.0' } });
      if (!img.ok) continue;
      const buf = Buffer.from(await img.arrayBuffer());
      if (buf.length < 4000) continue;
      fs.writeFileSync(f, buf);
      lastSerpUrl = c.original;
      return f;
    } catch (_) { /* try the next result */ }
  }
  return null;
}

function upload(file, slug) {
  if (!UPLOAD || !LIVE) return null;
  const dest = `gs://${BUCKET}/${BG_PREFIX}/${slug}.jpg`;
  execFileSync('gcloud', ['storage', 'cp', file, dest], { stdio: 'pipe' });
  return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/`
    + encodeURIComponent(`${BG_PREFIX}/${slug}.jpg`)
    + '?alt=media&token=f7150f52-3c80-4bc1-9e66-551b7409a7cd';
}

async function main() {
  const natFile = path.join(ROOT, 'data', 'national', `${ST}.json`);
  const schools = JSON.parse(fs.readFileSync(natFile, 'utf8')).schools;

  // Coordinates live in the CCD cache, not the manifest.
  const { STATES, fetchStateLevel } = require('./ccd');
  const fips = (STATES.find(([s]) => s === ST) || [])[1];
  const coords = new Map();
  for (const lvl of [2, 3]) {
    for (const r of await fetchStateLevel(ST, fips, lvl)) {
      if (r.latitude && r.longitude) coords.set(String(r.ncessch), { latitude: r.latitude, longitude: r.longitude });
    }
  }

  let list = schools.map((s) => ({ ...s, ...(coords.get(s.nces) || {}) }))
    .filter((s) => s.latitude && s.longitude);
  if (SLUGS.length) list = list.filter((s) => SLUGS.includes(s.slug));
  if (LIMIT) list = list.slice(0, LIMIT);

  console.error(`${ST}: ${list.length} schools with coordinates`
    + `${LIVE ? '' : '  (DRY RUN — free metadata only, nothing spent)'}`);
  if (!MAPS_KEY) console.error('  GOOGLE_MAPS_API_KEY is not set: cannot check Street View at all.');

  const out = {};
  const review = [];
  let ok = 0, viaSV = 0, viaSerp = 0;

  for (const s of list) {
    const meta = SOURCE === 'serpapi' ? { status: 'SKIPPED' } : await svMeta(s);
    if (meta.status === 'NO_KEY') { review.push({ ...s, why: 'no Maps key' }); continue; }

    let file = null, source = null, metres = null;

    if (SOURCE === 'serpapi') {
      file = await serpImage(s);
      if (file) { source = 'serpapi'; viaSerp++; }
      if (!file) {
        review.push({ slug: s.slug, name: s.name, city: s.city, state: s.state,
          why: LIVE ? 'no usable image search result' : 'dry run', needsEyes: true });
        continue;
      }
      ok++;
      out[s.slug] = {
        backgroundImage: upload(file, s.slug) || `file://${file}`,
        backgroundImageSource: source,
        attribution: null,
        panoramaMetres: null,
        localFile: file,
        sourceUrl: lastSerpUrl,
      };
      continue;
    }

    if (meta.status === 'OK' && meta.location) {
      metres = Math.round(metresBetween(s.latitude, s.longitude, meta.location.lat, meta.location.lng));
      if (metres > SV_TRUST_METRES) {
        // Imagery exists, but too far away to be looking at this school.
        review.push({ slug: s.slug, name: s.name, city: s.city, state: s.state,
          why: `street view panorama is ${metres}m away — probably not this building`,
          metres, needsEyes: true });
        continue;
      }
      file = await svImage(s);
      if (file) { source = 'streetview'; viaSV++; }
    }
    if (!file && meta.status !== 'OK') {
      file = await serpImage(s);
      if (file) { source = 'serpapi'; viaSerp++; }
    }
    if (!file) {
      review.push({ slug: s.slug, name: s.name, city: s.city, state: s.state,
        why: LIVE ? `no photo (street view: ${meta.status})` : `would try: ${meta.status}` });
      continue;
    }
    ok++;
    out[s.slug] = {
      backgroundImage: upload(file, s.slug) || `file://${file}`,
      backgroundImageSource: source,
      // Google's terms require their attribution to stay visible. The card
      // crops it off, so the page has to carry the credit instead.
      attribution: source === 'streetview' ? '© Google Street View' : null,
      panoramaMetres: metres,
      localFile: file,
    };
  }

  const dir = path.join(ROOT, 'data', 'photos');
  fs.mkdirSync(dir, { recursive: true });

  // Merge into what is already there. A run limited by --slugs or --limit only
  // knows about the schools it touched, and writing its results over the
  // state's files replaced a 381-entry Connecticut review list with one school.
  const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return dflt; } };
  const touched = new Set(list.map((s) => s.slug));

  if (LIVE) {
    const f = path.join(dir, `${ST}.json`);
    const prev = readJson(f, {}).photos || {};
    // A run that reused the cached image (no --refetch) must not wipe what other
    // steps recorded about it: the published firebaseUrl, the source URL a
    // reviewer or chooser vouched for, the chooser's note. A rebuild once dropped
    // all 598 NJ firebaseUrls this way.
    if (!REFETCH) {
      for (const [slug, rec] of Object.entries(out)) {
        const p = prev[slug];
        if (!p) continue;
        for (const k of ['firebaseUrl', 'sourceUrl', 'chosenNote']) if (p[k] && !rec[k]) rec[k] = p[k];
        if (p.sourceUrl) rec.sourceUrl = p.sourceUrl;
      }
    }
    const photos = { ...prev, ...out };
    fs.writeFileSync(f, JSON.stringify({ state: ST, count: Object.keys(photos).length, photos }, null, 1) + '\n');
  }
  const rf = path.join(dir, `${ST}-no-photo.json`);
  const kept = (readJson(rf, {}).schools || []).filter((r) => !touched.has(r.slug));
  const schoolsNoPhoto = [...kept, ...review];
  fs.writeFileSync(rf, JSON.stringify({ state: ST, count: schoolsNoPhoto.length, schools: schoolsNoPhoto }, null, 1) + '\n');

  const covered = list.length ? (100 * (ok || list.filter((s) => true).length * 0) / list.length) : 0;
  console.log(JSON.stringify({
    state: ST, live: LIVE, schools: list.length,
    streetViewAvailable: spend.metadata
      ? list.length - review.filter((r) => /ZERO_RESULTS|NOT_FOUND/.test(r.why || '')).length : null,
    got: ok, viaStreetView: viaSV, viaSerpApi: viaSerp, needReview: review.length,
    spend: { ...spend, usd: Number(spend.usd.toFixed(2)) },
    estimatedFullStateUsd: Number((list.length * USD_STREETVIEW).toFixed(2)),
  }, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
