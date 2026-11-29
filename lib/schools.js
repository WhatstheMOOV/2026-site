'use strict';

/**
 * The school record source, in two tiers.
 *
 * Tier 1 — data/schools.json. The enriched records: colours, logo, building
 * photo, SIS, the things a campaign page is actually built on. Small, bundled,
 * hand-checked. Set SCHOOLS_URL to a JSON endpoint and that becomes the source
 * of truth instead, with the bundled file as the fallback if the fetch fails,
 * so a record corrected upstream reaches instances without a redeploy.
 *
 * Tier 0.5 — data/schools-district.json. Schools that inherit their district's
 * colours and logo from the enrichment resolver, but have no building photo.
 * Machine-generated and regenerable; see scripts/promote-districts.js.
 *
 * Tier 0 — data/national/index/<nn>.json. Every open public middle and high
 * school in the country, name and district and enrollment only, built by
 * scripts/build-national.js from the NCES Common Core of Data. The page already
 * degrades to a plain card without art, so a Tier 0 record is a real page.
 *
 * The constraint that shaped this is function size and cold start: 39,715
 * records is ~7.5MB of JSON, and parsing that on every cold invocation to
 * answer one slug would be absurd. So Tier 0 is sharded 64 ways by a stable
 * hash of the slug, and resolving a slug reads exactly one shard — around
 * 120KB, a couple of milliseconds. Set NATIONAL_INDEX_URL to serve the shards
 * over HTTP instead and nothing but the enriched file need be bundled at all.
 *
 * Tier 1 always wins, then Tier 0.5, then Tier 0. Never the other way round: a
 * hand-checked record must never be clobbered by a later pipeline run, and the
 * enriched record is the one whose slug is sitting in Kevin's sent mail.
 */

const fs = require('fs');
const path = require('path');

const localSchools = require('../data/schools.json');
const aliases = require('../data/aliases.json');

// Tier 0.5. Small enough to bundle (hundreds of records, not tens of
// thousands) and required statically so Vercel's tracing finds it. Optional:
// a checkout without it still serves Tier 1 and Tier 0.
let districtSchools = {};
try {
  districtSchools = require('../data/schools-district.json').schools || {};
} catch (_) {
  // not generated yet
}
const { normalizeSlug, slugCandidates } = require('./slug');
const { shardName } = require('./shard');

const REMOTE_TTL_MS = 10 * 60 * 1000;
const REMOTE_TIMEOUT_MS = 2500;

const INDEX_DIR = path.join(__dirname, '..', 'data', 'national', 'index');

let cache = { at: 0, schools: null };
const shardCache = new Map();          // "07" -> { slug: record }
const shardPending = new Map();        // "07" -> Promise, so a burst of cold
                                       // requests fetches each shard once

async function fetchJson(url, timeoutMs = REMOTE_TIMEOUT_MS) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (!json || typeof json !== 'object') throw new Error('not an object');
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/** Every enriched record, keyed by slug. Remote when configured and reachable. */
async function allSchools() {
  const url = process.env.SCHOOLS_URL;
  if (!url) return localSchools;

  const fresh = cache.schools && Date.now() - cache.at < REMOTE_TTL_MS;
  if (fresh) return cache.schools;

  try {
    const schools = await fetchJson(url);
    cache = { at: Date.now(), schools };
    return schools;
  } catch (err) {
    console.error('[schools] remote fetch failed, using bundled copy:', err.message);
    // Serve the last good remote copy if we have one; otherwise the bundled file.
    return cache.schools || localSchools;
  }
}

/** One Tier 0 shard, read from disk or fetched once and kept for the instance. */
async function loadShard(nn) {
  if (shardCache.has(nn)) return shardCache.get(nn);
  if (shardPending.has(nn)) return shardPending.get(nn);

  const base = process.env.NATIONAL_INDEX_URL;
  const work = (async () => {
    try {
      const shard = base
        ? await fetchJson(base.replace(/\/$/, '') + `/${nn}.json`, 4000)
        : JSON.parse(fs.readFileSync(path.join(INDEX_DIR, `${nn}.json`), 'utf8'));
      shardCache.set(nn, shard);
      return shard;
    } catch (err) {
      // A missing shard means Tier 0 is simply unavailable here (someone ran a
      // deploy without the index, or includeFiles lost the directory again).
      // Tier 1 still answers, so this is a degradation, not a 500.
      console.error(`[schools] tier0 shard ${nn} unavailable:`, err.message);
      shardCache.set(nn, {});
      return {};
    } finally {
      shardPending.delete(nn);
    }
  })();

  shardPending.set(nn, work);
  return work;
}

const NCES_DIR = path.join(__dirname, '..', 'data', 'national', 'by-nces');
const ncesCache = new Map();

/** Resolve a 12-digit NCES id to its slug, reading one shard. */
async function ncesToSlug(nces) {
  const nn = shardName(nces);
  if (!ncesCache.has(nn)) {
    try {
      ncesCache.set(nn, JSON.parse(fs.readFileSync(path.join(NCES_DIR, `${nn}.json`), 'utf8')));
    } catch (err) {
      console.error(`[schools] nces shard ${nn} unavailable:`, err.message);
      ncesCache.set(nn, {});
    }
  }
  return ncesCache.get(nn)[nces] || null;
}

/** Tier 0 lookup for one exact slug. */
async function tier0(slug) {
  const shard = await loadShard(shardName(slug));
  return shard[slug] || null;
}

/**
 * Resolve a URL slug to a record.
 *
 * Returns { slug, canonical, school, tier } or null. `canonical` differs from
 * `slug` when the request came in on an alias or on a looser spelling, so the
 * caller can set rel=canonical and keep old emailed links working.
 *
 * Candidates are tried most-literal-first (see slugCandidates), and for each
 * candidate Tier 1 is consulted before Tier 0.
 */
async function getSchool(rawSlug) {
  // A bare 12-digit NCES id is the short form the NFC chips carry:
  // https://joinmoov.com/e/<nces> is 35 characters where the readable
  // /example/<slug> form routinely runs past what a chip can hold.
  const asNces = String(rawSlug || '').trim();
  if (/^\d{12}$/.test(asNces)) {
    const slugForId = await ncesToSlug(asNces);
    if (slugForId) rawSlug = slugForId;
  }

  const candidates = slugCandidates(rawSlug);
  if (!candidates.length) return null;

  const slug = candidates[0];
  const enriched = await allSchools();

  for (const candidate of candidates) {
    // A hand-curated alias wins outright: it exists precisely to override.
    const canonical = normalizeSlug(aliases[candidate]) || candidate;

    const hit = enriched[canonical];
    if (hit) return { slug, canonical, school: hit, tier: 1 };

    const viaDistrict = districtSchools[canonical];
    if (viaDistrict) return { slug, canonical, school: viaDistrict, tier: 0.5 };

    const plain = await tier0(canonical);
    if (plain) return { slug, canonical, school: plain, tier: 0 };
  }

  return null;
}

/** A few real slugs, for the not-found page. */
async function sampleSlugs(limit = 6) {
  const schools = await allSchools();
  return Object.keys(schools).slice(0, limit);
}

module.exports = { getSchool, allSchools, sampleSlugs, tier0, ncesToSlug, districtSchools };
