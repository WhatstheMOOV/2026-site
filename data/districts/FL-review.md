# FL district enrichment — review queue

Five campaign districts, not the whole state. Chosen as the largest high school
in each of five of Florida's biggest county districts.

| District | Domain | How it was found | Colours | Logo |
|---|---|---|---|---|
| Broward | `browardschools.com` | pattern | #f4c436 | yes |
| Miami-Dade | `dadeschools.net` | **search — see below** | #189df7 | yes |
| Orange | `ocps.net` | pattern (county initialism) | #bfb531 | yes |
| Palm Beach | `palmbeachschools.org` | pattern | #1c2d5d | yes |
| Seminole | `scps.k12.fl.us` | pattern (county initialism) | #ac0c00 | yes |

## Needs a human look

**Miami-Dade → `dadeschools.net`.** Accepted on weaker evidence than the other
four. Its root path returns a 404 with the title "Not Found", so the usual title
gate and address signals never fired. It was taken from the paid search, where
`www.dadeschools.net/redirect`, `www3.dadeschools.net` and `mca.dadeschools.net`
all return M-DCPS pages. Almost certainly right, but it did not pass the rules
on its own and should be confirmed by eye.

Worth noting what the same search turned up two results below:
`dadecountyschools.org`, titled "Dade County School District" — which is **Dade
County, Georgia**. Exactly the cross-state collision the state scoping exists to
catch, and it would have looked entirely plausible to a name-only matcher.

## Rule gaps Florida exposed

1. **The aggregator check was calibrated on town districts.** Connecticut's
   districts have a median of 1 town; Florida's are county-wide, median 3 and up
   to 26. Counting a district's *own* towns made `browardschools.com` look like
   a statewide portal and it was rejected outright. The resolver already
   excludes a district's own towns, so the live code was correct — but the
   margin is much thinner in county states, and 12 of Florida's 72 districts
   span 8 or more towns.

2. **County districts brand as `<initials>CPS`.** Orange County Public Schools
   is `ocps.net`, Seminole County is `scps.k12.fl.us`. The generic-word stripper
   removes "County Public Schools" before building an initialism, so it produced
   "o" and "s" and never tried the real domains. Both resolved for free once the
   pattern was added.

3. **Logos: prefer raster.** Broward's brand record offers both SVG and PNG, and
   taking whichever came first picked the SVG — which rendered as an empty circle
   on the card, because neither satori/resvg nor Pillow rasterises a remote SVG.
   Fixed in the resolver's brand reader.

## No building photos

SerpAPI returns **HTTP 429** — the quota is exhausted, so Samera's photo step
could not run. These five cards carry colours and a logo but no building shot.
