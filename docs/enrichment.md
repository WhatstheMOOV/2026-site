# District enrichment

`scripts/resolve-districts.js <ST>` takes the Tier 0 districts for a state and
tries to find each one's website, then its colours and logo.

## Cost order

Cheapest first, always, because an earlier round burned 19 paid searches and
recovered nothing while full free page reads then recovered 11 districts for
free:

| step | cost | what |
|---|---|---|
| 1 | free | pattern-guess up to 14 domains and fetch them |
| 2 | free | if the homepage has no address, read `/contact`, `/about`, `/parents`, … |
| 3 | 1 credit | Context.dev `/v1/web/search`, two query shapes |
| 4 | 10 credits | Context.dev `/v1/brand/retrieve`, **confirmed domains only** |

Step 4 never runs on an unconfirmed domain, so no credits are spent on brand
data for a site that turns out to be the wrong state's district. Every fetch,
search and brand lookup is cached on disk, so a re-run is free — which matters,
because tuning the verification rules took five passes over Rhode Island and
only the first one cost anything.

## Verification

A domain is accepted only with **a real school word in the `<title>`** and **at
least one positive, specific in-state signal**. The signals are the district's
own address and phone from the CCD, which is far stronger than any state table:

- `k12-state-domain` — the domain is `*.k12.<st>.us`
- `own-zip` — the page quotes a ZIP belonging to one of this district's schools
- `own-area-code` — likewise for the phone area code
- `town+postal` — a town name **and** an in-state postal marker, never either alone

The word "Connecticut" on a page is not a signal; the Connecticut River runs
through Vermont. A `.k12.<other state>.us` domain is a hard, immediate no.

### Is it a portal rather than a district?

Count how many of the **state's other towns** the page names, using the town
list the CCD already gives us. Measured over 195 cached Connecticut pages, real
district sites name a median of 1 other town and at most 5 — and the three at 5
are legitimately multi-town (East Windsor, CREC, the CT Technical system). The
aggregators scored 11, 16 and 31. The threshold is 8.

This is a rejection, not a demotion: `connecticutschools.us` is not a weak
answer for New Haven, it is a statewide calendar portal that carries every
district's address, so every in-state signal fires on it. It had been handed to
six CT districts before this rule existed.

### Does the title name a different district?

The sharpest rule here, and the one that caught five Connecticut false positives
at once. Each of these was a real district site, in the right town, with every
address signal firing — just somebody else's district:

| district | wrongly got | whose site it is |
|---|---|---|
| Goodwin University Educational Services | `easthartford.org` | East Hartford |
| Park City Prep Charter | `bridgeportedu.net` | Bridgeport |
| Learn (a regional service centre) | `grotonschools.org` | Groton |
| Regional School District 08 | `hebron.k12.ct.us` | Hebron |
| CT Technical Education and Career System | `connecticuttradeschools.com` | nobody — an aggregator |

So: strip each district name to its identifying words, score how much of each
one the page title accounts for, and if another district in the state scores
higher than the one being asked about, the page is theirs. Three details earn
their keep:

- **The LEA directory, not Tier 0.** Tier 0 is middle and high schools, so its
  district list misses elementary-only districts. Hebron School District is one,
  which is precisely why `hebron.k12.ct.us` was accepted for Region 8. CT has
  210 LEAs against Tier 0's 145. `school-districts/ccd/directory` is one free
  request per state.
- **A number is an identity, on its own.** "Regional School District 08" is
  identified by the 8; every other word is generic. Discarding it as too short
  made the district fall back to its *member* towns — which belong to those
  towns' own districts — so Region 8 and Hebron scored identically. Leading
  zeros are stripped so "08" matches "#8" and "No. 8".
- **A more specific name wins on a tie.** "Hartford School District" scores a
  full match against the title "East Hartford Public Schools", because
  "hartford" really is in there, so a plain comparison keeps it and
  `easthartford.org` gets accepted for Hartford. If another district's identity
  contains all of ours plus more, and every word of it is on the page, the page
  is theirs. This is the shape of collision that has cost this project the most.

### One domain, many districts

A domain matched to more than one district in the same state is demoted to
review. It catches what the town count misses: `windsorct.org` is the Town of
Windsor's site and names only a couple of towns, but it was handed to both
Windsor and the Capitol Region Education Council. Demoted rather than rejected,
because a regional district does occasionally share a site with a member town's
record.

### Name affinity

The signals above prove the page belongs to a school organisation in the right
town in the right state. They do **not** prove it is the right organisation, and
for charters that is a live false positive: Blackstone Academy is a charter in
Pawtucket, so Pawtucket School Department's site matches its ZIP, its area code
and its town perfectly.

So the district name is stripped of generic words and its own town names, and
whatever is left is the identity. The **head** word of that remainder must
appear, as a whole word. For an ordinary town district nothing is left and the
check is a no-op, which is correct.

