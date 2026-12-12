# P2 step 3: release changes (v0.5.0)

A fourth canvas layout, **Changes**, shows what a release added over the one before: functions, reference points, specifications, and for every spec the clauses added, removed, moved or retitled. The layout is part of the link (`l=chg`); a comparison with an earlier release than the previous one adds `b=` (for example `#/?r=19&l=chg&b=15`).

## Done criteria

| Criterion | Result |
|---|---|
| Each release lists the functions and reference points it introduced | Met for Rel-16 to Rel-19 and for Rel-15 → Rel-19 (checked against the data in jsdom). Rel-15 lists the 5G System baseline |
| Each release lists the specs first published in it and the ones no longer published | Met; for example Rel-18 publishes TS 29.543, 29.548, 29.583, 29.585 and 29.586 for the first time, and TS 28.545 stops after Rel-17 |
| Every spec indexed in both releases is compared clause by clause | Met; changed specs are in the table and the rest are counted as unchanged |
| Every clause of both versions is counted exactly once | Met for every spec and every pair of consecutive releases (1,124 pairs) |
| The counts precomputed by the build match the page's own comparison | Met; both run the same file, `src/changes.js` |
| A spec's changes open the right PDF | Met; added, moved and retitled clauses open the newer version, removed ones the older version |
| Outlines that cannot be compared are flagged, not listed | Met for the six cases below |
| The inspector shows the changes too | Met; the spec card sums them up with a link to the view, and the clause list marks new and moved clauses |
| Comparing with any earlier release | Met; "Compared with" picks Rel-15 up to the release before |
| Checks | 117 of 117 pass in jsdom with no script errors (32 new) |
| Visual check | Built-in browser at 1440 × 900 in light and dark, and at phone width (375 × 812) |
| Earlier versions are kept | v0.1.0 to v0.4.0 files are untouched |

## How clauses are compared

The comparison reads the PDF bookmarks of the two versions, the same clause index the page uses for its page links. Numbered clauses are matched in four passes:

1. same number and title, ignoring case and spacing: unchanged;
2. the same title at another number, either under the same parent title or a title that occurs once in each version: moved;
3. the same number with another title: retitled, or made void when the new title is "Void";
4. the rest: added or removed.

Placeholders ("Void", "… (moved)") and the unnumbered front matter (foreword, history) are not listed. The comparison sees clause numbers and titles only, so a clause whose text changed under the same heading counts as unchanged.

## Counts between consecutive releases

| From → to | Specs compared | With clause changes | Clauses added |
|---|---|---|---|
| Rel-15 → Rel-16 | 252 | 163 | 7,634 |
| Rel-16 → Rel-17 | 268 | 159 | 6,120 |
| Rel-17 → Rel-18 | 298 | 155 | 6,246 |
| Rel-18 → Rel-19 | 300 | 145 | 4,380 |

Functions introduced: Rel-15 29 (the 5G System baseline), Rel-16 13, Rel-17 14, Rel-18 none, Rel-19 2 (EIF, AIOTF). Reference points: 46, 28, 44, 4 and 8.

Example, TS 23.501 Rel-17 → Rel-18: 158 clauses added (such as 5.4.13 for discontinuous satellite coverage), 20 moved (5.8.2.11 "Parameters for N4 session management" became 5.8.5, the change history went from annex M to annex R), 12 retitled (4.4.8 and 5.27 now include Deterministic Networking) and one removed.

## Outlines that cannot be compared

Some ETSI PDFs carry only top-level bookmarks in one release (for example clause "3 to 10 Void" and a single clause 11 for E1AP), so a clause comparison would report hundreds of removals that did not happen. When one version lists only top-level clauses and the other is at least twice as long, the spec is flagged and placed last in the table:

- Rel-16 → Rel-17: TS 38.460, 38.462, 38.463, 31.122
- Rel-18 → Rel-19: TS 31.121, 31.122

## Known limits

- Functions are counted from the maps. TS 23.501 clause 6.2.32 (TSN AF, Rel-17) is a function the maps do not draw, so it appears only as an added clause of TS 23.501.
- A function's release is the first release whose TS 23.501 clause 6.2 names it (otherwise the map data), so a function described elsewhere before its clause 6.2 entry counts from that entry.
