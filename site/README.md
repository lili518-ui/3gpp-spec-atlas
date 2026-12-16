# 3GPP Spec Atlas

An offline, single-file HTML index of 3GPP specifications. Eight linked architecture maps (5G Core, RAN, Non-3GPP, EPS, IMS, CS & GPRS, NTN, App enablement) show how functions, reference points and specifications relate, and every link opens the online ETSI PDF of the chosen release at the exact page of a clause.

Version 0.11.1 lists all 1,381 TS of the 21 to 38 series that 3GPP publishes in Rel-15 to Rel-19.
- **Specs on the maps:** 332 of them are tied into the maps, with 137 functions and 276 reference points. They have a clause index in every release; only TS 25.331 Rel-19 is missing.
- **NTN:** the satellite map shows:
  - transparent and regenerative payloads, and the NTN Gateway with its connections to the gNB and eNB on the ground;
  - the UPF, MME and IMS-AGW on board;
  - a gNB with satellite backhaul;
  - bands on the links that run over the satellite backhaul or the feeder link;
  - 30 NTN concepts by release, each at its defining clause.
- **App enablement (SA6):** the application enablement map shows:
  - CAPIF (TS 23.222, from Rel-15), with the CAPIF core function and the API provider domain functions;
  - the SEAL generic functional model (TS 23.434, from Rel-16);
  - the architecture for enabling edge applications (TS 23.558, from Rel-17), linked to the NEF;
  - the nine other SA6 application enablers as concepts at their architecture clause.
- **Citations:** a Copy button next to each defining clause copies a release-exact citation (spec, version, release, clause, title, page and link) for requirements and design reviews.
- **Other TS:** the remaining 1,049 are grouped by series. They have a clause index in Rel-19, except 15 PDFs too large to fetch. Their earlier releases follow later.
- **Canvas:** besides the maps, the canvas shows a reference-point matrix for each map, a 4G → 5G view of counterparts across generations, and the changes of each release down to the clauses of every spec.
- **Search:** it covers the clause titles of every indexed TS and the clause texts of the 332 specs on the maps. Results are also grouped by perspective (architecture, procedures, protocol behaviour, messages and IEs and six more) and weighted towards the system of the query (5GS by default, EPS, IMS or 2G/3G).

See [CHANGELOG.md](CHANGELOG.md) for versions, [docs/p1-audit.md](docs/p1-audit.md) for the coverage audit, [docs/p2-clause-index.md](docs/p2-clause-index.md) for the release coverage, [docs/p2-matrix-evolution.md](docs/p2-matrix-evolution.md) for the matrix and 4G → 5G views, [docs/p2-release-changes.md](docs/p2-release-changes.md) for the release changes, [docs/p2-fulltext.md](docs/p2-fulltext.md) for full-text search, [docs/p2-ntn.md](docs/p2-ntn.md) for the NTN map, [docs/p2-app-enablement.md](docs/p2-app-enablement.md) for the App enablement map and citations, [docs/p2-search-perspectives.md](docs/p2-search-perspectives.md) for search by perspective, and [docs/p2-scope-ts21-38.md](docs/p2-scope-ts21-38.md) for what covering every TS of the 21 to 38 series would take.

## Where things are

