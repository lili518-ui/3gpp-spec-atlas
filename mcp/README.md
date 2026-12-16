# Atlas MCP

Release-exact locations in 3GPP specifications, from the 3GPP Spec Atlas page, as a Python
library (`atlas_core`) and a local stdio MCP server (`atlas_mcp`). Phase 1 of the Atlas MCP spec.

The server answers *where* something is defined: TS, version, release, clause, title, page and
the ETSI PDF link. It never returns spec text, never writes, and makes no network calls at runtime.

## Quick start

```bash
cd mcp
pip install -e ".[test]"               # mcp==2.3.0, pyyaml, pytest
python -m atlas_core.build             # ../index.html -> dist/atlas.db (about 82 MB, about 4 s)
python -m atlas_core.validate          # 14 exact-count checks against the page
python -m atlas_core.export            # dist/atlas-slim.db (about 9 MB) for embedding in log tools
python -m pytest                       # unit, contract and 200-anchor citation golden tests (needs node)
python -m atlas_core.evaluate -v       # eval sets and latency
claude mcp add -s user atlas -- "$PWD/.venv/bin/atlas-mcp"   # register with Claude Code (stdio)
```

On macOS, `./install_mac.sh` does all of the above in one step (it fetches Python 3.12 with uv
when the Mac has no Python 3.11+, and registers the server at user scope).

`ATLAS_DB=/path/to/atlas.db` points the server at another build. The database is a build
product: it is ignored by git and rebuilt from the page whenever the Atlas data changes.

## Embedding in a log tool (enrich API)

Log tools such as Mobile Maven call Atlas in-process, with no AI and no network, through
`atlas_core.enrich`. It takes batches of decoded message names, uses the QXDM log code or packet
type as a protocol hint, de-duplicates and caches, and returns one flat item per input under the
versioned contract `atlas-enrich/1` (documented in `atlas_core/enrich.py`).

```python
from atlas_core.enrich import Enricher
en = Enricher("dist/atlas-slim.db")
out = en.enrich([{"name": "Service request", "log_code": "0xB80B"},
                 {"name": "Attach request Msg", "log_code": "0xB0ED"},
                 "UL_CCCH / RRC Setup Req"], release=17)
for it in out["items"]:
    print(it["status"], it["citation"])
```

Status is `ok`, `ambiguous` (candidates listed, none picked), `not_found` or `refused`
(identifier-like input). `hint_matched` is false when the hinted protocol had no match and
another protocol answered. Log-code hints live in `lexicon/qxdm_hints.yaml`.

**Snapshots.** The slim snapshot (`python -m atlas_core.export`, about 9 MB) keeps the clause
lists of the nine lexicon specs and the catalogue tables; every enrich result is identical to the
full database (tested), and clause search falls back to title matches. Releases on GitHub
(`atlas-mcp-v*` tags) carry both snapshots with their manifests, so a tool can pin one version.
To publish one: add `release-notes/<version>.md`, then run the "Atlas MCP release" workflow from
the Actions tab with that version (or push the tag `atlas-mcp-v<version>`); it builds, checks and
uploads everything from the tagged code.

## Remote server (Cloud Run)

`atlas-mcp --http` serves the same twelve tools over streamable HTTP (stateless, JSON responses)
at `POST /mcp`, plus `GET /` (service info) and `GET /health`; the `PORT` environment variable
sets the port. The repository root has a `Dockerfile` that builds the database from `index.html`
and validates it inside the image build, and `deploy/cloudrun.sh` deploys it to Cloud Run:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
bash deploy/cloudrun.sh
claude mcp add -s user --transport http atlas-cloud https://YOUR-SERVICE-URL/mcp
```

The service is public and read-only, scales to zero when idle and is capped at 2 instances, so
cost stays bounded; light use fits Cloud Run's free tier. CI builds the same image and tests it
over HTTP on every change. `GET /` shows the server version and the deployed commit, so anyone
can check which code is live.

### Connecting a client to the hosted server

The hosted endpoint is `https://atlas-mcp-705498442363.us-central1.run.app/mcp` (streamable HTTP,
no authentication).

Claude Code:

```bash
claude mcp add -s user --transport http atlas-cloud https://atlas-mcp-705498442363.us-central1.run.app/mcp
```

Codex (CLI, IDE extension and desktop app share `~/.codex/config.toml`):

```bash
codex mcp add atlas-cloud --url https://atlas-mcp-705498442363.us-central1.run.app/mcp
```

Cursor (`~/.cursor/mcp.json`, or `.cursor/mcp.json` in a project):

```json
{
  "mcpServers": {
    "atlas-cloud": { "url": "https://atlas-mcp-705498442363.us-central1.run.app/mcp" }
  }
}
```

Then check the server shows as connected (`/mcp` in Claude Code and Codex) with 12 tools.

## Tools

Every tool returns the same envelope:
`{status, release, release_defaulted, results, atlas: {version, snapshot}}`, where status is
`ok`, `ambiguous` (candidates listed, none picked), `not_found` (closest candidates, no anchor)
or `error` (with `error.code`). At most 25 results and 32 KB per response. When `release` is
omitted it defaults to **Rel-17** and `release_defaulted` is true.

