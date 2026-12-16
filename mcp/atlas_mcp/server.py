"""Atlas MCP server: twelve read-only tools over the 3GPP Spec Atlas, over stdio or streamable HTTP.

Local (stdio):  atlas-mcp                      register: claude mcp add atlas -- atlas-mcp
Remote (HTTP):  atlas-mcp --http [--port N]    serves POST /mcp (stateless, JSON responses),
                GET / (service info) and GET /health; PORT from the environment wins (Cloud Run).
"""

from __future__ import annotations

import argparse
import functools
import os
import threading
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

from atlas_core.atlas import DEFAULT_RELEASE, Atlas
from atlas_mcp import __version__

INSTRUCTIONS = (
    "Release-exact locations in 3GPP specifications (Rel-15 to Rel-19) from the 3GPP Spec Atlas. "
    "Every result carries a citation string: TS, version, release, clause, title, page and ETSI PDF link. "
    "No spec text is returned: open the pdf_url to read the clause. "
    f"When release is omitted it defaults to Rel-{DEFAULT_RELEASE} and the result says release_defaulted. "
    "Status is ok, ambiguous (candidates listed, none picked), not_found (closest candidates, no anchor) or error. "
    "Quote the citation field as given; never invent clause numbers. Send protocol vocabulary only, never identifiers. "
    "For a topic seen from several angles (architecture, procedures, protocol behaviour, messages and IEs, "
    "service APIs ...), use atlas_explore; for one defining clause, atlas_where_defined."
)

atlas = Atlas()
server = MCPServer("atlas", title="3GPP Spec Atlas", instructions=INSTRUCTIONS, version=atlas.version)
_lock = threading.Lock()


def _serial(fn):
    """Run tool bodies one at a time: they share one read-only SQLite connection and small caches."""
    @functools.wraps(fn)
    def wrap(*a, **k):
        with _lock:
            return fn(*a, **k)
    return wrap


RO = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)


@server.tool(annotations=RO)
@_serial
def atlas_resolve(term: str) -> dict[str, Any]:
    """Identify what a name refers to: network function (AMF), interface (N2), spec (24.501),
    abbreviation (NSSAI) or protocol object (Registration reject). Returns ranked, typed candidates."""
    return atlas.resolve(term)


@server.tool(annotations=RO)
@_serial
def atlas_where_defined(entity: str, release: int | None = None) -> dict[str, Any]:
    """The clause that defines a network function, interface, spec or protocol object in one release,
    with a release-exact citation and its status in the other releases."""
    return atlas.where_defined(entity, release)


@server.tool(annotations=RO)
@_serial
def atlas_spec(ts: str) -> dict[str, Any]:
    """Catalogue entry for one spec (for example 38.331): title, working group, stage, and for each
    release the version, date, page count, PDF link and a spec-level citation."""
    return atlas.spec_info(ts)


@server.tool(annotations=RO)
@_serial
def atlas_search_clauses(query: str, release: int | None = None, series: str | None = None,
                         specs: list[str] | None = None, limit: int = 10, system: str = "auto") -> dict[str, Any]:
    """Find clauses by title words, then by words in clause text (332 specs indexed). Optional filters:
    series ('24'), specs (['24.501']). limit is at most 25. system: auto (from the query, else 5GS), 5GS, EPS,
    IMS, 2G/3G or any; clauses of other systems rank lower. Each hit carries a citation."""
    return atlas.search_clauses(query, release, series, specs, limit, system)


@server.tool(annotations=RO)
@_serial
def atlas_explore(topic: str, release: int | None = None, system: str = "auto",
                  perspectives: list[str] | None = None, per_perspective: int = 3) -> dict[str, Any]:
    """One topic (PDU session, registration, RRC setup ...) from several angles: the best clauses per
    perspective - requirements, definition, architecture, procedures, protocol, encoding (messages and IEs),
    service_api, policy_charging, security, management_test. system: auto (from the topic, else 5GS), 5GS, EPS,
    IMS, 2G/3G or any. perspectives limits the list; per_perspective is at most 5. Each hit carries a citation,
    the match (title, text or name), the basis of its perspective and how many same-titled clauses it stands for."""
    return atlas.explore(topic, release, system, perspectives, per_perspective)


