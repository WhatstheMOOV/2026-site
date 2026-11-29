'use strict';

/**
 * Slug helpers for the /example/[slug] landing pages.
 *
 * The public slug is a human-readable handle that ships inside cold emails, so it
 * has to survive being retyped, copy-pasted with trailing punctuation, and
 * case-mangled by mail clients. normalizeSlug() is deliberately forgiving: it is
 * the only thing standing between a prospect's click and a 404.
 *
 * At national scale the slug also has to be unique, and "Lincoln High School"
 * is not. The disambiguation ladder (assigned at build time, see
 * scripts/build-national.js, and documented in docs/slugs.md) is:
 *
 *   1. <name>                     only school with that name in the country
 *   2. <name>-<st>                only one with that name in that state
 *   3. <name>-<city>-<st>         only one with that name in that city
 *   4. <name>-<city>-<st>-<nnnn>  last four of the NCES id, final tie-break
 *
 * Because a prospect may well type the rung above or below the canonical one,
 * slugCandidates() expands an incoming slug into the handful of forms worth
 * trying. That keeps the alias file for genuine editorial aliases (rebrands,
 * nicknames, the abbreviation a district actually uses) instead of filling it
 * with 140k mechanical variants.
 */

const STATE_CODES = new Set([
  'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'dc', 'fl', 'ga', 'hi', 'id',
  'il', 'in', 'ia', 'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo',
  'mt', 'ne', 'nv', 'nh', 'nj', 'nm', 'ny', 'nc', 'nd', 'oh', 'ok', 'or', 'pa',
  'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va', 'wa', 'wv', 'wi', 'wy',
]);

/** Abbreviations people actually type, longest key first. */
const EXPANSIONS = [
  ['senior-high', 'senior-high-school'],
  ['junior-high', 'junior-high-school'],
  ['jr-high', 'junior-high-school'],
  ['sr-high', 'senior-high-school'],
  ['jhs', 'junior-high-school'],
  ['shs', 'senior-high-school'],
  ['mhs', 'middle-high-school'],
  ['hs', 'high-school'],
  ['ms', 'middle-school'],
  ['es', 'elementary-school'],
  ['hi-school', 'high-school'],
];

/**
 * Progressive abbreviation, applied only as far as a name needs.
 *
 * An NFC chip holds https://joinmoov.com/example/west-hempstead-high — 48
 * characters, of which the /example/ prefix takes 29, leaving 19 for the slug.
 * Two thirds of school names do not fit in 19 characters.
 *
 * The rules are graded rather than blanket, and stop as soon as the slug fits:
 * "Commack High School" becomes "commack-hs" and goes no further, while a long
 * name keeps shedding until it fits or the rules run out. Blanket abbreviation
 * would mangle short names for no gain.
 */
const ABBREV_LEVELS = [
  // 1. the school-type suffix, which is most of the length and carries least
  [
    [/-senior-high-school$/, '-shs'], [/-junior-high-school$/, '-jhs'],
    [/-middle-high-school$/, '-mhs'], [/-high-school$/, '-hs'],
    [/-middle-school$/, '-ms'], [/-elementary-school$/, '-es'],
    [/-intermediate-school$/, '-is'], [/-senior-high$/, '-shs'],
    [/-junior-high$/, '-jhs'], [/-middle$/, '-ms'], [/-high$/, '-hs'],
  ],
  // 2. generic words that identify nothing
  [
    [/-public-schools?\b/g, ''], [/-school-district\b/g, ''],
    [/-schools?\b/g, ''], [/-district\b/g, ''], [/-campus\b/g, ''],
    [/\bthe-/g, ''], [/-of-/g, '-'], [/-and-/g, '-'], [/-for-/g, '-'],
  ],
  // 3. long words with settled short forms
  [
    [/\bregional\b/g, 'reg'], [/\bcounty\b/g, 'co'],
    [/\btechnical\b/g, 'tech'], [/\bvocational\b/g, 'voc'],
    [/\bpreparatory\b/g, 'prep'], [/\binternational\b/g, 'intl'],
    [/\belementary\b/g, 'elem'], [/\bacademy\b/g, 'acad'],
    [/\bcommunity\b/g, 'comm'], [/\bmemorial\b/g, 'mem'],
    [/\bconsolidated\b/g, 'cons'], [/\bindependent\b/g, 'ind'],
    [/\bsaint\b/g, 'st'], [/\bmount\b/g, 'mt'], [/\bfort\b/g, 'ft'],
    [/\bsenior\b/g, 'sr'], [/\bjunior\b/g, 'jr'],
    [/\bcenter\b/g, 'ctr'], [/\bcentre\b/g, 'ctr'],
    [/\bscience[s]?\b/g, 'sci'], [/\bengineering\b/g, 'eng'],
    [/\bagricultural\b/g, 'ag'], [/\bcharter\b/g, 'ch'],
  ],
  // 4. compass points, a real readability cost, so last
  [
    [/\bnorth\b/g, 'n'], [/\bsouth\b/g, 's'],
    [/\beast\b/g, 'e'], [/\bwest\b/g, 'w'],
    [/\bnortheast\b/g, 'ne'], [/\bnorthwest\b/g, 'nw'],
    [/\bsoutheast\b/g, 'se'], [/\bsouthwest\b/g, 'sw'],
  ],
  // 5. last resort: drop initials and single letters ("john-a-ferguson")
  [[/-\b[a-z]\b(?=-)/g, '']],
];