| Tool | Answers |
|---|---|
| `atlas_resolve(term)` | What a name is: network function, interface, spec, abbreviation or protocol object |
| `atlas_where_defined(entity, release?)` | The defining clause, plus its status in the other releases |
| `atlas_spec(ts)` | Title, group, stage; version, date, pages and PDF per release |
| `atlas_search_clauses(query, release?, series?, specs?, limit?, system?)` | Clause titles first, then full-text hits (332 specs); weighted towards a system, same-titled clauses of a spec listed once |
| `atlas_explore(topic, release?, system?, perspectives?, per_perspective?)` | One topic from several angles: the best clauses per perspective (architecture, procedures, protocol, encoding, service APIs and five more) |
| `atlas_lookup_protocol(protocol, object, release?, kind?)` | Message, procedure, IE, cause or timer to its clause; accepts decoder spellings |
| `atlas_toc(ts, release?, prefix?, depth?)` | Clause tree with pages, at most 200 nodes |
| `atlas_interface(name, release?)` | Endpoints, plane, protocol stack, defining clause |
| `atlas_function(name, release?)` | Domain, service, interfaces and peers, defining clause |
| `atlas_refs(ts, release?, direction)` | Normative references out of, or into, a spec |
| `atlas_diff(ts, from_release, to_release)` | Added, removed, moved, retitled and voided clauses (the page's algorithm) |
| `atlas_reading_route(topic, release?)` | Ordered reading list: RedCap, Network slicing, VoNR, NTN, eDRX and PSM |

Protocols in the v1 lexicon: NR-RRC (38.331), LTE-RRC (36.331), 5GS-NAS (24.501),
EPS-NAS (24.301), NGAP (38.413), S1AP (36.413), PFCP (29.244), GTPv2-C (29.274),
Diameter S6a/S6d (29.272). IETF RFCs are planned for v2.

Example: `atlas_lookup_protocol("auto", "UL_CCCH / RRC Setup Req")` returns
`3GPP TS 38.331 V17.x.0 (Rel-17), clause 6.2.2 "– RRCSetupRequest", p. 413, …#page=413`.
ASN.1 definitions have no clause number of their own, so they cite the enclosing clause
(`anchor_kind: parent-of-unnumbered`) and name the definition.

### Perspectives and systems

`atlas_explore("PDU session")` returns one group per perspective, at most 3 clauses each:
TS 23.501 §5.6 under `architecture`, TS 23.502 §4.11.1.5.4 and §4.3 under `procedures`,
TS 24.501 §4.18 under `protocol`, TS 24.501 §9.4 and §8.3 under `encoding`, TS 29.502 under
`service_api`, TS 23.503 §6.4 under `policy_charging`, and so on. Each hit adds `match` (title,
text or name), `basis` (why it is in that perspective), `system` and `same_title_elsewhere`.

The perspectives are requirements, definition, architecture, procedures, protocol, encoding,
service_api, policy_charging, security and management_test. Their rules live in the page data
(`site/data/perspectives.json` in the source), so the page and the MCP rank alike; a golden test
runs the page's module in Node and compares.

`system` is `auto` (read from the query: "attach" is EPS, "SIP" is IMS, else 5GS), `5GS`, `EPS`,
`IMS`, `2G/3G` or `any`. Clauses of other systems rank lower but are not removed; the envelope's
`system` field says which system was used and why.

## Guard rails

- Inputs with a run of 14 to 16 digits (IMSI, IMEI and similar) are refused with
  `identifier_refused`. Send protocol vocabulary only.
- Citation strings are byte-identical to the Atlas page's Copy button; a golden test runs the
  page's own JavaScript in Node and compares.
- Cause values and timers come from `lexicon/curated.yaml`; reading routes from
  `routes/routes.yaml`. Both are marked `reviewed: false` until the owner has checked them, and
  results carry `provenance` (`auto` or `curated`) and `reviewed`.

## Layout

```
atlas_core/  extract, build, validate   page -> SQLite, exact-count checks
             atlas.py                   the library (all tools)
             lexicon.py, text.py        protocol rules, matching, page tokeniser
             perspective.py             port of the page's search perspectives (rules in the page data)
             changes.py, citation.py    ports of the page's diff and citation code
             enrich.py                  batch enrich API for log tools (contract atlas-enrich/1)
             export.py                  slim snapshot export
             evaluate.py                eval runner (--check gates CI)
atlas_mcp/   server.py                  MCP server: twelve read-only tools, stdio
lexicon/     curated.yaml               causes and timers
             qxdm_hints.yaml            QXDM log code / packet type -> protocol hints
routes/      routes.yaml                reading routes
eval/        where_defined, lexicon, misses, qxdm_vocab, perspectives (.yaml)
tests/       unit tests, citation and perspective golden tests
```

## Current results (Atlas 0.11.1, snapshot 2026-10-28)

| Check | Target | Result |
|---|---|---|
| Exact counts vs page | all | 14/14 pass |
| Citation golden (page JS vs Python) | 200/200 | 200/200 |
| Mobile Maven QXDM names (84, with log-code hints) | 3GPP ok, rest not_found | 58 ok, 26 not_found |
| Slim vs full snapshot, enrich results | identical | identical (234 cases) |
| Where-defined, 50 questions | ≥ 98% | 100% |
| Lexicon top-1, 150 objects (57 real QXDM spellings) | ≥ 95% | 100% |
| Out-of-scope, 30 queries | 100% honest | 100% |
| Identifier guard | 100% | 100% |
| Perspectives, 20 topics: gold clause in its perspective's top 3 | ≥ 80% | 100% (58/58; 33% top 3, 55% top 10 with the 0.1 flat search) |
| Perspectives: gold clause ranked first (reported, not gated) | — | 86% (50/58) |
| Perspectives, the 36 pairs the owner confirmed row by row | — | 36/36 top 3, 29/36 first |
| Perspectives: 2G/3G-era hits for 5GS topics | 0 | 0 (10 with the 0.1 flat search) |
| p95 latency (warm) | ≤ 100 ms | about 50 ms |
| Cold start (open database) | ≤ 2 s | about 0.1 s |

The eval gold answers were drafted by Claude and several lexicon rules were adjusted while
running them, so these scores are in-sample. They become a real measure once the owner has
reviewed the gold answers and added held-out cases.
