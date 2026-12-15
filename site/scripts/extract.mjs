// Extracts index data from ETSI PDFs of 3GPP specifications.
//
// Usage: node scripts/extract.mjs [--force] [--only 23.401,23.402]
//
// Reads every PDF in <workDir>/cache/etsi/inbox and <workDir>/cache/etsi/pdf,
// renames inbox files to the canonical ETSI file name, and writes one JSON per
// PDF to <workDir>/cache/extracted/. Each JSON holds the cover metadata, the
// bookmark outline with physical page numbers, the 3GPP specs referenced in
// clause 2 and the abbreviations listed in clause 3.

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { loadConfig } from './config.mjs';

const { workDir } = loadConfig();
const require = createRequire(path.join(workDir, 'cache/tools/package.json'));
const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);

const INBOX = path.join(workDir, 'cache/etsi/inbox');
const PDF_DIR = path.join(workDir, 'cache/etsi/pdf');
const OUT_DIR = path.join(workDir, 'cache/extracted');
const force = process.argv.includes('--force');
const argOnly = process.argv.indexOf('--only');
const only = argOnly > 0 ? process.argv[argOnly + 1].split(',') : null;
for (const d of [INBOX, PDF_DIR, OUT_DIR]) fs.mkdirSync(d, { recursive: true });

const TITLE_PREFIXES = [
  /^3rd Generation Partnership Project;\s*Technical Specification Group [^;]+;\s*/i,
  /^5G;\s*/i,
  /^LTE;\s*/i,
  /^Universal Mobile Telecommunications System \(UMTS\);\s*/i,
  /^Digital cellular telecommunications system \(Phase 2\+\) \(GSM\);\s*/i,
];
const WG_TSG = { C: 'CT', S: 'SA', R: 'RAN' };

// Groups text items into lines; a visible horizontal gap becomes a tab.
async function pageLines(doc, n) {
  const page = await doc.getPage(n);
  const { items } = await page.getTextContent();
  const rows = [];
  for (const it of items) {
    if (!it.str) continue;
    const y = Math.round(it.transform[5]);
    let row = rows.find((r) => Math.abs(r.y - y) <= 2);
    if (!row) rows.push((row = { y, items: [] }));
    row.items.push(it);
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.items.sort((a, b) => a.transform[4] - b.transform[4]);
    let s = '';
    let end = null;
    for (const it of r.items) {
      const x = it.transform[4];
      if (end !== null && x - end > 6) s += '\t';
      s += it.str;
      end = x + it.width;
    }
    return s.replace(/[  ]+/g, ' ').replace(/ *\t[\t ]*/g, '\t').trim();
  }).filter(Boolean);
}

async function pagesText(doc, from, to) {
  const lines = [];
  for (let n = from; n <= Math.min(to, doc.numPages); n++) {
    for (const l of await pageLines(doc, n)) {
      // Drop running headers and footers.
      if (/^ETSI\b/.test(l) || /^3GPP T[SR] [\d.-]+ version/.test(l) || /^\d+$/.test(l)) continue;
      lines.push(l);
    }
  }
  return lines;
}

function splitClause(title) {
  // Some bookmarks encode the en dash as "Œ".
  const t = title.replace(/Œ/g, '–').replace(/\s+/g, ' ').trim();
  const m = t.match(/^(Annex\s+[A-Z]{1,2}\b|[A-Z]{1,2}(?:\.\d+[a-zA-Z]?)+|\d+[A-Za-z]?(?:\.\d+[a-zA-Z]?)*)\s*[:.]?\s+(.*)$/);
  if (!m) return { n: '', t };
  return { n: m[1].replace(/^Annex\s+/, ''), t: m[2], annex: /^Annex/.test(m[1]) || undefined };
}

async function outline(doc) {
  const rows = [];
  async function walk(items, depth) {
    for (const it of items) {
      let dest = it.dest;
      if (typeof dest === 'string') dest = await doc.getDestination(dest);
      let page = null;
      try {
        if (dest) page = (await doc.getPageIndex(dest[0])) + 1;
      } catch { /* unresolved destination */ }
      rows.push({ ...splitClause(it.title), p: page, d: depth });
      if (it.items?.length) await walk(it.items, depth + 1);
    }
  }
  await walk((await doc.getOutline()) || [], 0);
  return rows;
}

function sectionRange(rows, test) {
  const i = rows.findIndex(test);
  if (i < 0 || !rows[i].p) return null;
  const next = rows.slice(i + 1).find((r) => r.d <= rows[i].d && r.p);
  return { from: rows[i].p, to: next ? next.p : rows[i].p + 3, n: rows[i].n, next: next?.n };
}

