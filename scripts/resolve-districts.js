'use strict';

/**
 * Stage 4: find a district's website, then its colours and logo.
 *
 * Order is strictly cheapest-first, because an earlier round burned 19 paid
 * searches and recovered nothing, while full free page reads then recovered 11
 * districts for free:
 *
 *   1. Pattern-guess domains and fetch them directly.      free
 *   2. Context.dev /v1/web/search, top results fetched.    1 credit
 *   3. Context.dev /v1/brand/retrieve, confirmed domain.   10 credits
 *
 * Step 3 only ever runs on a domain step 1 or 2 verified, so no credits are
 * spent on brand data for a site that turns out to be the wrong state's
 * district.
 *
 * Everything fetched is cached on disk, so a re-run costs nothing and spends no
 * credits. Pages are read in full: a 250KB read cap once truncated CMS pages
 * before the footer, which is exactly where the address and phone number live.
 *
 *   node scripts/resolve-districts.js RI
 *   node scripts/resolve-districts.js RI --max-credits 600 --no-brand
 */

const fs = require('fs');
const path = require('path');
const { STATES, fetchDistricts } = require('./ccd');
const {
  verifyPage, candidateDomains, isBlocked, hostOf, textOf, isChallenge,
  SIGNAL_PATHS, SCHOOL_WORD, titleOf, STATE_NAMES,
} = require('../lib/district-verify');

const ROOT = path.join(__dirname, '..');
const ST = (process.argv[2] || '').toUpperCase();
const argv = process.argv.slice(3);
const flag = (name, dflt) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 ? argv[i + 1] : dflt;
};
const MAX_CREDITS = Number(flag('max-credits', 1500));
const DO_BRAND = !argv.includes('--no-brand');
const LIMIT = Number(flag('limit', 0));

if (!ST || !STATE_NAMES[ST]) {
  console.error('usage: node scripts/resolve-districts.js <ST> [--max-credits N] [--no-brand] [--limit N]');
  process.exit(1);
}

const CACHE = process.env.RESOLVE_CACHE
  || path.join(process.env.TMPDIR || '/tmp', 'district-resolve-cache');
fs.mkdirSync(path.join(CACHE, 'pages'), { recursive: true });
fs.mkdirSync(path.join(CACHE, 'search'), { recursive: true });
fs.mkdirSync(path.join(CACHE, 'brand'), { recursive: true });

