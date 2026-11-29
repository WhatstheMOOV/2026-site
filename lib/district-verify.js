'use strict';

/**
 * Deciding whether a domain really is a given district's website.
 *
 * Every rule here exists because a previous round got it wrong and the wrong
 * answer looked right. In rough order of how much each one cost:
 *
 * 1. State scoping. Hartford CT resolved to a Vermont district, East Lyme CT to
 *    East Lycoming PA, Monroe CT to Monroe WA. A name alone is never enough.
 *    Nor is the word "Connecticut" on a page: the Connecticut River runs
 *    through Vermont. So acceptance needs a *positive, specific* in-state
 *    signal, and the strongest free one is the district's own address and phone
 *    number, which the CCD already gave us. A page that quotes this district's
 *    own ZIP code or its own area code is this district's page.
 *
 * 2. A real school word in the <title>. Without it, searches return
 *    courthouses, health districts, town halls and regional water authorities.
 *    "District" on its own does not count — a health district is a district.
 *
 * 3. An explicit blocklist for the aggregators that rank above the real site
 *    for almost every district name (GreatSchools, Niche, SchoolDigger,
 *    Wikipedia, Ballotpedia, Facebook).
 *
 * A domain is accepted only with a school word in the title AND at least one
 * strong in-state signal. Anything with exactly one signal is accepted but
 * flagged for review, because one signal has been wrong before.
 */

/** Hosts that are never a district's own site, however well they rank. */
const BLOCKED_HOSTS = [
  'greatschools.org', 'niche.com', 'schooldigger.com', 'publicschoolreview.com',
  'wikipedia.org', 'ballotpedia.org', 'facebook.com', 'linkedin.com',
  'twitter.com', 'x.com', 'instagram.com', 'youtube.com', 'usnews.com',
  'zillow.com', 'homes.com', 'realtor.com', 'redfin.com', 'trulia.com',
  'google.com', 'yelp.com', 'indeed.com', 'glassdoor.com', 'ziprecruiter.com',
  'schoolspring.com', 'applitrack.com', 'nces.ed.gov', 'ed.gov',
  'uscourts.gov', 'census.gov', 'mapquest.com', 'yellowpages.com',
  'city-data.com', 'areavibes.com', 'usnewseducation.com', 'ratemyteachers.com',
  'schoolquality.org', 'nicheinc.com', 'edline.net', 'schoolwires.com',
];

/**
 * A real school word, in the title. Not "district" on its own — a health
 * district is a district, and that is how courthouses and water authorities got
 * in last time. "Education department" and "department of education" are in
 * because several districts call themselves exactly that: Woonsocket RI's site
 * is titled "Woonsocket Education Department" and was rejected without them.
 */
const SCHOOL_WORD = /\b(school|schools|schoolhouse|academy|publicschools|board of education|education department|department of education|educational services)\b/i;

const STATE_NAMES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan',
  MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota',
  OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee',
  TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
};

const ALL_STATES = Object.keys(STATE_NAMES);

/**
 * Does this page name so many of the state's other towns that it cannot be one
 * district's site?
 *
 * connecticutschools.us was confidently handed to six CT districts because it
 * is a statewide calendar portal: it carries every district's address, so every
 * in-state signal fires on it. A quick look at the page says so immediately,
 * and this is that look, automated.
 *
 * Measured over 195 cached CT pages: real district sites name a median of 1
 * other town and at most 5 (East Windsor, CREC and the CT Technical system,
 * all legitimately multi-town). The aggregators scored 11, 16 and 31. The gap
 * is clean, so the threshold sits at 8.
 *
 * This is a rejection, not a demotion. An aggregator is not a low-confidence
 * answer for this district; it is not this district's site at all.
 */
const AGGREGATOR_TOWNS = 8;

function aggregatorScore(text, otherTowns) {
  if (!otherTowns || !otherTowns.length) return 0;
  let n = 0;
  for (const t of otherTowns) {
    if (!t || t.length < 4) continue;          // short names collide with words
    const rx = new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (rx.test(text)) n++;
    if (n >= AGGREGATOR_TOWNS) return n;       // no need to count them all
  }
  return n;
}

