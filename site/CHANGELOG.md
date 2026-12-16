# Changelog

Each released version is a separate file in the build folder (`3gpp-atlas-v<version>.html`); earlier versions are never overwritten.

## 0.11.1 · P2 · Search perspective ranking fixes · 2026-12-16

Three ranking fixes in the By perspective block, for the misses the owner confirmed when reviewing the evaluation set. The maps, the inspector, cross-references and the other search sections are unchanged, and the page data only differs in `persp`, which gains four settings. See [docs/p2-search-perspectives.md](docs/p2-search-perspectives.md#0111-ranking-fixes-after-the-review).
- **Informative annexes rank lower:** a clause titled "(informative) …" loses 3 points in every perspective. "authentication" now starts its Security group with TS 33.501 §6.1 instead of Annexes U and B.
- **SBI service names are split into words:** `Nausf_UEAuthentication` is read as "ausf ue authentication", so "authentication" finds the AUSF and UDM authentication services of TS 29.509 and 29.503 under Service APIs. This applies only to clauses in Service APIs.
- **A word that only names the system counts as matched in that system's specs:** "IMS registration" also finds "Registration flows" (TS 23.228 §5.2.2) in an IMS spec. Such a hit ranks below one whose title names the system itself.
- **Accuracy:** the gold clause is in the top 3 of its perspective for all 58 topic-perspective pairs (55 in 0.11.0) and first for 50 (48). 152 of the 160 perspective groups of the 20 evaluation topics are unchanged.
- **Figures:** searches take as long as in 0.11.0: warm searches 29–69 ms, the first search of a session 229–278 ms (200–282 ms for 0.11.0 in the same run).
- **Checks:** 193 functional checks (was 190), one for each fix.

## 0.11.0 · P2 · Search perspectives · 2026-12-15

Search now also answers a query by perspective, the same way as the new `atlas_explore` tool of Atlas MCP 0.2.0. Nothing else changes: the maps, the inspector, cross-references and the other search sections are as in 0.10.0, and the page data only gains `persp`. See [docs/p2-search-perspectives.md](docs/p2-search-perspectives.md).
- **By perspective:** a new block in the search palette, between Specifications and Clauses, with up to 3 clauses for each of 10 perspectives: requirements, definitions, architecture, procedures, protocol behaviour, messages and IEs, service APIs, policy and charging, security, management and testing.
  - "PDU session" now gives TS 23.501 §5.6 under Architecture, TS 23.502 §4.11.1.5.4 and §4.3 under Procedures, TS 24.501 §4.18 and §6.2.2 under Protocol behaviour, and TS 24.501 §9.4 and §8.3 under Messages and IEs, instead of a flat list headed by TS 23.008.
  - Same-titled clauses of one spec are merged into one row ("1 more with this title").
  - ASN.1 definitions are found by name: "RRC setup" lists `RRCSetup` and `RRCSetupRequest` of TS 38.331 under Messages and IEs.
- **System menu:** Auto, 5GS, EPS, IMS, 2G/3G or Any system. Auto reads the system from the query ("attach" is EPS, "SIP" is IMS) and else uses 5GS. Clauses of other systems are ranked lower, not removed.
- **One rule file:** `data/perspectives.json`, checked by the build and shared with the MCP.
- **Accuracy:** on 20 topics (58 topic-perspective pairs) the gold clause is in the top 3 of its perspective for 55 (95%); the old flat list had it in the top 3 for 19 and in the top 10 for 32. No 2G/3G-era spec appears for 5GS topics (10 before).
- **Figures:** warm searches take 35–62 ms (37–43 ms for 0.10.0); the first search of a session about 280 ms (206 ms), as it also builds the index of ASN.1 names.
- **Checks:** 190 functional checks (was 179), including the perspective block, the system menu, and exact names ("AMF", "N4") still listed first.

## 0.10.0 · P2 · App enablement map and citations · 2026-11-06

Two additions prompted by feedback on the LinkedIn post. Neither changes an existing map, function, reference point or cross-reference.
- **New map, App enablement (SA6):** an eighth map, last in the map order, with 16 functions and 33 reference points.
  - **CAPIF (TS 23.222, from Rel-15):** API invoker, CAPIF core function (CCF), API exposing (AEF), publishing (APF) and management functions, and from Rel-18 the resource owner function. CAPIF-1 to CAPIF-8 are drawn; the "e" variants (CAPIF-1e and the others) have the same ends and share the drawn line, as `draw: false` items related to their counterpart.
  - **SEAL (TS 23.434, from Rel-16):** VAL client and server, SEAL client and server and the VAL user database, with VAL-UU, VAL-PC5, SEAL-UU, SEAL-PC5, SEAL-C, SEAL-S, SEAL-E, SEAL-X and VAL-UDB.
  - **Edge applications (TS 23.558, from Rel-17):** AC, EEC, ECS, EES and EAS with EDGE-1 to EDGE-9. EDGE-2, EDGE-7 and EDGE-8 end at the NEF, placed as context; they reuse 5GS or EPS interfaces such as those of the NEF.
  - **Defining clauses:** every function and reference point opens its own clause of TS 23.222 §6.3/§6.4, TS 23.434 §6.4.2/§6.5.2 or TS 23.558 §6.3/§6.5 in each release.
  - **Concepts:** 12, by release. They cover the nine other SA6 application enablers (V2XAPP, UASAPP, SEALDD, NSCE, ADAES, PINAPP, spatial map and anchors, digital assets, AIMLE) at their architecture clause, and the 5GC side: edge computing (TS 23.501 §5.13), CAPIF support in the NEF (§6.2.5.1) and the EASDF (TS 23.548 §4.2).
  - **Not drawn:** the Rel-18 notification management, edge-cloud interworking and cloud reference points of TS 23.558 (NM, ECI, CLOUD), and the CAPIF authorization function, which TS 23.222 makes an internal entity of the CAPIF core function.
- **Catalogue:** a new area, Application enablement (SA6), with 15 specs: the three frameworks, the nine other enablers, and TS 24.558, 33.434 and 33.558. 25 earlier-release PDFs were fetched, so all of them have a clause index in every release, and their text is in the full-text index.
- **Copy citation:** a Copy button on each defining clause (functions, reference points, concepts, connections) and on the focused clause of a spec's clause list copies one line such as `3GPP TS 23.558 V17.14.0 (Rel-17), clause 6.5.2 "EDGE-1", p. 26, <ETSI link>#page=26`.
  - Where the browser refuses the clipboard API, it falls back to the copy command, and else shows the citation selected for Ctrl+C. Copying never navigates.
- **Abbreviations:** with the larger catalogue, ECI would have switched from "Earth-Centered Inertial" to "Edge and Cloud Interworking" (a tie in the catalogue). It keeps its 0.9.1 meaning, which 8 TS use against 3. Changing the tie-break for all abbreviations instead would have changed 56 existing meanings. Four others changed only in spelling (ADAES, BVLOS, SAn, WSDL).
- **No other changes:** compared with 0.9.1, the seven existing maps, all 243 existing reference points and 120 of the 121 existing functions are unchanged. The NEF only gains the new map in its map list.
- **Accuracy:** all 221 anchors of the new map are on the linked page of their release's PDF text. The sampled page check found 22,792 of 22,860 headings; the 25 new PDFs added 223 headings, all found, and the 68 misses are the same extraction artefacts as before.
- **Layout check:** in Rel-15 to Rel-19, no link crosses a node it does not end at, no labels overlap, every node sits in its region, and the relations graph of TS 23.558 has no overlapping nodes.
- **Figures:** 332 specs on the maps, 137 functions and 276 reference points. Ready in about 0.5 s, the same as 0.9.1; searches take 16–64 ms (15–49 ms for 0.9.1). The page is 9.6 MB.
- **Checks:** 179 functional checks (was 169).

## 0.9.1 · P2 · NTN links through the satellite system · 2026-11-03

The NTN map now shows, in every release, how its links pass through the satellite system.
- **NTN Gateway to the gNB and eNB on the ground (Rel-17):** two new lines that were missing in 0.8.0 and 0.9.0.
  - Without them the transparent architecture stopped at the gateway.
  - TS 38.300 Figure 16.14.1-1 and TS 36.300 Figure 4.12-1 draw these connections without an interface name. The map draws them the same way: a dash-dot line without a label, keyed in the legend as "Not a 3GPP interface".
  - Each line opens the clause of its figure in the chosen release (TS 38.300 §16.14.1, TS 36.300 §4.12). The cards of the NTN Gateway, the gNB and the eNB list them under "Other connections".
  - They are not reference points, so the interface list, the matrix and the counts leave them out (`connections` in the map file).
- **Satellite backhaul band (Rel-18):** it now also covers N4 and N9 of the UPF on satellite, which reach the ground over the same satellite link.
- **Feeder link band (Rel-19):** links from a regenerative payload to the ground carry a band keyed to TS 38.300 §16.14.1. These are N2 and N3 of the gNB on satellite, S1-MME and S1-U of the eNB on satellite, and Iq to the IMS-AGW on board. TS 38.300 Figure 16.14.1-2, TS 36.300 Figure 4.12-2 and TS 23.228 clause AE.2.1.1 NOTE 2 route them over the feeder link. The legend keys both bands with one swatch.
- **N19 between UPFs on different satellites (Rel-18):** a loop on the UPF on satellite, as TS 23.501 clause 5.43.3.1 allows for local switching.
- **Not drawn:** a line from the NTN Gateway to the 5GC or EPC. N2, N3 and S1 already join the payload to the core, and the feeder link band shows the path. IMS media between on-board IMS-AGWs over an inter-satellite link is IP routing outside 3GPP scope (TS 23.228 clause AE.2.1.1), so only the cards mention it.
- **Cards:** the gNB and eNB on the ground are subtitled "ground · TN & NTN". The NTN Gateway describes what it connects to with transparent and regenerative payloads. The UPF on satellite names N19 or N6 between satellites, and the ISL notes the IMS media it may carry.
- **Layout:** the transparent payload moved right by 40 px. In Rel-19 of 0.9.0 the "Service link" and "Feeder link" labels overlapped; the 0.9.0 layout check had missed this.
- **Search:** a query that names a reference point exactly, such as "N4" or "Iq", now lists it before functions whose description mentions it.
- **Accuracy:**
  - All 107 NTN anchors (100 in 0.9.0, plus the six connection anchors and the Rel-19 feeder link band) name a clause whose heading is on the linked page of that release's PDF text.
  - The clause index, full-text index, catalogue and abbreviations are identical to 0.9.0, so its page check still holds.
  - Compared with 0.9.0, only the items above changed.
- **Layout check:** in Rel-17, 18 and 19, no link or connection crosses a node it does not end at, no label overlaps another label or a node, and every subtitle fits its box.
- **Figures:** still 121 functions and 243 reference points. Ready in 0.47–0.50 s in the same run as 0.9.0. The page is 9.4 MB.
- **Checks:** 169 functional checks (was 162).

## 0.9.0 · P2 · NTN deployment options · 2026-11-03

- **IMS-AGW on satellite (Rel-19):** a new node on the NTN map, defined in TS 23.228 Annex AE (clause AE.2.1.1).
  - It sits on the satellite that hosts the gNB and the UPF. The media of UE-Satellite-UE calls stays on board.
  - It is reached from the UPF on satellite over N6, and controlled by the P-CSCF on the ground over Iq, through the feeder link.
- **Satellite backhaul (Rel-17):** a terrestrial gNB whose N2 and N3 run over a satellite backhaul. These links carry a translucent band, keyed in the legend to the defining clause of the chosen release: TS 23.501 §5.8.2.15 in Rel-17, §5.43 from Rel-18.
  - The satellite is drawn as transport, not as a 3GPP node.
  - The N3 link to the UPF on satellite now starts at this gNB and not at the gNB that serves the transparent payload, as TS 23.501 clause 5.43.2 describes.
- **Cards:**
  - The MME on satellite names the two Store and Forward models of TS 23.401 Annex O: a split MME (Model A), or a full EPC in each satellite (Model B).
  - The NTN Gateway notes that one gateway may serve several payloads, and one payload several gateways.
  - The transparent payload may fly on a satellite or on a HAPS. The on-board region is now labelled "satellite or HAPS".
- **New concepts:** four join the list, which now holds 30.
  - Earth-fixed, quasi-Earth-fixed and Earth-moving cells (TS 38.300 §16.14.1).
  - HAPS (TS 38.300 §3.2, from Rel-17).
  - UE-Satellite-UE in IMS (TS 23.228 Annex AE).
  - The Store and Forward models (TS 23.401 §O.2).
  - The feeder link switchover concept now explains soft and hard switchover.
- **Anchors:** an anchor may name a clause number prefix (`under`), for titles such as "Overview" that occur many times. A map may list `transport` links, drawn with a band behind them.
- **Figures:** 121 functions (was 119) and 243 reference points; the NTN map has 17 nodes.
- **Accuracy:**
  - All 100 NTN anchors were checked against the PDF text of their release, and each heading is on the linked page.
  - The sampled page check, at 8 clauses per PDF, found 22,569 of 22,637 headings. The misses are text extraction artefacts such as ™, ligatures and empty "Void" annexes.
  - Compared with 0.8.0, only the NTN map, the three NTN cards above and the links listed here changed.
- **Measured in Chromium:** the page is ready in 0.75–0.83 s (0.80–0.95 s for 0.8.0 on the same machine and run). The new searches take 5–34 ms. The page is 9.4 MB.
- **Checks:** 162 functional checks (was 153).

## 0.8.0 · P2 · NTN and satellite access · 2026-11-02

- **New map, NTN:** a seventh map shows satellite access in 5GS and EPS as a deployment view, following the overview figures of TS 38.300 clause 16.14.1 and TS 36.300 clause 4.12.
  - **Elements:** transparent NTN payload and NTN Gateway (Rel-17); gNB and eNB on the ground; UPF on satellite (Rel-18); gNB and eNB on regenerative payloads, the inter-satellite link, and the MME on board for Store and Forward (Rel-19).
  - **Links:** service link and feeder link, plus N2, N3, N4, N9 and S1 to the functions on board.
  - **Defining clauses:** every element opens its defining clause, in TS 38.300 §16.14, TS 36.300 §4.12, TS 23.501 §5.43 or TS 23.401 §4.13.9.
  - **Release order:** functions appear in the release that introduced them. Before Rel-17 the map is faded.
- **NTN concepts by release:** 26 key concepts are grouped by the release that introduced them, 18 in Rel-17, 5 in Rel-18 and 3 in Rel-19.
  - Examples: common TA and K_offset, ephemeris in SIB19, satellite RAT types, network-verified UE location, discontinuous coverage, satellite backhaul, UE-Satellite-UE, Store and Forward.
  - Each one opens its defining clause in the chosen release. Search lists them under **Concepts**, so "K_offset" or "ephemeris" lands on the clause.
- **Background studies:** ten NTN study reports, TR 38.811 to TR 23.700-29, are linked to the 3GPP archive. Their titles were checked on the 3GPP portal. They have no clause index, since ETSI does not publish them with page links.
- **NTN spec group:** eight RF and conformance specs join the catalogue: TS 38.101-5, 38.108, 38.181, 38.521-5, 36.102, 36.108, 36.181 and 36.521-4.
  - They have a clause index in every release they are published in; 12 more PDFs were fetched for Rel-17 and Rel-18.
  - Their text is searched. For example, "satellite-gateway" finds the definition in the Satellite Access Node specs.
- **Figures:** the catalogue holds 317 specs (was 309), 119 functions and 243 reference points. 2,501 ETSI PDFs are indexed with 505,998 clauses, and the full text covers 1,453 spec releases.
- **Accuracy:** all 85 NTN anchors were checked against the PDF text of their release, and each heading is on the linked page. The sampled page check found 11,920 of 11,956 headings. Compared with 0.7.0, no existing function or interface changed its anchors, description or home map.
- **Measured in Chromium:** the page is ready in 0.66–0.82 s, and search takes 16–39 ms per keystroke (median). The page is 9.4 MB.
- **Checks:** 153 functional checks (was 141).

## 0.7.0 · P2 · every TS of the 21 to 38 series · 2026-10-30

- **Coverage:**
  - The atlas lists all 1,381 TS that 3GPP publishes in Rel-15 to Rel-19 in the 21 to 38 series: the 309 specs of the maps, plus 1,072 more.
  - The navigator shows the new TS under **Other TS · by series**, in 17 series groups.
  - The Series view now also names the 21, 27 and 34 series.
- **Rel-19 clause index:** every TS published in Rel-19 now has one: 1,338 of 1,353 specs, with 218,648 numbered clauses.
  - The other 15 are PDFs over the 10 MB fetch limit: TS 25.331, 26.253, 26.501, 36.101, 36.133, 36.521-1, 36.521-3, 36.523-1, 37.571-1, 38.133, 38.508-1, 38.521-1, 38.521-4, 38.523-1 and 38.533. They open at the PDF cover.
- **Earlier releases:** in Rel-15 to Rel-18 the new TS open at the PDF cover for now. The exceptions are the 25 TS that ETSI did not publish in Rel-19: they have a clause index in their last release. The 309 specs of the maps keep their clause index in every release.
- **Titles:**
  - Every TS has a title, taken from its PDF cover.
  - For 16 specs whose PDFs are too large to fetch, the title comes from the 3GPP portal.
- **Index size:** 2,489 ETSI PDFs indexed (was 1,433) and 502,014 clauses with page links (was 351,649).
- **Page size and opening:**
  - The page data is stored gzipped (22.7 MB of JSON becomes 9.0 MB), so the page is 9.2 MB (was 14.1 MB).
  - The page unpacks the data with the browser's `DecompressionStream` while a short notice shows.
  - It is ready in 0.5–0.6 s in Chromium (was 0.8–0.9 s).
- **Faster search:**
  - Clause titles are searched through a word index. Each keystroke takes 13–40 ms (median, Chromium) against 77–106 ms in 0.6.0, over almost three times as many titles.
  - The index of a release is built when the search box opens (about 0.7 s for Rel-19).
  - Slow searches run once typing pauses.
- **Full-text scope:** full-text search still covers the 309 specs of the maps. The spec page of every other TS says that only its clause titles are searched.
- **Faster navigator:** it draws the rows of a group only when the group opens. Moving between items takes 55–176 ms (was 73–193 ms).
- **Abbreviations:** 4,807 terms (was 2,576). Where an abbreviation already had a meaning in the catalogue it keeps it: CM stays Connection Management, although the 28 series uses it for Configuration Management.
- **Stage labels:** new labels **Conformance test** (34 series, 36/37/38.5xx, and titles such as TS 31.121 and 31.122) and **Radio performance** (25/36/37/38.1xx). 37.4xx counts as RAN interface.
- **Fix:** the "All versions" links of multi-part specs now open the right ETSI folder (TS 38.101-1 is `13810101`).
- **Checks:** 141 functional checks (was 126), covering a new TS, a TS over the fetch limit, title search outside the catalogue and the series groups.

## 0.6.0 · P2 · full-text search · 2026-10-29

- Search reads the clause texts: a new group, **In the text**, lists the clauses whose text holds every word of the query in the chosen release, up to 3 per spec, with page links into that release's PDF. Examples: “T3512”, “maxNrofCellMeas”, “N32-f”.
- The text of all 1,433 indexed PDFs (214,593 pages) is indexed per clause, with the releases of a clause merged so that unchanged text is stored once. A word counts in a release only where that release's text has it.
- The ASN.1 definitions of TS 38.331 and 36.331 (unnumbered bookmarks) are searchable and shown under their clause.
- The 47 words found in more than 10 % of all clauses (such as “ue” and “network”) are left out of the text index; the palette names them when a query uses them.
- The page is 14.1 MB (was 6.6 MB), under the 16 MB artifact limit. The index is decoded on the first search (about 0.2 s).
- `scripts/fulltext.mjs` extracts the page text into the cache; the build indexes it (`scripts/fulltext-index.mjs`, `src/fulltext.js`) and keeps the index until its inputs change.
- 126 functional checks (was 117), including 300 words sampled from the PDF text.

## 0.5.0 · P2 · release changes · 2026-10-29

- New canvas layout **Changes** (`l=chg`): what a release added over the one before. A strip compares Rel-15 to Rel-19 at a glance; below it are the functions and reference points the release introduced (grouped by map), the specs first published and those no longer published, and a table of the clause changes of every spec.
- Clause changes per spec: added, removed, moved (same title at another number) and retitled clauses, read from the PDF bookmarks of both versions. Clicking a spec lists its changes with page links: new clauses open the newer PDF, removed ones the older PDF. Consecutive releases change 145 to 163 specs and add 4,380 to 7,634 clauses each.
- "Compared with" picks any earlier release, for example Rel-15 → Rel-19 (`b=15` in the link).
- The spec inspector sums up the changes since the previous release, and its clause list marks new and moved clauses.
- Six spec versions whose PDFs carry only top-level bookmarks (TS 38.460, 38.462, 38.463 and 31.122 in Rel-17, TS 31.121 and 31.122 against Rel-18) are flagged instead of reporting hundreds of removals.
- The comparison lives in `src/changes.js`, which the page and the build share; the build precomputes the counts for consecutive releases so the view opens at once.
- 117 functional checks (was 85).

## 0.4.0 · P2 · interface matrix and 4G → 5G view · 2026-10-28

- The canvas switches between **Map**, **Matrix** and **4G → 5G**; the choice is part of the link (`l=matrix`, `l=evo`), so back, forward and shared links keep it.
- **Matrix**: for the chosen map, a function × function table with the reference point(s) in each cell: 5G Core 44 functions and 114 reference points, RAN 15 / 20, Non-3GPP 19 / 25, EPS 30 / 62, IMS 22 / 27, CS & GPRS 13 / 31. It follows the release (later reference points are listed under the table) and the plane toggles in the legend. Clicking a header or a cell opens the function or reference point, marks its row, column or endpoints, and scrolls them into view.
- **4G → 5G**: 15 groups of EPC and 5GC functions with the combined interworking nodes of TS 23.501 clause 4.3, 29 EPS reference points with their 2G/3G predecessors and 5GS successors (for example Gn → S5-C → N16), the functions and reference points that exist on one side only, and the identifier table. A card links to the EPC interworking clause of TS 23.501 for the chosen release.
- Counterparts added: AUSF ↔ HSS, Xn ↔ X2-C / X2-U (the old "X2" did not name a reference point), Xn-C ↔ X2-C, Xn-U ↔ X2-U, NG-C ↔ S1-MME, NG-U ↔ S1-U, TNGF ↔ TWAN, DN ↔ PDN.
- In the matrix and 4G → 5G views the relations panel starts folded to give them the height; the map keeps its own setting.
- Fixes: a long relations title could widen the canvas over the inspector; on phones a folded relations panel collapsed the map to nothing.
- 85 functional checks (was 64).

## 0.3.0 · P2 · clause index in every release · 2026-10-28

- Every specification now has a clause index in every release it is published in: Rel-15 252 of 252, Rel-16 272 of 272, Rel-17 299 of 299, Rel-18 303 of 303, Rel-19 307 of 308. Before, Rel-15 to Rel-18 had one for 24 core specs only and the rest opened at the PDF cover. TS 25.331 Rel-19 is the only gap (over the 10 MB fetch limit); its Rel-15 to Rel-18 versions are indexed.
- 1,433 ETSI PDFs indexed (was 404) and 351,649 clauses with page links (was 144,737). Sampled page check: 12,825 of 12,853 headings found on the linked page; the misses checked by hand were on the right page with different heading text (for example "4." against "4").
- References and "Referenced by" now use each release's own clause 2, so older releases no longer borrow the Rel-19 list.
- The clause index is stored once per spec for all releases (shared titles, page steps per release), so the page shrank from 7.8 MB to 6.6 MB although it holds 2.4 times as many clauses.
- `scripts/todo.mjs` lists the PDFs still to fetch; `scripts/etsi.mjs` holds the ETSI numbering and release rules shared by the build and the list.

## 0.2.0 · P1 poster-level coverage · 2026-10-28

- 309 specifications (was 67): everything on the overall architecture poster, the NR/LTE/UTRA physical layer, the whole ETSI 29.5xx and 29.6xx range, and the protocol specs of every reference point drawn on the maps.
- Six linked maps: 5G Core, RAN, Non-3GPP, EPS, IMS, CS & GPRS. 113 functions and 240 reference points, each opening its defining clause in the chosen release.
- Radio interfaces (NR-Uu, LTE-Uu, Uu, Um) and RAN interfaces (NG-C/U, Xn-C/U, F1-C/U, E1, X2-C/U, S1-MME/U, Iub, Iur, Iu-CS/PS) with their protocol stacks.
- 5G Core completed to TS 23.501 clauses 4.2.7 and 6.2, plus MBS (TS 23.247) and ProSe (TS 23.304) functions.
- Spec pages: stage chain, same-group specs, the maps a spec appears on, folding of long reference lists, 3GPP archive link.
- 4G / 5G counterparts for reference points and functions, and a 4G to 5G identifier table.
- Navigator groups specs by system, series, working group or stage; legend toggles hide planes; selection zooms the map.
- Clause index for Rel-15 to Rel-18 extended to 24 core specs; 144,737 clauses with page links in total.
- Build writes a coverage audit and refuses to overwrite a released version.

## 0.1.0 · PoC · 2026-10-28

- 5G Core map with 36 functions and 58 reference points, 67 specifications, clause-level ETSI page links, release switch Rel-15 to Rel-19, search with abbreviation expansion. File: `3gpp-atlas.html`.
