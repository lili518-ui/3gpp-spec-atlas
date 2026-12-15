// Captures the footage for the product video: drives the released atlas page
// in a headless Chrome (dark theme, 1600 × 900 CSS pixels at 2.4× = 3840 × 2160)
// and saves a still per UI state, with the boxes of the elements the pointer
// goes to. Also renders the PDF page a page link opens, and exports the spec
// numbers and figures the title scenes use.
//
// Usage: node video/capture.mjs [--only name,name]
// Output: <workDir>/tmp/video/capture/*.png and meta.json

import fs from 'fs';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import { pathToFileURL } from 'url';
import { loadConfig, projectDir } from '../scripts/config.mjs';
import { launch, sleep } from './cdp.mjs';

const { workDir } = loadConfig();
const version = JSON.parse(fs.readFileSync(path.join(projectDir, 'version.json'), 'utf8')).version;
const pageFile = path.join(workDir, 'build', `3gpp-atlas-v${version}.html`);
const out = path.join(workDir, 'tmp/video/capture');
fs.mkdirSync(out, { recursive: true });
const metaFile = path.join(out, 'meta.json');
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
const only = process.argv.includes('--only') ? new Set(process.argv[process.argv.indexOf('--only') + 1].split(',')) : null;

const W = 1600, H = 900;
const page = await launch({ profileDir: path.join(workDir, 'tmp/video/chrome-profile'), width: W, height: H, scale: 2.4, dark: true });
const base = pathToFileURL(pageFile).href;
await page.goto(`${base}#/?r=19&m=5gc`);
await page.until(`document.documentElement?.dataset.ready === '1'`);

// Boxes as fractions of the viewport, so they hold at any output size.
const boxesOf = (sel) => page.eval(`(() => {
  const out = {};
  for (const [k, s] of Object.entries(${JSON.stringify(sel)})) {
    const e = document.querySelector(s);
    if (!e) { out[k] = null; continue; }
    const r = e.getBoundingClientRect();
    out[k] = [r.x / ${W}, r.y / ${H}, r.width / ${W}, r.height / ${H}].map((v) => +v.toFixed(5));
  }
  return out;
})()`);

async function state(name, { hash, run, settle = 700, boxes = {} }) {
  if (only && !only.has(name)) return;
  if (hash) {
    await page.eval(`location.hash = ${JSON.stringify(hash)}`);
    await sleep(settle);
  }
  if (run) {
    await page.eval(`(async () => { ${run} })()`);
    await sleep(settle);
  }
  await page.shot(path.join(out, `${name}.png`));
  meta[name] = { hash: await page.eval('location.hash'), boxes: await boxesOf(boxes) };
  console.log('captured', name);
}

const mapBox = (id, nf) => `[data-view="${id}"] .nf[data-go="nf:${nf}"]`;
const label = (id, itf) => `[data-view="${id}"] .ll[data-go="if:${itf}"]`;
const UI = {
  map: '#mapWrap', inspector: '#inspector', nav: '#nav', graph: '.graph-wrap', relSwitch: '#relSwitch', search: '#searchBtn',
  viewSeg: '#viewSeg', modeRp: '#modeSeg button[data-mode="rp"]', modeSba: '#modeSeg button[data-mode="sba"]',
};

// Architecture
await state('arch_home', { hash: '#/?r=19&m=5gc', boxes: { ...UI, amf: mapBox('5gc', 'AMF'), n4: label('5gc', 'N4'), smf: mapBox('5gc', 'SMF'), upf: mapBox('5gc', 'UPF'),
  ...Object.fromEntries(['5gc', 'ran', 'n3gpp', 'eps', 'ims', 'cs'].map((v) => [`view_${v}`, `#viewSeg button[data-go="view:${v}"]`])) } });
for (const v of ['ran', 'n3gpp', 'eps', 'ims', 'cs']) await state(`arch_map_${v}`, { hash: `#/?r=19&m=${v}`, boxes: UI });
await state('arch_amf', { hash: '#/nf/AMF?r=19&m=5gc', settle: 900, boxes: { ...UI, amf: mapBox('5gc', 'AMF'), title: '.insp-title' } });
await state('arch_amf_rp', { run: `document.querySelector('#modeSeg button[data-mode="rp"]').click();`, boxes: { ...UI, amf: mapBox('5gc', 'AMF') } });
if (!only || only.has('arch_amf_rp')) await page.eval(`document.querySelector('#modeSeg button[data-mode="sba"]').click()`);

