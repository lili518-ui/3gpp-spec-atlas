# P2 step 1: clause index in every release (v0.3.0)

Version 0.2.0 had a clause index for all specs in Rel-19 but for only 24 core specs in Rel-15 to Rel-18. In those releases every other spec, TS 38.331 among them, opened at the PDF cover. Version 0.3.0 closes that gap. The numbers below come from the build's audit file, `3gpp-atlas-v0.3.0.audit.json`.

## Done criteria

| Criterion | Result |
|---|---|
| Every spec has a clause index in every release it is published in | Met except TS 25.331 Rel-19, which is over the 10 MB fetch limit |
| PDFs over the fetch limit are listed | TS 25.331 Rel-19 only. Its Rel-15 to Rel-18 versions (8.5 to 9.6 MB) were fetched and indexed |
| Page numbers land on the right page | 12,825 of 12,853 sampled clause headings found on the linked page (99.8%) |
| The page does not grow out of hand | 6.6 MB, down from 7.8 MB, with 2.4 times as many clauses |
| Functional checks | 64 of 64 pass in jsdom, no script errors; new checks cover 29.504 Rel-16, 38.331 Rel-17 and clause tracking when switching 38.331 to Rel-16 |
| Earlier versions are kept | `3gpp-atlas-v0.2.0.html` and `3gpp-atlas.html` (v0.1.0) are untouched |

## Clause index by release

| Release | Specs published | With clause index |
|---|---|---|
| Rel-15 | 252 | 252 |
| Rel-16 | 272 | 272 |
| Rel-17 | 299 | 299 |
| Rel-18 | 303 | 303 |
| Rel-19 | 308 | 307 |

1,029 PDFs were added (1,433 in total) and none failed to fetch. Specs named by a function, reference point or protocol stack on the maps were fetched first (938), then the rest (91).

## Page check misses

The 28 sampled headings not found on their page come from 12 clauses, most of them repeated across releases. Five were opened by hand (TS 36.422 §4, TS 38.472 §4, TS 29.007 §14.2, TS 38.401 Annex B, TS 32.256 §6) and in each case the heading is on the linked page. The text check missed it because the body writes the heading differently from the bookmark: "4." for "4", a different trademark or quote glyph, or "Annex B:" before the title. The other seven were not opened; their headings contain the same kinds of text: an asterisk in "f1*", ligature quotes, "PS?CH" and annex titles.

## Storage

The clause index of a spec is stored once for all releases. A list of distinct clause entries (number, title, depth) is followed, per release, by delta pairs (index step, page step). The page expands a spec's index for a release when it is first shown.
