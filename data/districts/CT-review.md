# CT district enrichment — review queue

Run 2026-11-29. 145 districts: **92 high**, **10 needs review**, **24 blocked**, **19 unresolved**. Spend: 0 searches + 0 brand lookups = **0 Context.dev credits**.

Only the high-confidence rows are in `CT-promote.json`. Nothing here has reached a page.

## Needs review — resolved, but not trusted

These matched the right state and town but something is off. The commonest
cause is a charter or regional district whose town also has a big district:
every address signal matches, yet the site is the other district's.

| District | Guessed domain | Title | Why it is flagged |
|---|---|---|---|
| Bridgeport School District (Bridgeport) | `bridgeportedu.net` | Home - Bridgeport Public Schools | verified |
| New Britain School District (New Britain) | `csdnb.org` | Home - Consolidated School District of New Britain | verified |
| Manchester School District (Manchester) | `mpspride.org` | Home - Manchester Public School District | verified |
| Norwich Free Academy District (Norwich) | `norwichpublicschools.org` | Home - Norwich Public Schools | norwichpublicschools.org was matched to 2 different districts (Norwich Free Academy Distri |
| Norwich School District (Norwich) | `norwichpublicschools.org` | Home - Norwich Public Schools | norwichpublicschools.org was matched to 2 different districts (Norwich Free Academy Distri |
| Regional School District 19 (Storrs) | `eosmith.org` | Home - Edwin O. Smith High School | eosmith.org was matched to 2 different districts (Regional School District 19; Mansfield S |
| Regional School District 09 (Redding) | `er9.ss18.sharpschool.com` | Home - Central Office for Easton-Redding-Region 9  | er9.ss18.sharpschool.com was matched to 3 different districts (Regional School District 09 |
| Mansfield School District (Storrs) | `eosmith.org` | Home - Edwin O. Smith High School | eosmith.org was matched to 2 different districts (Regional School District 19; Mansfield S |
| Redding School District (Redding) | `er9.ss18.sharpschool.com` | Home - Central Office for Easton-Redding-Region 9  | er9.ss18.sharpschool.com was matched to 3 different districts (Regional School District 09 |
| Easton School District (Easton) | `er9.ss18.sharpschool.com` | Home - Central Office for Easton-Redding-Region 9  | er9.ss18.sharpschool.com was matched to 3 different districts (Regional School District 09 |

## Blocked — domain almost certainly right, but unreadable

These answered on a guessed domain but served a bot challenge instead of a
page, so no address could be read and nothing was confirmed. The domain is
very likely correct; it takes about five seconds each to check in a browser.
No brand credits were spent on any of them.

| District | Domain | Challenge |
|---|---|---|
| Connecticut Technical Education and Career System (Hartford) | `hartfordschools.org` | Client Challenge |
| Hartford School District (Hartford) | `hartfordschools.org` | Client Challenge |
| New Haven School District (New Haven) | `nhps.net` | Client Challenge |
| Capitol Region Education Council (Windsor) | `windsorct.org` | Client Challenge |
| Stratford School District (Stratford) | `stratfordk12.org` | Client Challenge |
| Milford School District (Milford) | `milfordpublicschools.org` | Client Challenge |
| New Canaan School District (New Canaan) | `ncps-k12.org` | Client Challenge |
| Windsor School District (Windsor) | `windsorct.org` | Client Challenge |
| Vernon School District (Vernon) | `vernonpublicschools.org` | Client Challenge |
| Ledyard School District (Ledyard) | `ledyard.net` | Client Challenge |
| New Fairfield School District (New Fairfield) | `newfairfieldschools.org` | Client Challenge |
| Bloomfield School District (Bloomfield) | `bloomfieldschools.org` | Client Challenge |
| Granby School District (Granby) | `granby.k12.ct.us` | Client Challenge |
| Regional School District 20 (Litchfield) | `litchfieldschools.org` | Client Challenge |
| East Hampton School District (East Hampton) | `easthamptonps.org` | Client Challenge |
| Oxford School District (Oxford) | `oxfordschools.org` | Client Challenge |
| Coventry School District (Coventry) | `coventrypublicschools.org` | Client Challenge |
| Old Saybrook School District (Old Saybrook) | `oldsaybrookschools.org` | Client Challenge |
| Lebanon School District (Lebanon) | `lebanonct.org` | Client Challenge |
| East Granby School District (East Granby) | `eastgranby.k12.ct.us` | Client Challenge |
| Park City Prep Charter School District (Bridgeport) | `ppps.org` | Client Challenge |
| Woodstock School District (Woodstock) | `woodstockschools.net` | Client Challenge |
| Westbrook School District (Westbrook) | `westbrookschools.org` | Client Challenge |
| Common Ground High School District (New Haven) | `hsc.nhps.net` | Client Challenge |

## Unresolved — no domain found

Free guessing and two paid searches each found nothing that passed. These need
a human with a browser, or they are districts with no website at all.

- **Fairfield School District** (Fairfield) — 5 school(s), 4738 students
- **Southington School District** (Plantsville, Southington) — 3 school(s), 3235 students
- **Rocky Hill School District** (Rocky Hill) — 2 school(s), 1360 students
- **Waterford School District** (Waterford) — 2 school(s), 1242 students
- **Windham School District** (Willimantic) — 2 school(s), 1216 students
- **Regional School District 16** (Prospect, Beacon Falls) — 2 school(s), 1005 students
- **Goodwin University Educational Services (GUES)** (East Hartford) — 1 school(s), 742 students
- **Somers School District** (Somers) — 2 school(s), 694 students
- **Great Oaks Charter School District** (Bridgeport) — 1 school(s), 662 students
- **Regional School District 18** (Old Lyme) — 2 school(s), 638 students
- **Regional School District 04** (Deep River) — 2 school(s), 626 students
- **Area Cooperative Educational Services** (Waterbury, Hamden) — 2 school(s), 588 students
- **Learn** (Groton, Norwich) — 2 school(s), 366 students
- **Regional School District 01** (Falls Village) — 1 school(s), 352 students
- **The Bridge Academy District** (Bridgeport) — 1 school(s), 281 students
- **Eastern Connecticut Regional Educational Service Center (EAS** (Willimantic, Danielson) — 2 school(s), 267 students
- **Regional School District 11** (Chaplin) — 1 school(s), 184 students
- **Judicial Centers** (Plainville, Bridgeport, Hartford, Hamden, Waterbury) — 8 school(s), 0 students
- **Department of Mental Health and Addiction Services** (Middletown) — 1 school(s), 0 students

## Accepted

| District | Domain | Colours | Logo | Evidence |
|---|---|---|---|---|
| Waterbury School District | `waterbury.k12.ct.us` | #a51c45 / #2b4e7e | yes | k12-state-domain, own-zip:06706, own-area-code:203, town+postal:Waterbury |
| Stamford School District | `stamfordpublicschools.org` | #588125 / #91c745 | yes | own-zip:06902, own-area-code:203, town+postal:Stamford |
| Danbury School District | `danburydhs.ss9.sharpschool.com` | #0000ff / #225d58 | yes | own-zip:06811, own-area-code:203, town+postal:Danbury |
| Norwalk School District | `norwalkps.org` | #0057b8 / #108bca | yes | own-zip:06854, own-area-code:203, town+postal:Norwalk |
| West Hartford School District | `whps.org` | #b32230 / #4482ba | yes | own-zip:06107, own-area-code:860, town+postal:West Hartford |
| Meriden School District | `meridenk12.org` | #444444 | yes | own-zip:06450, own-area-code:203, town+postal:Meriden |
| Greenwich School District | `greenwichschools.org` | #b23d35 / #091740 | yes | own-zip:06830, own-area-code:203 |
| Trumbull School District | `trumbullps.org` | #395578 / #c2c5c5 | yes | own-zip:06611, own-area-code:203, town+postal:Trumbull |
| West Haven School District | `whschools.org` | #353782 / #5f5659 | yes | own-zip:06516, own-area-code:203, town+postal:West Haven |
| Bristol School District | `bristol.k12.ct.us` | #6494c2 / #28405f | yes | k12-state-domain, own-zip:06010, own-area-code:860, town+postal:Bristol |
| East Hartford School District | `easthartford.org` | #d22a2e / #ffffff | yes | own-zip:06108, own-area-code:860, town+postal:East Hartford |
| Glastonbury School District | `glastonburyus.org` | #0b5cb4 / #1d5181 | yes | own-zip:06033, own-area-code:860, town+postal:Glastonbury |
| Westport School District | `westportps.org` | #546473 / #b3bcc2 | yes | own-zip:06880, own-area-code:203, town+postal:Westport |
| Wallingford School District | `wallingford.k12.ct.us` | #1e5f7c / #88acbc | yes | k12-state-domain, own-zip:06492, own-area-code:203 |
| Shelton School District | `sheltonpublicschools.org` | #ffffff / #dc762e | yes | own-zip:06484, own-area-code:203, town+postal:Shelton |
| South Windsor School District | `southwindsorschools.org` | #00527a / #674829 | yes | own-zip:06074, own-area-code:860, town+postal:South Windsor |
| Farmington School District | `fpsct.org` | #981c1e / #9c2355 | yes | own-zip:06032, own-area-code:860 |
| Hamden School District | `hamden.org` | #f2a424 / #f0ce3e | yes | own-area-code:203, town+postal:Hamden |
| Ridgefield School District | `ridgefieldschools.org` | #0000ee | — | own-zip:06877, own-area-code:203, town+postal:Ridgefield |
| Newington School District | `npsct.ss18.sharpschool.com` | #d7251c / #ffffff | yes | own-zip:06111, own-area-code:860, town+postal:Newington |
| Newtown School District | `newtown.k12.ct.us` | #0f4ab8 / #040474 | yes | k12-state-domain, own-zip:06470, own-area-code:203, town+postal:Sandy Hook |
| Enfield School District | `enfieldschools.org` | #006600 / #eebb58 | yes | own-zip:06082, own-area-code:860, town+postal:Enfield |
| Darien School District | `darienps.org` | #476a93 / #043454 | yes | own-zip:06820, own-area-code:203 |
| Naugatuck School District | `naugatuck.k12.ct.us` | #741c1c / #ffffff | yes | k12-state-domain, own-zip:06770, own-area-code:203, town+postal:Naugatuck |
| Middletown School District | `middletownschools.org` | #3dace3 / #353d8a | yes | own-zip:06457, own-area-code:860, town+postal:Middletown |
| Regional School District 05 | `amityregion5.org` | #f7b814 / #9c740c | yes | own-zip:06525, own-area-code:203 |
| Wilton School District | `wiltonps.org` | #262854 / #8c94a4 | yes | own-zip:06897, own-area-code:203, town+postal:Wilton |
| Torrington School District | `torrington.org` | #8b0f0f / #631515 | yes | own-zip:06790, own-area-code:860, town+postal:Torrington |
| Guilford School District | `guilfordps.org` | — | — | own-zip:06437, own-area-code:203, town+postal:Guilford |
| New Milford School District | `newmilfordps.org` | #0d6efd / #2c4c3c | yes | own-zip:06776, own-area-code:860, town+postal:New Milford |
| Avon School District | `avon.k12.ct.us` | #b6d8f9 / #9fa45b | yes | k12-state-domain, own-zip:06001, own-area-code:860, town+postal:Avon |
| Simsbury School District | `simsbury.k12.ct.us` | #f0bc21 / #203465 | yes | k12-state-domain, own-zip:06070, own-area-code:860, town+postal:Simsbury |
| Cheshire School District | `cheshire.k12.ct.us` | #883a3f / #60191d | yes | k12-state-domain, own-zip:06410, own-area-code:203, town+postal:Cheshire |
| Bethel School District | `bethel.k12.ct.us` | #c6d9f0 / #eebb58 | yes | k12-state-domain, own-zip:06801, own-area-code:203, town+postal:Bethel |
| Groton School District | `gms.grotonschools.org` | #000000 / #d92020 | yes | own-zip:06340, own-area-code:860 |
| Monroe School District | `monroeps.org` | #fcfcfc | yes | own-zip:06468, own-area-code:203, town+postal:Monroe |
| Regional School District 15 | `mms.region15.org` | #3366cc / #c8918f | yes | own-zip:06762, own-area-code:203, town+postal:Middlebury |
| North Haven School District | `northhavenschools.org` | #783739 / #bd9e9f | — | own-zip:06473, own-area-code:203, town+postal:North Haven |
| Wethersfield School District | `wps.wethersfield.me` | #253d61 / #99a5b0 | yes | own-zip:06109, own-area-code:860, town+postal:Wethersfield |
| East Lyme School District | `eastlymeschools.community.highbond.com` | #007bff / #d3242c | yes | own-zip:06333, town+postal:East Lyme |
| New London School District | `newlondon.org` | #fcbc14 / #04644c | yes | own-zip:06320, own-area-code:860 |
| Branford School District | `branfordschools.org` | #eb1c24 | yes | own-zip:06405, own-area-code:203, town+postal:Branford |
| Brookfield School District | `brookfield.k12.ct.us` | #4072b9 / #e4b030 | yes | k12-state-domain, own-zip:06804, own-area-code:203, town+postal:Brookfield |
| Killingly School District | `killinglyschools.org` | #3b5998 / #7d070f | yes | own-area-code:860, name:killingly |
| Berlin School District | `berlinschools.org` | #38567d / #e7c1c5 | yes | own-zip:06037, own-area-code:860, town+postal:Berlin |
| East Haven School District | `easthavenschools.org` | #ffdd00 / #fbb82b | yes | own-zip:06513, own-area-code:203, town+postal:East Haven |
| Madison School District | `madison.k12.ct.us` | #ffc629 / #b9ac58 | yes | k12-state-domain, own-zip:06443, own-area-code:203, town+postal:Madison |
| Watertown School District | `watertownps.org` | #8c8c8c / #221f1f | yes | own-zip:06795, own-area-code:860, town+postal:Watertown |
| Regional School District 10 | `region10ct.org` | #000000 / #afafaf | yes | own-zip:06013, own-area-code:860, town+postal:Burlington |
| Plainville School District | `linden.plainvilleschools.org` | #047c9e / #2e4ea2 | yes | own-zip:06062, own-area-code:860, town+postal:Plainville |
| Ansonia School District | `ansonia.org` | #000000 / #1c345d | yes | own-zip:06401, own-area-code:203 |
| Weston School District | `westonps.org` | #edb84c / #a4a4a9 | yes | own-zip:06883, own-area-code:203, town+postal:Weston |
| Griswold School District | `griswoldpublicschools.org` | #8d9a8f / #1f2921 | yes | own-zip:06351, own-area-code:860, town+postal:Griswold |
| Wolcott School District | `wolcottps.org` | #cf2814 / #4b4b4b | yes | own-zip:06716, own-area-code:203, town+postal:Wolcott |
| Tolland School District | `tolland.k12.ct.us` | #ecf4f4 | yes | k12-state-domain, own-zip:06084, own-area-code:860, town+postal:Tolland |
| Seymour School District | `seymourschools.org` | #000000 / #2d76a5 | yes | own-zip:06483, own-area-code:203 |
| Ellington School District | `ellingtonpublicschools.org` | #532482 / #abada6 | yes | own-zip:06029, own-area-code:860, town+postal:Ellington |
| Suffield School District | `suffield.org` | #0b4c90 / #acc9e5 | yes | own-zip:06078, own-area-code:860, town+postal:Suffield |
| Regional School District 08 | `reg8.ss19.sharpschool.com` | #000080 / #1717d7 | yes | own-zip:06248, own-area-code:860, town+postal:Hebron |
| Colchester School District | `colchesterct.org` | #333f77 / #5d5991 | yes | own-zip:06415, own-area-code:860, town+postal:Colchester |
| The Woodstock Academy District | `woodstockacademy.org` | #002664 / #2e3861 | yes | own-zip:06281, own-area-code:860, town+postal:Woodstock |
| Montville School District | `montvilleschools.org` | #e77500 / #d27348 | yes | own-zip:06370, own-area-code:860, town+postal:Oakdale, name:montville |
| Canton School District | `cantonschools.org` | #661a33 / #5c5c5c | yes | own-zip:06019, own-area-code:860, town+postal:Canton |
| Cromwell School District | `cromwell.k12.ct.us` | #943d3c / #0e0e0e | yes | k12-state-domain, own-zip:06416, own-area-code:860, town+postal:Cromwell |
| Regional School District 14 | `ctreg14.org` | #000000 / #a33755 | yes | own-zip:06798, own-area-code:203, town+postal:Woodbury |
| Plainfield School District | `plainfieldschools.org` | #ffffff / #a72836 | yes | own-zip:06374, own-area-code:860, town+postal:Plainfield |
| Stonington School District | `stoningtonschools.org` | #456191 / #6d9d45 | yes | own-area-code:860, town+postal:Pawcatuck, name:stonington |
| Clinton School District | `clintonpublic.net` | #1b4667 / #84a4b4 | yes | own-zip:06413, own-area-code:860, town+postal:Clinton |
| Regional School District 17 | `rsd.smartsiteshost.com` | #fed141 / #222d71 | yes | own-zip:06441, own-area-code:860, town+postal:Higganum |
| North Branford School District | `northbranfordschools.org` | #6735a5 / #551546 | yes | own-area-code:203, town+postal:North Branford |
| Portland School District | `portlandctschools.org` | #a15344 / #c3e1ef | yes | own-zip:06480, own-area-code:860, town+postal:Portland |
| Regional School District 07 | `nwr7.com` | #fb2d2d / #fb9797 | yes | own-zip:06098, own-area-code:860 |
| Windsor Locks School District | `wlps.org` | #e8b035 / #7b112a | yes | own-zip:06096, own-area-code:860, town+postal:Windsor Locks |
| Regional School District 13 | `rsd13ct.org` | #212e5b / #8494b4 | yes | own-zip:06422, own-area-code:860, town+postal:Durham |
| Derby School District | `derbypride.org` | #d52a0f / #9d263e | yes | own-zip:06418, own-area-code:203, town+postal:Derby |
| Stafford School District | `stafford.k12.ct.us` | #003466 / #244981 | yes | k12-state-domain, own-zip:06076, own-area-code:860, town+postal:Stafford Springs |
| Plymouth School District | `plymouth.k12.ct.us` | #2773a6 / #4c331a | yes | k12-state-domain, own-zip:06786, own-area-code:860, town+postal:Terryville, name:plymouth |
| East Haddam School District | `easthaddamschools.org` | #0c2e95 / #31bde4 | yes | own-zip:06469, own-area-code:860, name:east+haddam |
| Putnam School District | `putnamschoolsct.org` | #b22d32 / #533a09 | yes | own-zip:06260, own-area-code:860, town+postal:Putnam |
| East Windsor School District | `eastwindsorschools.org` | #003366 | — | own-zip:06088, own-area-code:860, town+postal:East Windsor |
| Thomaston School District | `thomastonschools.org` | #686769 / #2f2e30 | yes | own-zip:06787, own-area-code:860, town+postal:Thomaston |
| Regional School District 12 | `region-12.org` | #235a85 / #94accc | yes | own-zip:06793, own-area-code:860, town+postal:Washington |
| The Gilbert School District | `gilbertschool.org` | #8c710f / #fcfcfc | yes | own-zip:06098, own-area-code:860, town+postal:Winsted, name:gilbert |
| Thompson School District | `thompsonk12.org` | #000000 / #782528 | yes | own-zip:06255, own-area-code:860, town+postal:North Grosvenordale, name:thompson |
| Brooklyn School District | `brooklynschools.org` | #692b25 / #d4944c | yes | own-zip:06234, own-area-code:860, town+postal:Brooklyn |
| North Stonington School District | `northstonington.k12.ct.us` | #390f10 / #9f9fa1 | yes | k12-state-domain, own-zip:06359, own-area-code:860, town+postal:North Stonington |
| Interdistrict School for Arts and Comm District | `isaacschool.org` | #cb333b / #0f78c1 | yes | own-zip:06320, own-area-code:860, name:interdistrict+arts |
| Canterbury School District | `canterburypublicschools.org` | #990000 / #c4c4c4 | yes | own-zip:06331, own-area-code:860, town+postal:Canterbury |
| Bolton School District | `bolton.ss5.sharpschool.com` | #1e2b52 / #eebb58 | yes | own-zip:06043, own-area-code:860, town+postal:Bolton |
| Willington School District | `willingtonpublicschools.org` | #0d114a / #eebb58 | yes | own-zip:06279, own-area-code:860 |
| Preston School District | `prestonschools.org` | #58799c / #b89844 | yes | own-zip:06365, own-area-code:860 |
| Explorations District | `explorationscs.com` | #07145d / #263692 | yes | own-zip:06098, own-area-code:860, town+postal:Winsted, name:explorations |