// --- credentials -------------------------------------------------------------
// Read from the synced skill file so the key never lands in this repo.
function contextKey() {
  if (process.env.CONTEXT_DEV_API_KEY) return process.env.CONTEXT_DEV_API_KEY;
  const globs = [
    path.join(process.env.HOME, '.claude/skills/synced'),
  ];
  for (const base of globs) {
    if (!fs.existsSync(base)) continue;
    for (const dir of fs.readdirSync(base)) {
      const f = path.join(base, dir, 'moov-school-branding', 'SKILL.md');
      if (!fs.existsSync(f)) continue;
      const m = /CONTEXT_DEV_API_KEY=([^\s`"']+)/.exec(fs.readFileSync(f, 'utf8'));
      if (m) return m[1];
    }
  }
  return null;
}
const KEY = contextKey();

const spend = { searches: 0, brands: 0, credits: 0 };
function canSpend(n) { return spend.credits + n <= MAX_CREDITS; }

// --- fetching ----------------------------------------------------------------
const MAX_BYTES = 2 * 1024 * 1024;   // read the whole page; the footer matters
const FETCH_TIMEOUT = 15000;

function cacheKey(s) {
  return String(s).replace(/[^a-z0-9._-]/gi, '_').slice(0, 180);
}

/** GET a URL, cached. Returns { ok, status, finalUrl, html } . */
async function getPage(url) {
  const file = path.join(CACHE, 'pages', cacheKey(url) + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));

  let out = { ok: false, status: 0, finalUrl: url, html: '', error: null };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; moov-schools-pipeline/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    out.status = res.status;
    out.finalUrl = res.url || url;
    const type = res.headers.get('content-type') || '';
    if (res.ok && /html|text/.test(type)) {
      const buf = Buffer.from(await res.arrayBuffer());
      out.html = buf.slice(0, MAX_BYTES).toString('utf8');
      out.ok = true;
    }
  } catch (err) {
    out.error = err.name === 'AbortError' ? 'timeout' : err.message;
  } finally {
    clearTimeout(timer);
  }
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

/** Context.dev web search. 1 credit, cached. */
async function webSearch(query) {
  const file = path.join(CACHE, 'search', cacheKey(query) + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!KEY) return { results: [], error: 'no api key' };
  if (!canSpend(1)) return { results: [], error: 'budget' };

  const res = await fetch('https://api.context.dev/v1/web/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  spend.searches++; spend.credits += 1;
  const json = res.ok ? await res.json() : { results: [], error: 'HTTP ' + res.status };
  fs.writeFileSync(file, JSON.stringify(json));
  return json;
}

/** Context.dev brand retrieve. 10 credits, cached, confirmed domains only. */
async function brandRetrieve(domain) {
  const file = path.join(CACHE, 'brand', cacheKey(domain) + '.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!KEY) return { error: 'no api key' };
  if (!canSpend(10)) return { error: 'budget' };

  const res = await fetch(`https://api.context.dev/v1/brand/retrieve?domain=${encodeURIComponent(domain)}`, {
    headers: { Authorization: `Bearer ${KEY}` },
  });
  spend.brands++; spend.credits += 10;
  const json = res.ok ? await res.json() : { error: 'HTTP ' + res.status };
  fs.writeFileSync(file, JSON.stringify(json));
  return json;
}

// --- district assembly -------------------------------------------------------
function districtsOf(st) {
  const file = path.join(ROOT, 'data', 'national', `${st}.json`);
  const { schools } = JSON.parse(fs.readFileSync(file, 'utf8'));
  const map = new Map();
  for (const s of schools) {
    if (!s.leaid) continue;
    if (!map.has(s.leaid)) {
      map.set(s.leaid, {
        leaid: s.leaid, name: s.district, state: s.state,
        towns: new Set(), zips: new Set(), areaCodes: new Set(),
        schools: [], enrollment: 0,
      });
    }
    const d = map.get(s.leaid);
    if (s.city) d.towns.add(s.city);
    if (s.zip) d.zips.add(s.zip);
    const ac = /\((\d{3})\)/.exec(s.phone || '');
    if (ac) d.areaCodes.add(ac[1]);
    d.schools.push(s.slug);
    d.enrollment += s.enrollment || 0;
  }
  return [...map.values()].map((d) => ({
    ...d,
    towns: [...d.towns], zips: [...d.zips], areaCodes: [...d.areaCodes],
  })).sort((a, b) => b.enrollment - a.enrollment);
}

/** Pull colours and a logo out of whatever shape brand/retrieve returned. */
function readBrand(brand) {
  if (!brand || brand.error) return null;
  const b = brand.brand || brand.data || brand;
  const colors = [];
  const walkColors = (v) => {
    if (!v) return;
    if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) colors.push(v.toLowerCase());
    else if (Array.isArray(v)) v.forEach(walkColors);
    else if (typeof v === 'object') Object.values(v).forEach(walkColors);
  };
  walkColors(b.colors || b.colours || b.palette || b.theme);
  // Pick the logo that suits a circular badge.
  //
  // Two things decide it. Raster over SVG: neither the OG card (satori +
  // resvg) nor the printed card (Pillow) can rasterise a remote SVG, and
  // taking whichever came first once left Broward's card with an empty circle.
  // Then squareness: brands usually publish both a wide wordmark and a square
  // icon, and the wordmark forces the badge into a stretched pill. Broward
  // offers 256x74 and 132x152, Seminole 1869x512 and 166x166 -- in both cases
  // the second is the one that belongs in a circle.
  //
  // brand.dev gives resolution.aspect_ratio and a type of "icon" or "logo"
  // in the payload, so this needs no downloads.
  const entries = [];
  const walkLogo = (v) => {
    if (!v) return;
    if (Array.isArray(v)) { v.forEach(walkLogo); return; }
    if (typeof v === 'string') {
      if (/^https?:\/\/.+\.(png|svg|jpg|jpeg|webp)/i.test(v)) entries.push({ url: v });
      return;
    }
    if (typeof v === 'object') {
      if (typeof v.url === 'string' && /^https?:\/\/.+\.(png|svg|jpg|jpeg|webp)/i.test(v.url)) {
        entries.push({
          url: v.url,
          aspect: (v.resolution && v.resolution.aspect_ratio) || null,
          type: v.type || null,
          px: v.resolution ? Math.max(v.resolution.width || 0, v.resolution.height || 0) : null,
        });
      }
      Object.values(v).forEach(walkLogo);
    }
  };
  walkLogo(b.logos || b.logo || b.images || b.icon);

  const seen = new Set();
  const cands = entries.filter((e) => !seen.has(e.url) && seen.add(e.url));
  const score = (e) => {
    const raster = /\.(png|jpg|jpeg|webp)(\?|$)/i.test(e.url);
    const a = e.aspect && e.aspect > 0 ? e.aspect : 1;
    // Distance from square, in log space so 2:1 and 1:2 cost the same.
    // A favicon is perfectly square, so squareness alone picked 16x16 icons
    // over real logos -- Danbury and Enfield printed as blurry 16px blobs. A
    // logo under 96px only wins when nothing bigger exists.
    const tiny = e.px !== null && e.px < 96 ? 50 : 0;
    return (raster ? 0 : 100) + tiny + Math.abs(Math.log(a)) - (e.type === 'icon' ? 0.15 : 0);
  };
  cands.sort((x, y) => score(x) - score(y));
  const logo = cands.length ? cands[0].url : null;
  const uniq = [...new Set(colors)];
  return {
    colors: uniq.length ? { primary: uniq[0], secondary: uniq[1] || null } : null,
    logo,
    name: b.name || b.title || null,
  };
}

// --- the resolver ------------------------------------------------------------
async function resolveOne(d) {
  const ctx = {
    state: d.state, towns: d.towns, zips: d.zips,
    areaCodes: d.areaCodes, districtName: d.name,
    // Every other town in the state, for the aggregator check.
    otherTowns: STATE_TOWNS.filter((t) => !d.towns.includes(t)),
    // Every other district, so a page titled with somebody else's name is caught.
    otherDistricts: STATE_DISTRICTS.filter((x) => x.leaid !== d.leaid),
  };
  const tried = [];
  let best = null;
  let challenged = null;        // right domain, unreadable behind bot protection

  const consider = async (domain, source) => {
    if (isBlocked(domain)) return false;
    for (const scheme of ['https://', 'http://']) {
      const page = await getPage(scheme + hostOf(domain));
      if (!page.ok) {
        if (scheme === 'http://') tried.push({ domain, source, result: page.error || ('HTTP ' + page.status) });
        continue;
      }
      // Follow where the site actually landed: many districts redirect their
      // .k12 domain to a CMS host, and the CMS host is the real answer.
      const finalHost = hostOf(page.finalUrl);

      let v = verifyPage({ domain: finalHost, html: page.html, ctx });

      // Title looks like a school but the homepage carried no address: read the
      // pages that normally do. Free, same host, and it is what recovered 11
      // districts last time for nothing.
      if (!v.ok && v.reason === 'no in-state signal') {
        let extra = '';
        for (const p of SIGNAL_PATHS) {
          const sub = await getPage(`https://${finalHost}${p}`);
          if (!sub.ok) continue;
          extra += ' ' + textOf(sub.html);
          const retry = verifyPage({ domain: finalHost, html: page.html, ctx, extraText: extra });
          if (retry.ok) { v = retry; v.via = p; break; }
        }
        if (!v.ok) v = verifyPage({ domain: finalHost, html: page.html, ctx, extraText: extra });
      }

      // Still no. Was the page even readable? A bot challenge means we could
      // not read the site, not that the domain is wrong — and the domain is
      // usually exactly right. Remember it and keep looking; it becomes the
      // answer only if nothing verifies, and it never counts as confirmed.
      if (!v.ok) {
        const challenge = isChallenge(page.html);
        if (challenge) {
          tried.push({ domain: finalHost, source, result: 'challenge:' + challenge });
          if (!challenged) challenged = { domain: finalHost, url: page.finalUrl, source, challenge };
          break;
        }
      }
      tried.push({ domain: finalHost, source, result: v.ok ? v.confidence : v.reason, signals: v.signals });
      if (v.ok) {
        const cand = { domain: finalHost, url: page.finalUrl, source, ...v };
        if (!best || (best.confidence !== 'high' && v.confidence === 'high')) best = cand;
        if (v.confidence === 'high') return true;
      }
      break;                               // got HTML on https, no need for http
    }
    return false;
  };

  // 1. free pattern guesses
  for (const domain of candidateDomains(ctx).slice(0, 14)) {
    if (await consider(domain, 'pattern')) break;
  }

  // 2. paid search, only if pattern-guessing produced nothing confident.
  // Two query shapes: the district's own name, then the town plus "school
  // department", which is what several New England districts actually call
  // themselves and what the first shape misses.
  const queries = [
    `${d.name} ${STATE_NAMES[d.state]} ${d.towns[0] || ''} public school district official website`,
    `${d.towns[0] || d.name} ${STATE_NAMES[d.state]} school department homepage`,
  ];
  for (const q of queries) {
    if (best && best.confidence === 'high') break;
    const search = await webSearch(q.replace(/\s+/g, ' ').trim());
    const seen = new Set();
    for (const r of (search.results || []).slice(0, 6)) {
      const host = hostOf(r.url || '');
      if (!host || seen.has(host) || isBlocked(host)) continue;
      seen.add(host);
      if (await consider(host, 'search')) break;
    }
  }

  // 3. brand data, confirmed domains only. A challenged domain is not
  // confirmed, so it gets no 10-credit lookup however likely it looks.
  let brand = null;
  if (best && DO_BRAND) {
    brand = readBrand(await brandRetrieve(best.domain));
  }

  const fallback = !best && challenged;
  return {
    leaid: d.leaid,
    district: d.name,
    state: d.state,
    towns: d.towns,
    enrollment: d.enrollment,
    schools: d.schools.length,
    domain: best ? best.domain : (challenged ? challenged.domain : null),
    url: best ? best.url : (challenged ? challenged.url : null),
    title: best ? best.title : null,
    confidence: best ? best.confidence : (challenged ? 'blocked' : 'unresolved'),
    source: best ? best.source : (challenged ? challenged.source : null),
    signals: best ? best.signals : [],
    reason: best ? best.reason
      : (fallback ? `reachable but behind bot protection (${challenged.challenge}) — confirm in a browser`
                  : 'no candidate passed verification'),
    colors: brand && brand.colors ? brand.colors : null,
    logo: brand && brand.logo ? brand.logo : null,
    brandName: brand && brand.name ? brand.name : null,
    tried: tried.slice(0, 20),
  };
}

let STATE_TOWNS = [];
let STATE_DISTRICTS = [];

async function main() {
  let districts = districtsOf(ST);
  // The full LEA list, not just the Tier 0 districts: an elementary-only
  // district's website still has to be recognisable as somebody else's.
  const fips = (STATES.find(([s]) => s === ST) || [])[1];
  try {
    STATE_DISTRICTS = await fetchDistricts(ST, fips);
    console.error(`  ${STATE_DISTRICTS.length} LEAs in ${ST} (Tier 0 has ${districtsOf(ST).length} with a middle/high school)`);
  } catch (err) {
    console.error('  LEA directory unavailable, falling back to Tier 0 districts:', err.message);
    STATE_DISTRICTS = districtsOf(ST).map((x) => ({ leaid: x.leaid, name: x.name, towns: x.towns }));
  }
  STATE_TOWNS = [...new Set(
    JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'national', `${ST}.json`), 'utf8'))
      .schools.map((s) => s.city).filter(Boolean),
  )];
  if (LIMIT) districts = districts.slice(0, LIMIT);
  console.error(`${ST}: ${districts.length} districts, budget ${MAX_CREDITS} credits, brand=${DO_BRAND}`);

  const out = [];
  for (const d of districts) {
    const r = await resolveOne(d);
    out.push(r);
    console.error(`  ${r.confidence.padEnd(10)} ${(r.domain || '-').padEnd(34)} ${r.district} [${r.source || '-'}] credits=${spend.credits}`);
  }

  // --- one domain, many districts ------------------------------------------
  // A domain claimed by more than one district in the same state is almost
  // never a district's own site. In Connecticut, connecticutschools.us was
  // confidently handed to six different districts (New Haven, Stratford,
  // Vernon, Ledyard, New Fairfield, East Hampton) because it is a state-level
  // portal that carries every district's address, so every in-state signal
  // fires on it. windsorct.org was handed to two.
  //
  // It is demoted, not rejected: a regional district legitimately shares a site
  // with a member town's leaid now and then, and that is a judgement call for a
  // human rather than something to throw away silently.
  const claims = new Map();
  for (const r of out) {
    if (!r.domain) continue;
    if (!claims.has(r.domain)) claims.set(r.domain, []);
    claims.get(r.domain).push(r);
  }
  let demoted = 0;
  for (const [domain, rows] of claims) {
    if (rows.length < 2) continue;
    for (const r of rows) {
      if (r.confidence === 'high') demoted++;
      if (r.confidence === 'high' || r.confidence === 'low') {
        r.confidence = 'low';
        r.reason = `${domain} was matched to ${rows.length} different districts `
          + `(${rows.map((x) => x.district).slice(0, 4).join('; ')}${rows.length > 4 ? '; …' : ''}) `
          + '— probably a state portal or town site, not this district\'s';
        r.sharedWith = rows.filter((x) => x !== r).map((x) => x.district);
      }
    }
  }
  if (demoted) console.error(`  demoted ${demoted} district(s) whose domain was claimed by several`);

  const dir = path.join(ROOT, 'data', 'districts');
  fs.mkdirSync(dir, { recursive: true });

  const high = out.filter((r) => r.confidence === 'high');
  const low = out.filter((r) => r.confidence === 'low');
  const blocked = out.filter((r) => r.confidence === 'blocked');
  const none = out.filter((r) => r.confidence === 'unresolved');

  const summary = {
    state: ST,
    resolvedAt: new Date().toISOString().slice(0, 10),
    districts: out.length,
    high: high.length,
    low: low.length,
    blocked: blocked.length,
    unresolved: none.length,
    withColors: out.filter((r) => r.colors).length,
    withLogo: out.filter((r) => r.logo).length,
    bySource: {
      pattern: out.filter((r) => r.source === 'pattern').length,
      search: out.filter((r) => r.source === 'search').length,
    },
    spend,
  };

  fs.writeFileSync(path.join(dir, `${ST}.json`),
    JSON.stringify({ ...summary, districts: out.map(({ tried, ...r }) => r) }, null, 1) + '\n');

  // --- the review queue ----------------------------------------------------
  // Every automated round so far has produced at least one confident false
  // positive, so nothing reaches a page on the resolver's word alone. Only
  // high-confidence rows go into the promote file; everything else goes to a
  // markdown queue for Kevin to skim, with the evidence that decided it and
  // the runners-up that lost, so a wrong call is visible rather than silent.
  const promote = {};
  for (const r of high) {
    promote[r.leaid] = {
      district: r.district, state: r.state, domain: r.domain, url: r.url,
      colors: r.colors, logo: r.logo, schools: r.schools,
      evidence: r.signals, source: r.source,
    };
  }
  fs.writeFileSync(path.join(dir, `${ST}-promote.json`),
    JSON.stringify({ state: ST, note: 'high-confidence only; merge into data/schools.json after review', districts: promote }, null, 1) + '\n');

  const lines = [];
  lines.push(`# ${ST} district enrichment — review queue`);
  lines.push('');
  lines.push(`Run ${summary.resolvedAt}. ${out.length} districts: **${high.length} high**, `
    + `**${low.length} needs review**, **${blocked.length} blocked**, **${none.length} unresolved**. `
    + `Spend: ${spend.searches} searches + ${spend.brands} brand lookups = **${spend.credits} Context.dev credits**.`);
  lines.push('');
  lines.push('Only the high-confidence rows are in `' + ST + '-promote.json`. Nothing here has reached a page.');
  lines.push('');

  if (low.length) {
    lines.push('## Needs review — resolved, but not trusted');
    lines.push('');
    lines.push('These matched the right state and town but something is off. The commonest');
    lines.push('cause is a charter or regional district whose town also has a big district:');
    lines.push('every address signal matches, yet the site is the other district\'s.');
    lines.push('');
    lines.push('| District | Guessed domain | Title | Why it is flagged |');
    lines.push('|---|---|---|---|');
    for (const r of low) {
      lines.push(`| ${r.district} (${r.towns[0] || '?'}) | \`${r.domain}\` | ${String(r.title || '').slice(0, 50)} | ${String(r.reason || '').slice(0, 90)} |`);
    }
    lines.push('');
  }

  if (blocked.length) {
    lines.push('## Blocked — domain almost certainly right, but unreadable');
    lines.push('');
    lines.push('These answered on a guessed domain but served a bot challenge instead of a');
    lines.push('page, so no address could be read and nothing was confirmed. The domain is');
    lines.push('very likely correct; it takes about five seconds each to check in a browser.');
    lines.push('No brand credits were spent on any of them.');
    lines.push('');
    lines.push('| District | Domain | Challenge |');
    lines.push('|---|---|---|');
    for (const r of blocked) {
      lines.push(`| ${r.district} (${r.towns[0] || '?'}) | \`${r.domain}\` | ${String(r.reason || '').replace(/^reachable but behind bot protection \(/, '').replace(/\).*$/, '')} |`);
    }
    lines.push('');
  }

  if (none.length) {
    lines.push('## Unresolved — no domain found');
    lines.push('');
    lines.push('Free guessing and two paid searches each found nothing that passed. These need');
    lines.push('a human with a browser, or they are districts with no website at all.');
    lines.push('');
    for (const r of none) {
      lines.push(`- **${r.district}** (${r.towns.join(', ') || '?'}) — ${r.schools} school(s), ${r.enrollment} students`);
    }
    lines.push('');
  }

  lines.push('## Accepted');
  lines.push('');
  lines.push('| District | Domain | Colours | Logo | Evidence |');
  lines.push('|---|---|---|---|---|');
  for (const r of high) {
    const col = r.colors ? `${r.colors.primary}${r.colors.secondary ? ' / ' + r.colors.secondary : ''}` : '—';
    lines.push(`| ${r.district} | \`${r.domain}\` | ${col} | ${r.logo ? 'yes' : '—'} | ${(r.signals || []).join(', ')} |`);
  }
  lines.push('');

  fs.writeFileSync(path.join(dir, `${ST}-review.md`), lines.join('\n'));

  console.log(JSON.stringify(summary, null, 2));
  console.log(`\nwrote data/districts/${ST}.json, ${ST}-promote.json, ${ST}-review.md`);
}

main().catch((e) => { console.error(e); process.exit(1); });
