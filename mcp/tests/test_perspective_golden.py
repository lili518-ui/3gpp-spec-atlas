"""The Python search perspectives must match the page's AtlasPerspective module.

The test takes the module and the tokenizer (stem, tokens, textOf) out of index.html, runs them in Node
on sampled clauses and queries, and compares classification, system detection, query expansion and the
ranking of real candidate lists with atlas_core.perspective.
"""

from __future__ import annotations

import json
import random
import re
import shutil
import subprocess

import pytest

from atlas_core.extract import page_scripts, read_page
from atlas_core.perspective import Perspectives, name_score

from conftest import PAGE

NODE = shutil.which("node")
QUERIES = ["PDU session", "registration", "IMS registration", "attach", "RRC setup", "PFCP session establishment",
           "handover", "QoS flow", "paging", "authentication", "extended DRX", "SIP INVITE", "routing area update", "NG setup"]


def _lift(code: str, name: str) -> str:
    """One `const name = ...;` line or `function name(...) {...}` block of the page code."""
    m = re.search(rf"\n( *)(?:const {name} = |function {name}\()", code)
    assert m, f"{name} not found in the page code"
    start, indent = m.start() + 1, m.group(1)
    line_end = code.index("\n", start)
    if code[line_end - 1] == "{":
        close = code.index(f"\n{indent}}}", start) + 1 + len(indent) + 1
        return code[start:close] + "\n"
    return code[start:line_end + 1]


@pytest.mark.skipif(not NODE, reason="node is not installed")
def test_perspectives_match_page_js(atlas, tmp_path):
    data, html, _ = read_page(PAGE)
    if "persp" not in data:
        pytest.skip("the page has no search perspectives (before 0.11.0)")
    scripts = page_scripts(html)
    module = next(s for s in scripts if "var AtlasPerspective" in s)
    app = max(scripts, key=len)
    helpers = "".join(_lift(app, n) for n in ("stem", "tokens", "textOf"))
    groups = {g["id"]: g["area"] for g in data["groups"]}
    meta = {s: {"group": v.get("g"), "area": groups.get(v.get("g")), "stage": v.get("st")} for s, v in data["specs"].items()}

    rng = random.Random(11)
    rows = atlas.db.execute(
        "SELECT r.ts, e.clause, e.title, COALESCE(u.clause, '') FROM toc_row r JOIN entry e ON e.ts = r.ts AND e.idx = r.idx "
        "LEFT JOIN entry u ON u.ts = r.ts AND u.idx = r.up_idx WHERE r.rel = 17 AND r.rowid % 97 = 0").fetchall()
    clauses = [list(x) for x in rng.sample(rows, min(600, len(rows)))] + [
        ["38.331", "", "– RRCSetup", "6.2.2"], ["23.501", "5.7.1.1", "QoS Flow", ""], ["24.501", "8.2.6", "Registration request", ""],
        ["33.128", "6.2.3.2.2", "PDU session establishment", ""], ["22.261", "6.1", "Network slicing", ""], ["24.501", "1", "Scope", ""],
    ]
    P = Perspectives(data["persp"], lambda s: meta[s])
    cand_sets = []
    for q in QUERIES[:6]:
        r = atlas.explore(q, 17)
        assert r["status"] == "ok"
        hits, _ = atlas._text_hits(q, 17)
        ix = atlas._title_index(17)
        cands = [{"s": ix["items"][k][0], "n": ix["items"][k][2], "t": ix["items"][k][3], "p": ix["items"][k][4], "up": "", "sc": sc, "via": "title"}
                 for k, sc in atlas._title_hits(17, atlas._variants(q))[:150]]
        for h in hits[:150]:
            c, t, _d = atlas._entries(h["ts"])[h["idx"]]
            cands.append({"s": h["ts"], "n": c, "t": t, "p": 0, "up": "", "sc": h["sc"], "via": "text"})
        cand_sets.append([q, cands])

    harness = (
        helpers + module +
        f"const P = {json.dumps(data['persp'])};\nconst META = {json.dumps(meta)};\n"
        "const X = AtlasPerspective.create(P, (s) => META[s], textOf);\n"
        f"const clauses = {json.dumps(clauses)};\nconst queries = {json.dumps(QUERIES)};\nconst sets = {json.dumps(cand_sets)};\n"
        "const out = {\n"
        "  classify: clauses.map(([s, n, t, up]) => { const r = X.classify(s, n, t, up); return r ? [r.p, r.i] : null; }),\n"
        "  system: clauses.map(([s]) => X.specSystem(s)),\n"
        "  detect: queries.map((q) => X.detect(q)),\n"
        "  expand: queries.map((q) => X.expand(q)),\n"
        "  names: queries.map((q) => AtlasPerspective.nameScore('– RRCSetupRequest', q)),\n"
        "  rank: sets.map(([q, c]) => X.rank(c, X.detect(q).system).map((g) => [g.id, g.hits.map((h) => [h.s, h.n, h.dup, h.score])])),\n"
        "};\nprocess.stdout.write(JSON.stringify(out));\n"
    )
    script = tmp_path / "persp.js"
    script.write_text(harness, encoding="utf-8")
    proc = subprocess.run([NODE, str(script)], capture_output=True, text=True, encoding="utf-8")
    assert proc.returncode == 0, proc.stderr[-2000:]
    js = json.loads(proc.stdout)

    py_classify = [(lambda r: [r["p"], r["i"]] if r else None)(P.classify(s, n, t, up)) for s, n, t, up in clauses]
    assert py_classify == js["classify"]
    assert [P.spec_system(c[0]) for c in clauses] == js["system"]
    assert [P.detect(q) for q in QUERIES] == js["detect"]
    assert [P.expand(q) for q in QUERIES] == js["expand"]
    assert [name_score("– RRCSetupRequest", q) for q in QUERIES] == js["names"]
    py_rank = [[[g["id"], [[h["s"], h["n"], h["dup"], h["score"]] for h in g["hits"]]] for g in P.rank(c, P.detect(q)["system"])]
               for q, c in cand_sets]
    assert py_rank == js["rank"]
    assert sum(1 for c in py_classify if c) > 400  # most sampled clauses get a perspective