const tidy = (x) => x.replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');

/** Shrink `slug` with as few of the rule levels as will get it under `budget`. */
function abbreviate(slug, budget) {
  let out = tidy(String(slug || ''));
  for (const level of ABBREV_LEVELS) {
    if (out.length <= budget) return out;
    for (const [re, to] of level) out = tidy(out.replace(re, to));
  }
  return out;
}

/** "Commack High School" -> "commack-high-school" */
function slugify(input) {
  return String(input || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')   // strip diacritics
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

/** Forgiving read of whatever arrived in the URL. */
function normalizeSlug(input) {
  if (!input) return '';
  let s = String(input).trim();
  try { s = decodeURIComponent(s); } catch (_) { /* leave as-is */ }
  return slugify(s);
}

/** Replace a trailing abbreviation: "commack-hs" -> "commack-high-school". */
function expandTail(slug) {
  for (const [short, long] of EXPANSIONS) {
    if (slug.endsWith('-' + short)) {
      return slug.slice(0, -(short.length + 1)) + '-' + long;
    }
  }
  return null;
}

/** Strip a trailing postal code: "commack-high-school-ny" -> [base, "ny"]. */
function splitState(slug) {
  const m = /^(.*)-([a-z]{2})$/.exec(slug);
  if (m && STATE_CODES.has(m[2])) return [m[1], m[2]];
  return null;
}

/**
 * Ordered slugs to try for an incoming request, most literal first.
 *
 * Deliberately bounded and deliberately one-directional: it only ever makes a
 * slug *more* specific or *more* spelled-out. It never guesses a state or a
 * town the visitor did not type, because resolving "lincoln-high-school" to
 * whichever Lincoln the index happened to list first is exactly the silent
 * wrong-state answer this pipeline is supposed to avoid.
 */
function slugCandidates(input) {
  const slug = normalizeSlug(input);
  if (!slug) return [];

  const out = [];
  const push = (s) => {
    if (s && s.length > 1 && !out.includes(s)) out.push(s);
  };

  push(slug);

  // "commack-hs" -> "commack-high-school"
  const expanded = expandTail(slug);
  push(expanded);

  for (const base of [slug, expanded].filter(Boolean)) {
    // "commack-high-school-ny" -> "commack-high-school" (rung 2 typed for a
    // school whose canonical slug is the bare rung-1 form)
    const split = splitState(base);
    if (split) push(split[0]);
  }

  // No school word at all: "commack" -> "commack-high-school". High before
  // middle, because the high school is the usual campaign target. Only for a
  // slug that carried no abbreviation, so "commack-hs" does not also ask for
  // "commack-hs-high-school".
  if (!expanded) {
    for (const base of [slug, splitState(slug) ? splitState(slug)[0] : null].filter(Boolean)) {
      if (!/-(school|academy|high|middle|collegiate|preparatory|prep)\b/.test('-' + base)) {
        push(base + '-high-school');
        push(base + '-middle-school');
      }
    }
  }

  return out.slice(0, 10);
}

module.exports = {
  slugify, normalizeSlug, slugCandidates, splitState, abbreviate,
  ABBREV_LEVELS, STATE_CODES,
};
