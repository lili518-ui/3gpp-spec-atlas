# P2 · Search perspectives (page 0.11.0–0.11.1, Atlas MCP 0.2.0–0.2.1)

## Why

The catalogue was broad enough: 332 specs have clause titles and clause text indexed in every release. The weak point was search. It returned one flat list, ranked by how well a clause title matched, with no sign of what each hit was about.

Measured on the Rel-19 baseline before this change:

- **"PDU session":** the first hit was TS 23.008 §2.25.25, a subscription data clause. The session management clauses of TS 23.501 and the NAS procedures of TS 24.501 came later.
- **"registration" and "handover":** the first 15 hits were almost all IMS (TS 23.228, 24.229) and 2G/3G specs (TS 22.060, 23.072 and others). No 5GS registration or handover clause was among them.
- **"PDU session establishment":** four same-titled charging clauses of TS 32.255 took four places.

The same topic is usually covered by several specs, each from its own angle: requirements, architecture, the Stage 2 call flow, the Stage 3 protocol behaviour, and the coding of messages and IEs. Engineers and AI clients usually want one good clause from each of these.

## What changed

A query is now also answered **by perspective**: the best clauses for each angle, weighted towards one system.

| Perspective | What it holds | Typical sources |
|---|---|---|
| Requirements | Stage 1 requirements | TS 22.xxx |
| Definitions | Terms and abbreviations | §3.x of any spec |
| Architecture | Architecture and concepts | TS 23.501, 38.300, 36.300, 23.401 §4, 23.228 §4 |
| Procedures | Stage 2 call flows | TS 23.502 §4, 23.401 §5, 23.228 §5, 38.300 Annex A |
| Protocol behaviour | Stage 3 procedures and state machines | TS 24.501 §4–7, 24.301, 38.331 §5, AP specs §8, 29.244 §5–6 |
| Messages and IEs | Message, IE and ASN.1 coding | TS 24.501 §8–9, 38.331 §6, AP specs §9, 29.244 §7–8, 29.274 §7–8 |
| Service APIs | SBI services and APIs | TS 29.5xx, 29.222, 29.122 |
| Policy and charging | Policy and charging control | TS 23.503, 23.203, 29.212–215, 32.2xx |
| Security | Security | TS 33.xxx (lawful interception weighted down) |
| Management and testing | OAM and conformance | TS 28.xxx, 32.xxx, 34.xxx, 3x.5xx |

**One rule file for the page and the MCP.** `data/perspectives.json` holds an ordered rule table; the first rule that matches a clause decides its perspective. A rule can test the spec number, the clause number, the clause title and, for unnumbered ASN.1 definitions, the enclosing clause. Each rule also adds a weight, so for example TS 23.502 §4 outranks a generic "procedures" clause elsewhere. The build checks the file (valid perspectives, regular expressions that compile, known systems) and puts it in the page data as `persp`. The page module `src/perspective.js` and the Python port `mcp/atlas_core/perspective.py` interpret the same rules, and a golden test runs the page module in Node and compares the two.

**Systems.** Each spec is placed in 5GS, EPS, IMS or 2G/3G from its catalogue area and group (for example the NG-RAN group is 5GS, the E-UTRAN group EPS, TS 2x.0xx specs 2G/3G). Common, security, charging and OAM specs belong to no system. The query's system comes from phrases in it: "PDU session", "QoS flow", "AMF", "5GMM" mean 5GS; "PDN", "bearer", "attach", "EMM" mean EPS; "SIP", "P-CSCF", "VoLTE" mean IMS; "GPRS", "PDP context", "RANAP" mean 2G/3G. A query with no such phrase is read as 5GS. Clauses of the query's system gain 6 points and clauses of another system lose 15; neutral specs are unchanged. Nothing is removed, so a 2G/3G clause can still win when nothing else matches. The choice "Any system" turns the weighting off.

**Ranking.** Candidates are the title hits (with abbreviations and a short list of synonyms expanded, such as "PDU session" to "session management"), the full-text hits and the ASN.1 definitions whose name matches the query ("RRC setup" finds `RRCSetup`). Within a perspective, clauses of one spec with the same title are merged into one hit that says how many it stands for, each spec gives at most 2 hits, and the top 3 are kept. Ties are broken by natural clause order (9.2.5 before 16.7.5).

## Page

- The search palette shows a **By perspective** block between Specifications and Clauses, with one subheading per perspective. Each row gives the spec, the clause, why it is in that perspective, and "n more with this title" where same-titled clauses were merged.
- A **system menu** next to the search box offers Auto, 5GS, EPS, IMS, 2G/3G and Any system. The block's header says which system it is weighted towards and why ("5GS from “pdu session”", "5GS by default").
- Everything else is unchanged: functions, reference points, concepts, specifications, clauses and full text keep their order and ranking. Compared with 0.10.0 the page data only gains `persp`.

