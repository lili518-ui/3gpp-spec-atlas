# 3GPP Spec Atlas

**Architecture-to-Clause Navigator for 3GPP Rel-15 to Rel-19.** From architecture to the exact page.

**Open it in your browser:** https://lili518-ui.github.io/3gpp-spec-atlas/

## What it does

- Eight linked architecture maps (5G Core, RAN, non-3GPP access, EPS, IMS, CS/GPRS, NTN, App enablement) with 137 network functions and 276 reference points.
- Click a reference point to see the clause that defines it, then open the official ETSI PDF of the chosen release at that exact page.
- Switch releases from Rel-15 to Rel-19 and see the architecture change; compare releases down to individual clauses.
- The NTN map shows satellite access in 5GS and EPS: transparent and regenerative payloads, the NTN Gateway, the UPF, MME and IMS-AGW on board, and satellite backhaul. Links that run over a satellite link are marked, and 30 NTN concepts open their defining clause in each release.
- The App enablement map shows the SA6 application enablement layer: CAPIF (TS 23.222), the SEAL generic functional model (TS 23.434) and the architecture for enabling edge applications (TS 23.558), with the other SA6 enablers listed at their architecture clauses.
- A Copy button next to each defining clause copies a release-exact citation (spec, version, release, clause, title, page and link) for requirements and design reviews.
- A reference-point matrix for each map and a 4G → 5G counterpart view.
- Search clause titles across the 21–38 series (1,381 TS catalogued) and the full text of the 332 specs on the maps.
- Search results are also grouped by perspective: for a topic such as "PDU session", the best clauses for architecture, Stage 2 procedures, protocol behaviour, messages and IEs, service APIs, policy, security and management, weighted towards 5GS, EPS, IMS or 2G/3G.

## Use it offline

Download `index.html` (about 9 MB) and open it in a current Chrome or Edge. Navigation and search work offline; the specification PDFs open from ETSI's website, so they need an internet connection.

## Data and attribution

The page stores clause numbers, clause titles, page numbers and links derived from the ETSI publications of the 3GPP specifications. It does not contain the specification text. The specifications are © 3GPP Organizational Partners (ARIB, ATIS, CCSA, ETSI, TSDSI, TTA, TTC) and are served by ETSI.

This is a personal project. It is not affiliated with or endorsed by 3GPP or ETSI. 3GPP is a trademark of ETSI.

## Source

The page is built from the source in [`site/`](site/): the architecture maps and spec catalogue (`site/data/`), the page code (`site/src/`), and the scripts that index the ETSI PDFs, build the page and check it (`site/scripts/`). [`site/README.md`](site/README.md) explains the pipeline. The ETSI PDFs and other build input are kept outside the repository, in a work folder named in an untracked `local.config.json`.

## Version

v0.11.0, 15 December 2026.

## Author

Li Li · [LinkedIn](https://www.linkedin.com/in/li-li-26202b4b/)
