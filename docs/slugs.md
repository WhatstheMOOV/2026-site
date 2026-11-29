# Slugs at national scale

A slug ships inside a cold email. It has to be guessable enough to read, stable
enough that a link sent six months ago still works, and unique across 39,715
schools, roughly 600 of which are called some variant of "Lincoln High School".

## The ladder

Assigned once at build time by `scripts/build-national.js`. A school takes the
highest rung it can hold on its own:

| rung | form | when | count |
|---|---|---|---|
| 1 | `commack-high-school` | the only school with that name in the country | 33,431 |
| 2 | `lincoln-high-school-ne` | the only one with that name in that state | 4,683 |
| 3 | `lincoln-high-school-tacoma-wa` | the only one with that name in that city | 1,549 |
| 4 | `...-wa-1234` | last four of the NCES id | 52 |

Rung 3 keeps the state code as well as the town. It is longer, but it means
every rung below 1 carries a postal signal, and a slug that names a state is a
slug Kevin can eyeball in a send list and catch before it goes out. Given how
many hours cross-state collisions have cost this project, that is worth four
characters.

## Determinism

Assignment is sorted by name, then state, then NCES id before any slug is handed
out. Two builds of the same CCD year produce byte-identical slugs. Without that
ordering a rebuild could swap which Lincoln holds the bare slug, which would
break emailed links silently — the worst failure this system can have, because
the link still resolves, just to the wrong school.

## The enriched 174 always win

The hand-made records in `data/schools.json` are reserved before Tier 0 gets to
pick, so `commack` and `danbury-high-school` keep pointing where the sent mail
expects. `scripts/check-bundle.js` asserts this on every run: all 174 enriched
slugs must still resolve to the enriched record.

Note that 74 of the enriched records are district-style handles (`amityville`,
`bay-shore`) rather than school names, so they do not collide with Tier 0 at all.
Those schools therefore appear twice in the system: once as the enriched handle,
once as a Tier 0 record under their full CCD name. That is deliberate — both
links work — but it means "number of distinct schools" is 39,715 + 74, not a
clean union.

## Near-misses

Handled by expansion at lookup time (`slugCandidates()` in `lib/slug.js`) rather
than by a generated alias table. Generating the mechanical variants would mean
committing roughly 140,000 alias rows to catch spellings that a dozen lines of
code derive on the spot.

An incoming slug is expanded, most literal first:

- itself
- a trailing abbreviation spelled out: `commack-hs` -> `commack-high-school`,
  `-ms` -> `-middle-school`, `-jhs`, `-shs`, `-es`
- a trailing postal code stripped: `commack-high-school-ny` -> `commack-high-school`,
  so someone who assumes rung 2 still lands on a rung-1 school
- no school word at all: `commack` -> `commack-high-school`, then
  `-middle-school`. High first; the high school is the usual campaign target.

Expansion is strictly one-directional: it only ever makes a slug **more**
specific or more spelled-out. It never invents a state or a town the visitor did
not type. So `lincoln-high-school` deliberately 404s rather than resolving to
whichever Lincoln the index happened to list first. A 404 is recoverable; a
confident page for the wrong state's school in front of a prospect is not.

`data/aliases.json` stays for genuine editorial aliases — a rebrand, a nickname,
the abbreviation a district actually uses in its own mail — and is consulted
before either tier, so it can override anything.
