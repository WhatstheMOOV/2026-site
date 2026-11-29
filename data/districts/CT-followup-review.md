# Connecticut follow-up: the 50 districts the resolver couldn't confirm

The data is in `CT-followup.json`. Each row keeps `previousDomain` and `previousOutcome` from the resolver so you can compare.

| outcome | count |
|---|---|
| confirmed (earlier guess right, or a new domain found) | 40 |
| wrong-before (earlier guess was wrong; the correct domain is now confirmed) | 8 |
| still-blocked | 0 |
| unresolved | 2 |
| with colours + logo | 45 |

**Context.dev credits used: 380 of the 380 cap.** That was 38 brand retrievals and no paid searches. No SerpAPI.

## How the domains were confirmed (all free)

1. **The CT State Department of Education's own list.** The CSDE once published a "List of Connecticut school districts with websites" (`csde.state.ct.us/public/csde/reports/wwwDistrict.asp`). The page is gone, but a 2017-11-03 Internet Archive copy survives. It is parsed in the scratchpad cache as `csde-2017-district-websites.json`. Because it is 2017 data, a match was accepted only when the domain still serves that district today. Four state-listed domains have since died (bridgeportedu.com, boe.townofmanchester.org, newcanaan.k12.ct.us, vernonschools.com), and for those the current domain was confirmed from its own content. EdSight's contact search is a SAS app with no readable district-website field, and data.ct.gov's Education Directory has no website column either.
2. **For bot-blocked domains**, the http, robots.txt, sitemap.xml and /contact routes all hit the same Finalsite challenge. Two other free sources worked:
   - The live page title, fetched with WebFetch, which got past the challenge for the title.
   - The earlier run's cached Context.dev search results, which carry each page's indexed text. These almost always include the footer address, such as "30 Park Street, Vernon, CT 06066". That is the district's own ZIP, so the address rule is met on the page itself.
3. **Every accepted domain** has its title naming this district plus a CT ZIP or area code from the district's own CCD record, or is a `.k12.ct.us` domain. Most also appear on the state list.

## Corrections: the earlier guess was wrong

| district | earlier guess | whose site that is | correct |
|---|---|---|---|
| CT Technical Education and Career System | hartfordschools.org | Hartford Public Schools | **cttech.org** |
| Capitol Region Education Council | windsorct.org | Windsor Public Schools | **crec.org** |
| Milford | milfordpublicschools.org | another "Milford Public Schools", with no CT signal | **milforded.org** (state-listed, 70 West River St 06460) |
| Oxford | oxfordschools.org | Oxford Community Schools, not CT | **oxfordpublicschools.org** |
| Westbrook | westbrookschools.org | "Westbrook School Department", out of state | **westbrookctschools.org** |
| Park City Prep Charter | ppps.org | Paw Paw Public School District | **parkcityprep.org** |
| Common Ground High School | hsc.nhps.net | High School in the Community (NHPS) | **commongroundct.org** |
| Mansfield | eosmith.org | E.O. Smith HS, Region 19's high school | **mansfieldct.gov/mboe** (see below) |

Two more domains were rejected along the way:
- **thebridgeacademy.org** is a Coatesville, PA nonprofit. The Bridge Academy in Bridgeport is at bridgeacademy.org.
- **somersschools.org** is Somers, NY. Somers CT is at somers.k12.ct.us.

Not wrong, but changed:
- **Region 20**: litchfieldschools.org became **rsd20.org**. Litchfield Public Schools merged into Region 20 in 2024. The old domain still hosts some Region 20 pages, but rsd20.org is the district's own site: its footer gives 35 Wamogo Rd, Litchfield 06759, and the Town of Morris links to it.
- **Easton, Redding and Region 9** all get **er9.org**. They are one shared central office, and the state list gives er9.org for all three, so sharing a domain is correct here. Their brand data was reused from the earlier cache for er9.ss18.sharpschool.com, the same organisation on its CMS host.
- All five "low" town districts (Bridgeport, New Britain, Manchester, Norwich, and Region 9 with its two members) were right. Norwich's shared-domain flag came from Norwich Free Academy, a separate institution.

## Still open

- **Judicial Centers** and **Department of Mental Health and Addiction Services** are left unresolved. Both are state-agency education programmes with no school site of their own, only `.gov` state portals, which the rules reject. They probably shouldn't get cards.
- **Mansfield** is confirmed but has no brand data. The district has no domain of its own; its pages live on the Town of Mansfield's site. The state list's mansfieldct.org/mboe now redirects to mansfieldct.gov/mboe. A brand pull would return the town's seal, so none was made. Decide by hand whether to use it.
- **Common Ground** (221 students) and **Region 11 / Parish Hill** (184) are confirmed, but the credit cap was reached before their brand pulls. Each needs 10 credits.

## Brand data to check by eye

- **#662e80 dropped**: this purple headed the palette of 7 Finalsite/Apptegy sites (Hartford, New Canaan, Vernon, Granby, Region 20, East Hampton, Woodstock). It appears in none of their logos' colours, so it was treated as a platform theme colour and the next two colours were used. Logos were picked exactly as `readBrand()` does.
- **Region 4**: Context.dev labelled the brand "Regional School District 12", but its address is Region 4's (1 Winthrop Rd, Deep River). Check the logo.
- **Weak palettes**:
  - Somers' primary is #ffffff.
  - Southington is black/white, and its only logo is an SVG, which won't rasterise.
  - CT Tech's primary is grey #c6c6c6.
  - Rocky Hill has no secondary colour.
- **Tiny logos**: Oxford's and Waterford's only logos are 16×16 favicons.

All fetches are cached in the scratchpad under `ct-followup-cache/`: `pages/`, `brand/`, `webfetch-websearch-notes.json`, and the state list. The credit tally is in `credits.txt`.