## Atlas MCP

- **New tool `atlas_explore(topic, release?, system?, perspectives?, per_perspective?)`:** the groups above, each hit with its citation, how it matched (title, text or name), the rule that placed it, its system and how many same-titled clauses it stands for. The envelope adds the system used and how it was chosen, and the query variants used.
- **`atlas_search_clauses` gains `system`** (default auto): the same weighting, and same-titled clauses of one spec are listed once. The response format is unchanged apart from the new `system` field.

## Results

The evaluation set `mcp/eval/perspectives.yaml` has 20 topics (PDU session, registration, handover, RRC setup, PFCP session establishment, IMS registration, attach and others) with gold clauses for 58 topic-perspective pairs, all checked to exist in Rel-17. The owner reviewed it on 2026-12-16: 36 pairs were checked row by row and accepted as they are, and the other 22 were read over without objection. The gold clauses are the preferred answer: other clauses in the top 3 may be acceptable, but the gold ones fit best. So the evaluation also reports how often a gold clause is ranked first.

| Measure (Rel-17) | Before (0.10.0 search) | After |
|---|---|---|
| Gold clause in the top 3 | 19 of 58 (33%), flat list | 55 of 58 (95%) in 0.11.0, 58 of 58 in 0.11.1, top 3 of its perspective |
| Gold clause in the top 10 | 32 of 58 (55%) | — |
| 2G/3G-era specs among the hits | 10 | 0 |

The three misses of 0.11.0, fixed in 0.11.1 (below): for "authentication", TS 33.501 Annex U ranks above §6.1 (security) and the `Nausf_UEAuthentication` service is not split into words (service APIs); for "IMS registration", TS 23.228 §5.2 ranks above the gold §5.2.2 flows (procedures).

A gold clause is ranked first for 48 of the 58 pairs (83%) in 0.11.0 and 50 (86%) in 0.11.1; for the 36 pairs checked row by row, 27 and 29. The owner confirmed that the three misses above are search errors, not gold errors.

The gold answers were drafted together with the rules, so these scores are still in-sample. Held-out topics, written before the rules are tuned on them, would make them a real measure.

**Speed.** In the browser, a warm search takes 35–62 ms (37–43 ms for the same queries in 0.10.0); the first search of a session takes about 280 ms (206 ms) because it also builds the index of ASN.1 names. MCP p95 latency is about 70 ms, under the 100 ms target.

## 0.11.1: ranking fixes after the review

Three changes, each a setting in `data/perspectives.json` that the page module and the Python port read alike:

- **`demote`:** title patterns whose weight is added in every perspective. One entry: titles starting "(informative)" lose 3 points. In TS 33.501 the informative Annexes U and B had titles a little closer to "authentication" than §6.1 "Primary authentication and key agreement"; now §6.1 leads.
- **`serviceName`:** SBI service names in clause titles (`N` + NF name + `_` + camel-case words) are split into words, so `Nausf_UEAuthentication` reads "ausf ue authentication". A title whose service name holds every query word scores 28 plus 4 times the share of the name's words the query covers. Only clauses in Service APIs are indexed this way. Without that limit, TS 33.501 §14 (the AUSF services seen from security) took the Security group. A title-length term was tried and dropped, as it put the short OpenAPI annex titles ("… API") first.
- **`systemNames` and `systemNamePenalty`:** query words that only name a system ("ims", "5g", "eps") count as matched in that system's specs. "IMS registration" then also finds "Registration flows" in TS 23.228. Such a hit is scored as a match of every query word but not of the phrase: no phrase or exact-title bonus, 3 points below. With a smaller penalty (1), a bare "Registration" title of TS 24.229 outranked "Initial registration using IMS AKA" and pushed the gold §5.1.1 out of Protocol behaviour.

Effect on the 20 evaluation topics (Rel-17): 152 of the 160 perspective groups are unchanged. Of the 8 that changed, besides the three fixes: informative annexes left NG setup (Architecture) and URSP (Architecture, Policy and charging); "PDU session" Service APIs now starts with `Nsmf_PDUSession Service` (TS 29.502 §5.2); "SMS over NAS" Procedures has a different third hit. These fixes were made for misses of this evaluation set, so its scores stay in-sample.

Speed is unchanged: in the browser, warm searches take 29–69 ms and the first search of a session 229–278 ms (200–282 ms for 0.11.0 in the same run). The service-name index is built on the first search; it tests the name pattern before the perspective rules, so only the 682 Rel-19 titles that name a service are classified.

## Limits

- The rules are written by hand for the main specs. A clause outside them falls back to its spec's stage (Stage 2 to Architecture, Stage 3 to Protocol behaviour), which is right more often than not but not always.
- System detection uses a fixed phrase list; a query that names no system is read as 5GS.
- The synonym list is short on purpose (8 pairs); it is not a thesaurus.