// Exact source: N4 and the page its definition opens
await state('src_home', { hash: '#/?r=19&m=5gc', boxes: { ...UI, n4: label('5gc', 'N4') } });
await state('src_n4', { hash: '#/if/N4?r=19&m=5gc', settle: 900, boxes: { ...UI, title: '.insp-title', sub: '.insp-sub', n4: label('5gc', 'N4'),
  defined: '.inspector .sec .list .li', definedPg: '.inspector .sec .list .li a.pg', stack: '.inspector .stack' } });

// Evolution
for (const r of [15, 16, 17, 18, 19]) await state(`rel_${r}`, { hash: `#/?r=${r}&m=5gc`, boxes: { ...UI, ...Object.fromEntries([15, 16, 17, 18, 19].map((x) => [`r${x}`, `#relSwitch button[data-go="rel:${x}"]`])),
  nsacf: mapBox('5gc', 'NSACF'), aiotf: mapBox('5gc', 'AIOTF'), easdf: mapBox('5gc', 'EASDF') } });
await state('chg_19', { hash: '#/?r=19&l=chg', settle: 1000, boxes: { ...UI, layoutChg: '#layoutSeg button[data-go="layout:chg"]', strip: '.chg-strip', table: '.chg-t' } });
await state('chg_23501', { hash: '#/spec/23.501?r=19&l=chg', settle: 1000, boxes: { ...UI, card: '.chg-card', addList: '.chg-list.add' } });

// Interfaces
await state('mx_amf', { hash: '#/nf/AMF?r=19&m=5gc&l=matrix', settle: 1000, boxes: { ...UI, layoutMx: '#layoutSeg button[data-go="layout:matrix"]', alt: '#altView',
  amfRow: '#altView .mx tbody th[data-go="nf:AMF"]', smfCol: '#altView .mx thead th[data-go="nf:SMF"]' } });
await state('mx_n11', { hash: '#/if/N11?r=19&m=5gc&l=matrix', settle: 1000, boxes: { ...UI, alt: '#altView', cell: '#altView .mx .mx-i.on', amfRow: '#altView .mx tbody th[data-go="nf:AMF"]', smfCol: '#altView .mx thead th[data-go="nf:SMF"]' } });
await state('evo_s5c', { hash: '#/if/S5-C?r=19&l=evo', settle: 1000, boxes: { ...UI, layoutEvo: '#layoutSeg button[data-go="layout:evo"]', alt: '#altView', row: '#altView .evo-t tr.on' } });

// Search: the palette while "T3512" is typed, the full-text hit, then "NSAC"
const typeIn = (q) => `document.querySelector('#q').value = ${JSON.stringify(q)}; document.querySelector('#q').dispatchEvent(new Event('input'));
  for (let i = 0; i < 400 && document.querySelector('#results').dataset.q !== ${JSON.stringify(q)}; i++) await new Promise((r) => setTimeout(r, 25));`;
await state('search_home', { hash: '#/?r=19&m=5gc', boxes: { ...UI } });
if (!only || [...only].some((x) => x.startsWith('search_q'))) {
  await page.eval(`document.querySelector('#searchBtn').click()`);
  await sleep(1500);
}
const query = 'T3512';
// The full-text row of TS 24.501 clause 10.2 gets an id so its box can be read.
const markHit = `const h = [...document.querySelectorAll('#results .res')].find((e) => e.textContent.includes('24.501') && e.textContent.includes('10.2')); if (h) h.id = 'hitrow';`;
for (let i = 0; i <= query.length; i++) {
  await state(`search_q${i}`, { run: typeIn(query.slice(0, i)) + markHit, settle: 300, boxes: { input: '#q', results: '#results', palette: '.palette-box', hit: '#hitrow' } });
}
await state('search_open', { run: `document.querySelector('#hitrow').click(); await new Promise((r) => setTimeout(r, 700)); document.querySelector('.cl.focus').scrollIntoView({ block: 'center' });`, settle: 800,
  boxes: { ...UI, focus: '.cl.focus', title: '.insp-title', clauses: '#clauses' } });
