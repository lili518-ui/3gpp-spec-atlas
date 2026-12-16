// Search perspectives: which angle a clause gives on a topic (architecture, procedures, protocol
// behaviour, messages and IEs ...), the system a query is about, and the ranking of clause hits into
// a few hits per perspective. Shared by the page and by the Atlas MCP, whose Python port
// (mcp/atlas_core/perspective.py) must give the same results: tests compare the two.
//
// The rules are data (data/perspectives.json, embedded in the page as D.persp). create() takes them,
// a function that gives a spec's catalogue area, group and stage, and the page's textOf().
var AtlasPerspective = (() => {
  'use strict';

  const compact = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const normTitle = (t) => String(t).toLowerCase().replace(/^[\s–—-]+/, '').replace(/\s+/g, ' ').trim();

  function create(P, specMeta, textOf) {
    const rx = (s, flags) => (s == null ? null : new RegExp(s, flags));
    const rules = P.rules.map((r, i) => ({
      i, p: r.perspective || null, w: r.weight || 0, note: r.note || '',
      ts: rx(r.ts), clause: rx(r.clause), up: rx(r.up), title: rx(r.title, 'i'),
      areas: r.areas || null, groups: r.groups || null, stage: r.stage || null,
    }));
    const sysRules = P.specSystem.map((r) => ({ ts: rx(r.ts), areas: r.areas || null, groups: r.groups || null, system: r.system }));
    const phrases = P.systems.map((sys) => [sys, (P.queryPhrases[sys] || []).map((x) => textOf(x))]);
    const LABEL = new Map(P.perspectives.map((p) => [p.id, p.label]));
    const sysCache = new Map();

    function specSystem(s) {
      if (sysCache.has(s)) return sysCache.get(s);
      const m = specMeta(s);
      let out = null;
      for (const r of sysRules) {
        if (r.groups && !r.groups.includes(m.group)) continue;
        if (r.areas && !r.areas.includes(m.area)) continue;
        if (r.ts && !r.ts.test(s)) continue;
        out = r.system;
        break;
      }
      sysCache.set(s, out);
      return out;
    }

    // The first rule a clause matches; null when no rule matches or the rule drops the clause.
    function classify(s, n, t, up) {
      const m = specMeta(s);
      for (const r of rules) {
        if (r.ts && !r.ts.test(s)) continue;
        if (r.groups && !r.groups.includes(m.group)) continue;
        if (r.areas && !r.areas.includes(m.area)) continue;
        if (r.stage && r.stage !== m.stage) continue;
        if (r.clause && !r.clause.test(n || '')) continue;
        if (r.up && !r.up.test(up || '')) continue;
        if (r.title && !r.title.test(t || '')) continue;
        return r.p ? r : null;
      }
      return null;
    }

    // The system a query names, else the default; "any" turns the system weighting off.
    function detect(q, choice) {
      if (choice && choice !== 'auto') return { system: choice, auto: false, phrases: [] };
      const x = textOf(q);
      for (const [sys, list] of phrases) {
        const hit = list.filter((p) => x.includes(p));
        if (hit.length) return { system: sys, auto: true, phrases: hit.map((p) => p.trim()) };
      }
      return { system: P.defaultSystem, auto: true, phrases: [] };
    }

    // Other wordings of the query: the query with each listed phrase replaced, for clause titles that
    // name the topic differently ("RRC setup" is "RRC connection establishment").
    const expansions = (P.expand || []).map(([a, b]) => [textOf(a), textOf(b)]);
    function expand(q) {
      const x = textOf(q);
      return expansions.filter(([a]) => x.includes(a)).map(([a, b]) => x.replace(a, b).trim());
    }

    function adjust(s, system) {
      if (!system || system === 'any') return 0;
      const sys = specSystem(s);
      return sys == null ? 0 : sys === system ? P.systemAdjust.match : P.systemAdjust.other;
    }

    // Candidates: { s, n, t, p, up, sc, via } with via 'title', 'text' or 'name'. Each perspective keeps
    // its best few hits; clauses of one spec with the same title count once, with the others in dup.
    function rank(cands, system, opts = {}) {
      const per = opts.per || P.perPerspective;
      const perSpec = opts.perSpec || P.perSpecInPerspective;
      const want = opts.perspectives ? new Set(opts.perspectives) : null;
      const groups = new Map();
      for (const c of cands) {
        const r = classify(c.s, c.n, c.t, c.up);
        if (!r || (want && !want.has(r.p))) continue;
        const score = c.sc + r.w + adjust(c.s, system);
        const g = groups.get(r.p) || new Map();
        groups.set(r.p, g);
        const key = `${c.s}|${normTitle(c.t)}`;
        const e = g.get(key);
        if (!e) g.set(key, { ...c, persp: r.p, note: r.note, rule: r.i, score, dup: 0 });
        else {
          e.dup++;
          if (score > e.score || (score === e.score && cmpHit(c, e) < 0)) Object.assign(e, c, { persp: r.p, note: r.note, rule: r.i, score });
        }
      }
      const out = [];
      for (const p of P.perspectives) {
        const g = groups.get(p.id);
        if (!g) continue;
        const list = [...g.values()].sort((a, b) => b.score - a.score || cmpHit(a, b));
        const hits = [], n = {};
        for (const h of list) {
          if ((n[h.s] = (n[h.s] || 0) + 1) > perSpec) continue;
          hits.push(h);
          if (hits.length >= per) break;
        }
        if (hits.length) out.push({ id: p.id, label: LABEL.get(p.id), hits });
      }
      return out;
    }

    return { specSystem, classify, detect, expand, rank, compact, normTitle };
  }

  // Clause numbers compared part by part, numbers as numbers: 9.2.5 before 16.7.5, 5.2.2.2 before 5.2.2.12.
  function cmpClause(x, y) {
    const a = x.split('.'), b = y.split('.');
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      if (a[i] === b[i]) continue;
      const na = /^\d+$/.test(a[i]), nb = /^\d+$/.test(b[i]);
      if (na && nb) return Number(a[i]) - Number(b[i]);
      if (na !== nb) return na ? -1 : 1;
      return a[i] < b[i] ? -1 : 1;
    }
    return a.length - b.length;
  }
  // Deterministic order for equal scores: spec, then clause, then title.
  function cmpHit(a, b) {
    if (a.s !== b.s) return a.s < b.s ? -1 : 1;
    const c = cmpClause(a.n || '', b.n || '');
    if (c) return c < 0 ? -1 : 1;
    return (a.t || '') < (b.t || '') ? -1 : (a.t || '') > (b.t || '') ? 1 : 0;
  }

  // Unnumbered entries (ASN.1 definitions) whose name matches the query once spaces and signs are
  // dropped: "RRC setup" finds "– RRCSetup". Exact names score 30, names that start with it less.
  function nameScore(entry, q) {
    const cq = compact(q);
    if (cq.length < 4) return 0;
    const ce = compact(entry);
    if (ce === cq) return 30;
    if (ce.startsWith(cq)) return 24 - (ce.length - cq.length) / 8;
    return 0;
  }

  return { create, compact, normTitle, nameScore };
})();
if (typeof module !== 'undefined') module.exports = AtlasPerspective;
