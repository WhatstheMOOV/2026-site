# Connecticut building photos: review, round 2

149 schools: 109 with no photo before, plus 40 REDO schools whose round-1 image was rejected or missing. Same method as round 1 (SerpAPI Google Images, `<name> <city> <state> building exterior`), now with the 800px-wide landscape floor and the round-1 rejections excluded. Every image was looked at on a contact sheet; the source URL was used as evidence.

REDO schools still bad after the first refetch had their new image added to the exclude list and were refetched once more (14 schools, cached searches, no extra cost). No school was refetched more than twice.

## Counts

- Schools in round 2: 149
- OK: 117
- Flagged: 32 (9 REDO, 23 new)
- No usable result: 0
- REDO schools fixed: 31 of 40
- SerpAPI searches used: 149 (one per school; refetches reused the cache)

## Flagged: REDO schools still bad after two refetches

| Slug | School | Reason | Source URL |
|---|---|---|---|
| woodbury-ms-ct | Woodbury Middle School (Woodbury) | Architect's rendering (CGI figures; Woodbury-Exterior-Approach on csi-engineers.com); pass 1 was a sign for Woodbury Middle School in Woodbury, Minnesota | https://csi-engineers.com/wp-content/uploads/2024/11/Woodbury-Exterior-Approach-scaled.jpg |
| central-ms-ct | Central Middle School (Greenwich) | Still an architect's rendering after two refetches (SLAM presentation slide from a YouTube public-hearing video, "Exterior view") | https://i.ytimg.com/vi/Y1wWcDVPWUU/maxresdefault.jpg |
| dr-helen-baldwin-ms | Dr. Helen Baldwin Middle School (Canterbury) | Not a school: realtor.com photo of a house and barn (pass 1 was Canterbury School's Steers Center in New Milford, a different school) | https://ap.rdcpix.com/31d141da5ee490a1bdc8ecb6625439cel-m3197243708rd-w1280_h960.webp |
| explorations | Explorations (Winsted) | Not a building: kayakers on a lake (pass 1 was a lake house from realtor.com) | https://cdn.schoolblocks.com/organizations/e784fbb4-8130-42dc-a557-8e0539d4fd7a/terraces/19031/kfc1.jpg |
| middle-plainville | Middle School of Plainville (Plainville) | Still an architect's rendering after two refetches (Antinozzi Associates watercolour) | https://s.hdnux.com/photos/01/46/54/52/26921610/3/1920x0.jpg |
| norwalk-hs-ct | Norwalk High School (Norwalk) | Still appears to be a rendering of the new Norwalk HS (CGI-clean lawn and cars) after two refetches | https://s.hdnux.com/photos/01/31/25/46/23419268/5/1920x0.jpg |
| putnam-hs-ct | Putnam High School (Putnam) | Different school: homes.com file is putnam-science-academy (aerial); pass 1 was the childcare wing with a playground | https://imagescdn.homes.com/i2/nEgkMkUB55i2EBQ9xC-tDpbbI2bmsaGtSDIyBTqJILU/102/putnam-science-academy-putnam-ct-schoolphoto.jpg?p=1 |
| thomaston-hs | Thomaston High School (Thomaston) | Different school: facade reads Center School (this is Thomaston Center School, the same building as thomaston-center); pass 1 was an eBay vintage postcard | https://s.hdnux.com/photos/01/53/62/25/28255579/5/ratio3x2_1920.jpg |
| west-side-ms-ct | West Side Middle School (Waterbury) | Interior: the school crest on a corridor wall; pass 1 was a WTNH TV-news still with students | https://s.hdnux.com/photos/01/54/45/31/28464761/5/rawImage.jpg |

## Flagged: new schools

Not refetched: this round's retry rule covered REDO schools only. Appending these source URLs to the exclude file and running with `--refetch` would cost nothing (searches are cached).

| Slug | School | Reason | Source URL |
|---|---|---|---|
| aces-at-chase | ACES at Chase (Waterbury) | Too small: 1000x250 website banner strip (students in front) | https://www.aces.org/uploads/application/images/1000/acesatchase-banner.webp |
| albert-griswold-ms | Albert D. Griswold Middle School (Rocky Hill) | Different school: homes.com file and the facade sign read Rocky Hill High School | https://imagescdn.homes.com/i2/4JGodSrfWxbS6Bqx3Rnc3Pz4c8jA4LD-Lfvxe2pev0Q/102/rocky-hill-high-school-rocky-hill-ct-schoolphoto.jpg?p=1 |
| bridge-at-aces | The Bridge at ACES (Hamden) | Too small: 1000x250 website banner strip, dark backlit shot | https://www.aces.org/uploads/application/images/1000/bridge-banner.webp |
| bulkeley-hs | Bulkeley High School (Hartford) | Architect's rendering (CGI figures; Courant screenshot of the planned building) | https://www.courant.com/wp-content/uploads/2023/06/Screen-Shot-2023-06-16-at-2.24.10-PM.png |
| burr-ms | Burr Middle School (Hartford) | Graphic overlay: a phone mock-up reading "WE ARE BURR" covers the right of the frame | https://cmsv2-assets.apptegy.net/uploads/14662/file/5108383/33ba23c6-bc7d-4157-a8ae-19a44e9c0543.png |
| carmen-arace-ms | Carmen Arace Middle School (Bloomfield) | Signage reads Carmen Arace Intermediate School; same photo as carmen-arace-is (shared campus, separate building) | https://newfieldconstruction.com/wp-content/uploads/2023/06/carmen-arace-01.jpg |
| clark-lane-ms | Clark Lane Middle School (Waterford) | TV-news still (Tegna/FOX61): close-up of the facade lettering, not the building | https://media.tegna-media.com/assets/WTIC/images/2e45af41-da86-4ca7-b677-360b85cc2b47/2e45af41-da86-4ca7-b677-360b85cc2b47_1920x1080.jpg |
| coventry-academy | Coventry Academy (Coventry) | Same photo as coventry-hs, signage reads Coventry High School; OK only if Coventry Academy is housed in Coventry HS | https://cttaylor.com/wp-content/uploads/2019/07/Coventry019-sm.jpg |
| east-shore-ms | East Shore Middle School (Milford) | Different school: file is FairviewMiddleSchool on fairview-na.com (an architect's page for Fairview Middle School) | https://fairview-na.com/wp-content/uploads/2016/10/FairviewMiddleSchool12-26-14_0103.jpg |
| granby-mem-ms | Granby Memorial Middle School (Granby) | Aerial drone shot of the whole campus; the buildings are small in the frame among fields and roads | https://cmsv2-assets.apptegy.net/uploads/2947/file/174972/79bce8c7-f425-4841-a9cb-4ac721535095.jpeg |
| house-arts-lette-ct | House of Arts Letters and Science (HALS) Academy (New Britain) | Different school: facade sign reads CREC Academy of Science and Innovation (NBC Connecticut file CREC-NEW-BRITAIN) | https://media.nbcconnecticut.com/2024/04/CREC-NEW-BRITAIN.png?resize=1200%2C675&quality=85&strip=all |
| john-winthrop-ms | John Winthrop Middle School (Deep River) | Architect's rendering (CGI figures and lawn; file Exterior-2 on qamarch.com) | https://qamarch.com/wp-content/uploads/2024/01/Exterior-2-scaled.jpg |
| kelly-steam-magn-ct | Kelly STEAM Magnet Middle School (Norwich) | Different school: homes.com file is norwich-technical-high-school, same building as norwich-tech-hs | https://imagescdn.homes.com/i2/r_Iq1PZTNNwr5rBvBPX1zkWQpubue-DIA8JgIOxDonE/102/norwich-technical-high-school-norwich-ct-schoolphoto.jpg?p=1 |
| long-river-ms | Long River Middle School (Prospect) | Interior: a group of students posed in a classroom | https://3.files.edl.io/8fb4/25/08/26/192005-8f29080d-411a-48ff-9ece-eba628ee97fb.jpg |
| lyme-old-lyme-ms | Lyme-Old Lyme Middle School (Old Lyme) | Sign close-up: entrance doors under the school's name lettering, the building itself is not in view | https://d3u8h7be0k1j7x.cloudfront.net/wp-content/uploads/2025/11/04162734/LOLMS_exterior.jpg |
| plumb-hill-ms | Plumb Hill Middle School (Litchfield) | Sign shot of a different school: the sign reads Warren School, Regional School District No. 6, 21 Sackett Hill Road; a bench and garden fill the frame | https://cmsv2-assets.apptegy.net/uploads/14620/file/1768823/px1600_bcfdcdbe-0055-4c26-8a9b-66e3ceae365a.jpeg |
| pulaski-ms | Pulaski Middle School (New Britain) | Different school: homes.com file and the facade lettering read New Britain High School | https://imagescdn.homes.com/i2/OiUv3QEziHXQGAdxVoUgQRm1hY6UNGPSD_q6-gWFyb4/102/new-britain-high-school-new-britain-ct-schoolphoto.jpg?p=1 |
| renzulli-gifted-ct | Renzulli Gifted and Talented Academy (Hartford) | Interior: students reading on a classroom floor | https://cmsv2-assets.apptegy.net/uploads/14673/file/2718049/px1600_e64a4efd-26ff-4bea-b8f1-95f5945c3c34.jpeg |
| vernon-center-ms | Vernon Center Middle School (Vernon) | Close-up of the entrance mural ("Welcome to VCMS", eagle logo), not the building | https://cmsv2-assets.apptegy.net/uploads/26316/file/4341529/f06c2c5d-0bdd-4399-b86a-d1f55817cf7e.png |
| w-kaynor-tech-hs | W. F. Kaynor Technical High School (Waterbury) | News photo of the entrance under floodwater (debris in the foreground), not a usable building shot | https://s.hdnux.com/photos/01/66/73/71/31178322/5/1920x0.jpg |
| westbrook-hs-ct | Westbrook High School (Westbrook) | YouTube drone still with black letterbox bars; aerial of roofs and car park | https://i.ytimg.com/vi/3KEtu1VpBoY/maxresdefault.jpg |
| windham-ms-ct | Windham Middle School (Willimantic) | TV-news still (Tegna/FOX61) at night, dark and grainy | https://media.tegna-media.com/assets/WTIC/images/99b52b25-e9df-4e9a-b139-b995fc41488b/99b52b25-e9df-4e9a-b139-b995fc41488b_1920x1080.jpg |
| woodstock-ms-ct | Woodstock Middle School (Woodstock) | Different school: Wikimedia file WoodstockCT_Academy is the historic Woodstock Academy building, not Woodstock Middle School | https://upload.wikimedia.org/wikipedia/commons/4/44/WoodstockCT_Academy.jpg?utm_source=en.wikipedia.org&utm_campaign=index&utm_content=original |

## No image found

None: every school in this round returned a usable-size result.

## Note on flagged images still in CT.json

The script keeps whatever image it last downloaded, so every flagged school above still has that image in data/photos/CT.json. Remove or replace them before these cards are used.

## OK

acad-comp-east-h-ct, acad-computer-sc-ct, aerospace-hydros-ct, arts-at-capitol-ct, betances-stem-ma-ct, betsy-ross-arts-ct, biotechnology-re-ct, bloomfield-hs-ct, bridge-academy-ct, bridgeport-milit-ct, capt-nathan-hale, carmen-arace-is, classical-magnet, cooperative-high-ct, coventry-hs-ct, david-wooster-ms, east-granby-hs, east-granby-ms, east-hampton-hs-ct, east-hampton-ms-ct, eli-whitney-tech-hs, elisabeth-bennet-ct, emmett-brien-tec-ct, eng-sci-universi-ct, fairfield-woods-ms, global-experienc-ct, granby-mem-hs, great-oaks-ch-ct, great-path-acad-ct, greater-hartford-ct, h-ellis-tech-hs, harborside-ms, harry-b-flood-ms, helen-keller-ms-ct, high-in-comm, hill-reg-career-hs, housatonic-valle-ct, howell-cheney-te-ct, illing-ms, information-tech-ct, j-wright-tech-hs, john-kenn-plants-ct, john-read-ms, joseph-depaolo-ms, kinsella-magnet-ct, lakeview-hs-ct, lebanon-ms-ct, ledyard-ms, lyman-mem-hs, lyme-old-lyme-hs, m-l-king-jr-ms, mabelle-avery-ms, marine-sci-magne-ct, mcdonough-ms-ct, metropolitan-bus-ct, milner-ms, new-fairfield-ms, new-haven-acad, norwich-tech-hs, old-saybrook-ms, old-saybrook-shs, oliver-wolcott-t-ct, oxford-hs-ct, oxford-ms-ct, park-city-prep-ch, pathways-acad-te-ct, quinebaug-middle-ct, roger-ludlowe-ms, sage-park-ms, saxe-ms, slade-ms, somers-hs, sound-school, southington-hs, sport-medical-sc-ct, teachers-mem-glo-ct, thomaston-center, three-rivers-mid-ct, tomlinson-ms-ct, university-high-ct, valley-reg-hs, vinal-tech-hs, west-shore-ms, westbrook-ms-ct, windham-hs-ct, windham-tech-hs, woodland-reg-hs, brien-mcmahon-hs, canton-is, coginchaug-reg-hs, connecticut-ib-acad, cromwell-hs, cromwell-ms, dag-hammarskjold-ms, derby-ms-ct, gilbert, griswold-hs, hillside-is-ct, lewis-s-mills-hs, madison-ms-ct, mark-sheehan-hs, michael-wallace-ms, new-london-visua-ct, northeast-ms-ct, preston-plains, scotts-ridge-ms, seymour-hs-ct, stafford-hs, thompson-brook, tolland-hs, torrington-ms-ct, w-woods-upper-es, walter-polson-ms, whisconier-ms, wilby-hs, wilton-hs-ct, windsor-locks-hs

Judgement calls marked OK: shared-campus photos (aerospace-hydros-ct, biotechnology-re-ct and information-tech-ct all show the Fairchild Wheeler Interdistrict Magnet Campus; kinsella-magnet-ct shows the Weaver HS building that houses it; new-london-visua-ct shows the New London HS Multi-Magnet Campus; quinebaug-middle-ct and three-rivers-mid-ct show the community colleges that host them; torrington-ms-ct shows the combined MS/HS building); lakeview-hs-ct uses a Wikimedia photo named Wamogo Regional High School, the campus Lakeview High School now occupies after the Region 20 merger; connecticut-ib-acad is a still from the school's own YouTube video; hillside-is-ct is a drone photo of the granite former Naugatuck High School building that houses Hillside. Several OK images have a name sign in the foreground with the building clearly behind it (east-granby-ms, harry-b-flood-ms, southington-hs, windham-hs-ct, windsor-locks-hs).
