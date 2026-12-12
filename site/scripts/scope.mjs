// Measures what covering every TS of the 21 to 38 series would take: how many
// specs and PDFs, how much to fetch, and how large the page data would grow.
//
// Usage: node scripts/scope.mjs [--json]
//
// Input: the 3GPP "latest" folder listings saved in
// <workDir>/cache/3gpp/latest/Rel-NN.txt (spec numbers per release; Rel-19
// also has the zip size in KB), the ETSI version listings and the extracts of
// the PDFs indexed so far, and the built page of the current version. The
// estimates scale the current page by pages of text, using the pages per zip
// KB seen in the specs already indexed.

import fs from 'fs';
import zlib from 'zlib';
import path from 'path';
import { loadConfig, projectDir } from './config.mjs';
import { RELEASES, releaseVersions } from './etsi.mjs';
import { releaseLists, kindOf as kindOf3gpp } from './specs3gpp.mjs';

const { workDir } = loadConfig();
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const MB = (n) => (n / 1e6).toFixed(1) + ' MB';
const sum = (a) => a.reduce((n, x) => n + x, 0);
const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
const quantile = (a, q) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

const catalogue = new Set(readJson(path.join(projectDir, 'data/specs.json')).groups.flatMap((g) => g.specs));

// --- 3GPP listings ---------------------------------------------------------
// With --skip-tests the conformance test specs (34 series, 36.5xx, 37.5xx,
// 38.5xx) that the atlas does not have yet are left out.
const SKIP_TESTS = process.argv.includes('--skip-tests');
const TEST = /^(34\.|3[678]\.5)/;
function kindOf(id) {
  const k = kindOf3gpp(id);
  return k === 'ts' && SKIP_TESTS && TEST.test(id) && !catalogue.has(id) ? 'test' : k;
}
const listed = releaseLists(workDir); // release -> Map(id -> zip KB or null)
const zipKB = listed[19];

// --- what the atlas has now -------------------------------------------------
const versions = readJson(path.join(workDir, 'cache/etsi/listings/versions.json'));
const extractDir = path.join(workDir, 'cache/extracted');
const pdfDir = path.join(workDir, 'cache/etsi/pdf');
const extracts = fs.readdirSync(extractDir).filter((f) => f.endsWith('.json')).map((f) => {
  const x = readJson(path.join(extractDir, f));
  let bytes = 0;
  try { bytes = fs.statSync(path.join(pdfDir, x.file)).size; } catch {}
  return { spec: x.spec, release: x.release, pages: x.pages, clauses: x.outline.length, bytes };
});
const have = new Map(extracts.map((x) => [`${x.spec}|${x.release}`, x]));

// --- counts per release ------------------------------------------------------
const perRelease = {};
for (const r of RELEASES) {
  const c = { ts: 0, tr9: 0, internal: 0, test: 0 };
  for (const id of listed[r].keys()) c[kindOf(id)]++;
  perRelease[r] = c;
}
const tsUnion = new Set();
const tr9Union = new Set();
for (const r of RELEASES) for (const id of listed[r].keys()) {
  if (kindOf(id) === 'ts') tsUnion.add(id);
  if (kindOf(id) === 'tr9') tr9Union.add(id);
}
const bySeries = {};
for (const id of tsUnion) {
  const s = id.slice(0, 2);
  bySeries[s] ??= { ts: 0, inAtlas: 0, r19: 0 };
  bySeries[s].ts++;
  if (catalogue.has(id)) bySeries[s].inAtlas++;
  if (listed[19].has(id)) bySeries[s].r19++;
}
const notListed = [...catalogue].filter((id) => !tsUnion.has(id));

// --- ETSI against 3GPP for the specs already in the atlas -------------------
const lag = { listedNotOnEtsi: [], onEtsiNotListed: [] };
for (const id of catalogue) {
  const v = releaseVersions(versions, id);
  for (const r of RELEASES) {
    const g = listed[r].has(id), e = !!v[r];
    if (g && !e) lag.listedNotOnEtsi.push(`${id} R${r}`);
    if (e && !g) lag.onEtsiNotListed.push(`${id} R${r}`);
  }
}