await state('search_nsac', { run: `document.querySelector('#searchBtn').click(); await new Promise((r) => setTimeout(r, 400)); ${typeIn('NSAC')}`, settle: 400,
  boxes: { input: '#q', results: '#results', palette: '.palette-box' } });
if (!only || only.has('search_nsac')) await page.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);

// Cross-references
await state('xref_23501', { hash: '#/spec/23.501?r=19&m=5gc', settle: 1000, boxes: { ...UI, chain: '.chain', graphSvg: '#graph' } });

await page.close();

// The PDF page that the N4 definition link opens, rendered with pdf.js.
if (!only || only.has('pdf_n4')) {
  const toolsDir = path.join(workDir, 'cache/tools/node_modules/pdfjs-dist');
  const pdfFile = path.join(workDir, 'cache/etsi/pdf', fs.readdirSync(path.join(workDir, 'cache/etsi/pdf')).find((f) => f.startsWith('ts_123501v190900')));
  const html = `<!doctype html><body style="margin:0;background:#fff"><canvas id="c"></canvas><script type="module">
    import * as pdfjs from '/pdfjs/build/pdf.mjs';
    pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/build/pdf.worker.mjs';
    const doc = await pdfjs.getDocument('/doc.pdf').promise;
    const pg = await doc.getPage(59);
    const vp = pg.getViewport({ scale: 4 });
    const c = document.getElementById('c');
    c.width = vp.width; c.height = vp.height;
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const items = (await pg.getTextContent()).items.filter((i) => i.str.trim()).map((i) => {
      const t = pdfjs.Util.transform(vp.transform, i.transform);
      return { s: i.str, x: t[4] / vp.width, y: (t[5] - Math.hypot(t[2], t[3])) / vp.height, w: i.width * 4 / vp.width, h: Math.hypot(t[2], t[3]) * 1.25 / vp.height };
    });
    window.result = { png: c.toDataURL('image/png'), items, w: vp.width, h: vp.height };
  </script>`;
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    const send = (file, type) => { res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(file).pipe(res); };
    if (u === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(html); } else if (u === '/doc.pdf') send(pdfFile, 'application/pdf');
    else if (u.startsWith('/pdfjs/') && !u.includes('..')) send(path.join(toolsDir, u.slice(7)), 'text/javascript');
    else { res.writeHead(404); res.end(); }
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const p2 = await launch({ profileDir: path.join(workDir, 'tmp/video/chrome-profile'), width: 1200, height: 800 });
  await p2.goto(`http://127.0.0.1:${server.address().port}/`);
  await p2.until('!!window.result', 60000);
  const r = await p2.eval('window.result');
  await p2.close();
  server.close();
  fs.writeFileSync(path.join(out, 'pdf_n4.png'), Buffer.from(r.png.split(',')[1], 'base64'));
  const line = r.items.find((i) => /^N4\b/.test(i.s));
  const desc = r.items.find((i) => line && Math.abs(i.y - line.y) < 0.004 && i !== line);
  meta.pdf_n4 = { w: r.w, h: r.h, line, desc, header: r.items.slice(0, 3) };
  console.log('rendered pdf_n4', JSON.stringify(line), JSON.stringify(desc));
}

// Spec numbers and figures for the title scenes, from the page data.
if (!only || only.has('data')) {
  const d = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(pageFile, 'utf8').match(/data-encoding="gzip\+base64">([^<]*)</)[1], 'base64')));
  const toc = d.toc['23.501'];
  meta.data = {
    specs: Object.entries(d.specs).map(([s, x]) => [s, x.t]),
    clauses: toc.c.filter((c) => c[0] && c[2] >= 2).slice(0, 400).map((c) => [c[0], c[1]]),
    counts: { specs: Object.keys(d.specs).length, clauses: d.meta.clauses, pdfs: d.meta.pdfs, nfs: d.nfs.filter((n) => !n.ghost).length, ifs: d.ifs.length, maps: d.views.length, catalogue: d.meta.catalogue },
  };
}
fs.writeFileSync(metaFile, JSON.stringify(meta, null, 1));
console.log(`wrote ${metaFile}`);
