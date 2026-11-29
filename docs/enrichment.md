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

**Total Context.dev spend for the whole exercise: 363 credits** — 1 probe, 350
on the first full run, 12 on one re-run that accepted a domain not previously
looked up. The four subsequent rule-tuning re-runs cost nothing because
everything was cached. At this rate a 50-state pass is roughly 18,000 credits,
which is inside the 29,200 balance but worth doing state by state against real
campaign targets rather than all at once.