// --- size model from the PDFs indexed so far --------------------------------
// Pages per zip KB, from Rel-19 PDFs of specs that 3GPP lists with a size.
const r19 = extracts.filter((x) => x.release === 19 && zipKB.get(x.spec));
const ratios = r19.map((x) => x.pages / zipKB.get(x.spec));
const pagesPerKB = median(ratios);
// Pages of each release relative to Rel-19, per spec, for specs in both.
const relFactor = {};
for (const r of RELEASES) {
  const pairs = extracts.filter((x) => x.release === r).map((x) => [x.pages, have.get(`${x.spec}|19`)?.pages]).filter((p) => p[1]);
  relFactor[r] = sum(pairs.map((p) => p[0])) / sum(pairs.map((p) => p[1]));
}
const bytesPerPage = median(extracts.filter((x) => x.bytes).map((x) => x.bytes / x.pages));
const bytesPerPageP90 = quantile(extracts.filter((x) => x.bytes).map((x) => x.bytes / x.pages), 0.9);
const clausesPerPage = sum(extracts.map((x) => x.clauses)) / sum(extracts.map((x) => x.pages));
const medianPages = median(extracts.filter((x) => x.release === 19).map((x) => x.pages));
// Least squares on logs: y = a * kb^b. Big zips grow slower than linearly
// in pages, since a codec spec zip can hold code and test vectors.
function logFit(xs, ys) {
  const lx = xs.map(Math.log), ly = ys.map(Math.log);
  const mx = sum(lx) / lx.length, my = sum(ly) / ly.length;
  const b = sum(lx.map((x, k) => (x - mx) * (ly[k] - my))) / sum(lx.map((x) => (x - mx) ** 2));
  return { a: Math.exp(my - b * mx), b };
}
const pageFit = logFit(r19.map((x) => zipKB.get(x.spec)), r19.map((x) => x.pages));
const byteFit = logFit(r19.filter((x) => x.bytes).map((x) => zipKB.get(x.spec)), r19.filter((x) => x.bytes).map((x) => x.bytes));
const MODEL = process.argv.includes('--linear') ? 'linear' : 'log';
const estPages19 = (id) => {
  const kb = zipKB.get(id);
  if (!kb) return medianPages;
  return Math.max(5, Math.round(MODEL === 'linear' ? Math.min(kb, 30000) * pagesPerKB : pageFit.a * Math.min(kb, 20000) ** pageFit.b));
};
const estBytes19 = (id) => {
  const kb = zipKB.get(id);
  return kb ? byteFit.a * kb ** byteFit.b : medianPages * bytesPerPage;
};

// Every TS spec-release pair, with the indexed pages where known.
const pairs = [];
for (const r of RELEASES) for (const id of listed[r].keys()) {
  if (kindOf(id) !== 'ts') continue;
  const h = have.get(`${id}|${r}`);
  const f = relFactor[r] || 1;
  const pages = h ? h.pages : Math.round(estPages19(id) * f);
  pairs.push({ id, r, have: !!h, pages, bytes: h ? h.bytes : (MODEL === 'linear' ? pages * bytesPerPage : estBytes19(id) * f) });
}
const toFetch = pairs.filter((p) => !p.have);
const overCap = toFetch.filter((p) => p.bytes > 10e6);
const fetchBytes = sum(toFetch.map((p) => p.bytes));
const allPages = sum(pairs.map((p) => p.pages));
const havePages = sum(extracts.map((x) => x.pages));
const largest = [...new Map(toFetch.filter((p) => p.r === 19 || !listed[19].has(p.id)).map((p) => [p.id, p])).values()]
  .sort((a, b) => b.pages - a.pages).slice(0, 15).map((p) => `${p.id} ~${p.pages} p`);
for (const p of pairs) {
  const s = bySeries[p.id.slice(0, 2)];
  s.pages = (s.pages || 0) + p.pages;
  if (!p.have) { s.toFetch = (s.toFetch || 0) + 1; s.fetchPages = (s.fetchPages || 0) + p.pages; }
  if (!p.have && p.r === 19) s.toFetch19 = (s.toFetch19 || 0) + 1;
  if (!p.have && p.bytes > 10e6) s.overCap = (s.overCap || 0) + 1;
}