@server.tool(annotations=RO)
@_serial
def atlas_lookup_protocol(protocol: str, object: str, release: int | None = None,  # noqa: A002
                          kind: str | None = None) -> dict[str, Any]:
    """The defining clause of a protocol object. protocol: NR-RRC, LTE-RRC, 5GS-NAS, EPS-NAS, NGAP, S1AP,
    PFCP, GTPv2-C, Diameter-S6a or auto. object: a message, procedure, IE, cause ('cause #7') or timer
    ('T3512'); decoder spellings such as 'UL_CCCH / RRC Setup Req' or 'Attach request Msg' work.
    kind (optional): message, command, procedure, ie, avp, definition, cause, timer."""
    return atlas.lookup_protocol(protocol, object, release, kind)


@server.tool(annotations=RO)
@_serial
def atlas_toc(ts: str, release: int | None = None, prefix: str | None = None, depth: int | None = None) -> dict[str, Any]:
    """Clause tree of one spec in one release with page numbers, optionally limited to a clause prefix
    (for example '8.2.9') and a depth below it. At most 200 nodes per call."""
    return atlas.toc(ts, release, prefix, depth)


@server.tool(annotations=RO)
@_serial
def atlas_interface(name: str, release: int | None = None) -> dict[str, Any]:
    """A reference point or interface (N2, S1-MME, NR-Uu): endpoints, plane, protocol stack with the
    spec of each layer, and its defining clause."""
    return atlas.interface(name, release)


@server.tool(annotations=RO)
@_serial
def atlas_function(name: str, release: int | None = None) -> dict[str, Any]:
    """A network function (AMF, NSSF, MME): domain, service name, interfaces and peers, specs and its
    defining clause."""
    return atlas.function(name, release)


@server.tool(annotations=RO)
@_serial
def atlas_refs(ts: str, release: int | None = None, direction: str = "out") -> dict[str, Any]:
    """Normative references of a spec in one release: direction 'out' lists specs it cites,
    'in' lists specs that cite it."""
    return atlas.refs(ts, release, direction)


@server.tool(annotations=RO)
@_serial
def atlas_diff(ts: str, from_release: int, to_release: int) -> dict[str, Any]:
    """Clauses added, removed, moved, retitled or made void in a spec between two releases
    (the same algorithm as the Atlas page)."""
    return atlas.diff(ts, from_release, to_release)


@server.tool(annotations=RO)
@_serial
def atlas_reading_route(topic: str, release: int | None = None) -> dict[str, Any]:
    """An ordered reading list for a topic, from architecture to protocols to tests. Topics:
    RedCap, Network slicing, VoNR, NTN, eDRX and PSM."""
    return atlas.reading_route(topic, release)


@server.custom_route("/", methods=["GET"])
async def info(request):  # noqa: ARG001 - Starlette signature
    from starlette.responses import JSONResponse

    return JSONResponse({"service": "3GPP Spec Atlas MCP", "version": atlas.version, "snapshot": atlas.snapshot,
                         "server_version": __version__, "commit": os.environ.get("ATLAS_COMMIT", "unknown"),
                         "profile": atlas.profile, "mcp_endpoint": "/mcp", "transport": "streamable-http",
                         "tools": 12, "default_release": DEFAULT_RELEASE,
                         "note": "Locations and citations only; no specification text is returned."})


# Not /healthz: Cloud Run reserves URL paths ending in "z" and answers them with its own 404.
@server.custom_route("/health", methods=["GET"])
async def health(request):  # noqa: ARG001
    from starlette.responses import PlainTextResponse

    return PlainTextResponse("ok")


def main() -> None:
    ap = argparse.ArgumentParser(description="3GPP Spec Atlas MCP server")
    ap.add_argument("--http", action="store_true", help="serve streamable HTTP instead of stdio")
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8080)
    args = ap.parse_args()

    # Build the default release's title and protocol indexes in the background so first calls are fast.
    def warm() -> None:
        with _lock:
            atlas._title_index(DEFAULT_RELEASE)
            atlas.lookup_protocol("auto", "warm-up", DEFAULT_RELEASE)

    threading.Thread(target=warm, daemon=True).start()
    if not args.http:
        server.run("stdio")
        return
    port = int(os.environ.get("PORT", args.port))
    # Stateless JSON mode: any instance can answer any request, which suits scale-to-zero hosting.
    server.run("streamable-http", host=args.host, port=port, stateless_http=True, json_response=True)


if __name__ == "__main__":
    main()
