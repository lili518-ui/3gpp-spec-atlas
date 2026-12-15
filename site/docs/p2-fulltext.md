# P2 step 4: full-text search (v0.6.0)

Search now looks inside the clauses, not only at their titles. A new "In the text" group in the search palette lists the clauses whose text holds every word of the query, in the chosen release, and each hit opens the ETSI PDF of that release at the clause's page.

## Done criteria

| Criterion | Result |
|---|---|
| The text of every indexed PDF is searchable | Met: 1,433 PDFs (214,593 pages) in Rel-15 to Rel-19; TS 25.331 Rel-19 has no PDF, as before |
| Hits follow the release | Met; a word counts in a release only where that release's text has it. "AIoTF" has text hits in Rel-19 and none in Rel-17 |
| Hits open the right page | Met; the link opens the chosen release's PDF at the clause's page, and choosing a hit opens the spec at that clause |
| Nothing is missed | Met on a sample: 300 of 300 words taken from random pages of clause bodies are found in their spec and release |
| ASN.1 and protocol names are searchable | Met; the unnumbered ASN.1 bookmarks of TS 38.331 and 36.331 are indexed and shown under their clause ("§6.3.2 › – MeasObjectNR"), and hyphenated names such as N32-f or S-NSSAI are searched whole |
| The single file stays publishable | Met: 14.1 MB, under the 16 MB artifact limit |
| Search stays fast | Met: the first search decodes the index in about 0.2 s, later ones take 10 to 60 ms in the built-in browser. The page loads in about 0.5 s |
| Checks | 126 of 126 pass in jsdom with no script errors (9 new) |
| Visual check | Built-in browser at 1440 × 900 and at phone width in dark mode |
| Earlier versions are kept | v0.1.0 to v0.5.0 files are untouched |

## Size

| Index variant (measured on all 1,433 PDFs) | Index | Page |
|---|---|---|
| One entry per page and release | about 28 million postings, far over the limit | — |
| One entry per clause, releases merged, every word | 7.8 MB | about 14.5 MB |
| One entry per clause, releases merged, without the 47 commonest words (chosen) | 7.5 MB | 14.1 MB |

The unit is a clause entry of the compact clause index, which every release that has the clause shares. A word in all of those releases costs one posting; a word in only some of them carries a 5-bit release mask (about 14 % of postings). Posting lists are gap-coded in base 32 inside a JSON string, and the vocabulary is front-coded. The index is decoded in the page on the first search.

## How the text is indexed

1. `scripts/fulltext.mjs` extracts the text of every page with pdf.js and drops the running header, writing one gzip JSON per PDF to `cache/text/` (1.4 GB, about 6 minutes in 10 parallel runs).
2. The build cuts each release's text into clauses at the heading lines (the clause number followed by its title, found for 98.4 % of bookmarks; otherwise a clause starts at the top of its bookmarked page), and indexes each clause's words.
3. Words are lower-cased and plurals are folded ("cells" finds "cell"). Hyphenated compounds are indexed whole and in parts, spec numbers such as 23.501 are kept, and other numbers, table codes such as "0000001a" and ASN.1 ranges are left out.
4. The foreword, legal notice, history and change history annexes are not indexed.
5. The 47 words found in more than 10 % of all clauses (such as "ue", "network", "session", "information") are left out. A query that uses them is searched without them, and the palette names them.

The build keeps the index in `cache/fulltext-index.json` and rebuilds it (about 40 seconds) only when the text, the clause index or the indexing code changes.

## Known limits

- All words must be in the same clause, in any order; there is no phrase search. Results are ranked by how often the words occur and whether they are in the clause title, with core specs first.
- A hit links to the first page of its clause; in a clause several pages long the words may be further on.
- Text inside figures is searchable only where the PDF stores it as text.
- A word that is still being typed is matched as the start of longer words, so results change as the word is completed.
