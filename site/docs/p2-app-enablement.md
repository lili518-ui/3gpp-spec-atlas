# P2 · App enablement map and citations (v0.10.0)

Version 0.10.0 adds a map of the application enablement layer that 3GPP SA6 specifies on top of the 5GS, and a Copy button for release-exact citations. Both came from feedback on the LinkedIn post that announced the atlas.

## Feedback and what was taken from it

- **"Keep the exact release, clause and version with each requirement" (a design-review user).** Taken as it is: the atlas already showed version, clause and page, but there was no way to carry them into a requirement or review document in one step. The Copy button does that.
- **"Start from the application enabler layer, not from TS 23.501" (a commenter working on service enablement).** Only part of it was taken:
  - The gap was real: none of the twelve SA6 enabler architectures was on a map, and they are written as functional entities, reference points and defining clauses, exactly like the existing maps. They now have their own map.
  - The atlas stays an architecture-to-clause navigator. The enabler map is one more entry point, not a replacement for the others.
- **Not taken:**
  - An automatic list of every normative and optional feature an enabler depends on. 3GPP publishes no machine-readable feature dependencies, and optionality is spread over "may" and "optional" in the procedures. Such a list would be guesswork and could not be tied to a page. At spec level the dependencies are already shown: every spec card lists its clause 2 references and the specs that reference it.
  - A "compliance percentage against 5QI". A 5QI identifies QoS characteristics (TS 23.501 §5.7.4); compliance is a property of an implementation, which a specification index has no data on.
  - Network resource models (TS 28.541) for each function. This would fit the atlas, but the Rel-19 PDF bookmarks of TS 28.541 lack the 5GC IOC clauses, so release-exact anchors are not yet possible. Left for a later evaluation.

## The map

The map takes the three framework architectures of SA6. The other nine enablers build on them and are listed as concepts.

| Framework | Functions | Reference points | From |
|---|---|---|---|
| CAPIF (TS 23.222) | API invoker, CAPIF core function (CCF), API exposing function (AEF), API publishing function (APF), API management function, resource owner function (Rel-18) | CAPIF-1 to CAPIF-8, and the "e" variants | Rel-15 |
| SEAL (TS 23.434), generic functional model | VAL client, SEAL client, VAL server, SEAL server, VAL user database | VAL-UU, VAL-PC5, SEAL-UU, SEAL-PC5, SEAL-C, SEAL-S, SEAL-E, SEAL-X, VAL-UDB | Rel-16 |
| Edge applications (TS 23.558) | AC, EEC, ECS, EES, EAS | EDGE-1 to EDGE-9 | Rel-17 |

- **Name:** the map uses 3GPP's own term. SA6 is "Application Enablement and Critical Communication Applications", and the specs speak of application enablement. "Service enablement" also names service activation in OSS/BSS, so it was not used.
- **Ids:** functions with an abbreviation in the specs (CCF, AEF, APF, AC, EEC, ECS, EES, EAS) are named by it, like AMF or SMF on the other maps, with the full name in the description. The API management function uses the id `API-MF`, because AMF is the 5GC function.
- **The "e" variants of CAPIF** connect the same functions across trust domains. They share the drawn line of their counterpart (`draw: false`, related), are listed in the matrix, and have their own card and clause.
- **Links to the 5GC:** EDGE-2, EDGE-7 and EDGE-8 end at the NEF, placed as context. TS 23.558 defines them towards "the 3GPP core network functions and APIs" and reuses 5GS or EPS interfaces. TS 23.501 §6.2.5.1 states that an NEF used for external exposure supports the CAPIF API provider domain functions; that relation is in the AEF card and the concepts, not drawn as a line.
- **Order:** the map is last in `data/topology.json`, so the home map of every existing reference point stays as it was.
- **Not drawn:** the Rel-18 NM, ECI and CLOUD reference points of TS 23.558, and the CAPIF authorization function, an internal entity of the CAPIF core function.

## Copy citation

The Copy button sits next to each defining clause: in the cards of functions and reference points, in the concept lists, in the "Other connections" rows, and on the focused clause of a spec's clause list. Only the focused clause carries it, so long clause lists stay light. It copies one line:

`3GPP TS 23.558 V17.14.0 (Rel-17), clause 6.5.2 "EDGE-1", p. 26, https://www.etsi.org/deliver/…/ts_123558v171400p.pdf#page=26`

- **Clipboard:** it uses the clipboard API inside the click. Where that is refused, as in some embedded browser views, it selects the citation in a field and uses the copy command. If that fails too, the field stays selected for Ctrl+C.
- **No navigation:** the button sits in rows that navigate, so the click handler handles it first and never navigates.

## Keeping the other maps unchanged

The user asked that the new map and the citation button break nothing. The release was compared with 0.9.1 item by item:
- **Unchanged:**
  - the seven existing maps;
  - all 243 existing reference points (anchors, links, home map, related items);
  - 120 of the 121 existing functions. The NEF only lists the new map among its maps.
- **Expected changes:** the 15 new catalogue specs moved out of the series groups of the other TS and gained earlier-release clause indexes.
- **Abbreviations:**
  - ECI would have flipped meaning because of a tie in the larger catalogue. It is pinned to its 0.9.1 meaning.
  - A general change of the tie-break was tested and rejected: it would have changed 56 meanings.

## Verification

- **Anchors:** all 221 anchors of the new map name a clause whose heading is on the linked page of that release's PDF text (`scripts/logic-check.mjs`).
- **Page check:** 22,792 of 22,860 sampled headings found; the 223 headings of the 25 new PDFs were all found.
- **Layout:** checked for each release, sampling every drawn path at 1 px steps.
  - No link crosses a node, no labels overlap, and every node sits in its region.
  - The relations graph of TS 23.558 has no overlapping nodes.
  - An offline replay of the router checks the same for all releases at once.
- **Citation:**
  - The logic check compares the citation of EDGE-1 in Rel-17 with the version in the data.
  - It also checks that a click does not navigate and that the fallback shows the citation.
  - In the built-in browser, the button copied the citation through the fallback.
