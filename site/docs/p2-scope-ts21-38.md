# P2 · Scope of every TS in the 21 to 38 series

Measured on 2026-10-29, against version 0.6.0 (309 specifications, 1,433 PDFs, 14.1 MB page). This is the last P2 item: deciding whether the atlas should cover every 3GPP TS of the 21 to 38 series, and how. Nothing was built for it yet; the figures below are counts and estimates.

## Method

- **Spec lists.** The 3GPP folders `https://www.3gpp.org/ftp/Specs/latest/Rel-NN/<series>_series/` list the latest version of every spec in a release. They were read for Rel-15 to Rel-19 and all 18 series (plain HTTP clients get 403, so with WebFetch) and saved in `cache/3gpp/latest/Rel-NN.txt` in the work folder. The Rel-19 list keeps the zip size of each spec. The 30 series is empty in every release.
- **TS or TR.** Numbers xx.8yy and xx.9yy are TRs; xx.7yy are TRs as well (study and band combination reports), except 28.7yy, which are TS. ETSI confirms this: `etsi_ts/128700_128799/` lists TS 128 701 to 128 753, while `etsi_ts/138700_138799/`, `etsi_ts/133700_133799/` and `etsi_tr/123700_123799/` do not exist. ETSI publishes the xx.9yy TRs, not the 7yy and 8yy ones.
- **3GPP against ETSI.** For the 309 specs in the atlas, ETSI has a version in every release where 3GPP lists one, with a single exception (TS 32.256 Rel-15). The 3GPP lists are therefore a good stand-in for what ETSI publishes.
- **Pages.** The pages of a PDF not fetched yet are estimated from the zip size of its Rel-19 Word file, calibrated on the 307 Rel-19 PDFs already indexed. Two models bracket the result: a fit on logs, `pages = 0.376 × KB^0.843` (zip size capped at 20 MB), and the median of 0.145 pages per KB (capped at 30 MB). Older releases are scaled by the ratio seen in the indexed specs: Rel-15 0.63, Rel-16 0.73, Rel-17 0.82 and Rel-18 0.92 of the Rel-19 page count.
- **Page size.** Each data section of the 0.6.0 page is scaled: the clause index and the full-text index by pages, the catalogue and references by the number of specs. Gzip ratios were measured on the 0.6.0 data: clause index 6.4, full-text index 1.7, catalogue 9.5, references 14.
- **Script.** `node scripts/scope.mjs [--json] [--linear] [--skip-tests]` repeats the measurement. The default is the log model, `--linear` the median model, and `--skip-tests` leaves out the conformance test specs.

## How many specifications

| Release | TS | TR 9xx (on ETSI) | TR 7xx/8xx (not on ETSI) |
|---|---:|---:|---:|
| Rel-15 | 1,086 | 153 | 112 |
| Rel-16 | 1,165 | 159 | 141 |
| Rel-17 | 1,252 | 166 | 156 |
| Rel-18 | 1,322 | 189 | 177 |
| Rel-19 | 1,353 | 208 | 128 |

Over the five releases there are **1,381 TS**. The atlas has 309 of them, so **1,072 are new**. Another 217 TRs numbered 9xx are on ETSI (TR 21.905 Vocabulary and TR 38.901 channel models, for example). They are outside "TS 21–38" and are not counted below.

| Series | TS | New | PDFs to fetch | Pages to fetch (thousands) | Over 10 MB |
|---|---:|---:|---:|---:|---:|
| 21 | 5 | 5 | 25 | 0.2–0.3 | 0 |
| 22 | 87 | 84 | 402 | 9.0–9.6 | 0 |
| 23 | 130 | 99 | 440 | 61–80 | 0–1 |
| 24 | 142 | 115 | 497 | 28–31 | 0 |
| 25 | 87 | 74 | 371 | 24–29 | 0 |
| 26 | 119 | 116 | 497 | 87–162 | 27–31 |
| 27 | 7 | 7 | 35 | 1.6 | 0 |
| 28 | 133 | 123 | 542 | 21–22 | 0 |
| 29 | 187 | 58 | 251 | 11–12 | 0 |
| 31 | 20 | 15 | 67 | 4.3–5.2 | 0 |
| 32 | 146 | 128 | 622 | 25–26 | 0 |
| 33 | 67 | 61 | 244 | 15–19 | 0 |
| 34 | 13 | 13 | 46 | 10–15 | 0–2 |
| 35 | 31 | 28 | 97 | 0.8–1.0 | 0 |
| 36 | 80 | 56 | 247 | 52–100 | 19–27 |
| 37 | 40 | 38 | 157 | 17–22 | 0 |
| 38 | 87 | 52 | 205 | 78–142 | 17–27 |
| **All** | **1,381** | **1,072** | **4,745** | **445–676** | **63–88** |

Notes on the table:
- The 25 series also counts TS 25.331 Rel-19, the one PDF missing today.
- The pages of the 26 series are overstated. Its codec zips (TS 26.074, 26.174, 26.258, 26.274) mostly hold C code and test vectors, which ETSI publishes beside the PDF, not in it.
- Sixty of the TS are multi-part, such as 38.101-1 and 36.521-3.

