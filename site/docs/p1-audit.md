# P1 audit: v0.2.0

This report checks version 0.2.0 of the atlas against the design plan and the P1 scope ("cover everything on the overall architecture poster, plus the Rel-18/19 additions, reference graph, term table, filters and routing"). The coverage numbers come from the build's audit file, `3gpp-atlas-v0.2.0.audit.json`, written next to the page.

## Done criteria

| Criterion | Result |
|---|---|
| Every valid spec number on the poster is in the atlas | 243 of 243. The poster also names TS 23.168 and TS 38.475, which ETSI does not publish (see below). |
| Every spec has ETSI versions for Rel-15 to Rel-19 | 309 of 309 |
| Every spec has a clause index for its latest release | 308 of 309. TS 25.331 exceeds the 10 MB fetch limit and opens at the cover. |
| Core specs have a clause index in every release they exist in | 24 of 24 (the 15 PoC core specs plus 23.401, 24.301, 29.274, 23.228, 24.229, 36.300, 38.300, 36.413, 23.002) |
| Every spec is reachable from at least one architecture map | 309 of 309 (through a function, a reference point, a protocol stack or the map's document list) |
| Every function and reference point opens its defining clause | 113 of 113 functions, 240 of 240 reference points |
| Every network function in TS 23.501 clause 6.2 is on the 5G Core map | Yes, including TNGF, W-AGF, TWIF, NSWOF and the Rel-19 EIF |
| Every reference point in TS 23.501 clause 4.2.7 is on a map | Yes (N16a, N19, N24, N27, N31, N38, N41 to N43, N50, N57, N60, N88a, N96, N97, N99, N110 to N114, Y1 to Y5, Yt, NWt and Ta were missing in the PoC) |
| Page numbers land on the right page | 3,430 of 3,432 sampled clause headings found on the linked page |
| Functional checks | 61 of 61 pass in jsdom, no script errors |
| Earlier versions are kept | `3gpp-atlas.html` (v0.1.0) is untouched; the build refuses to overwrite a released version |

## Spec coverage

| Source | Specs |
|---|---|
| On the poster and valid | 243 |
| Added for TS 23.501 completeness and the ETSI 29.5xx / 29.6xx range (MBS, ProSe, EIF, ambient IoT, SCP, IP-SM-GW, application enablers) | 27 |
| Protocol specs of reference points drawn on the maps (SWx/S6b TS 29.273, Cx/Dx TS 29.229, Sh TS 29.328, Mn, Mp, Iq, Ix, Sv, T6a, S6t, SLs, SLg, SLh, RANAP, MGCF interworking, non-3GPP NAS) | 16 |
| NR, LTE and UTRA physical layer specs (the poster writes "38.21x", "36.21x", "25.21x") | 13 |
| Idle mode and UE capability specs for NR and LTE | 4 |
| Stage 2 for MBS (23.247) and cell broadcast (23.041) | 2 |
| F1-U and Xn-U user plane protocol (38.425) | 1 |
| From the PoC, not on the poster (24.502, 29.598, 33.535) | 3 |
| **Total** | **309** |

Corrections to the poster:

- **TS 23.168** has no ETSI folder. The architecture it labels (CBC, SBc, ETWS) is specified in TS 23.041, which the atlas includes.
- **TS 38.475** has no ETSI folder. The F1-U user plane uses TS 38.425 (NR user plane protocol), which the atlas includes.
- **TS 29.527** appears in the ETSI 29.5xx range but only as a Rel-8 document, so it is left out.
- **TS 28.545** has no Rel-18 or Rel-19 publication; it shows as absent in those releases.

## Architecture coverage

Six maps share one set of 113 functions and 240 reference points. A function placed on several maps (HSS, UE, AMF, PCRF and others) is one entity, so its page lists every reference point it has on any map.

| Map | Nodes | Reference points | Endpoints taken from |
|---|---|---|---|
| 5G Core | 50 | 114 | TS 23.501 §4.2.7 and §6.2, TS 23.247 §5.3.1, TS 23.304 §4.2.5, TS 23.273 |
| RAN | 15 | 18 | TS 38.401 §6 and §10, TS 38.300, TS 37.340, TS 36.401, TS 25.401 |
| Non-3GPP | 19 | 24 | TS 23.501 §4.2.8, TS 23.402 §4.4.1 |
| EPS | 30 | 50 | TS 23.401 §4.2.3, TS 23.214, TS 23.682 §4.3.2, TS 23.203 |
| IMS | 22 | 26 | TS 23.002 §4a.7 and §6a.7, TS 23.228 |
| CS & GPRS | 13 | 23 | TS 23.002 §4 to §7, TS 23.060, TS 23.205 |

Fourteen reference points have no Stage 3 specification in the atlas because 3GPP leaves them out of scope or specifies them elsewhere: N6mb, Nmb9, PC1, Y1, Y4, Y5, Yt, Ta, SWn, S2c, Gxb, Sp, Ns and Mb. Each still opens its defining clause.

## Design plan audit

| Plan item | Status in v0.2.0 |
|---|---|
| Linked map, relations graph, inspector and global search | Done |
| Navigator by system, stage and spec; by series; by working group | Done. The Specs tab groups by System, Series, WG or Stage. |
| Navigator by function | Done (Functions tab, grouped by domain) |
| Relation: defines | Done (defining clause per function and reference point, per release) |
| Relation: stage chain | Done (Stage 1, 2 and 3 neighbours on each spec page) |
| Relation: family | Done (same group) |
| Relation: normative references | Done (both directions) |
| Relation: 4G / 5G counterpart | Done for reference points and functions, plus the 4G to 5G identifier table |
| Relation: shared protocol | Done ("Shares a specification with") |
| Focus and context | Done; selecting an item now also zooms to it |
| Semantic zoom | Labels hide when zoomed out; region frames group functions by system |
| Collapsible, ranked relation lists | Done (long lists fold after the first entries) |
| Global filters | Release, map, representation (service-based or reference points) and the plane toggles in the legend |
| Hash routing, breadcrumbs, hover cards, keyboard | Done, including `[` and `]` for back and forward |
| Search L1 to L3 (entities, clause titles, abbreviations) | Done |
| Fallback to 3GPP when ETSI lacks a spec | A "3GPP" button on each spec opens its 3GPP archive folder |
| Protocol line styles | Service-based bus, dashed user plane, dotted radio; Diameter is not styled separately |
| Search L4 (full text), interface matrix, pin tray, 4G to 5G evolution view, per-release change view | Deferred to P2, as planned |
| Technology | Vanilla JavaScript in one file instead of Svelte and Vite: no build dependencies and the same offline single-file result |
| One-command refresh | Not possible: ETSI refuses scripted downloads, so PDFs are fetched one by one through Claude's WebFetch tool |

## Known limits

- Rel-15 to Rel-18 have a clause index only for the 24 core specs; other specs open at the PDF cover in those releases.
- Map layouts were checked visually at fit and selection zoom in a 1280 × 800 browser window. At fit, the larger maps are small enough that reference point labels hide; they appear when a function or reference point is selected or when zooming in.
- Release of introduction is derived from TS 23.501 for 5G items; items that predate Rel-15 show "Before Rel-15" rather than the release they first appeared in.
