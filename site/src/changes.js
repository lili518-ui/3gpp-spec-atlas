// Clause changes of a spec between two releases. Shared by the page and by
// scripts/build.mjs, which runs this file to precompute the per-release counts.
//
// Works on the compact clause index (see build.mjs): `c` lists each distinct
// [clause, title, depth] and `r[release]` the delta pairs [index step, page step].
// Clauses are matched in four passes:
//   1. same number and title (case and spacing ignored)        → unchanged
//   2. same title under the same parent, or a title that is
//      unique in both versions, at another number              → moved
//   3. same number, other title ("Void" counts as made void)   → retitled or made void
//   4. the rest                                                → added or removed
// Unnumbered front matter (foreword, history) and placeholders such as "Void"
// or "… (moved)" are never listed as added or removed.
var AtlasChanges = (() => {
  'use strict';

  const PLACEHOLDER = /^(void|spare|not used)\b|\((moved|void)\)\s*$|^(this )?clause (is )?(void|moved)/i;
  // Titles too common to identify a clause on their own.
  const GENERIC = /^(general|void|introduction|overview|description|definitions?|abbreviations|symbols|scope|references|procedures?|requirements|messages|information elements|data types|structure|usage|principles|error handling|feature negotiation|resources|notifications|simple data types|structured data types|enumerations|binary data|security|application errors|protocol errors|resource structure|methods|data model|parameters|introductory description|resource definition)$/;
  const normTitle = (t) => t.toLowerCase()
    .replace(/[‐-―]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ').replace(/\s*\.$/, '').trim();
  const normNum = (n) => n.replace(/\.$/, '').trim();

  // Normalised fields of every distinct entry of a spec, built once per spec.
  const specCache = new WeakMap();
  function entriesOf(z) {
    let e = specCache.get(z);
    if (!e) {
      e = { num: [], title: [], place: [], rows: new Map() };
      for (const [n, t] of z.c) {
        e.num.push(normNum(n));
        e.title.push(normTitle(t));
        e.place.push(PLACEHOLDER.test(t.trim()));
      }
      specCache.set(z, e);
    }
    return e;
  }

  // Numbered rows of one release: { i: entry index, p: page, par: parent entry index or -1 }.
  function rowsOf(z, rel) {
    const e = entriesOf(z);
    if (e.rows.has(rel)) return e.rows.get(rel);
    const seq = z.r[rel];
    let out = null;
    if (seq) {
      out = [];
      const stack = [];
      for (let j = 0, i = -1, p = 0; j < seq.length; j += 2) {
        i += seq[j];
        p += seq[j + 1];
        const d = z.c[i][2];
        while (stack.length && z.c[stack[stack.length - 1]][2] >= d) stack.pop();
        if (e.num[i]) out.push({ i, p, par: stack.length ? stack[stack.length - 1] : -1 });
        stack.push(i);
      }
    }
    e.rows.set(rel, out);
    return out;
  }

  // An outline that lists top-level clauses only, against a deeper one at least twice its size,
  // means the PDF bookmarks changed shape and the clauses cannot be compared.
  function shapeOf(z, A, B) {
    const flat = (rows) => rows.every((x) => z.c[x.i][2] === 0);
    const fa = flat(A), fb = flat(B);
    if (fa === fb || Math.min(A.length, B.length) * 2 > Math.max(A.length, B.length)) return null;
    return fa ? 'a' : 'b';
  }

  function compare(z, a, b) {
    const A = z && rowsOf(z, a), B = z && rowsOf(z, b);
    if (!A || !B) return null;
    const e = entriesOf(z);
    const num = (x) => e.num[x.i], title = (x) => e.title[x.i], place = (x) => e.place[x.i];
    const parent = (x) => (x.par >= 0 ? e.title[x.par] : '');
    const mA = new Map(), mB = new Map();
    const pair = (x, y) => { mA.set(x, y); mB.set(y, x); };
    const same = [], moved = [], retitled = [], voided = [];

    // 1. unchanged
    const byNumA = new Map();
    for (const x of A) if (!byNumA.has(num(x))) byNumA.set(num(x), x);
    for (const y of B) {
      const x = byNumA.get(num(y));
      if (x && !mA.has(x) && (x.i === y.i || title(x) === title(y))) { pair(x, y); same.push(y); }
    }
    // 2. moved: a key that is unique among the unmatched clauses of both versions
    const pass = (key, ok) => {
      const ua = new Map(), ub = new Map();
      for (const x of A) if (!mA.has(x) && !place(x) && ok(x)) { const k = key(x); ua.set(k, ua.has(k) ? null : x); }
      for (const y of B) if (!mB.has(y) && !place(y) && ok(y)) { const k = key(y); ub.set(k, ub.has(k) ? null : y); }
      for (const [k, x] of ua) {
        const y = ub.get(k);
        if (x && y) { pair(x, y); moved.push([x, y]); }
      }
    };
    pass((x) => `${title(x)}\u0001${parent(x)}`, (x) => !!parent(x) || !GENERIC.test(title(x)));
    const count = (rows) => {
      const m = new Map();
      for (const x of rows) m.set(title(x), (m.get(title(x)) || 0) + 1);
      return m;
    };
    const cA = count(A), cB = count(B);
    pass(title, (x) => title(x).length >= 12 && !GENERIC.test(title(x)) && cA.get(title(x)) === 1 && cB.get(title(x)) === 1);
    // 3. same number, other title
    for (const y of B) {
      if (mB.has(y)) continue;
      const x = byNumA.get(num(y));
      // A clause that moved away, or a void number taken by new text (listed as added).
      if (!x || mA.has(x) || (place(x) && !place(y))) continue;
      pair(x, y);
      if (place(x) && place(y)) same.push(y);
      else if (place(y)) voided.push([x, y]);
      else retitled.push([x, y]);
    }
    // 4. the rest
    const added = B.filter((y) => !mB.has(y) && !place(y));
    const removed = A.filter((x) => !mA.has(x) && !place(x));
    // Unmatched placeholders, so that every row of both versions is accounted for once.
    const ignored = [A.filter((x) => !mA.has(x) && place(x)).length, B.filter((y) => !mB.has(y) && place(y)).length];
    return { a: A.length, b: B.length, same: same.length, added, removed, moved, retitled, voided, ignored, shape: shapeOf(z, A, B) };
  }

  // [added, removed, moved, retitled, made void, outline shape: 0 same, 1 older flat, 2 newer flat]
  const counts = (d) => [d.added.length, d.removed.length, d.moved.length, d.retitled.length, d.voided.length, d.shape === 'a' ? 1 : d.shape === 'b' ? 2 : 0];

  return { compare, counts };
})();