function hostOf(urlOrDomain) {
  try {
    const u = urlOrDomain.includes('://') ? urlOrDomain : 'https://' + urlOrDomain;
    return new URL(u).hostname.toLowerCase().replace(/^www\./, '');
  } catch (_) {
    return String(urlOrDomain || '').toLowerCase().replace(/^www\./, '');
  }
}

function isBlocked(urlOrDomain) {
  const host = hostOf(urlOrDomain);
  if (!host) return true;
  if (/\.gov$/.test(host) && !/\.k12\./.test(host)) return true;
  return BLOCKED_HOSTS.some((b) => host === b || host.endsWith('.' + b));
}

/** A .k12.<st>.us domain for the wrong state is a hard, immediate no. */
function wrongStateDomain(urlOrDomain, st) {
  const host = hostOf(urlOrDomain);
  const m = /\.k12\.([a-z]{2})\.us$/.exec(host);
  if (m && m[1].toUpperCase() !== st.toUpperCase()) return m[1].toUpperCase();
  const m2 = /\.([a-z]{2})\.us$/.exec(host);
  if (m2 && ALL_STATES.includes(m2[1].toUpperCase()) && m2[1].toUpperCase() !== st.toUpperCase()) {
    return m2[1].toUpperCase();
  }
  return null;
}

/**
 * Is this a bot challenge rather than the district's site?
 *
 * Finalsite and Cloudflare front a lot of district sites with a JS challenge.
 * The domain is usually exactly right — warwickschools.org really is Warwick
 * RI — but the response carries no address, so the in-state signals cannot
 * fire and the district looks unresolved when it is merely unreadable. Calling
 * that "unresolved" understates the real rate and hides a domain Kevin could
 * confirm in a browser in five seconds, so it gets its own outcome.
 */
const CHALLENGE_TITLES = /^(client challenge|just a moment|attention required|access denied|checking your browser|please wait|security check|one moment)/i;

function isChallenge(html) {
  const title = titleOf(html);
  if (CHALLENGE_TITLES.test(title.trim())) return title.trim();
  const body = String(html || '');
  if (body.length < 8000 && /enable javascript to proceed|javascript is disabled in your browser/i.test(body)) {
    return title.trim() || 'javascript required';
  }
  // Only on a stub. A real district homepage served by the same CMS can
  // reference these asset paths while being a perfectly readable page, and
  // treating those as challenges wrongly demoted 12 verified RI districts.
  if (body.length < 20000 && /_fs-ch-|cf-browser-verification|cdn-cgi\/challenge-platform/.test(body)) {
    return title.trim() || 'bot challenge';
  }
  return null;
}

function titleOf(html) {
  const m = /<title[^>]*>([\s\S]{0,400}?)<\/title>/i.exec(html || '');
  if (!m) return '';
  return m[1].replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim();
}