| What | Where |
|---|---|
| Spec catalogue, grouped by area | `data/specs.json` |
| Map list and domains | `data/topology.json` |
| One file per map: node positions, functions, reference points | `data/maps/*.json` |
| Version number of the next release | `version.json` |
| Page source (HTML, CSS, JS) | `src/` |
| Clause comparison shared by the page and the build | `src/changes.js` |
| Full-text tokenizer and index encoding, shared the same way | `src/fulltext.js` |
| Pipeline, checks and preview server | `scripts/` |
| Released pages, one file per version | `<workDir>\build\3gpp-atlas-v<version>.html` |
| Version 0.1.0 (PoC) | `<workDir>\build\3gpp-atlas.html` |
| Development build | `<workDir>\build\dev\` |
| ETSI PDFs, listings, extracts, page text and the full-text index (cache) | `<workDir>\cache\` |
| 3GPP lists of every spec per release, read through `scripts/specs3gpp.mjs` | `<workDir>\cache\3gpp\latest\` |
| Titles of specs whose PDF is too large to fetch, from the 3GPP portal | `<workDir>\cache\3gpp\titles.tsv` |
| Node tools (pdf.js, jsdom) | `<workDir>\cache\tools\` |
| Product film (2:00, 1080p60): master (290 MB), preview (40 MB) and 720p share copy (18 MB) | `<workDir>\out\3gpp-spec-atlas-film-v0.7.0.mp4`, `…-preview.mp4`, `…-720p.mp4` |
| Film footage, frames and soundtrack (intermediate) | `<workDir>\tmp\video\` |

Scripts find the work folder through `ATLAS_WORK_DIR` or an untracked `local.config.json` (see `local.config.example.json`).

The PDFs in the cache are only used to build the index. The page itself stores clause numbers, titles, page numbers, ETSI addresses and a word index of the clause texts (not the texts themselves), and opens the PDFs online. The data is stored gzipped and base64-encoded inside the page; the page unpacks it with `DecompressionStream`, which current Edge, Chrome, Firefox and Safari support, also for a page opened from disk.

## Release rule

Choosing a release shows, for every spec, the latest version ETSI has published within that release (for example Rel-17 opens TS 23.501 v17.15.0). A spec that does not exist in that release is greyed out; nothing links across releases.

The **Changes** view compares the chosen release with the previous one, or with any earlier release picked under "Compared with". Clauses are matched through the PDF bookmarks of both versions: same number and title is unchanged, the same title at another number is moved, the same number with another title is retitled, and the rest is added or removed. The build precomputes the counts between consecutive releases with the same code the page runs (`src/changes.js`).

## Maps

A function or reference point is defined once, in the first map file that introduces it, and only placed on later maps. A map draws the reference points its own file lists. Nodes marked `ctx` are context from another system (for example the AMF on the EPS map, for N26) and are drawn dashed. Each map also lists its own documents (`docs`) for the overview card.

A map file may also list:
- `transport`: links that run over a transport that is not a 3GPP node, such as a satellite backhaul. They are drawn with a band behind them.
- `connections`: connections that the specs draw without an interface name, such as the NTN Gateway to the gNB. They are drawn as a dash-dot line and kept out of the interface list, the matrix and the counts.

Both are anchored to a clause in each release, and the legend names that clause.

The **Matrix** view lists, for the chosen map, every reference point whose two ends are placed on that map with at least one of them the map's own; peer nodes of another network (the SEPP of the peer PLMN, a peer IMS) count as ends. The **4G → 5G** view is built from the `counterpart` fields: functions are grouped through their counterparts, and each EPS reference point is shown with its 2G/3G predecessors and 5GS successors. An item is 5G when it has no `pre` flag, 2G/3G when it is a `pre` item whose home map is CS & GPRS, and 4G otherwise.

Endpoints follow the reference point definitions in the Stage 2 specifications named in each map's `source`. The build finds each item's defining clause per release: an explicit `anchor` first, then the "Reference points" lists extracted from TS 23.501, 23.401, 23.402, 23.214, 23.682, 23.247, 23.304 and others, then clause headings such as "(Gr-interface)" in TS 23.002.

## Pipeline

1. **Version listings.** The ETSI folder of each spec (for example `https://www.etsi.org/deliver/etsi_ts/129500_129599/129536/`, or `.../138100_138199/13810101/` for the multi-part TS 38.101-1) lists every published version. The listings are saved in `cache/etsi/listings/versions.json`. `node scripts/listings.mjs --urls [--all]` prints the folders still to read: the catalogue's specs, or with `--all` every TS that 3GPP lists in Rel-15 to Rel-19. ETSI refuses scripted HTTP clients, so the folders are read with Claude's WebFetch tool, and `--from-transcript <session.jsonl>` takes the answers straight from the Claude Code session transcript (`--add <file>` merges hand-written `spec|dir, dir` lines instead).
2. **PDFs.** `node scripts/todo.mjs [--releases 15,16,17,18] [--all] [--urls] [--limit N]` lists the PDFs that still lack an extract: specs used by the maps first, then the rest of the catalogue, then with `--all` every other TS. The PDFs are fetched one by one with WebFetch and dropped into `cache/etsi/inbox/`. WebFetch refuses files over 10 MB; such PDFs are listed as `spec version` lines in `cache/etsi/listings/too-big.txt`, which the list skips, and their titles are kept in `cache/3gpp/titles.tsv`.
3. **Extract.** `node scripts/extract.mjs [--force] [--only 23.401,23.402]` renames the PDFs and reads their bookmark outline (clause to physical page), clause 2 references, clause 3 abbreviations and the reference point definitions.
4. **Full text.** `node scripts/fulltext.mjs [--force] [--only 23.501] [--shard 1/10]` writes the text of every page to `cache/text/`. Several shards can run side by side; all 1,433 PDFs take about 6 minutes in 10 shards. The build indexes the text of the catalogue specs (about 40 seconds, kept in `cache/fulltext-index.json` until the text or the indexing code changes); give Node more memory for that run, for example `node --max-old-space-size=16000 scripts/build.mjs`. The text of every TS would not fit one page, so the other TS are searched by clause title only.
5. **Verify pages.** `node scripts/verify-pages.mjs` checks that sampled clause headings really appear on the linked page (12,825 of 12,853 matched in v0.3.0).
6. **Build.** `node scripts/build.mjs --snapshot YYYY-MM-DD` writes the development page and its audit (which also counts the clause changes per release). Add `--release` to write `3gpp-atlas-v<version>.html`; an existing version is never overwritten, so bump `version.json` first.
7. **Check.** `node scripts/logic-check.mjs [page.html]` runs the page in jsdom and exercises routing, the maps, release switching and search, and samples words from `cache/text/` to check the full-text index.
8. **Preview.** `node scripts/serve.mjs` serves the build folder at `http://localhost:8737/` (also available as the `atlas` launch configuration).

Page links use the PDF open parameter `#page=N`, which Edge, Chrome, Firefox and Acrobat honour. Browsers cannot read ETSI PDFs from a page that is not on `portal.etsi.org`, so all page numbers are computed at build time.

## Product film

A two-minute film presents the atlas. [docs/video-storyboard.md](docs/video-storyboard.md) has the storyboard. The scripts in `video/` rebuild it from the released page, in four steps:

1. `node video/capture.mjs` drives the page in a headless Chrome and captures every UI state at 3840 × 2160.
2. `node video/render.mjs --events` exports the cues, and `node video/score.mjs` synthesizes the soundtrack on them.
3. `node video/render.mjs --frames` renders the frames (6 headless Chromes, about 10 minutes for 7,200 frames).
4. `node video/render.mjs --encode <name>` encodes the frames with the soundtrack.

## Sources

The topology comes from the 3GPP specifications themselves (TS 23.501, 23.401, 23.402, 23.002, 23.228, 38.401 and others). The one-page poster in this folder (CC BY-NC-SA 4.0) served only as a checklist and none of its content is copied.
