'use strict';

/**
 * Score the resolver against domains Kevin verified by hand.
 *
 * data/schools.json carries a `domain` for each enriched school plus the
 * `district` it belongs to. For a state where those records exist, that is
 * ground truth the resolver has never seen, so it measures accuracy properly
 * instead of me auditing my own output and calling it correct.
 *
 * Reported as:
 *   agree      resolver's domain == the hand-verified one
 *   different  both have a domain and they disagree  <- the ones that matter
 *   missed     hand-verified domain exists, resolver found nothing
 *   new        resolver found one for a district with no hand-verified domain
 *
 * A "different" is not automatically a resolver error: the hand-made records
 * sometimes point at a school's own host where the resolver found the district
 * site, and vice versa. Each one is printed so it can be judged.
 *
 *   node scripts/score-against-enriched.js CT
 */

const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const ST = (process.argv[2] || '').toUpperCase();
if (!ST) { console.error('usage: node scripts/score-against-enriched.js <ST>'); process.exit(1); }

const enriched = require('../data/schools.json');
const { identityTokens } = require('../lib/district-verify');

/**
 * Match a hand-made record's district to a CCD district.
 *
 * They are rarely spelled the same: schools.json says "Danbury Public Schools"
 * where the CCD says "Danbury School District". Matching exactly compared only
 * 13 of 65 records and made the score meaningless, so match on the identifying
 * words instead.
 */
const idKey = (name, towns) => identityTokens(name, towns).sort().join('+');
const resolved = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'districts', `${ST}.json`), 'utf8'));

const norm = (d) => String(d || '').toLowerCase().replace(/^www\./, '').replace(/\/$/, '');
/** Same registrable-ish site? "pcta.providenceschools.org" vs "providenceschools.org". */
const sameSite = (a, b) => {
  a = norm(a); b = norm(b);
  if (!a || !b) return false;
  if (a === b || a.endsWith('.' + b) || b.endsWith('.' + a)) return true;
  // Same organisation on a CMS host: npsct.ss18.sharpschool.com vs npsct.org.
  const label = (h) => h.split('.')[0];
  const CMS = /(sharpschool|schoolwires|edlio|finalsite|apptegy|schoolinsites|catapultcms|smartsiteshost|ss\d+)\./;
  if ((CMS.test(a) || CMS.test(b)) && label(a) === label(b)) return true;
  return false;
};

// district name -> set of hand-verified domains, for this state only
const truth = new Map();
for (const rec of Object.values(enriched)) {
  if ((rec.state || '').toUpperCase() !== ST) continue;
  if (!rec.district || !rec.domain) continue;
  const k = idKey(rec.district, rec.city ? [rec.city] : []);
  if (!k) continue;
  if (!truth.has(k)) truth.set(k, new Set());
  truth.get(k).add(norm(rec.domain));
}

const buckets = { agree: [], different: [], missed: [], new: [], untested: 0 };

for (const r of resolved.districts) {
  const k = idKey(r.district, r.towns);
  const want = truth.get(k);
  if (!want || !want.size) {
    if (r.domain) buckets.new.push(r);
    else buckets.untested++;
    continue;
  }
  const hand = [...want];
  if (!r.domain) { buckets.missed.push({ ...r, hand }); continue; }
  if (hand.some((h) => sameSite(r.domain, h))) buckets.agree.push({ ...r, hand });
  else buckets.different.push({ ...r, hand });
}

const tested = buckets.agree.length + buckets.different.length + buckets.missed.length;
console.log(`${ST}: ${resolved.districts.length} districts resolved, ${truth.size} with a hand-verified domain, ${tested} comparable\n`);
console.log(`  agree      ${buckets.agree.length}`);
console.log(`  different  ${buckets.different.length}`);
console.log(`  missed     ${buckets.missed.length}`);
console.log(`  (no ground truth, resolver found a domain: ${buckets.new.length})`);

if (tested) {
  const pct = (100 * buckets.agree.length / tested).toFixed(1);
  console.log(`\n  agreement on comparable districts: ${pct}%`);
}

if (buckets.different.length) {
  console.log('\nDIFFERENT — judge each of these:');
  for (const r of buckets.different) {
    console.log(`  ${r.district}`);
    console.log(`     resolver: ${r.domain}  [${r.confidence}, ${(r.signals || []).join(', ')}]`);
    console.log(`     by hand:  ${r.hand.join(', ')}`);
  }
}
if (buckets.missed.length) {
  console.log('\nMISSED — hand-verified domain exists, resolver found none:');
  for (const r of buckets.missed) {
    console.log(`  ${r.district}: ${r.hand.join(', ')}  (resolver: ${r.confidence})`);
  }
}
