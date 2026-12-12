// Builds the full-text index from the page text extracted by fulltext.mjs.
//
// Each release's text of a spec is cut into clauses at the clause headings
// (found through the bookmark outline), and every clause entry of the compact
// clause index gets the terms of its text, merged over the releases that have
// it. The encoding is in src/fulltext.js.

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Release text files by "spec|release".
function textFiles(textDir) {
  const out = new Map();
  if (!fs.existsSync(textDir)) return out;
  for (const f of fs.readdirSync(textDir)) {
    const m = f.match(/^t[sr]_1(\d{2})(\d{3})(-\d+)?v(\d\d)\d{4}p\.json\.gz$/);
    if (m) out.set(`${m[1]}.${m[2]}${m[3] || ''}|${Number(m[4])}`, path.join(textDir, f));
  }
  return out;
}

// Cuts one release's text into [entry, text] at the heading lines of its clauses.
function clauseTexts(z, rel, pages) {
  const rows = [];
  for (let j = 0, i = -1, p = 0; j < z.r[rel].length; j += 2) {
    i += z.r[rel][j];
    p += z.r[rel][j + 1];
    rows.push({ i, p });
  }
  const lines = [];
  pages.forEach((t, k) => { for (const l of t.split('\n')) lines.push({ l, p: k + 1 }); });
  const starts = [];
  let at = 0, found = 0;
  for (const row of rows) {
    const [n, t] = z.c[row.i];
    const re = n ? new RegExp(`^${escapeRe(n)}\\.?\\s`) : new RegExp(`^${escapeRe(t.slice(0, 30))}`);
    let k = at;
    while (k < lines.length && lines[k].p < row.p) k++;
    let hit = -1;
    for (let q = k; q < lines.length && lines[q].p <= row.p + 1; q++) if (re.test(lines[q].l)) { hit = q; break; }
    if (hit >= 0) found++;
    // Without a heading line the clause starts at the top of its bookmarked page.
    at = hit >= 0 ? hit : Math.max(at, k);
    starts.push(at);
  }
  const out = rows.map((row, k) => [row.i, lines.slice(starts[k], k + 1 < rows.length ? starts[k + 1] : lines.length).map((x) => x.l).join('\n')]);
  return { out, found, rows: rows.length };
}

// Clauses left out: the boilerplate front and back matter (foreword, legal notice, history) and change
// history annexes. Other unnumbered bookmarks stay, such as the ASN.1 definitions of TS 38.331 ("– CellGroupConfig").
const skipEntry = ([n, t]) => (!n && /^(intellectual property rights|legal notice|modal verbs terminology|foreword|history|information and legal)$/i.test(t.trim()))
  || /change history/i.test(t);

export function buildFullText({ toc, releases, textDir, T, maxShare = 1 }) {
  const files = textFiles(textDir);
  const specs = Object.keys(toc);
  const lists = new Map(); // term → flat [entry, mask, frequent, ...]
  const stats = { releases: 0, clauses: 0, headings: 0, missing: [] };
  let base = 0;
  for (const s of specs) {
    const z = toc[s];
    // Releases in which each entry exists; the page derives the same from the clause index.
    const exists = new Array(z.c.length).fill(0);
    for (const r of releases) {
      if (!z.r[r]) continue;
      for (let j = 0, i = -1; j < z.r[r].length; j += 2) exists[(i += z.r[r][j])] |= 1 << (r - releases[0]);
    }
    const merged = z.c.map(() => null);
    for (const r of releases) {
      if (!z.r[r]) continue;
      const f = files.get(`${s}|${r}`);
      if (!f) { stats.missing.push(`${s} Rel-${r}`); continue; }
      const { pages } = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)));
      const { out, found, rows } = clauseTexts(z, r, pages);
      stats.releases++;
      stats.clauses += rows;
      stats.headings += found;
      const bit = 1 << (r - releases[0]);
      for (const [i, text] of out) {
        if (skipEntry(z.c[i])) continue;
        const m = merged[i] || (merged[i] = new Map());
        for (const [t, k] of T.terms(text)) {
          const e = m.get(t);
          if (e) { e[0] |= bit; e[1] = Math.max(e[1], k); } else m.set(t, [bit, k]);
        }
      }
    }
    merged.forEach((m, i) => {
      if (!m) return;
      for (const [t, [mask, k]] of m) {
        let l = lists.get(t);
        if (!l) lists.set(t, (l = []));
        l.push(base + i, mask === exists[i] ? 0 : mask, k >= 3 ? 1 : 0);
      }
    });
    base += z.c.length;
  }
  // Terms found in more than maxShare of all clause entries are left out like stop words.
  const limit = Math.floor(base * maxShare);
  const vocab = [...lists.keys()].sort();
  const kept = vocab.filter((t) => lists.get(t).length / 3 <= limit);
  const common = vocab.filter((t) => lists.get(t).length / 3 > limit);
  const postings = kept.map((t) => {
    const l = lists.get(t);
    const items = [];
    for (let j = 0; j < l.length; j += 3) items.push([l[j], l[j + 1], l[j + 2]]);
    return T.encodeList(items);
  });
  stats.terms = kept.length;
  stats.postings = kept.reduce((n, t) => n + lists.get(t).length / 3, 0);
  stats.entries = base;
  return { specs, v: T.encodeVocab(kept), p: postings.join(' '), common, stats };
}