Two bugs here each produced a confident wrong answer during the RI run, and both
are worth remembering:

- matching *any* distinctive word was too weak — "Trinity Academy for the
  Performing Arts" matched on "arts" against the Providence district's site,
  which runs a performing arts programme
- prefix matching was too weak — `\bmet` matched "Metropolitan" and "method",
  so "MET Career and Tech" got Providence Career & Technical Academy's site. A
  head word of three characters or fewer is an acronym and must now appear in
  the **domain**, not merely in prose.

## Outcomes

| outcome | meaning | reaches a page? |
|---|---|---|
| `high` | title gate + 2 signals, or a `.k12.<st>.us` domain | yes, via `<ST>-promote.json`, after review |
| `low` | exactly one signal, or the name affinity failed | no — review queue |
| `blocked` | the guessed domain answered with a bot challenge | no — review queue |
| `unresolved` | nothing passed | no |

`blocked` exists because Finalsite and Cloudflare front many district sites with
a JS challenge. `warwickschools.org` really is Warwick RI, but the response
carries no address, so no signal can fire. Calling that "unresolved" both
understates the rate and throws away a domain that takes five seconds to confirm
in a browser, so it gets its own bucket and no brand credits.

## Nothing reaches a page silently

Only `high` rows land in `data/districts/<ST>-promote.json`, which is a patch to
be merged into `data/schools.json` after a human look — the resolver never
writes `schools.json` itself. Everything else lands in
`data/districts/<ST>-review.md` with the evidence that decided it.

## Rhode Island, the proving run

50 districts, 2024 CCD.

| outcome | count |
|---|---|
| high (accepted) | 30 |
| needs review | 8 |
| blocked by bot protection | 11 |
| unresolved | 1 |
| with colours + logo | 38 |

Known wrong in the accepted set after audit: **none**. Two confident false
positives were caught during the run (MET Career and Tech, Trinity Academy) and
both now land in the review queue instead; the rules that catch them are
described above. 15 districts were resolved by free pattern-guessing, 34 needed
a paid search.

**Context.dev spend for Rhode Island: 363 credits** — 1 probe, 350
on the first full run, 12 on one re-run that accepted a domain not previously
looked up. The four subsequent rule-tuning re-runs cost nothing because
everything was cached. At this rate a 50-state pass is roughly 18,000 credits,
which is inside the 29,200 balance but worth doing state by state against real
campaign targets rather than all at once.


## Connecticut, the second state

145 districts with a middle or high school (210 LEAs in all), 2024 CCD. Chosen
because 65 of the enriched records carry a hand-verified `domain`, which is
ground truth the resolver has never seen — so accuracy could be measured rather
than self-audited. `scripts/score-against-enriched.js CT` does that.

| outcome | count |
|---|---|
| high (accepted) | 92 |
| needs review | 10 |
| blocked by bot protection | 24 |
| unresolved | 19 |
| with colours + logo | 101 / 98 |

84 resolved by free pattern-guessing, 42 needed a paid search.

### Measured against the hand-verified domains

67 districts comparable, **82.1% agreement**. The breakdown matters more than
the number:

- **3 disagreements in the accepted set, none of them wrong.** Danbury resolved
  to its CMS host rather than `danbury.k12.ct.us`; Brookfield to
  `brookfield.k12.ct.us` rather than `brookfieldps.org`; Ridgefield to
  `ridgefieldschools.org` where the hand record says `ridgefield.org:443`. Same
  organisation each time.
- **4 genuine resolver errors, and every one landed in review or blocked** — CT
  Technical, Hartford, CREC, Norwich Free Academy. None of them reaches a page.
- **2 look like errors in the hand-made data**, flagged for Kevin: New Fairfield
  School District is recorded as `fairfieldschools.org` (New Fairfield and
  Fairfield are different towns), and Norwich School District is recorded as
  `nfaschool.org`, which is Norwich Free Academy, a different institution.

So: **zero known-wrong records in the 92 accepted**, against ground truth and
after auditing the 12 higher-risk names by hand. Region 8 now resolves to
`reg8.ss19.sharpschool.com`, matching the hand-verified domain exactly.

The six rules were built in this order, each one from a false positive the
previous set let through. That is the pattern to expect for state seven as well:
**budget a tuning pass per new state, and make it free by caching every fetch.**

## Spend to date

| run | credits |
|---|---|
| Rhode Island, first pass | 350 |
| Rhode Island, one re-run | 12 |
| endpoint probe | 1 |
| Connecticut, first pass | 1,168 |
| Connecticut, three re-runs after rule changes | 13 |
| **total** | **1,544** |

Four of the five Rhode Island re-runs and three of four Connecticut re-runs cost
nothing, because every fetch, search and brand lookup is cached. No SerpAPI
calls at all. Roughly 8 credits per district, so a 50-state pass is on the order
of 18,000 credits.
