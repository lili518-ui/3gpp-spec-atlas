// Full-text index shared by the page and scripts/build.mjs: the tokenizer and
// the compact encoding of the vocabulary and posting lists.
//
// The index unit is a clause entry of a spec (one [clause, title, depth] of the
// compact clause index, shared by every release that has it). A posting list
// names, per term, the entries whose text contains it, in ascending global entry
// number. Each posting is one number, (gap - 1) * 4 + 2 * hasMask + frequent,
// followed by a release mask when hasMask is set; without a mask the term is in
// the entry's text in every release that has the entry. Numbers are written in
// base 32 with a continuation bit, one character per 5 bits.
var AtlasText = (() => {
  'use strict';

  // Words too common to narrow a search; they are left out of the index.
  const STOP = new Set(('a an and are as at be been being but by can could do does for from had has have how if in into is it its may might must not of on or shall should so such than that the their them then there these they this those to under up upon was were what which while who will with within without would '
    + 'also any each other only both either e.g i.e etc via per all some see clause clauses table figure note').split(' '));
  const stem = (w) => (w.length > 3 && /[a-z]s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
  const SPEC_NO = /^\d\d\.\d{3}$/;
  // Numbers are left out, except spec numbers, and so are table codes such as "0000001a", "001fh" or "0010cap".
  const keep = (x) => x.length >= 2 && x.length <= 40 && !STOP.has(x) && (!/^[\d.\-]+$/.test(x) || SPEC_NO.test(x))
    && !/^\d{3,}[a-z]/.test(x) && !/^(?=[a-f]*\d)[0-9a-f]{4,}h?$/.test(x);
  // A compound is a term of its own when joined by hyphens and not led by a number
  // ("s-nssai", "5g-guti", "cellstoaddmodext-v1710"); ranges such as "1..maxnrofcellmeas" are not.
  const whole = (w) => keep(w) && (SPEC_NO.test(w) || (!w.includes('.') && !/^\d+-/.test(w)));

  // Index terms of a text with their counts: words, hyphenated compounds and their
  // parts, and spec numbers ("23.501").
  function terms(s, out = new Map()) {
    for (let w of String(s).toLowerCase().split(/[^a-z0-9.\-]+/)) {
      w = w.replace(/^[.\-]+|[.\-]+$/g, '');
      if (!w) continue;
      if (whole(w)) { const t = stem(w); out.set(t, (out.get(t) || 0) + 1); }
      if (/[.\-]/.test(w)) {
        for (const p of w.split(/[.\-]+/)) if (keep(p)) { const t = stem(p); out.set(t, (out.get(t) || 0) + 1); }
      }
    }
    return out;
  }

  // The words of a query, each with the index terms that must all match for it:
  // a compound alone when the index has it, else its parts.
  function queryWords(q, has) {
    const out = [];
    for (let w of String(q).toLowerCase().split(/[^a-z0-9.\-]+/)) {
      w = w.replace(/^[.\-]+|[.\-]+$/g, '');
      if (!w) continue;
      const all = whole(w) ? stem(w) : null;
      const parts = /[.\-]/.test(w) ? w.split(/[.\-]+/).filter(keep).map(stem) : [];
      if (all && (has(all) || !parts.length)) out.push({ w, need: [all] });
      else if (parts.length) out.push({ w, need: parts });
      else out.push({ w, need: [], skipped: true });
    }
    return out;
  }

  const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const VAL = new Map([...ALPHA].map((c, i) => [c, i]));
  function putNum(out, n) {
    do {
      let d = n % 32;
      n = Math.floor(n / 32);
      if (n) d += 32;
      out.push(ALPHA[d]);
    } while (n);
  }

  // postings: ascending [entry, mask or 0, frequent 0/1]
  function encodeList(postings) {
    const out = [];
    let prev = -1;
    for (const [g, mask, freq] of postings) {
      putNum(out, (g - prev - 1) * 4 + (mask ? 2 : 0) + (freq ? 1 : 0));
      if (mask) out.push(ALPHA[mask]);
      prev = g;
    }
    return out.join('');
  }
  // Calls fn(entry, mask or 0, frequent) for each posting.
  function eachPosting(s, fn) {
    let prev = -1;
    for (let i = 0; i < s.length;) {
      let n = 0, mul = 1, d;
      do {
        d = VAL.get(s[i++]);
        n += (d % 32) * mul;
        mul *= 32;
      } while (d >= 32);
      const g = prev + 1 + Math.floor(n / 4);
      const mask = n & 2 ? VAL.get(s[i++]) : 0;
      fn(g, mask, n & 1);
      prev = g;
    }
  }

  // Sorted terms, front-coded: each item is one character for the length of the
  // prefix shared with the previous term, then the rest; items are space-separated.
  function encodeVocab(sorted) {
    let prev = '';
    return sorted.map((t) => {
      let k = 0;
      while (k < 63 && k < t.length && k < prev.length && t[k] === prev[k]) k++;
      prev = t;
      return ALPHA[k] + t.slice(k);
    }).join(' ');
  }
  function decodeVocab(s) {
    let prev = '';
    return s.split(' ').map((x) => (prev = prev.slice(0, VAL.get(x[0])) + x.slice(1)));
  }

  return { terms, queryWords, encodeList, eachPosting, encodeVocab, decodeVocab };
})();
