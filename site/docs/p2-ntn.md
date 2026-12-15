# P2 · NTN and satellite access (v0.8.0, v0.9.0, v0.9.1)

Version 0.8.0 adds non-terrestrial networks: a seventh map, an NTN spec group, NTN concepts by release, and the NTN study reports as background. Version 0.9.0 adds two deployment options to the map, the IMS-AGW on satellite and satellite backhaul. It also adds four concepts, and the cards now describe the other deployment options. Version 0.9.1 shows, in every release, how the links pass through the satellite system.

## The map is a deployment view

3GPP defines few new functions or reference points for NTN. Satellite access is mostly a way to deploy the existing RAN and core. The NTN map therefore shows where each function runs, on the satellite or on the ground, and how the links connect them. It follows the overview figures of TS 38.300 clause 16.14.1 and TS 36.300 clause 4.12.

| Element | What it is | Defined in | From |
|---|---|---|---|
| NTN payload (transparent) | Relays the radio signal between the service link and the feeder link | TS 38.300 §16.14 | Rel-17 |
| NTN Gateway | Earth station of the satellite system. TS 23.401 clause 4.13.9.1 notes that it is not specified by 3GPP. Connected to the gNB and eNB on the ground without an interface name (drawn from 0.9.1) | TS 38.300 §16.14 | Rel-17 |
| gNB on sat | Regenerative payload hosting a gNB; terminates Uu, NG and Xn | TS 38.300 §16.14 | Rel-19 |
| eNB on sat | Regenerative payload hosting an eNB; terminates Uu, S1 and X2 | TS 36.300 §4.12 | Rel-19 |
| UPF on sat | Edge computing and local switch over GEO satellite backhaul; UE-Satellite-UE communication from Rel-19 | TS 23.501 §5.43 | Rel-18 |
| MME on sat | On-board MME for Store and Forward satellite operation | TS 23.401 §4.13.9 | Rel-19 |
| IMS-AGW on sat | IMS-AGW on the satellite that hosts the gNB and UPF; reached over N6 from the UPF on board, controlled over Iq by the P-CSCF on the ground (added in 0.9.0) | TS 23.228 §AE.2.1.1 | Rel-19 |
| gNB with satellite backhaul | Terrestrial gNB whose N2 and N3 run over a satellite link to the 5GC (added in 0.9.0) | TS 23.501 §5.8.2.15, §5.43 from Rel-18 | Rel-17 |
| Service link, feeder link | UE to payload, and gateway to payload | TS 38.300 §16.14 | Rel-17 |
| ISL | Inter-satellite link between regenerative payloads; carries Xn or X2 | TS 38.300 §16.14 | Rel-19 |

- **Existing nodes and links:** the ground gNB and eNB, the 5GC and EPC nodes, and the N2, N3, N4, N9 and S1 links are the existing ones. The map adds links from them to the functions on board.
- **Release order:** each element appears in the release that introduced it. Before Rel-17 the whole map is faded.
- **Anchors from Rel-19:** an anchor may start at a release (`minRel`). For example, the gNB on sat only points to clause 16.14 from Rel-19, because the Rel-17 and Rel-18 versions of that clause do not describe regenerative payloads.
- **Satellite Access Node:** TS 38.108 defines it as a transparent payload, a satellite gateway and gNB functions. TS 36.108 also allows a regenerative payload with a satellite gateway. The RF specs are attached accordingly.

## Deployment options added in 0.9.0

A review of the NTN deployment options in the Rel-19 texts sorted them by one rule. An option is drawn only when it moves a 3GPP function or adds a link, is specified in a TS, and is something an operator plans for. Other options went into cards and concepts.

- **Drawn:**
  - **IMS-AGW on satellite.** Without it, UE-Satellite-UE showed only the UPF on board, not the IMS user plane that TS 23.228 Annex AE puts there. The N6 label follows TS 23.501: the UPF on board acts as UL CL and local PSA, and its N6 leads to the on-board AGW.
  - **Satellite backhaul with the UPF on the ground.** This is the most common use of satellites in mobile networks today, and 0.8.0 showed only the UPF on board. The satellite is transport here, not a 3GPP node, so the map adds no satellite node. Instead the N2 and N3 links of a terrestrial gNB carry a translucent band (`transport` in the map file), and the legend names the defining clause in the chosen release.
  - **UPF on satellite.** TS 23.501 clause 5.43.2 applies edge computing via a UPF on satellite when "the UE is accessing gNB with satellite backhaul". 0.8.0 drew that N3 link from the gNB serving the transparent payload; it now starts at the gNB with satellite backhaul.
- **In cards and concepts:**
  - **Store and Forward models** (TS 23.401 Annex O, informative): Model A splits the MME into an on-board part (S1 and NAS) and a ground part (S6a, S11, T6a, SGd and the other interfaces); Model B puts a full EPC in each satellite.
  - **Earth-fixed, quasi-Earth-fixed and Earth-moving cells** (TS 38.300 §16.14.1). These are RAN behaviour, not topology.
  - **HAPS** (TS 38.300 §3.2, from Rel-17). It has the same architecture as a satellite, with the payload on an airborne vehicle at 8 to 50 km.
  - **Gateways:** one gateway may serve several payloads and one payload several gateways; soft and hard feeder link switchover.
