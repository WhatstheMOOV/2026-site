# Rolling out a state: branded pages and booth cards

How a state goes from Tier 0 (a plain page per school) to a printed-quality demo ID
card on the quahog booth roster for as many schools as possible. Written after
Connecticut and New Jersey; every rule below exists because something went wrong
without it. Agent briefs live with each run's scratch files; the reusable parts are
quoted here.

Commands assume `SP` is a scratch folder and `PY=~/Desktop/moov-print/.venv/bin/python`.

## 0. Size it
`data/national/<ST>.json` has every middle/high school with its LEA (district) id,
town, ZIP and phone. Split the districts into ~5 batches of 60-90.

## 1. Brand the districts (research agents, no paid APIs)
Context.dev is capped, and agents with plain web search were better anyway. Each
agent gets a batch and the branding brief; it returns, per district: official domain
with evidence (own ZIP/phone, or town + state on the page), colours, a logo, and the
SIS when the parent-portal link proves it.

Brief essentials:
- Official district site only. Reject aggregators, board-document portals (HighBond,
  BoardDocs), township sites, look-alike domains in other states (it happens a lot:
  Minneapolis for Morris Plains, Pickerington OH for Pompton Lakes), parked or hijacked
  domains.
- Logo for a ~0.4 in circle: square-ish seal/crest/mascot/monogram, raster, >= 150px.
  If the district has none: an SVG (we rasterise), a lockup with a mark (we crop it),
  or each high school's own mascot (`schoolLogos`). Never vendor favicons, stock icons,
  clipart, photos, flyers, another district's mark. A school's own mascot that copies
  a pro team's logo is fine (Kevin, 2026-11-29).
- SIS only from a vendor hostname or a parent-portal host serving the vendor path.