/** Strip HTML to text so ZIPs and phone numbers inside markup still match. */
function textOf(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Score a candidate page against a district.
 *
 * ctx: { state, towns:[], zips:[], areaCodes:[], districtName }
 * Returns { ok, confidence, signals:[], title, reason }
 */
function verifyPage({ domain, html, ctx, extraText }) {
  const signals = [];
  const host = hostOf(domain);
  const title = titleOf(html);
  // The title gate reads the homepage only. The in-state signals read every
  // page we fetched, because on a CMS-built district site the address and phone
  // number are on /contact, not on a homepage that is mostly a news carousel.
  const text = textOf(html) + ' ' + String(extraText || '');

  const wrong = wrongStateDomain(host, ctx.state);
  if (wrong) {
    return { ok: false, confidence: 'none', signals: [], title, reason: `domain belongs to ${wrong}` };
  }
  if (isBlocked(host)) {
    return { ok: false, confidence: 'none', signals: [], title, reason: 'blocked host' };
  }

  const st = ctx.state.toUpperCase();

  // --- the title gate ---
  const titleOk = SCHOOL_WORD.test(title);

  // --- is this a different district's website? ---
  const other = titleClaimsAnother({ title, ctx });
  if (other) {
    return {
      ok: false, confidence: 'none', signals: [], title,
      reason: `title names "${other.name}", a different district in ${st}`,
    };
  }

  // --- is this a statewide portal rather than a district? ---
  const agg = aggregatorScore(text, ctx.otherTowns);
  if (agg >= AGGREGATOR_TOWNS) {
    return {
      ok: false, confidence: 'none', signals: [], title,
      reason: `names ${agg}+ of the state's other towns — a portal, not one district`,
    };
  }

  // --- strong in-state signals, specific to THIS district ---
  if (new RegExp(`\\.k12\\.${st.toLowerCase()}\\.us$`).test(host)) {
    signals.push('k12-state-domain');
  }

  const zipHit = (ctx.zips || []).find((z) => z && new RegExp(`\\b${z}\\b`).test(text));
  if (zipHit) signals.push(`own-zip:${zipHit}`);

  const acHit = (ctx.areaCodes || []).find((a) => a
    && new RegExp(`(\\(${a}\\)|\\b${a}[-. ]\\d{3}[-. ]\\d{4})`).test(text));
  if (acHit) signals.push(`own-area-code:${acHit}`);

  // A town name plus an in-state postal marker. Neither alone is enough: the
  // town name alone matched other states' towns, and "Connecticut" alone
  // matched Vermont pages about the river.
  const townHit = (ctx.towns || []).find((t) => t && new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text));
  const postal = new RegExp(`(,\\s*${st}\\b|,\\s*${STATE_NAMES[st]}\\b)`, 'i').test(text);
  if (townHit && postal) signals.push(`town+postal:${townHit}`);

  if (!titleOk) {
    return { ok: false, confidence: 'none', signals, title, reason: 'no school word in <title>' };
  }
  if (!signals.length) {
    return { ok: false, confidence: 'none', signals, title, reason: 'no in-state signal' };
  }

  // Right town, right state, possibly the wrong organisation.
  const affinity = nameAffinity({
    districtName: ctx.districtName, towns: ctx.towns, domain: host, text: text + ' ' + title,
  });
  if (affinity.needed && affinity.matched) signals.push('name:' + affinity.hits.join('+'));

  // One signal has been wrong before, so one signal is a review, not a pass.
  let confidence = signals.length >= 2 || signals.includes('k12-state-domain') ? 'high' : 'low';

  // A district with a distinguishing name whose site never says that name is
  // never a confident answer, however many address signals line up.
  if (affinity.needed && !affinity.matched) {
    return {
      ok: true, confidence: 'low', signals, title, affinity,
      reason: `in-state but never names "${affinity.head}" — probably the town district, not this one`,
    };
  }

  return { ok: true, confidence, signals, title, affinity, reason: 'verified' };
}

/**
 * Domain guesses for a district, best first.
 *
 * Pattern-guessing resolves roughly 60% of districts for nothing, so it always
 * runs before a paid search.
 */
function candidateDomains({ districtName, towns, state }) {
  const st = state.toLowerCase();
  const out = [];
  const push = (d) => { if (d && !out.includes(d)) out.push(d); };

  const bases = new Set();
  const clean = (s) => String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(public|schools?|school|district|districts|regional|region|unified|consolidated|community|county|city|town|of|the|department|dept|education|educational|independent|isd|usd|sd|rsd|rsu|msad|sau|csd|ufsd|academy|charter|inc)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const dBase = clean(districtName);
  if (dBase) bases.add(dBase);
  for (const t of towns || []) {
    const tb = clean(t);
    if (tb) bases.add(tb);
  }

  for (const base of bases) {
    const j = base.replace(/ /g, '');          // "east greenwich" -> "eastgreenwich"
    const h = base.replace(/ /g, '-');         // -> "east-greenwich"
    if (!j) continue;
    // .k12.<st>.us first: it is self-verifying on the state.
    push(`${j}.k12.${st}.us`);
    push(`${j}ps.org`);
    push(`${j}publicschools.org`);
    push(`${j}schools.org`);
    push(`${j}schooldistrict.org`);
    push(`${j}.org`);
    push(`${h}schools.org`);
    push(`${h}ps.org`);
    push(`${j}schools.net`);
    push(`${j}.net`);
    push(`${j}schools.com`);
    // Initialism: "east greenwich" -> "egsd.org". Collision-prone across
    // states, which is exactly what verifyPage is for.
    const init = base.split(' ').map((w) => w[0]).join('');
    if (init.length >= 2) {
      push(`${init}sd.org`);
      push(`${init}ps.org`);
      push(`${init}schools.org`);
    }
  }
  return out;
}

