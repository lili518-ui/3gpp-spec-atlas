"""Search perspectives, ported from the Atlas page (src/perspective.js, the AtlasPerspective module).

The rules are data: data/perspectives.json in the page source, embedded in the page as `persp` and
stored by build.py in the blob table. Keep this file and the page module identical in behaviour:
tests/test_perspective_golden.py runs the page module with node and compares the results.
"""

from __future__ import annotations

import re
from typing import Callable

from .text import text_of


# Words of a camel-case name, as the page's /[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g: UEAuthentication is UE, Authentication.
_CAMEL = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+")


def compact(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", str(s).lower())


def norm_title(t: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"^[\s–—-]+", "", str(t).lower())).strip()


def name_score(entry: str, q: str) -> float:
    """Unnumbered entries (ASN.1 definitions) whose name matches the query with spaces and signs dropped."""
    cq = compact(q)
    if len(cq) < 4:
        return 0
    ce = compact(entry)
    if ce == cq:
        return 30
    if ce.startswith(cq):
        return 24 - (len(ce) - len(cq)) / 8
    return 0


def _clause_key(c: str) -> tuple:
    """Clause numbers compared part by part, numbers as numbers (as cmpClause in the page module)."""
    return tuple((0, int(p), "") if p.isdigit() else (1, 0, p) for p in c.split("."))


def _cmp_key(h: dict) -> tuple:
    return (h["s"], _clause_key(h.get("n") or ""), h.get("t") or "")


