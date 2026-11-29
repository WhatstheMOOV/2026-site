'use strict';

/**
 * Shared bits for the Tier 0 pipeline: the state table and the CCD fetch.
 *
 * Source is the Urban Institute's mirror of the NCES Common Core of Data:
 *   https://educationdata.urban.org/api/v1/schools/ccd/directory/<year>/?fips=<n>
 * It is free, unauthenticated and returns a whole state in one page, so the
 * national pull is 102 requests (51 jurisdictions x 2 school levels).
 */

const fs = require('fs');
const path = require('path');

const YEAR = 2024;
const BASE = 'https://educationdata.urban.org/api/v1/schools/ccd/directory';

// school_level in the CCD: 1 primary, 2 middle, 3 high, 4 other, 5 ungraded.
// Tier 0 is middle + high only; that is who buys hall passes and ID cards.
const LEVELS = { 2: 'middle', 3: 'high' };

// school_status: 1 open, 2 closed, 3 new, 4 added, 5 changed boundary,
// 6 inactive, 7 future, 8 reopened. Only serve schools that exist today.
const LIVE_STATUS = new Set([1, 3, 4, 5, 8]);

// 50 states + DC. Territories (PR 72, GU 66, VI 78, AS 60, MP 69) are left out:
// MOOV does not sell there and their records are patchier.
const STATES = [
  ['AL', 1], ['AK', 2], ['AZ', 4], ['AR', 5], ['CA', 6], ['CO', 8], ['CT', 9],
  ['DE', 10], ['DC', 11], ['FL', 12], ['GA', 13], ['HI', 15], ['ID', 16],
  ['IL', 17], ['IN', 18], ['IA', 19], ['KS', 20], ['KY', 21], ['LA', 22],
  ['ME', 23], ['MD', 24], ['MA', 25], ['MI', 26], ['MN', 27], ['MS', 28],
  ['MO', 29], ['MT', 30], ['NE', 31], ['NV', 32], ['NH', 33], ['NJ', 34],
  ['NM', 35], ['NY', 36], ['NC', 37], ['ND', 38], ['OH', 39], ['OK', 40],
  ['OR', 41], ['PA', 42], ['RI', 44], ['SC', 45], ['SD', 46], ['TN', 47],
  ['TX', 48], ['UT', 49], ['VT', 50], ['VA', 51], ['WA', 53], ['WV', 54],
  ['WI', 55], ['WY', 56],
];

const CACHE_DIR = process.env.CCD_CACHE
  || path.join(process.env.TMPDIR || '/tmp', 'ccd-cache-' + YEAR);

async function fetchJson(url, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 120000);
    try {
      const res = await fetch(url, {
        signal: ctl.signal,
        headers: {
          // The API 403s a bare fetch() with no User-Agent.
          'User-Agent': 'moov-schools-pipeline/1.0',
          Accept: 'application/json',
        },
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/** Every page of one state+level, cached on disk so re-runs cost nothing. */
async function fetchStateLevel(st, fips, level) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, `${st}-${level}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));

  const rows = [];
  let url = `${BASE}/${YEAR}/?fips=${fips}&school_level=${level}`;
  while (url) {
    const page = await fetchJson(url);
    rows.push(...(page.results || []));
    url = page.next || null;
  }
  fs.writeFileSync(file, JSON.stringify(rows));
  return rows;
}

/**
 * Every LEA in a state, including the elementary-only ones.
 *
 * Tier 0 covers middle and high schools, so its district list misses districts
 * that run no middle or high school at all. That blind spot let
 * hebron.k12.ct.us be accepted for Regional School District 08: Hebron School
 * District is elementary-only, so it was invisible to the rule that rejects a
 * page titled with another district's name. CT has 210 LEAs against Tier 0's
 * 145. One free request per state, cached.
 */
async function fetchDistricts(st, fips) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const file = path.join(CACHE_DIR, `${st}-leas.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));

  const rows = [];
  let url = `https://educationdata.urban.org/api/v1/school-districts/ccd/directory/${YEAR}/?fips=${fips}`;
  while (url) {
    const page = await fetchJson(url);
    rows.push(...(page.results || []));
    url = page.next || null;
  }
  const out = rows
    .filter((r) => r.leaid && r.lea_name)
    .map((r) => ({
      leaid: String(r.leaid),
      name: String(r.lea_name),
      towns: [r.city_location || r.city_mailing].filter(Boolean).map(String),
    }));
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

module.exports = {
  YEAR, LEVELS, LIVE_STATUS, STATES, CACHE_DIR,
  fetchStateLevel, fetchDistricts, fetchJson,
};