Merge: `node scripts/merge-agent-districts.js <ST> $SP/out-*.json` ->
`data/districts/<ST>-promote.json` and `<ST>-agent-sis.json`.
Then `node scripts/build-sis-by-leaid.js` (tracker first; agents' proven SIS fills gaps).
Where an agent shows the tracker is wrong with portal proof, correct the tracker
(`tools/sis-tracker.html` seed and `data/sis-by-district.json`).

## 2. Logo gate
`$PY scripts/card/logo_qa.py <ST> --upload` -> `data/logos/<ST>.json`.
Blocks: missing, SVG-only, small (long side < 100px), wide (> 2.4:1), unreadable,
and anything in `data/logos/blocked.json`. Turns app-icon tiles into discs.
`data/logos/accept.json` holds by-eye exceptions.
Then `node scripts/promote-districts.js <ST>` (twice around the gate, so discs land).

**Logo gap pass:** every district the gate still blocks goes to a second, focused
logo agent pass (SVG, crop, per-school mascots). Don't stop at the first pass.

**A middle school must not print its high school's mascot.** Agents often return the
high school's MaxPreps mascot as the district logo, or copy it onto the middle school.
Before the gate, move such a district logo onto the high school(s) only and drop any
middle-school copy, so the middle school gets its own mark from the gap pass or an
initials badge. A combined middle/high school (same building: same CCD phone as the high
school, or "Middle High" / "Jr.-Sr." in the name) keeps the shared mascot. Watch
`<ST>-logo-overrides.json`: `apply_logo_picks.py` merges into it, so a stale copy from an
earlier pass survives a re-merge (NH, 2026-12-03).

Initials badges (`initials_logo.py`) go LAST: any later `apply_logo_picks.py` run
rewrites `<ST>-logo-overrides.json` and drops them. Re-run initials after it, then the
gate with `--upload` (without it the tile discs are never published and cards fail).

## 3. Photos
1. `PHOTO_CACHE=$SP/cache node scripts/fetch-photos.js <ST> --live --source serpapi --min-width 800`
   (split `--slugs` across workers for speed; afterwards run one pass over all slugs to
   rebuild the photo records, since parallel workers overwrite each other's file).
   The picker skips real-estate sites and prefers the district's own site when the
   image title names the school.
2. Review agents look at every photo (`<ST>-photo-review-*.md`: an OK list and a
   flagged table). Expect 30-50% flagged on the first pass.
3. **Don't re-pick automatically more than once.** For everything still flagged, give
   agents a contact sheet of the school's cached candidates and let them choose by eye
   (`scripts/apply-chosen-photos.js`). This works far better than the picker.
4. **Second search** for schools with nothing usable: `--variant 2` (quoted name +
   town + state + "school", cached in `serp2/`), then choose by eye again.
5. **Last resort: an aerial of the town** (Kevin, 2026-11-29). Only after steps 3-4,
   for schools still without a photo: one aerial or skyline photo of the school's town,
   chosen by eye, recorded as `kind: town-aerial`.
6. Never work around a paywall (HTTP 402) to download an image; pick another.
   Wikimedia answers bursts of full-size downloads with HTTP 429: use the Commons
   thumbnail of the same file (`/commons/thumb/<a>/<ab>/<File>/1280px-<File>`) instead
   (VT, 2026-12-04).
7. `node scripts/upload-photos.js <ST>` publishes approved photos only.

## 4. Cards
`node scripts/make-conference-cards.js --state <ST> --out $SP/cards` makes only cards
with colours, a passing logo and an approved photo, and not in `data/cards/holds.json`;
it lists every blocked school with why. The renderer fails a card whose logo won't load
rather than printing an empty badge.

**Check every card by eye** before quahog (agents with contact sheets): wrong logo,
empty badge, wrong photo, unreadable text. Fix the data (blocked logos, photo review
flags, holds), not just the card. A card held for a clipped, washed-out or stock-looking
badge, or a middle school showing its high school's mark, usually just needs an initials
badge: `initials_logo.py <ST> --slugs a,b` (then promote, gate, promote, re-render those
with `make-conference-cards.js --slugs`).

**Re-picked photos render stale.** A school's published photo keeps the same URL
(`school-bg/<slug>.jpg`) when it is replaced, and `render_card.py` caches downloads by
URL in `$TMPDIR/id_card_generator_cache/` (sha1 of the URL). After re-picking a photo,
delete that school's cache entry before re-rendering, and look at the new card.

**A card can render without its photo** when the download fails mid-run (DE, Mount
Pleasant: plain gradient, no error). Before quahog, check every published photo URL has
an entry in the render cache, and re-render any that don't. On a slow connection, shrink
cached photos to <= 1600px before `upload-photos.js` (cards never need more), and re-run
`make-conference-cards.js` until `failed` is empty.

**Districts behind Cloudflare** (most of Delaware's big districts): verify the domain
from search snippets, the state DOE directory and Wikipedia; take each high school's
own mascot from MaxPreps/NFHS/Wikipedia; expect their middle schools to need initials.
Never get around the challenge.

A logo on an opaque white square (a JPG seal, a header lockup) shows its corners
outside the badge circle: make the background transparent and cut out the mark
(Hartford's tree, Stafford's seal in VT).

**A district-wide mascot is still the high school's** (ME, 2026-12-11): Marshwood, Noble,
Massabesic, Dirigo and others put the high school mascot in the district header. Agents
keep it as the district logo because "the district uses it", which prints it on the
middle school too. Before the gate, list every district with a middle school whose logo
note says mascot/athletics and move that logo onto the high school(s) only. Expect most
of those middle schools to end on initials badges.

Homes.com image CDNs answer automated downloads with 403 and Seacoastonline with 402:
choosers should skip them up front. `apply_logo_picks.py` crops only left or top; a mark on
the right of a lockup (Medway's husky) is cut by hand and uploaded.

**Names:** the CCD adds suffixes such as "(H)", "(M)", "(Elem)", "(High School)" to tell
one building's two records apart. Strip them through `data/national/name-fixes.json` and
`scripts/fix-truncated-names.js` before rendering; two cards with the same name are fine.

## 5. Quahog (moov-print)
Back up (`backup_quahog.py`), check no Storage or record collisions, upload the PNGs to
`public/conferences/`, then
`conference_roster.py --school quahog --only <slugs> --manifest $SP/cards/manifest.json`.
Each record gets slug, tapUrl, district, districtId, state, nces and sis. Diff before and
after: only the requested records added, nothing else changed. Removing records needs
Kevin's yes.

## 6. Site
Merge into the integration branch, refresh `scripts/quahog-status.py` and
`scripts/build-coverage.js`, push staging, verify pages (photo, logo, SIS), then ask
Kevin before pushing `main` (production).