## What fetching would take

| Item | Count or size |
|---|---|
| Spec-release PDFs | 6,178 |
| Already indexed | 1,433 |
| **To fetch** | **4,745** (Rel-15 834, Rel-16 893, Rel-17 953, Rel-18 1,019, Rel-19 1,046) |
| Download | about 4.2–4.6 GB (D: has 290 GB free) |
| Over the 10 MB WebFetch limit | 63–88 PDFs of 16–24 specs |
| ETSI version listings | 1,072, one per new spec |

- **What fetching would take.** Each PDF and each listing is one WebFetch call. The earlier runs added about 600 to 1,500 PDFs an hour to the cache, judging by file times, so the PDFs alone are roughly 3 to 8 hours of fetching spread over several sessions. The listings could mostly be skipped by building each URL from the 3GPP version number and falling back to the listing when ETSI does not have that version yet.
- **PDFs over the 10 MB limit.** These are the RAN4/RAN5 test and RRM specs and a few codec specs: TS 36.133, 38.133, 36.508, 38.508-1, 36.521-1, 36.521-3, 36.523-1, 36.523-3, 38.521-1, 38.521-2, 38.521-4, 38.523-1, 38.523-3, 38.533, 34.123-3, 23.284, 26.074, 26.174, 26.253, 26.258, 26.274, 26.406, 26.445 and 26.501. Like TS 25.331 Rel-19 today, they would open at the PDF cover only, with no clause index.
- **Multi-part numbers.** `scripts/etsi.mjs` did not map multi-part numbers when this was written. It does now: TS 38.101-1 is ETSI TS 138 101-1, in the folder `13810101`.
- **Text cache.** It would grow from 1.4 GB to about 4–6 GB. The full-text index build holds all text in memory and needed a 16 GB heap at today's size, so indexing three to four times the text needs a build that works in shards.

## How large the page would get

The clause index would hold about 1.1 to 1.5 million clause rows instead of 0.35 million, from about 0.66 to 0.89 million pages instead of 0.21 million.

| Option | What the page holds | Estimated size | Fits one 16 MB file |
|---|---|---:|---|
| A | Everything as built today (plain JSON data) | 43–57 MB | No |
| A′ | Everything, data stored gzipped in the page | 22–30 MB | No |
| **B** | **Clause index for all 1,381 TS; full text for today's 309 specs; data gzipped** | **10.2–11.4 MB** | **Yes, with 4.6–5.8 MB left** |
| B′ | As B, plain JSON | 28–34 MB | No |
| C | Page plus one data file per series, everything included | 22–30 MB in all; largest file 6–10 MB plain | Each file yes, but the deliverable becomes a folder |
| D | New specs as catalogue rows only (title, versions, link to the cover) | 15.2 MB | Barely, and no clause links for 1,072 specs |

- **Gzip and full text.** Gzip shrinks the clause index more than sixfold but the full-text index only 1.7 times, because the full-text index is already a dense encoding. Full text for all 1,381 TS therefore needs 20 to 24 MB even when packed, so it does not fit one file in any option.
- **Room left in B.** The 4.6–5.8 MB left in option B would take the full text of roughly 130,000 to 175,000 more pages, keeping 1 MB spare. A packed page of text costs about 27 bytes. That is enough for the rest of the 23, 24, 29 and 33 series, for example.
- **Packed data on file://.** Gzipped data would be unpacked in the browser with `DecompressionStream`, which also works for a page opened from disk.
- **Option C limits.** An artifact may hold up to 511 files and 256 MB per version, at most 16 MB per file and 64 MB per publish. A page opened from disk cannot `fetch()` its own data files, so it would load them as scripts.
- **Without conformance test specs.** Leaving out the 56 new 34, 36.5xx, 37.5xx and 38.5xx specs (`--skip-tests`) lowers the fetch to 4,535 PDFs and option B to 9.7–10.4 MB. It also halves the PDFs over the fetch limit, to 34–42.

## Opening and searching a larger page

Measured on 2026-10-29 in the built-in browser (Chromium) on a 12-core, 32 GB PC, with the page served from localhost. The large page is a copy of 0.6.0 padded with three more copies of its data, which the page parses and keeps, so it is 56 MB like option A. Its own search still runs over the 0.6.0 data.

| Measure | 0.6.0 (14.1 MB) | Padded copy (56 MB) |
|---|---:|---:|
| Page ready (`domInteractive`) | 0.78–0.89 s | 1.2–1.6 s |
| Parsing the data as plain JSON | 0.04 s | 0.30 s |
| Unpacking the same data stored gzipped (29 MB as base64) | — | 1.7 s (base64 0.06 s, gunzip 1.2 s, parse 0.42 s) |
| JS heap held by the parsed data | 31 MB | 123 MB |
| Search, per keystroke while typing | 77–106 ms | 96–133 ms |

