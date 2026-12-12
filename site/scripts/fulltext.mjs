// Extracts the page text of the ETSI PDFs for the full-text index.
//
// Usage: node scripts/fulltext.mjs [--force] [--only 23.501,24.501] [--shard 1/4]
//
// Reads every PDF in <workDir>/cache/etsi/pdf that has an extract (see
// extract.mjs) and writes <workDir>/cache/text/<pdf name>.json.gz holding
// { file, spec, release, version, pages: [text of page 1, ...] }. The running
// header (ETSI number, version, page number) is dropped; lines are kept.
// --shard k/n processes every n-th file, so several runs can share the work.

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { loadConfig } from './config.mjs';

const { workDir } = loadConfig();
const require = createRequire(path.join(workDir, 'cache/tools/package.json'));
const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);

const PDF_DIR = path.join(workDir, 'cache/etsi/pdf');
const EXTRACT_DIR = path.join(workDir, 'cache/extracted');
const OUT_DIR = path.join(workDir, 'cache/text');
fs.mkdirSync(OUT_DIR, { recursive: true });
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const force = process.argv.includes('--force');
const only = arg('--only')?.split(',');
const [shard, shards] = (arg('--shard') || '1/1').split('/').map(Number);

// "ETSI" and "ETSI TS 123 501 V19.9.0 (2026-10)119 3GPP TS 23.501 version 19.9.0 Release 19" at the top of each page.
const HEADER = /^(\s*ETSI\s*\n)?\s*ETSI T[SR] [\d ]+(?:-\d+)? V[\d.]+ \(\d{4}-\d{2}\)\s*\d*\s*3GPP T[SR] [\d.]+(?:-\d+)? version [\d.]+ Release \d+\s*\n?/;

async function pageText(doc, n) {
  const { items } = await (await doc.getPage(n)).getTextContent();
  let s = '';
  for (const it of items) s += it.str + (it.hasEOL ? '\n' : '');
  return s.replace(HEADER, '').replace(/[  ]+/g, ' ').replace(/ *\n */g, '\n').trim();
}

const extracts = fs.readdirSync(EXTRACT_DIR).filter((f) => f.endsWith('.json'));
const todo = extracts.filter((_, i) => i % shards === shard - 1);
let done = 0, pages = 0, failed = 0;
const t0 = Date.now();
for (const f of todo) {
  const x = JSON.parse(fs.readFileSync(path.join(EXTRACT_DIR, f), 'utf8'));
  if (only && !only.includes(x.spec)) continue;
  const out = path.join(OUT_DIR, f.replace(/\.json$/, '.json.gz'));
  if (!force && fs.existsSync(out)) continue;
  try {
    const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(PDF_DIR, x.file))), verbosity: 0 }).promise;
    const text = [];
    for (let n = 1; n <= doc.numPages; n++) text.push(await pageText(doc, n));
    await doc.destroy();
    fs.writeFileSync(out, zlib.gzipSync(JSON.stringify({ file: x.file, spec: x.spec, release: x.release, version: x.version, pages: text })));
    done++;
    pages += text.length;
  } catch (e) {
    failed++;
    console.log(`FAILED ${x.file}: ${e.message}`);
  }
}
console.log(`shard ${shard}/${shards}: ${done} PDFs, ${pages} pages in ${Math.round((Date.now() - t0) / 1000)} s${failed ? `, ${failed} failed` : ''}`);
if (failed) process.exitCode = 1;
