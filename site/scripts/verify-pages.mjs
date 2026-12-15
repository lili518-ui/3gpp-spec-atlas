// Spot-checks extracted page numbers: for a sample of clauses in every PDF,
// confirms that the clause heading text appears on the page the link opens.
//
// Usage: node scripts/verify-pages.mjs [samplesPerDoc]

import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { pathToFileURL } from 'url';
import { loadConfig } from './config.mjs';

const { workDir } = loadConfig();
const require = createRequire(path.join(workDir, 'cache/tools/package.json'));
const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);

const PDF_DIR = path.join(workDir, 'cache/etsi/pdf');
const OUT_DIR = path.join(workDir, 'cache/extracted');
const samples = Number(process.argv[2]) || 8;
const norm = (s) => s.replace(/\s+/g, '').toLowerCase();

let checked = 0;
let missed = 0;
for (const f of fs.readdirSync(OUT_DIR).filter((x) => x.endsWith('.json'))) {
  const j = JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), 'utf8'));
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(path.join(PDF_DIR, j.file))), verbosity: 0 }).promise;
  const numbered = j.outline.filter((r) => r.n && r.p);
  const step = Math.max(1, Math.floor(numbered.length / samples));
  for (let i = 0; i < numbered.length; i += step) {
    const r = numbered[i];
    const text = norm((await (await doc.getPage(r.p)).getTextContent()).items.map((x) => x.str).join(' '));
    checked++;
    if (!text.includes(norm(r.n + r.t).slice(0, 40))) {
      missed++;
      console.log(`MISS ${j.spec} v${j.version} §${r.n} "${r.t}" p.${r.p}`);
    }
  }
  await doc.destroy();
}
console.log(`checked ${checked} clause headings, ${missed} not found on the linked page`);