- **Gzip costs time only when the page opens.** Once unpacked, the data in memory is the same as with plain JSON, so map operations and both searches run at the same speed. Option A′ would open about 1.4 s later than option A and gain nothing but a smaller file, since neither fits a 16 MB artifact.
- **Search would be slower, and gzip is not the cause.** Title search scans every clause of the chosen release, and full-text search walks the posting lists of the query words. Both grow with the indexed text, three to four times today's. At full scale this is roughly 200 to 400 ms per keystroke (an estimate scaled from the table, not measured), against about 80 ms today, and the first search, which builds the clause list, would take about 1 s instead of 0.3 s. Keeping search smooth would need three changes: search once typing pauses, run the full-text part in a background worker, and index clause titles by word instead of scanning them.
- **Option A is local only.** A 43–57 MB page cannot be published as an artifact (16 MB per file). It opens fine from disk, but most mail systems reject attachments over 20–25 MB.

## Recommendation

- **Option B.** Keep one offline HTML file. Give every TS of the 21 to 38 series its clause index in every release, store the page data gzipped, and keep full-text search for today's 309 specs. Spend the remaining room on the full text of further series, chosen by use.
- **Fetch by release.** Start with Rel-19 (1,046 PDFs), then Rel-18 to Rel-15 (3,699).
- **Option C instead,** if full-text search over every TS matters more than having a single file.

The fetching is the same for B and C, since both need every PDF for the clause index. Only the packaging differs, so that choice can wait until the PDFs are in.

## Decision and progress

Option B was chosen on 2026-10-29, fetching Rel-19 first.

**Listings, done 2026-10-30.** ETSI version listings exist for all 1,381 TS. Every one of them has an ETSI folder.

**Rel-19, done 2026-10-30.** Of the 1,353 TS in the 3GPP Rel-19 list:

| Result | TS |
|---|---:|
| Extracted, with title and clause outline | 1,337 |
| PDF over the 10 MB fetch limit | 15 |
| Not on ETSI in Rel-19 yet (TS 22.368; ETSI's latest is 18.0.1) | 1 |
| Missing | 0 |

- **One extra extract.** ETSI also publishes TS 31.213 V19.0.0, which the 3GPP Rel-19 list does not include. That gives 1,338 Rel-19 extracts covering 134,931 pages.
- **Over the limit.** These are TS 25.331, 26.253, 26.501, 36.101, 36.133, 36.521-1, 36.521-3, 36.523-1, 37.571-1, 38.133, 38.508-1, 38.521-1, 38.521-4, 38.523-1 and 38.533. Twelve of the 24 specs estimated above stayed under 10 MB in Rel-19 and were extracted, among them TS 36.508, 34.123-3, 23.284 and the codec specs 26.074, 26.174, 26.258, 26.274, 26.406 and 26.445. TS 36.101 and 37.571-1 were over the limit without being on that list.
- **Titles of the oversize specs.** Their titles come from the 3GPP portal and are kept in `cache/3gpp/titles.tsv`. The portal title of TS 25.331 matches its extracted Rel-18 title word for word.
- **Cache size.** The PDF cache now holds 2,464 PDFs in 3.6 GB.

**Version 0.7.0, built 2026-10-30.** This is option B with the Rel-19 data.

- **Contents:** the page lists all 1,381 TS. The 1,072 new ones are in 17 series groups.
- **Size:** it is 9.2 MB, with the data gzipped (22.7 MB of JSON becomes 9.0 MB).
- **Untitled specs:** 27 TS had no Rel-19 PDF on ETSI. Their last-release PDFs were fetched for titles: 25 fitted the limit, and TS 34.121-1 and 34.123-1 did not.
- **Measured in Chromium** on the same PC as above:
  - ready in 0.48–0.61 s;
  - title search 13–40 ms per keystroke (median), 255 ms at worst for a one-letter query;
  - building the Rel-19 title index when the search box opens: about 0.7 s;
  - moving between items 55–176 ms;
  - JS heap 123 MB after a search.
- **Page check:** the sampled page check found 11,863 of 11,898 headings on the linked page. The misses checked were headings written differently on the page ("1. Scope") or bookmarks with broken characters.

**Still to do:**
- Fetch Rel-18 to Rel-15 for the other TS: 3,658 PDFs (Rel-18 1,007, Rel-17 948, Rel-16 883, Rel-15 820).
- Then build the next version. The packed page then grows by an estimated 0.3–0.5 MB, to about 9.5 MB. The estimate is scaled from the catalogue: its packed clause index is 1.17 times larger with all five releases than with Rel-19 alone, because most clauses are shared between releases.

## Not verified

- **The page sizes are estimates.** They are scaled from 0.6.0, not built. Pages per zip KB vary about fivefold between specs (10th to 90th percentile 0.056 to 0.30), so single specs can be far off. The two models bracket the totals.
- **Title search speed.** It has not been measured with 1.1 to 1.5 million clause titles.
- **Option C loading.** Loading data files from an artifact and from disk has not been tried.
