# RI district enrichment — review queue

Run 2026-11-29. 50 districts: **30 high**, **8 needs review**, **11 blocked**, **1 unresolved**. Spend: 0 searches + 0 brand lookups = **0 Context.dev credits**.

Only the high-confidence rows are in `RI-promote.json`. Nothing here has reached a page.

## Needs review — resolved, but not trusted

These matched the right state and town but something is off. The commonest
cause is a charter or regional district whose town also has a big district:
every address signal matches, yet the site is the other district's.

| District | Guessed domain | Title | Why it is flagged |
|---|---|---|---|
| MET Career and Tech (Providence) | `pcta.providenceschools.org` | Home - Providence Career Technical Academy | in-state but never names "met" — probably the town district, not this one |
| Beacon Charter School (Woonsocket) | `woonsocketschools.com` | Woonsocket Education Department | in-state but never names "beacon" — probably the town district, not this one |
| Highlander (Warren) | `bwrsd.org` | Home - Bristol-Warren Regional School District | in-state but never names "highlander" — probably the town district, not this one |
| Providence Preparatory Charter (Providence) | `providenceschools.org` | Home - Providence Schools | in-state but never names "preparatory" — probably the town district, not this one |
| Trinity Academy for the Performing Arts (Providence) | `providenceschools.org` | Home - Providence Schools | in-state but never names "trinity" — probably the town district, not this one |
| Charette Charter (Providence) | `providenceschools.org` | Home - Providence Schools | in-state but never names "charette" — probably the town district, not this one |
| Urban Collaborative (Providence) | `providenceschools.org` | Home - Providence Schools | in-state but never names "urban" — probably the town district, not this one |
| YouthBuild Preparatory Academy (Providence) | `providenceschools.org` | Home - Providence Schools | in-state but never names "youthbuild" — probably the town district, not this one |

## Blocked — domain almost certainly right, but unreadable

These answered on a guessed domain but served a bot challenge instead of a
page, so no address could be read and nothing was confirmed. The domain is
very likely correct; it takes about five seconds each to check in a browser.
No brand credits were spent on any of them.

| District | Domain | Challenge |
|---|---|---|
| Warwick (Warwick) | `warwickschools.org` | Client Challenge |
| North Kingstown (North Kingstown) | `nksd.net` | Client Challenge |
| Barrington (Barrington) | `barringtonschools.org` | Client Challenge |
| Portsmouth (Portsmouth) | `portsmouthschoolsri.org` | Client Challenge |
| Central Falls (Central Falls) | `cfschools.net` | Client Challenge |
| Smithfield (Smithfield) | `smithfield-ps.org` | Client Challenge |
| Newport (Newport) | `newportschools.org` | Client Challenge |
| Middletown (Middletown) | `mpsri.net` | Client Challenge |
| Tiverton (Tiverton) | `tivertonschools.org` | Client Challenge |
| Exeter-West Greenwich (West Greenwich) | `ewgrsd.org` | Client Challenge |
| Scituate (North Scituate) | `scituateschoolsri.net` | Client Challenge |

## Unresolved — no domain found

Free guessing and two paid searches each found nothing that passed. These need
a human with a browser, or they are districts with no website at all.

- **West Warwick** (West Warwick) — 2 school(s), 2057 students

## Accepted