- **Left out:**
  - **Orbits as separate nodes.** The architecture is the same; the satellite RAT types concept covers them.
  - **UE types** such as handheld, IoT and VSAT. Their RF specs are in the NTN group.
  - **A gNB-DU on board with the gNB-CU on the ground.** Up to Rel-19, TS 38.300 describes the regenerative payload as hosting a whole gNB.
  - **Air-to-ground networks.** TS 38.300 §16.19 defines them as ground-based gNBs, so they are not NTN.

## Links through the satellite system (0.9.1)

A user review found that the NTN Gateway had no line to the gNB on the ground, so the Rel-17 transparent architecture stopped at the gateway. Every link that passes through the satellite system was then checked against the Rel-17 to Rel-19 texts, one rule per kind of link:

| Kind | Drawn as | Links | From | Defined in |
|---|---|---|---|---|
| Connection the specs draw without a name | Dash-dot line, no label | NTN Gateway to the gNB and to the eNB on the ground | Rel-17 | TS 38.300 Figure 16.14.1-1, TS 36.300 Figure 4.12-1 |
| Logical link over a satellite backhaul | Band under the link | N2 and N3 of the gNB with satellite backhaul; N4 and N9 of the UPF on satellite (added in 0.9.1) | Rel-17, Rel-18 | TS 23.501 §5.8.2.15, §5.43 |
| Logical link over the feeder link | Band under the link | N2 and N3 of the gNB on satellite, S1-MME and S1-U of the eNB on satellite, Iq to the IMS-AGW on board | Rel-19 | TS 38.300 Figure 16.14.1-2, TS 36.300 Figure 4.12-2, TS 23.228 §AE.2.1.1 NOTE 2 |
| Reference point between satellites | Loop on the node | N19 between UPFs on different satellites | Rel-18 | TS 23.501 §5.43.3.1 |

- **Logical lines stay end to end.** NR-Uu, N2, N3 and S1 are drawn between their real endpoints, as the specs do. The band shows the satellite path they take, so the map needs no extra line from the NTN Gateway to the 5GC or EPC.
- **Connections are not reference points.** They are listed under `connections` in the map file. The interface list, the matrix and the counts leave them out. The cards of their two ends list them under "Other connections", with the clause of the figure that draws them.
- **Left out:** IMS media between on-board IMS-AGWs over an inter-satellite link. TS 23.228 clause AE.2.1.1 calls it IP routing outside 3GPP scope, so only the IMS-AGW and ISL cards mention it. N6 between UPFs on different satellites is named on the UPF card, next to N19.
- **Checked and not missing:**
  - EPS has no satellite backhaul clause; TS 23.401 covers satellite access, Store and Forward and the regenerative payload's S1 (§4.13.11).
  - 5GS has no Store and Forward in Rel-19.

## NTN spec group

Eight RF and conformance specs joined the catalogue: TS 38.101-5, 38.108, 38.181, 38.521-5, 36.102, 36.108, 36.181 and 36.521-4.
- **Clause index:** they have one in every release they are published in, from Rel-17 or Rel-18. That took 12 more PDFs.
- **Full text:** they are now in the full-text index.
- **Already in the catalogue:** the NTN content of the core specs was already indexed in every release. This covers TS 23.501, 23.401, 38.300, 36.300, 38.331, 38.321, 24.501, 24.301, 38.413, 22.261, 32.255, 28.540 and others.

The candidates came from a scan of every indexed clause title for satellite, NTN, non-terrestrial, ephemeris, feeder link and similar words. That scan found 91 specs. GNSS positioning ("satellite constellation", "ephemeris and clock models") and the protection of the Earth Exploration Satellite Service are not NTN, and were left out.

## Concepts and background

- **Concepts:** 26 concepts are anchored by their clause title and grouped by the release that introduced them: 18 in Rel-17, 5 in Rel-18 and 3 in Rel-19. Examples are common TA and K_offset, ephemeris in SIB19, satellite RAT types, network-verified UE location, discontinuous coverage, satellite backhaul, UE-Satellite-UE and Store and Forward. Each opens its defining clause in the chosen release; satellite backhaul, for instance, is TS 23.501 §5.8.2.15 in Rel-17 and §5.43 from Rel-18. Search lists them under **Concepts**.
- **Background:** ten study reports are listed with links to the 3GPP archive: TR 38.811, 38.821, 22.822, 23.737, 36.763, 38.863, 38.882, 23.700-28, 22.865 and 23.700-29. Their titles were checked on the 3GPP portal. ETSI does not publish these TRs with page links, so they have no clause index.

## Verification

- **Anchors:** each NTN anchor, meaning every concept, function on the NTN map, link, transport band and connection in every release, names a clause whose heading appears on the linked page of that release's PDF text. That is 85 anchors in 0.8.0, 100 in 0.9.0 and 107 in 0.9.1. `scripts/logic-check.mjs` checks this.
- **Layout:** the positions are checked for every release by sampling each drawn path at 1 px steps. No link crosses a node it does not end at, no link label overlaps another label or a node, and every subtitle fits its box. The 0.9.0 check missed one overlap in Rel-19, "Service link" with "Feeder link". 0.9.1 fixes it by moving the transparent payload 40 px to the right.
- **Page check:** the sampled check of all 2,501 PDFs found 11,920 of 11,956 headings on the linked page. The only new miss is an empty annex ("§E Void") in TS 38.521-5 Rel-18.
- **Full text:** "satellite-gateway" finds the definition clause of the six Satellite Access Node and UE RF specs, and "FR1-NTN" finds TS 38.101-5, 38.108 and 38.181.
- **No other changes:** compared with 0.7.0, no existing function or interface changed its anchors, description or home map.