/**
 * Does the page or domain actually name THIS district?
 *
 * The in-state signals prove the page belongs to a school organisation in the
 * right town in the right state. They do not prove it is the right
 * organisation, and for charters that is a live false positive: Blackstone
 * Academy is a charter in Pawtucket, so Pawtucket School Department's site
 * matches its ZIP, its area code and its town perfectly, and the resolver
 * confidently assigned psdri.net to it.
 *
 * So: strip the generic school words and the town names out of the district
 * name. Whatever is left is the distinguishing part. For an ordinary town
 * district nothing is left and this check is a no-op, which is correct. For
 * "Blackstone Academy" or "Excel Academy", "blackstone" and "excel" are left,
 * and if neither the domain nor the page ever says them, this is somebody
 * else's website.
 */
function nameAffinity({ districtName, towns, domain, text }) {
  const generic = new Set([
    'public', 'publics', 'school', 'schools', 'district', 'districts', 'regional',
    'region', 'unified', 'consolidated', 'community', 'county', 'city', 'town',
    'of', 'the', 'department', 'dept', 'education', 'educational', 'independent',
    'isd', 'usd', 'sd', 'rsd', 'rsu', 'msad', 'sau', 'csd', 'ufsd', 'inc',
    'charter', 'academy', 'academies', 'mayoral', 'local', 'area', 'joint',
    'union', 'free', 'central', 'and', 'for', 'at', 'in', 'st', 'saint',
  ]);
  const townWords = new Set();
  for (const t of towns || []) {
    for (const w of String(t).toLowerCase().split(/[^a-z0-9]+/)) if (w) townWords.add(w);
  }
  const distinctive = String(districtName || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !generic.has(w) && !townWords.has(w));

  if (!distinctive.length) return { needed: false, matched: true, words: [] };

  const hay = (String(domain || '') + ' ' + String(text || '')).toLowerCase();
  // Whole words, not prefixes. `\bmet` matched "Metropolitan" and "method",
  // which is how MET Career and Tech got confidently assigned Providence
  // Career & Technical Academy's site.
  const esc = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const says = (w) => new RegExp(`\\b${esc(w)}\\b`).test(hay);
  const matched = distinctive.filter(says);

  // A very short head word is an acronym ("MET", "RISE") and a standalone
  // match in prose proves nothing — "met" is an ordinary English word. Demand
  // it in the domain itself, which is cheap to satisfy when the site is real:
  // themetschool.org says "met", pcta.providenceschools.org does not.
  const head = distinctive[0];
  const headSaid = head.length <= 3
    ? new RegExp(`\\b${esc(head)}`).test(String(domain || '').toLowerCase())
    : says(head);

  // The head word is the identity. Trinity Academy for the Performing Arts
  // scored a hit on "arts" against the Providence district's site, which runs a
  // performing arts programme — a confident, wrong answer. Matching any one
  // word is too weak; the first distinctive word has to be there.
  return { needed: true, matched: headSaid, head, words: distinctive, hits: matched };
}

const GENERIC_WORDS = new Set([
  'public', 'publics', 'school', 'schools', 'district', 'districts', 'regional',
  'region', 'unified', 'consolidated', 'community', 'county', 'city', 'town',
  'of', 'the', 'department', 'dept', 'education', 'educational', 'independent',
  'isd', 'usd', 'sd', 'rsd', 'rsu', 'msad', 'sau', 'csd', 'ufsd', 'inc',
  'charter', 'academy', 'academies', 'mayoral', 'local', 'area', 'joint',
  'union', 'free', 'central', 'and', 'for', 'at', 'in', 'st', 'saint', 'home',
]);

/**
 * The words that identify a district: its name, minus the generic scaffolding.
 *
 * A number counts, and counts on its own. "Regional School District 08" is
 * identified by the 8 and nothing else — every word around it is generic, and
 * its town list is its *member* towns, which belong to those towns' own
 * districts. Falling back to those towns made Region 8 look like Hebron's
 * equal, which is how hebron.k12.ct.us was accepted for it. Leading zeros are
 * stripped so "08" matches "#8" and "No. 8".
 */