// --- page data now and scaled ------------------------------------------------
const page = fs.readFileSync(path.join(workDir, 'build/3gpp-atlas-v0.6.0.html'), 'utf8');
const start = page.indexOf('{"meta":');
let depth = 0, i = start, inStr = false;
for (; i < page.length; i++) {
  const c = page[i];
  if (inStr) { if (c === '\\') i++; else if (c === '"') inStr = false; continue; }
  if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && !--depth) break;
}
const D = JSON.parse(page.slice(start, i + 1));
const SECTIONS = ['toc', 'ft', 'specs', 'refs', 'terms'];
const now = { page: Buffer.byteLength(page) };
const gzRatio = {};
for (const k of SECTIONS) {
  const raw = Buffer.from(JSON.stringify(D[k]));
  now[k] = raw.length;
  gzRatio[k] = raw.length / zlib.gzipSync(raw, { level: 9 }).length;
}
now.rest = now.page - sum(SECTIONS.map((k) => now[k]));
const specCount = tsUnion.size;
const pageScale = allPages / havePages;
const specScale = specCount / catalogue.size;
const est = {
  toc: now.toc * pageScale,
  ft: now.ft * pageScale,
  specs: now.specs * specScale,
  refs: now.refs * specScale,
  terms: now.terms * Math.sqrt(specScale),
  rest: now.rest,
};
est.total = sum(Object.values(est));
// Gzip, then base64 so the data can sit inside the HTML (4/3).
const packed = (sizes) => sum(SECTIONS.map((k) => (sizes[k] || 0) / gzRatio[k])) * 4 / 3 + now.rest;
const options = {
  // A: one file, everything as now (plain JSON).
  allPlain: est.total,
  // A': one file, everything, data gzipped.
  allPacked: packed(est),
  // B: one file, clause index for every TS, full text only for today's specs, gzipped.
  indexAllTextNow: packed({ ...est, ft: now.ft }),
  // B': the same without gzip.
  indexAllTextNowPlain: est.total - est.ft + now.ft,
  // D: one file, new specs as catalogue rows only (title, versions, cover link).
  catalogueOnly: now.page + (now.specs / catalogue.size) * (specCount - catalogue.size),
};
// C: page plus one data file per series; the largest file decides the 16 MB limit.
const seriesPages = {};
for (const p of pairs) seriesPages[p.id.slice(0, 2)] = (seriesPages[p.id.slice(0, 2)] || 0) + p.pages;
const shard = Object.fromEntries(Object.entries(seriesPages).map(([s, n]) => [s, (est.toc + est.ft) * n / allPages]));
const largestShard = Object.entries(shard).sort((a, b) => b[1] - a[1])[0];
options.filesTotalPlain = est.total;
options.filesTotalPacked = packed(est);
options.largestSeriesFile = largestShard[1];

const out = {
  perRelease,
  tsUnion: tsUnion.size,
  tr9Union: tr9Union.size,
  tsInAtlas: [...tsUnion].filter((id) => catalogue.has(id)).length,
  atlasNotListed: notListed,
  newTs: tsUnion.size - [...tsUnion].filter((id) => catalogue.has(id)).length,
  bySeries,
  etsiLag: { listedNotOnEtsi: lag.listedNotOnEtsi.length, sample: lag.listedNotOnEtsi.slice(0, 12), onEtsiNotListed: lag.onEtsiNotListed },
  multiPart: [...tsUnion].filter((id) => id.includes('-')).length,
  model: { kind: MODEL, pageFit, byteFit, pagesPerKB: +pagesPerKB.toFixed(4), ratioP10: +quantile(ratios, 0.1).toFixed(4), ratioP90: +quantile(ratios, 0.9).toFixed(4), relFactor, bytesPerPage: Math.round(bytesPerPage), bytesPerPageP90: Math.round(bytesPerPageP90), clausesPerPage: +clausesPerPage.toFixed(2), medianPages },
  pdfs: { pairs: pairs.length, have: pairs.length - toFetch.length, toFetch: toFetch.length, toFetchPerRelease: Object.fromEntries(RELEASES.map((r) => [r, toFetch.filter((p) => p.r === r).length])), overWebFetchCap: overCap.length, overCapSpecs: [...new Set(overCap.map((p) => p.id))], fetchVolume: MB(fetchBytes) },
  pages: { now: havePages, all: allPages, scale: +pageScale.toFixed(2), clausesEstimate: Math.round(allPages * clausesPerPage) },
  largestNew: largest,
  pageNow: Object.fromEntries(Object.entries(now).map(([k, v]) => [k, MB(v)])),
  gzRatio: Object.fromEntries(Object.entries(gzRatio).map(([k, v]) => [k, +v.toFixed(2)])),
  pageEstimate: Object.fromEntries(Object.entries(est).map(([k, v]) => [k, MB(v)])),
  options: Object.fromEntries(Object.entries(options).map(([k, v]) => [k, MB(v)])),
  largestSeries: largestShard[0],
};
if (process.argv.includes('--json')) console.log(JSON.stringify(out, null, 1));
else {
  console.log(`TS in 21-38 series, Rel-15..19: ${out.tsUnion} (atlas has ${out.tsInAtlas}, new ${out.newTs}); TR 9xx published by ETSI: ${out.tr9Union}`);
  for (const r of RELEASES) console.log(`  Rel-${r}: ${perRelease[r].ts} TS, ${perRelease[r].tr9} TR 9xx, ${perRelease[r].internal} internal TR`);
  console.log(`PDFs (TS x release): ${out.pdfs.pairs}, have ${out.pdfs.have}, to fetch ${out.pdfs.toFetch} (~${out.pdfs.fetchVolume}), over the 10 MB fetch cap ~${out.pdfs.overWebFetchCap}`);
  console.log(`Pages: now ${havePages}, all ~${allPages} (x${out.pages.scale}), clauses ~${out.pages.clausesEstimate}`);
  console.log(`Page now ${out.pageNow.page}; estimate all ${out.pageEstimate.total} (clause index ${out.pageEstimate.toc}, full text ${out.pageEstimate.ft})`);
  for (const [k, v] of Object.entries(out.options)) console.log(`  ${k}: ${v}`);
}