class Perspectives:
    def __init__(self, P: dict, spec_meta: Callable[[str], dict]):
        self.P = P
        self.spec_meta = spec_meta
        rx = lambda s, flags=0: None if s is None else re.compile(s, flags)  # noqa: E731
        self.rules = [{
            "i": i, "p": r.get("perspective"), "w": r.get("weight", 0), "note": r.get("note", ""),
            "ts": rx(r.get("ts")), "clause": rx(r.get("clause")), "up": rx(r.get("up")), "title": rx(r.get("title"), re.I),
            "areas": r.get("areas"), "groups": r.get("groups"), "stage": r.get("stage"),
        } for i, r in enumerate(P["rules"])]
        self.sys_rules = [{"ts": rx(r.get("ts")), "areas": r.get("areas"), "groups": r.get("groups"), "system": r["system"]}
                          for r in P["specSystem"]]
        self.phrases = [(sys, [text_of(x) for x in P["queryPhrases"].get(sys, [])]) for sys in P["systems"]]
        self.label = {p["id"]: p["label"] for p in P["perspectives"]}
        self.expansions = [(text_of(a), text_of(b)) for a, b in P.get("expand", [])]
        self.demotes = [(re.compile(d["title"], re.I), d.get("weight", 0)) for d in P.get("demote", [])]
        self.svc = re.compile(P["serviceName"]["pattern"]) if P.get("serviceName") else None
        self._sys: dict[str, str | None] = {}

    def spec_system(self, s: str) -> str | None:
        if s in self._sys:
            return self._sys[s]
        m = self.spec_meta(s)
        out = None
        for r in self.sys_rules:
            if r["groups"] and m.get("group") not in r["groups"]:
                continue
            if r["areas"] and m.get("area") not in r["areas"]:
                continue
            if r["ts"] and not r["ts"].search(s):
                continue
            out = r["system"]
            break
        self._sys[s] = out
        return out

    def classify(self, s: str, n: str, t: str, up: str) -> dict | None:
        """The first rule a clause matches; None when no rule matches or the rule drops the clause."""
        m = self.spec_meta(s)
        for r in self.rules:
            if r["ts"] and not r["ts"].search(s):
                continue
            if r["groups"] and m.get("group") not in r["groups"]:
                continue
            if r["areas"] and m.get("area") not in r["areas"]:
                continue
            if r["stage"] and r["stage"] != m.get("stage"):
                continue
            if r["clause"] and not r["clause"].search(n or ""):
                continue
            if r["up"] and not r["up"].search(up or ""):
                continue
            if r["title"] and not r["title"].search(t or ""):
                continue
            return r if r["p"] else None
        return None

    def detect(self, q: str, choice: str | None = None) -> dict:
        """The system a query names, else the default; "any" turns the system weighting off."""
        if choice and choice != "auto":
            return {"system": choice, "auto": False, "phrases": []}
        x = text_of(q)
        for sys, lst in self.phrases:
            hit = [p for p in lst if p in x]
            if hit:
                return {"system": sys, "auto": True, "phrases": [p.strip() for p in hit]}
        return {"system": self.P["defaultSystem"], "auto": True, "phrases": []}

    def expand(self, q: str) -> list[str]:
        """Other wordings of the query: each listed phrase replaced ("RRC setup" -> "RRC connection establishment")."""
        x = text_of(q)
        return [x.replace(a, b, 1).strip() for a, b in self.expansions if a in x]

    def adjust(self, s: str, system: str | None) -> float:
        if not system or system == "any":
            return 0
        sys = self.spec_system(s)
        if sys is None:
            return 0
        return self.P["systemAdjust"]["match"] if sys == system else self.P["systemAdjust"]["other"]

    def demotion(self, t: str) -> float:
        """Weight added in every perspective for titles such as informative annexes."""
        return sum(w for rx, w in self.demotes if rx.search(t or ""))

    def system_free(self, q: str, system: str) -> list[str] | None:
        """The query without the words that only name its system ("IMS registration" in IMS specs is
        "registration"), or None when it has none of them or nothing else."""
        names = {text_of(w).strip() for w in self.P.get("systemNames", {}).get(system, [])}
        toks = [t for t in text_of(q).strip().split(" ") if t]
        rest = [t for t in toks if t not in names]
        return rest if rest and len(rest) < len(toks) else None

    def system_free_score(self, sc: float, title: str, sf: list[str], q: str) -> float:
        """The score of a title hit of that shorter query, sc: a match of every query word but not of the
        phrase, so the phrase and exact-title bonuses go, the dropped words count, less systemNamePenalty."""
        x, p = text_of(title), " ".join(sf)
        n = len([t for t in text_of(q).strip().split(" ") if t])
        if (" " + p) in x:
            sc -= 8
        if x.strip() == p:
            sc -= 8
        return sc + 10 * (n - len(sf)) - self.P.get("systemNamePenalty", 0)

    def service_words(self, s: str, n: str, t: str) -> list[list[str]] | None:
        """SBI service names in a clause title, each as its words: Nausf_UEAuthentication_Authenticate is
        ausf, ue, authentication, authenticate. None when the title names no service or the clause is
        not in one of serviceName's perspectives."""
        if not self.svc or "_" not in (t or ""):
            return None
        found = list(self.svc.finditer(t))
        if not found:
            return None
        r = self.classify(s, n, t, "")
        if not r or r["p"] not in self.P["serviceName"].get("perspectives", []):
            return None
        out = []
        for m in found:
            nf, *parts = m.group(0).split("_")
            words = [nf[1:]] + [w for x in parts for w in _CAMEL.findall(x)]
            out.append([w for w in text_of(" ".join(words)).strip().split(" ") if w])
        return out or None

    def service_score(self, names: list[list[str]] | None, q: str) -> float:
        """A title whose service name holds every query word: base, plus span times the share of the
        name's words that the query covers."""
        toks = list(dict.fromkeys(t for t in text_of(q).strip().split(" ") if t))
        if not names or not toks:
            return 0
        sn, best = self.P["serviceName"], 0
        for w in names:
            if all(t in w for t in toks):
                best = max(best, sn["base"] + sn["span"] * min(1, len(toks) / len(w)))
        return best

    def rank(self, cands: list[dict], system: str | None, per: int | None = None, per_spec: int | None = None,
             perspectives: list[str] | None = None) -> list[dict]:
        """Candidates {s, n, t, p, up, sc, via}: each perspective keeps its best few hits; clauses of one
        spec with the same title count once, with the others in dup."""
        per = per or self.P["perPerspective"]
        per_spec = per_spec or self.P["perSpecInPerspective"]
        want = set(perspectives) if perspectives else None
        groups: dict[str, dict[str, dict]] = {}
        for c in cands:
            r = self.classify(c["s"], c.get("n"), c.get("t"), c.get("up"))
            if not r or (want and r["p"] not in want):
                continue
            score = c["sc"] + r["w"] + self.adjust(c["s"], system) + self.demotion(c.get("t"))
            g = groups.setdefault(r["p"], {})
            key = f"{c['s']}|{norm_title(c.get('t') or '')}"
            e = g.get(key)
            if e is None:
                g[key] = {**c, "persp": r["p"], "note": r["note"], "rule": r["i"], "score": score, "dup": 0}
            else:
                e["dup"] += 1
                if score > e["score"] or (score == e["score"] and _cmp_key(c) < _cmp_key(e)):
                    e.update({**c, "persp": r["p"], "note": r["note"], "rule": r["i"], "score": score})
        out = []
        for p in self.P["perspectives"]:
            g = groups.get(p["id"])
            if not g:
                continue
            lst = sorted(g.values(), key=lambda h: (-h["score"], _cmp_key(h)))
            hits, n = [], {}
            for h in lst:
                n[h["s"]] = n.get(h["s"], 0) + 1
                if n[h["s"]] > per_spec:
                    continue
                hits.append(h)
                if len(hits) >= per:
                    break
            if hits:
                out.append({"id": p["id"], "label": self.label[p["id"]], "hits": hits})
        return out