function identityTokens(name, towns) {
  const raw = String(name || '').toLowerCase().split(/[^a-z0-9]+/);
  const toks = [];
  for (const w of raw) {
    if (!w) continue;
    if (/^\d+$/.test(w)) toks.push(String(Number(w)));          // "08" -> "8"
    else if (w.length > 2 && !GENERIC_WORDS.has(w)) toks.push(w);
  }
  if (toks.length) return [...new Set(toks)];
  // A district named only for its town ("Hebron School District") keeps the town.
  const t = [];
  for (const town of towns || []) {
    for (const w of String(town).toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length > 2 && !GENERIC_WORDS.has(w)) t.push(w);
    }
  }
  return [...new Set(t)];
}

/**
 * Does this page's title name a DIFFERENT district in the same state?
 *
 * The sharpest tell for a wrong answer, and the one that caught five of
 * Connecticut's false positives at once. All five pages were real district
 * sites in the right town with every address signal firing — they were just
 * somebody else's district:
 *
 *   Goodwin University Educational Services -> "East Hartford Public Schools"
 *   Park City Prep Charter                  -> "Bridgeport Public Schools"
 *   Learn (a regional service centre)       -> "Groton Public Schools"
 *   Regional School District 08             -> "Hebron Public Schools"
 *
 * Every one of those titles names a district that has its own leaid in the CCD
 * list we already hold. So: score how much of each district's identity the
 * title accounts for, and if another district in the state scores strictly
 * higher than the one we are asking about, this is that district's website.
 *
 * It stays quiet where it should. "The Woodstock Academy" ties with Woodstock
 * School District and is kept; "Edwin O. Smith High School" names no district
 * at all, so Regional School District 19 is kept.
 */
function titleClaimsAnother({ title, ctx }) {
  const hay = String(title || '').toLowerCase();
  if (!hay || !ctx.otherDistricts || !ctx.otherDistricts.length) return null;

  const score = (name, towns) => {
    const toks = identityTokens(name, towns);
    if (!toks.length) return 0;
    const hit = toks.filter((w) => {
      // A numeric identity may be written "8", "#8", "No. 8" or "08".
      if (/^\d+$/.test(w)) return new RegExp(`(^|[^0-9])0*${w}([^0-9]|$)`).test(hay);
      return new RegExp(`\\b${w}\\b`).test(hay);
    }).length;
    return hit / toks.length;
  };

  const selfToks = identityTokens(ctx.districtName, ctx.towns);
  const self = score(ctx.districtName, ctx.towns);
  const present = (w) => (/^\d+$/.test(w)
    ? new RegExp(`(^|[^0-9])0*${w}([^0-9]|$)`).test(hay)
    : new RegExp(`\\b${w}\\b`).test(hay));

  let best = null;
  for (const d of ctx.otherDistricts) {
    const sc = score(d.name, d.towns);
    const toks = identityTokens(d.name, d.towns);

    // A strictly more specific name that is fully present wins even on a tie.
    // "Hartford School District" scores 1.0 against the title "East Hartford
    // Public Schools", because "hartford" really is in there — so a plain
    // comparison keeps it, and easthartford.org gets accepted for Hartford.
    // This is the exact shape of collision that has cost this project the most,
    // so: if another district's identity contains all of ours plus more, and
    // every word of it is on the page, the page is theirs.
    const superset = toks.length > selfToks.length
      && selfToks.every((w) => toks.includes(w))
      && toks.every(present);

    if ((sc > self || superset) && sc >= 0.5 && (!best || sc > best.score || superset)) {
      best = { ...d, score: sc, superset };
    }
  }
  return best;
}

/**
 * Pages worth reading when the homepage carries no address.
 *
 * An earlier round burned 19 paid searches and recovered nothing because a
 * 250KB read cap truncated CMS pages before the footer; full reads of the
 * homepage and /parents then recovered 11 districts for free. This is that
 * lesson generalised: all free, all on the host we are already verifying.
 */
const SIGNAL_PATHS = [
  '/contact', '/contact-us', '/about', '/about-us', '/district',
  '/parents', '/departments', '/our-district', '/contactus',
];

module.exports = {
  verifyPage, candidateDomains, nameAffinity, isChallenge, aggregatorScore,
  titleClaimsAnother, identityTokens,
  AGGREGATOR_TOWNS, SIGNAL_PATHS, isBlocked, wrongStateDomain, hostOf,
  titleOf, textOf, SCHOOL_WORD, STATE_NAMES, BLOCKED_HOSTS,
};