const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Returns the lines between a clause heading and the next heading at the same or higher level.
async function sectionLines(doc, r, word) {
  const lines = await pagesText(doc, r.from, r.to);
  const head = new RegExp(`^${escapeRe(r.n)}\\s*\\t?.*${word}`, 'i');
  const start = lines.findIndex((l) => head.test(l));
  const stop = r.next ? new RegExp(`^${escapeRe(r.next)}\\s*\\t`) : null;
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (stop && stop.test(l)) break;
    out.push(l);
  }
  return out;
}

async function references(doc, rows) {
  const r = sectionRange(rows, (x) => x.n && /^(normative )?references$/i.test(x.t));
  if (!r) return [];
  const body = (await sectionLines(doc, r, 'references')).join('\n');
  const refs = new Set();
  for (const m of body.matchAll(/3GPP\s+T[SR]\s+(\d{2}\.\d{3}(?:-\d+)?)/g)) refs.add(m[1]);
  return [...refs];
}

async function abbreviations(doc, rows) {
  const r = sectionRange(rows, (x) => x.n && /^abbreviations$/i.test(x.t))
    || sectionRange(rows, (x) => x.n && /abbreviations/i.test(x.t));
  if (!r) return {};
  const out = {};
  for (const l of await sectionLines(doc, r, 'abbreviations')) {
    const m = l.match(/^([A-Za-z0-9][A-Za-z0-9\-/_.+&()' ]{0,24}?)\t+(.+)$/);
    if (!m || /^for the purposes/i.test(m[2])) continue;
    if (!/^[A-Z0-9]/.test(m[1]) || m[1].length < 2 || /^\d+(\.\d+)*$/.test(m[1])) continue;
    if (!out[m[1]]) out[m[1]] = m[2].trim();
  }
  return out;
}

// Stage 2 specs that define reference points as "N4: Reference point between ...".
const REF_POINT_SPECS = new Set(['23.501', '23.273', '23.288', '33.535']);

async function referencePoints(doc) {
  const found = {};
  for (let n = 1; n <= doc.numPages; n++) {
    const text = (await (await doc.getPage(n)).getTextContent()).items.map((i) => i.str).join(' ').replace(/\s+/g, ' ');
    for (const m of text.matchAll(/\b((?:N|NL|Nx|Nw|Ny|Y|Ta|Tn|NW)[A-Za-z0-9']{0,4})\s*:?\s*((?:A )?[Rr]eference point (?:between|for) .+?)(?=\.\s|\s(?:N|NL|Y|NW)[A-Za-z0-9]{0,4}\s*:|$)/g)) {
      if (!found[m[1]]) found[m[1]] = { desc: m[2].trim(), p: n };
    }
  }
  return found;
}

// Reference point lists of the form "S1-MME : Reference point for ..." or "S5 : It provides ...",
// inside a clause titled "Reference points" or "List of reference points" (TS 23.401, 23.402, 23.682 ...).
// The name is followed by a colon (TS 23.401) or by a tab and a capitalised sentence (TS 23.402).
const LIST_ID = /^([A-Z][A-Za-z0-9]{0,6}(?:[-_*'][A-Za-z0-9*']{1,4}){0,2}(?:\/[A-Z][A-Za-z0-9-]{0,7})?)(?:\s*:\s*|\t+(?=[A-Z]))(\S.*)$/;

async function listedReferencePoints(doc, rows) {
  const found = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.n || !r.p || !/^(list of )?reference points?$/i.test(r.t)) continue;
    const next = rows.slice(i + 1).find((x) => x.d <= r.d && x.p);
    const stop = next ? new RegExp(`^${escapeRe(next.n)}\\s`) : null;
    let cur = null;
    let started = false;
    pages: for (let n = r.p; n <= Math.min(next ? next.p : r.p + 3, doc.numPages); n++) {
      for (const raw of await pageLines(doc, n)) {
        const l = raw.replace(/\t/g, ' ');
        if (/^ETSI\b/.test(l) || /^3GPP T[SR] [\d.-]+ version/.test(l) || /^\d+$/.test(l)) continue;
        if (!started) { started = new RegExp(`^${escapeRe(r.n)}\\s`).test(l); continue; }
        if (stop && stop.test(l)) break pages;
        const m = raw.match(LIST_ID);
        if (m && !/^(NOTE|Editor|UDP|IP|TCP|SCTP)$/i.test(m[1])) {
          cur = found[m[1]] ? null : (found[m[1]] = { desc: m[2].replace(/\t/g, ' '), p: n });
        } else if (cur && !/^(NOTE|Protocol assumption|-)/i.test(l) && !/[.:]$/.test(cur.desc)) {
          cur.desc += ' ' + l;
        } else {
          cur = null;
        }
      }
    }
  }
  for (const v of Object.values(found)) v.desc = v.desc.replace(/\s+/g, ' ').replace(/\.$/, '').trim();
  return found;
}

function cover(text1, text2) {
  text1 = text1.replace(/\s+/g, ' ').replace(/TECHNICAL (SPECIFICATION|REPORT)\s*/g, '');
  let m = text1.match(/ETSI (TS|TR) (\d{3} \d{3}(?:-\d+)?) V(\d+\.\d+\.\d+)\.? \((\d{4}-\d{2})\)\s*(.*?)\s*\(\s*3GPP (TS|TR) ([\d.]+(?:-\d+)?) version\s*([\d.]+) Release (\d+)\s*\)?/); // TS 22.001 v19.0.1 lacks the ")"
  if (!m) {
    // A 3GPP-style cover (TS 33.185 v19.0.0): "3rd Generation Partnership Project; ...; Title (Release 19)".
    const g = text1.match(/ETSI (TS|TR) (\d{3}) (\d{3})(-\d+)? V(\d+\.\d+\.\d+)\.? \((\d{4}-\d{2})\)\s*(.*?)\s*\(Release (\d+)\)/);
    if (g) m = [g[0], g[1], `${g[2]} ${g[3]}${g[4] || ''}`, g[5], g[6], g[7], g[1], `${g[2].slice(1)}.${g[3]}${g[4] || ''}`, g[5], g[8]];
  }
  if (!m) throw new Error('Unrecognised ETSI cover: ' + text1.slice(0, 160));
  let title = m[5].trim();
  for (let prev = ''; prev !== title;) {
    prev = title;
    for (const re of TITLE_PREFIXES) title = title.replace(re, '');
  }
  const wg = text2.match(/[RD]TS\/TSG([CSR])-?(\d{2})/);
  return {
    type: m[6],
    spec: m[7],
    etsi: `${m[1]} ${m[2]}`,
    version: m[3],
    date: m[4],
    release: Number(m[9]),
    fullTitle: m[5].trim(),
    title,
    wg: wg ? `${WG_TSG[wg[1]]}${Number(wg[2])}` : null,
  };
}

const canonical = (c) => {
  const num = c.etsi.split(' ').slice(1).join('');
  const ver = c.version.split('.').map((x) => x.padStart(2, '0')).join('');
  return `${c.type.toLowerCase()}_${num}v${ver}p.pdf`;
};

async function processFile(file) {
  const data = new Uint8Array(fs.readFileSync(file));
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;
  const p1 = (await pageLines(doc, 1)).join(' ');
  const p2 = doc.numPages > 1 ? (await pageLines(doc, 2)).join(' ') : '';
  const meta = cover(p1, p2);
  const name = canonical(meta);
  const outFile = path.join(OUT_DIR, name.replace(/\.pdf$/, '.json'));
  if ((only && !only.includes(meta.spec)) || (!force && fs.existsSync(outFile))) {
    await doc.destroy();
    return { name, skipped: true };
  }
  const rows = await outline(doc);
  const result = {
    ...meta,
    file: name,
    pages: doc.numPages,
    outline: rows,
    refs: await references(doc, rows),
    abbrevs: await abbreviations(doc, rows),
  };
  const listed = await listedReferencePoints(doc, rows);
  const defined = REF_POINT_SPECS.has(meta.spec) ? await referencePoints(doc) : {};
  if (Object.keys(listed).length || Object.keys(defined).length) result.refPoints = { ...listed, ...defined };
  await doc.destroy();
  fs.writeFileSync(outFile, JSON.stringify(result));
  return { name, result };
}

const files = [
  ...fs.readdirSync(INBOX).filter((f) => f.endsWith('.pdf')).map((f) => path.join(INBOX, f)),
  ...fs.readdirSync(PDF_DIR).filter((f) => f.endsWith('.pdf')).map((f) => path.join(PDF_DIR, f)),
];
let failed = 0;
for (const f of files) {
  // A PDF already in the pdf folder carries its canonical name, so its extract is found without opening it.
  if (!force && !only && path.dirname(f) === PDF_DIR && fs.existsSync(path.join(OUT_DIR, path.basename(f).replace(/\.pdf$/, '.json')))) continue;
  try {
    const { name, result, skipped } = await processFile(f);
    const dest = path.join(PDF_DIR, name);
    if (path.resolve(f) !== path.resolve(dest)) fs.renameSync(f, dest);
    if (skipped) continue;
    const r = result;
    console.log(`${r.type} ${r.spec.padEnd(9)} v${r.version.padEnd(8)} ${String(r.pages).padStart(5)}p  outline ${String(r.outline.length).padStart(4)}  refs ${String(r.refs.length).padStart(3)}  abbr ${String(Object.keys(r.abbrevs).length).padStart(3)}  ${r.wg || '-'}  ${r.title}`);
  } catch (e) {
    failed++;
    console.log(`FAILED ${path.basename(f)}: ${e.message}`);
  }
}
if (failed) process.exitCode = 1;