| District | Domain | Colours | Logo | Evidence |
|---|---|---|---|---|
| Providence | `providenceschools.org` | #cf1e46 / #dc8ca4 | yes | own-zip:02903, own-area-code:401, town+postal:Providence |
| Cranston | `cpsed.net` | #fabd14 / #3c4ca4 | yes | own-zip:02910, own-area-code:401, town+postal:Cranston |
| Pawtucket | `psdri.net` | #f35424 / #0470a9 | yes | own-zip:02860, own-area-code:401, town+postal:Pawtucket |
| East Providence | `epschoolsri.org` | #c01c2b / #d4949c | yes | own-zip:02914, own-area-code:401, town+postal:East Providence |
| Woonsocket | `woonsocketschools.com` | #893e40 / #59161d | yes | own-zip:02895, own-area-code:401, town+postal:Woonsocket |
| Cumberland | `cumberlandschools.org` | #00489d / #3a3cae | yes | own-zip:02864, own-area-code:401, town+postal:Cumberland |
| Coventry | `coventryschools.net` | #000000 / #6e5a49 | yes | own-zip:02816, own-area-code:401 |
| North Providence | `nprovschools.org` | #3858e9 / #1b5a9c | yes | own-zip:02904, own-area-code:401, town+postal:North Providence |
| Chariho | `chariho.k12.ri.us` | #254f1a / #eebb58 | yes | k12-state-domain, own-zip:02894, own-area-code:401, town+postal:Wood River Junction, name:chariho |
| Lincoln | `lincolnps.org` | #1c1564 / #2f1239 | yes | own-zip:02865, own-area-code:401 |
| Johnston | `johnstonschools.org` | #9fdcf8 / #bed3e0 | yes | own-zip:02919, own-area-code:401, town+postal:Johnston |
| Bristol Warren | `bwrsd.org` | #59077d / #5c5c5c | yes | own-zip:02885, own-area-code:401, town+postal:Warren |
| East Greenwich | `egsd.net` | #000000 / #8e181d | yes | own-zip:02818, own-area-code:401, town+postal:East Greenwich |
| Westerly | `wpsri.org` | #1e2768 / #7c7c7c | yes | own-zip:02891, own-area-code:401 |
| Achievement First Rhode Island | `afprovidencehigh.org` | #cc0001 / #ca3532 | yes | own-zip:02907, own-area-code:401, town+postal:Providence, name:achievement+first+rhode+island |
| Foster-Glocester | `fg.k12.ri.us` | #007a53 / #3d8659 | yes | k12-state-domain, own-zip:02857, own-area-code:401, name:foster+glocester |
| South Kingstown | `skschools.net` | #232967 / #434884 | yes | own-zip:02879, own-area-code:401, town+postal:Wakefield, name:south+kingstown |
| Blackstone Valley Prep A RI Mayoral Academy | `blackstonevalleyprep.org` | #3858e9 / #04144c | yes | own-zip:02864, town+postal:Cumberland, name:blackstone+valley+prep |
| Burrillville | `bsd-ri.net` | #232244 / #6358f2 | yes | own-zip:02830, own-area-code:401, town+postal:Harrisville, name:burrillville |
| North Smithfield | `nsps.us` | #006a41 | yes | own-zip:02896, own-area-code:401, town+postal:North Smithfield |
| Davies Career and Tech | `daviestech.org` | #c6b481 / #a8986b | yes | own-zip:02865, own-area-code:401, town+postal:Lincoln, name:davies+career |
| Narragansett | `nssk12.org` | #ffffff / #c4585a | yes | own-zip:02882, own-area-code:401, town+postal:Narragansett |
| Rhode Island Nurses Institute Middle College | `nursesmc.org` | #f2582f / #274f67 | yes | own-area-code:401, town+postal:Providence, name:rhode+island+nurses+institute+middle+college |
| Paul Cuffee Charter Sch | `paulcuffee.org` | #3286b8 / #d6e8ef | yes | own-zip:02909, own-area-code:401, town+postal:Providence, name:paul+cuffee |
| Blackstone Academy | `blackstoneacademy.org` | #00887b / #6b6b6b | yes | own-zip:02860, own-area-code:401, town+postal:Pawtucket, name:blackstone |
| Excel Academy Rhode Island | `excelacademy.org` | #ffc91b / #1c2c54 | yes | own-zip:02911, own-area-code:401, town+postal:North Providence, name:excel+rhode+island |
| Village Green Virtual | `vgonline.org` | #11533e / #42721b | yes | own-zip:02903, town+postal:Providence, name:village+green |
| Jamestown | `jamestownschools.org` | #000000 / #a7a8a8 | yes | own-zip:02835, own-area-code:401, town+postal:Jamestown |
| The Greene School | `tgsri.org` | #008848 / #51b540 | yes | own-zip:02817, own-area-code:401, town+postal:West Greenwich, name:greene |
| Sheila Skip Nowell Leadership Academy | `nowellacademy.org` | #953b52 / #fca46d | yes | own-zip:02903, own-area-code:401, town+postal:Providence, name:sheila+skip+nowell+leadership |
