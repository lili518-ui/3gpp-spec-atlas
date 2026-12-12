# P2 step 2: interface matrix and 4G → 5G view (v0.4.0)

Two new canvas layouts sit next to the map: **Matrix** shows which reference point joins each pair of functions on a map, and **4G → 5G** shows the EPS and 2G/3G counterparts of 5GS functions, reference points and identifiers. The layout is part of the link (`l=matrix` or `l=evo`).

## Done criteria

| Criterion | Result |
|---|---|
| Each map's matrix holds every reference point between its functions | Met for all six maps (checked against the data in jsdom) |
| The matrix follows the release and the legend's plane toggles | Met; reference points from a later release are listed under the table |
| Headers and cells open the function or reference point and mark it | Met; the selection's row, column or endpoints are marked and scrolled into view |
| 4G → 5G lists every counterpart between generations | Met for functions and reference points. Two links are left out by design: PSA-UPF is a role of the UPF, and NWt ↔ NWu joins two 5G reference points |
| 4G → 5G shows the identifiers and links the interworking clause | Met; the card opens TS 23.501 "Interworking with EPC" in the chosen release |
| The layout survives navigation | Met; links, back and forward keep it, and the Map button returns with the selection kept |
| Checks | 85 of 85 pass in jsdom with no script errors (21 new) |
| Visual check | Built-in browser at 1440 × 900 and at phone width (375 × 812) |
| Earlier versions are kept | v0.1.0 to v0.3.0 files are untouched |

## Matrix size per map (Rel-19)

| Map | Functions with a reference point | Reference points |
|---|---|---|
| 5G Core | 44 | 114 |
| RAN | 15 | 20 |
| Non-3GPP | 19 | 25 |
| EPS | 30 | 62 |
| IMS | 22 | 27 |
| CS & GPRS | 13 | 31 |

A reference point is in a map's matrix when both of its ends are placed on the map and at least one of them belongs to that map (the same rule the map uses to draw lines). Peer nodes in another network, such as the SEPP of the peer PLMN for N32, count as ends and are shown in italics, as are functions placed on the map as context from another system. "Show functions without reference points" adds the remaining nodes. Reference points to any function (N18 from the UDSF) are listed under the table.

## 4G → 5G content (Rel-19)

- 15 function groups, for example MME → AMF, SGW-C + PGW-C → SMF, HSS → AUSF + UDM, PDN → DN. The interworking column names N26 and the combined nodes SMF + PGW-C, UPF + PGW-U, PCF + PCRF and UDM + HSS from TS 23.501 clause 4.3.
- 29 EPS reference points with their 5GS successors and, where they exist, 2G/3G predecessors: Gn → S5-C → N16, Gp → S8 → N32, Gi → SGi → N6, Gs → SGs → N20.
- Functions new in 5GC (42) and only in EPC (6), and reference points new in 5GS (101) and without a 5G counterpart (60). A function is EPC-only when it has neither a 5G counterpart nor a 5G reference point, so a shared access network such as untrusted non-3GPP access is not listed.
- The 11 identifier pairs (IMSI → SUPI, GUTI → 5G-GUTI, APN → DNN and others).

## Data changes

Counterparts added so that the view is complete: AUSF ↔ HSS, Xn ↔ X2-C / X2-U, Xn-C ↔ X2-C, Xn-U ↔ X2-U, NG-C ↔ S1-MME, NG-U ↔ S1-U, TNGF ↔ TWAN and DN ↔ PDN. The Xn entry had two `counterpart` keys; the later one ("X2") named no reference point and won, so Xn showed no counterpart before.
