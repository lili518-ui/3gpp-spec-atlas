// Runs the built atlas in jsdom (no layout) and exercises routing, the maps,
// the inspector, release switching and search. Reports script errors.
//
// Usage: node scripts/logic-check.mjs [path/to/page.html]   (default: the dev build)

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { createRequire } from 'module';
import { loadConfig } from './config.mjs';

const { workDir } = loadConfig();
const require = createRequire(path.join(workDir, 'cache/tools/package.json'));
const { JSDOM, VirtualConsole } = require('jsdom');

const page = process.argv[2] || path.join(workDir, 'build/dev/3gpp-atlas-dev.html');
const html = fs.readFileSync(page, 'utf8');
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', (e) => errors.push(e.message));
vc.on('error', (e) => errors.push(String(e)));

const dom = new JSDOM(html, {
  runScripts: 'dangerously',
  pretendToBeVisual: true,
  url: 'file:///atlas/3gpp-atlas.html#/?r=19',
  virtualConsole: vc,
  beforeParse(w) {
    w.ResizeObserver = class { observe() {} disconnect() {} };
    w.matchMedia = () => ({ matches: false, addEventListener() {} });
    w.HTMLElement.prototype.scrollIntoView = () => {};
    w.open = () => null;
    // jsdom lacks the stream APIs the page unpacks its data with; Node has them.
    w.Response = Response;
    w.DecompressionStream = DecompressionStream;
    w.atob = atob;
  },
});
const w = dom.window;
const doc = w.document;
const tick = () => new Promise((r) => setTimeout(r, 30));
const until = async (cond, ms = 20000) => { for (const t0 = Date.now(); !cond() && Date.now() - t0 < ms;) await tick(); return cond(); };
const text = (sel) => doc.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? '(none)';
const texts = (sel) => [...doc.querySelectorAll(sel)].map((e) => e.textContent.replace(/\s+/g, ' ').trim());
const shownView = () => doc.querySelector('.view-g:not([hidden])')?.dataset.view;
const fail = [];
const expect = (cond, msg) => { if (!cond) fail.push(msg); console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); };
const section = (title) => [...doc.querySelectorAll('.sec')].find((e) => e.querySelector('.sec-h')?.textContent.startsWith(title));

async function at(hash) {
  w.location.hash = hash;
  await tick();
}

const t0 = Date.now();
expect(await until(() => doc.documentElement.dataset.ready === '1') && doc.getElementById('boot').hidden, `page unpacks its data and starts (${Date.now() - t0} ms in jsdom)`);
const data = JSON.parse(zlib.gunzipSync(Buffer.from(doc.getElementById('atlas-data').textContent, 'base64')));
expect(doc.querySelectorAll('#viewSeg button').length === data.views.length, `map switcher has ${data.views.length} maps`);
expect(shownView() === '5gc', 'starts on the 5G Core map');
expect(doc.querySelectorAll('[data-view="5gc"] .nf').length === data.views[0].nodes.length, `5G Core map draws ${data.views[0].nodes.length} nodes`);
expect(text('.home h1').includes('Spec Atlas'), 'home view renders');
expect(text('#brandVer') === `v${data.meta.version}`, `header shows version v${data.meta.version}`);

await at('#/nf/AMF?r=19');
expect(text('.insp-title') === 'AMF', 'AMF inspector title');
expect(text('.insp-sub') === 'Access and Mobility Management Function', 'AMF full name from TS 23.501');
const amfDef = section('Defined in')?.querySelector('a.pg')?.getAttribute('href') || '';
expect(/123501\/19\.09\.00_60\/ts_123501v190900p\.pdf#page=\d+$/.test(amfDef), `AMF definition links to 23.501 v19.9.0 page: ${amfDef.split('/').pop()}`);
expect(doc.querySelectorAll('[data-view="5gc"] .lk.hl').length >= 15, `AMF highlights its reference points (${doc.querySelectorAll('[data-view="5gc"] .lk.hl').length})`);

await at('#/nf/NSACF?r=15');
expect(text('.badge.warn').includes('Not in Rel-15'), 'NSACF flagged as absent in Rel-15');
expect(doc.querySelector('[data-view="5gc"] .nf.absent') !== null, 'map fades later functions in Rel-15');

await at('#/spec/29.536?r=19&c=5.2.2.2.2');
expect(text('.insp-title') === 'TS 29.536', 'spec inspector title');
expect(text('.cl.focus').includes('NSAC for controlling the number of UEs'), `focused clause row: ${text('.cl.focus').slice(0, 70)}`);
expect((doc.querySelector('.cl.focus a.pg')?.getAttribute('href') || '').endsWith('ts_129536v190400p.pdf#page=16'), 'focused clause opens page 16 of v19.4.0');

await at('#/spec/29.536?r=16');
expect(text('.card .badge.warn').includes('Not in Rel-16'), '29.536 not in Rel-16');

await at('#/spec/23.501?r=17&c=5.15');
expect(text('.relstrip .cur').startsWith('R17'), 'release strip marks Rel-17');
expect((doc.querySelector('.card a.btn.primary')?.getAttribute('href') || '').includes('ts_123501v171500p.pdf'), 'Rel-17 opens 23.501 v17.15.0');
expect(doc.querySelector('.cl.focus .cn')?.textContent === '5.15', `Rel-17 clause 5.15 focused: ${text('.cl.focus').slice(0, 50)}`);

await at('#/spec/29.502?r=16');
const r16 = doc.querySelector('.card a.btn.primary')?.getAttribute('href') || '';
expect(r16.includes('ts_129502v161700p.pdf'), `29.502 Rel-16 latest is v16.17.0 (${r16.split('/').pop()})`);
await at('#/spec/29.504?r=16');
expect(text('.card .note').includes('bookmarks indexed') && doc.querySelectorAll('#clauses .cl').length > 0, 'non-core spec 29.504 has a clause index in Rel-16');

// Every catalogue spec has a clause index in every release it is published in (only TS 25.331 Rel-19 is too large to fetch).
const catalogue = new Set(data.groups.filter((g) => g.area !== 'more').flatMap((g) => g.specs));
const unindexed = [...catalogue].flatMap((s) => data.meta.releases.filter((r) => data.specs[s].rel[r] && !data.toc[s]?.r[r]).map((r) => `${s} Rel-${r}`));
expect(unindexed.join() === '25.331 Rel-19', `catalogue specs without a clause index: ${unindexed.join(', ') || 'none'}`);
// In Rel-19 every TS has one, except the PDFs over the fetch limit.
const tooBig = fs.readFileSync(path.join(workDir, 'cache/etsi/listings/too-big.txt'), 'utf8').split(/\r?\n/).map((l) => l.trim().split(/\s+/)).filter((x) => x[1]?.startsWith('19.')).map((x) => x[0]).sort();
const unindexed19 = Object.keys(data.specs).filter((s) => data.specs[s].rel[19] && !data.toc[s]?.r[19]).sort();
expect(Object.keys(data.specs).length === catalogue.size + data.groups.filter((g) => g.area === 'more').reduce((n, g) => n + g.specs.length, 0) && unindexed19.join() === tooBig.join(),
  `${Object.keys(data.specs).length} TS; Rel-19 lacks a clause index only for the ${tooBig.length} PDFs over the fetch limit${unindexed19.join() === tooBig.join() ? '' : ` (got ${unindexed19.join(', ')})`}`);
expect(Object.values(data.specs).every((x) => x.t), 'every TS has a title');

// A TS outside the catalogue: multi-part numbering, series group, Rel-19 clause index.
await at('#/spec/38.101-1?r=19');
expect(text('.insp-title') === 'TS 38.101-1' && /Range 1 Standalone/i.test(text('.insp-sub')), `TS 38.101-1 page: ${text('.insp-sub').slice(0, 80)}`);
expect(/13810101\/19\.\d\d\.\d\d_60\/ts_13810101v19\d{4}p\.pdf$/.test(doc.querySelector('.card a.btn.primary')?.getAttribute('href') || ''), 'TS 38.101-1 opens ETSI TS 138 101-1 (folder 13810101)');
expect(doc.querySelectorAll('#clauses .cl').length > 0 && /not in the full-text index/.test(text('.card .note')), 'TS 38.101-1 has a Rel-19 clause index and says its text is not searched');
expect(text('.insp-kicker').startsWith('Other TS · by series · 38 · NR'), `TS 38.101-1 sits in the 38 series group: ${text('.insp-kicker')}`);
const allVers = [...doc.querySelectorAll('details.sec .chips a')].map((a) => a.getAttribute('href'));
expect(allVers.length > 1 && allVers.every((h) => /\/138100_138199\/13810101\/19\./.test(h)), `“All versions” chips of TS 38.101-1 open folder 13810101 (${allVers.length})`);
// The NTN map: faded before Rel-17, payloads in the release that introduced them, anchors on the right page.
await at('#/?r=19&m=ntn');
const ntnView = data.views.find((v) => v.id === 'ntn');
expect(shownView() === 'ntn' && doc.querySelectorAll('[data-view="ntn"] .nf').length === ntnView.nodes.length, `NTN map draws ${ntnView.nodes.length} nodes`);
expect(doc.querySelectorAll('.home .concept-rel').length === 3 && doc.querySelectorAll('.home .list .li[data-go]').length >= ntnView.concepts.length, `NTN concepts listed by release (${ntnView.concepts.length})`);
const trLinks = [...doc.querySelectorAll('.home a.li[href*="3gpp.org/ftp/Specs/archive/"]')].map((a) => a.getAttribute('href'));
expect(trLinks.length === ntnView.background.length && trLinks.includes('https://www.3gpp.org/ftp/Specs/archive/23_series/23.700-28/'), `NTN background studies link the 3GPP archive (${trLinks.length})`);
await at('#/?r=15&m=ntn');
expect(doc.querySelector('[data-view="ntn"].pre-release') !== null && /starts in Rel-17/.test(text('#mapHint')), `NTN map is faded in Rel-15: ${text('#mapHint')}`);
await at('#/nf/SAT-gNB?r=19&m=ntn');
expect(/regenerative/i.test(text('.insp-sub')) && (section('Defined in')?.querySelector('a.pg')?.getAttribute('href') || '').includes('ts_138300v19'), `gNB on satellite is defined in TS 38.300 Rel-19: ${(section('Defined in')?.querySelector('a.pg')?.getAttribute('href') || '').split('/').pop()}`);
await at('#/nf/SAT-gNB?r=18&m=ntn');
expect(text('.badge.warn').includes('Not in Rel-18'), 'the regenerative payload is not in Rel-18');
await at(`#/if/${encodeURIComponent('Feeder link')}?r=17&m=ntn`);
expect(text('.insp-title') === 'Feeder link' && (section('Defined in')?.querySelector('a.pg')?.getAttribute('href') || '').includes('ts_138300v17'), 'the feeder link opens TS 38.300 Rel-17 at clause 16.14');
// Deployment options added in 0.9.0: IMS-AGW on satellite and the satellite backhaul band.
await at('#/nf/SAT-AGW?r=19&m=ntn');
const agwDef = section('Defined in')?.querySelector('a.pg')?.getAttribute('href') || '';
expect(agwDef.includes('ts_123228v19') && agwDef.endsWith('#page=447'), `IMS-AGW on satellite is defined in TS 23.228 Rel-19 Annex AE: ${agwDef.split('/').pop()}`);
const agwIfs = data.ifs.filter((i) => i.links.some((l) => l.includes('SAT-AGW'))).map((i) => i.id).sort().join(' ');
expect(agwIfs === 'Iq N6', `IMS-AGW on satellite connects over Iq (P-CSCF) and N6 (UPF on satellite): ${agwIfs}`);
await at('#/nf/SAT-AGW?r=18&m=ntn');
expect(text('.badge.warn').includes('Not in Rel-18'), 'the IMS-AGW on satellite is not in Rel-18');
const onNtn = (sel) => [...doc.querySelectorAll(`[data-view="ntn"] ${sel}`)].filter((e) => !e.classList.contains('hidden')).length;
const bands = () => onNtn('.lk-via');
const viaKey = () => text('#legend .via-key:not(.conn-key)');
// 0.9.1: N4 and N9 of the UPF on satellite join the backhaul band; Rel-19 links from on board to the ground get the feeder link band.
await at('#/?r=19&m=ntn');
expect(bands() === 10 && /^Over satellite backhaul\s*TS 23\.501 §5\.43\s*·\s*Over the feeder link\s*TS 38\.300 §16\.14\.1$/.test(viaKey()), `Rel-19: satellite backhaul band on 5 links and feeder link band on 5, keyed to ${viaKey()}`);
await at('#/?r=18&m=ntn');
expect(bands() === 5 && /^Over satellite backhaul\s*TS 23\.501 §5\.43$/.test(viaKey()), `Rel-18: backhaul band on N2, N3 and the N3, N4 and N9 of the UPF on satellite, keyed to ${viaKey()}`);
await at('#/?r=17&m=ntn');
expect(bands() === 2 && /^Over satellite backhaul\s*TS 23\.501 §5\.8\.2\.15$/.test(viaKey()), `in Rel-17 the band covers N2 and N3 only (UPF on satellite comes in Rel-18), keyed to ${viaKey()}`);
const n3 = data.ifs.find((i) => i.id === 'N3').links.map((l) => l.join('-'));
expect(n3.includes('BH-gNB-SAT-UPF') && !n3.includes('NG-RAN-SAT-UPF'), 'the UPF on satellite is reached from the gNB with satellite backhaul (TS 23.501 clause 5.43.2)');
// 0.9.1: the NTN Gateway connects to the gNB and eNB on the ground, as the figures of TS 38.300 and TS 36.300 draw it, without an interface name.
expect(onNtn('.lk-conn') === 2 && /^Not a 3GPP interface\s*TS 38\.300 §16\.14\.1\s*TS 36\.300 §4\.12$/.test(text('#legend .conn-key')), `Rel-17: NTN Gateway to gNB and eNB drawn, keyed to ${text('#legend .conn-key')}`);
expect(!data.ifs.some((i) => i.links.some((l) => l.includes('NTN-GW') && (l.includes('NG-RAN') || l.includes('eNB')))) && data.ifs.filter((i) => i.home !== 'app').length === 243, 'the gateway connections are not reference points: no interface, matrix row or count for them');
await at('#/nf/NTN-GW?r=17&m=ntn');
const gwConn = [...(section('Other connections')?.querySelectorAll('a.pg') || [])].map((a) => a.getAttribute('href').split('/').pop());
expect(gwConn.length === 2 && gwConn.some((h) => /^ts_138300v17\d+p\.pdf#page=178$/.test(h)) && gwConn.some((h) => /^ts_136300v17\d+p\.pdf#page=61$/.test(h)), `NTN Gateway card lists both connections at their Rel-17 clauses: ${gwConn.join(', ')}`);
expect(onNtn('.lk-conn.hl') === 2 && /: 1 reference point on this map/.test(text('#mapHint')), `selecting the NTN Gateway highlights both connections and still counts reference points only: ${text('#mapHint')}`);
const n19 = () => doc.querySelector('[data-view="ntn"] .lk-hit[data-go="if:N19"]')?.style.display;
await at('#/?r=17&m=ntn');
const n19r17 = n19();
await at('#/?r=18&m=ntn');
expect(n19r17 === 'none' && n19() === '', 'N19 between UPFs on different satellites is drawn from Rel-18 (TS 23.501 clause 5.43.3.1)');
await at('#/?r=16&m=ntn');
expect(!doc.querySelector('#legend .via-key') && onNtn('.lk-conn') === 0, 'no satellite backhaul key and no gateway connection before Rel-17');
// Every anchor of a map: the clause heading is on the page the link opens, in the release's own PDF text.
const textDir = path.join(workDir, 'cache/text');
const textFiles = fs.readdirSync(textDir);
const pageText = new Map();
const textOf = (s, r, p) => {
  // Cached text files are named like the PDFs after extract.mjs: ts_123501v19…, ts_138101-5v19…
  const f = textFiles.find((x) => x.startsWith(`ts_1${s.replace('.', '')}v${r}`));
  if (!f) return null;
  if (!pageText.has(f)) pageText.set(f, JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(textDir, f)))).pages);
  return pageText.get(f)[p - 1] || '';
};
const normText = (x) => x.replace(/\s+/g, '').toLowerCase();
const mapAnchors = (view) => [
  ...(view.concepts || []).flatMap((cn) => Object.entries(cn.a).map(([r, a]) => [`concept "${cn.term}"`, r, a])),
  ...data.nfs.filter((n) => n.views.length === 1 && n.views[0] === view.id).flatMap((n) => Object.entries(n.anchors).map(([r, a]) => [n.id, r, a])),
  ...data.ifs.filter((i) => i.home === view.id).flatMap((i) => Object.entries(i.anchors).map(([r, a]) => [i.id, r, a])),
  ...(view.transport || []).flatMap((t) => Object.entries(t.a).map(([r, a]) => [`transport "${t.label}"`, r, a])),
  ...(view.connections || []).flatMap((c) => Object.entries(c.a).map(([r, a]) => [`connection "${c.label}"`, r, a])),
];
const offPage = (anchors) => anchors.filter(([, r, a]) => { const t = textOf(a.s, r, a.p); return t == null || !normText(t).includes(normText(`${a.n}${a.t}`).slice(0, 36)); });
const listBad = (bad) => (bad.length ? ` (not found: ${bad.slice(0, 4).map(([w, r, a]) => `${w} R${r} ${a.s} §${a.n} p.${a.p}`).join('; ')})` : '');
{
  const anchors = mapAnchors(ntnView);
  const bad = offPage(anchors);
  expect(anchors.length > 80 && bad.length === 0, `all ${anchors.length} NTN anchors (concepts, payloads, links) name a clause whose heading is on the linked page${listBad(bad)}`);
}

// 0.10.0: the App enablement map (SA6), added last so that no existing map, function or reference point changes.
const appView = data.views.find((v) => v.id === 'app');
await at('#/?r=19&m=app');
expect(shownView() === 'app' && doc.querySelectorAll('[data-view="app"] .nf').length === appView.nodes.length && appView.nodes.length === 17, `App enablement map draws ${appView.nodes.length} nodes (16 functions and the NEF as context)`);
expect(data.nfs.filter((n) => !(n.views.length === 1 && n.views[0] === 'app')).length === 121 && data.ifs.filter((i) => i.home !== 'app').length === 243, 'the 121 functions and 243 reference points of the other maps are all still there');
{
  const anchors = mapAnchors(appView);
  const bad = offPage(anchors);
  expect(anchors.length > 150 && bad.length === 0, `all ${anchors.length} App enablement anchors (CAPIF, SEAL, EDGEAPP and concepts) name a clause whose heading is on the linked page${listBad(bad)}`);
}
const appLink = (id) => doc.querySelector(`[data-view="app"] .lk-hit[data-go="if:${id}"]`)?.style.display;
const appNode = (id) => doc.querySelector(`[data-view="app"] .nf[data-go="nf:${id}"]`);
await at('#/?r=15&m=app');
expect(!appNode('CCF').classList.contains('absent') && appLink('CAPIF-1') === '' && appNode('VAL-SRV').classList.contains('absent') && appNode('EES').classList.contains('absent') && appLink('EDGE-1') === 'none', 'Rel-15: CAPIF only; SEAL and edge enablers are faded');
await at('#/?r=16&m=app');
expect(!appNode('SEAL-SRV').classList.contains('absent') && appLink('SEAL-S') === '' && appNode('EES').classList.contains('absent') && appLink('CAPIF-8') === 'none', 'Rel-16: SEAL appears; EDGEAPP (Rel-17) and CAPIF-8 (Rel-18) do not');
await at('#/if/CAPIF-1e?r=19&m=app');
expect(text('.badges').includes('not drawn separately') && [...(section('Related reference points')?.querySelectorAll('a') || [])].some((a) => a.textContent.trim() === 'CAPIF-1'), 'CAPIF-1e shares the drawn line of CAPIF-1');
// Copy citation: the button carries a release-exact citation and does not navigate.
await at('#/if/EDGE-1?r=17&m=app');
{
  const b = section('Defined in')?.querySelector('button.cite');
  const v = data.specs['23.558'].rel[17].v;
  const want = `3GPP TS 23.558 V${v} (Rel-17), clause 6.5.2 "EDGE-1", p. 26, `;
  const cite = b?.dataset.cite || '';
  expect(cite.startsWith(want) && /ts_123558v17\d+p\.pdf#page=26$/.test(cite), `EDGE-1 citation: ${cite}`);
  const before = w.location.hash;
  b?.click();
  await tick();
  const box = doc.querySelector('.cite-text');
  expect(w.location.hash === before && box?.value === cite, 'copying does not navigate, and without a clipboard the citation is shown selected');
}
await at('#/spec/23.501?r=18&c=5.8.5');
{
  const rows = doc.querySelectorAll('#clauses .cl button.cite');
  const cite = doc.querySelector('#clauses .cl.focus button.cite')?.dataset.cite || '';
  expect(rows.length === 1 && cite.startsWith(`3GPP TS 23.501 V${data.specs['23.501'].rel[18].v} (Rel-18), clause 5.8.5 `), `only the focused clause row offers a citation: ${cite.slice(0, 80)}`);
}

await at('#/spec/38.133?r=19');
expect(/radio resource management/i.test(text('.insp-sub')) && text('.card .note').includes('No clause index'), 'TS 38.133 (over the fetch limit) has its 3GPP title and opens at the cover');
await at('#/spec/22.368?r=19');
expect(text('.card .badge.warn').includes('Not in Rel-19') && /Machine-Type Communications/i.test(text('.insp-sub')), 'TS 22.368 (no Rel-19 version on ETSI) is shown as not in Rel-19, with its Rel-18 title');

await at('#/spec/38.331?r=17');
const rrc17 = doc.querySelector('#clauses a.pg')?.getAttribute('href') || '';
expect(text('.card .note').includes('bookmarks indexed') && rrc17.includes('ts_138331v171800p.pdf#page='), `TS 38.331 Rel-17 clause links open v17.18.0 (${rrc17.split('/').pop()})`);
await at('#/spec/38.331?r=19&c=5.3.3');
doc.querySelector('#relSwitch button[data-go="rel:16"]').click();
await tick();
expect(w.location.hash.includes('r=16') && doc.querySelector('.cl.focus .cn')?.textContent === '5.3.3', `switching 38.331 to Rel-16 keeps clause 5.3.3 (${text('.cl.focus').slice(0, 50)})`);

await at('#/spec/29.502?r=19');
const chain = section('Stage chain');
expect(!!chain && /23\.50[12]/.test(chain.textContent), 'stage chain of 29.502 lists TS 23.501 / 23.502 as Stage 2');

await at('#/if/N4?r=19');
expect(text('.insp-sub').includes('SMF and the UPF'), 'N4 description from TS 23.501');
expect([...doc.querySelectorAll('.sec')].some((e) => e.textContent.includes('29.244')), 'N4 lists TS 29.244');
expect(section('Other-generation counterpart')?.textContent.includes('Sxb'), 'N4 shows Sxa/Sxb/Sxc as 4G counterparts');

// The radio interface the PoC missed.
await at('#/if/NR-Uu?r=19');
expect(text('.insp-title') === 'NR-Uu', 'NR-Uu has its own page');
const stack = section('Protocol stack');
expect(!!stack && stack.textContent.includes('RRC') && stack.textContent.includes('38.331'), 'NR-Uu protocol stack lists RRC · TS 38.331');
expect(shownView() === '5gc' && doc.querySelector('[data-view="5gc"] .lk.hl') !== null, 'NR-Uu is drawn and highlighted on the 5G Core map');
await at('#/spec/38.331?r=19');
expect(section('In the architecture')?.textContent.includes('NR-Uu'), 'TS 38.331 links back to NR-Uu');
expect(['5G Core', 'RAN'].every((m) => section('On the maps')?.textContent.includes(m)), 'TS 38.331 appears on the 5G Core and RAN maps');

await at('#/if/S1-MME?r=19');
expect(shownView() === 'eps', `S1-MME opens the EPS map (${shownView()})`);
expect(section('Other-generation counterpart')?.textContent.includes('N2'), 'S1-MME counterpart is N2');
expect(section('Protocol stack')?.textContent.includes('36.413'), 'S1-MME stack lists S1AP TS 36.413');

await at('#/if/Cx?r=19');
expect(shownView() === 'ims', `Cx opens the IMS map (${shownView()})`);
expect(/CSCF/.test(text('.insp-sub')), `Cx description: ${text('.insp-sub')}`);
expect(section('Defined in')?.textContent.includes('23.002'), 'Cx defined in TS 23.002');

await at('#/if/Gr?r=19');
expect(shownView() === 'cs', `Gr opens the CS & GPRS map (${shownView()})`);

await at('#/if/F1-C?r=19');
expect(shownView() === 'ran', `F1-C opens the RAN map (${shownView()})`);
expect(section('Defined in')?.textContent.includes('38.401'), 'F1-C defined in TS 38.401');

await at('#/?r=19&m=ims');
expect(shownView() === 'ims', 'map parameter selects the IMS map');
doc.querySelector('#relSwitch button[data-go="rel:15"]').click();
await tick();
expect(shownView() === 'ims' && w.location.hash.includes('r=15'), 'release switch keeps the chosen map');

await at('#/nf/HSS?r=19&m=cs');
expect(text('[data-view="cs"] .nf.sel text.id') === 'HLR', 'HSS is labelled HLR on the CS map');

await at('#/spec/25.331?r=19');
expect(text('.card .note').includes('No clause index'), '25.331 (too large to index) opens at the cover');

const search = async (q, rel = 19) => {
  await at(`#/?r=${rel}`);
  w.document.querySelector('#searchBtn').click();
  const input = doc.querySelector('#q');
  input.value = q;
  input.dispatchEvent(new w.Event('input'));
  await until(() => doc.querySelector('#results').dataset.q === q);
  const rows = [...doc.querySelectorAll('.res')].map((r) => r.textContent.replace(/\s+/g, ' ').trim());
  const heads = [...doc.querySelectorAll('.res-h')].map((h) => h.textContent.trim());
  const ms = Number(doc.querySelector('#results').dataset.ms);
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  return { rows, heads, ms };
};

let s = await search('slice admission');
console.log('  slice admission →', s.heads.join(' | '));
expect(s.rows.some((r) => r.includes('29.536')), 'search finds TS 29.536');
expect(s.heads.some((h) => h.startsWith('Related specifications')), 'search lists related specifications');

s = await search('NSAC');
expect(s.rows.some((r) => /network slice admission control/i.test(r)), 'NSAC expands to network slice admission control');

s = await search('N4');
expect(/^RPs*N4/.test(s.rows[0] || ''), `exact interface first: ${s.rows[0]?.slice(0, 50)}`);
// The UPF and IMS-AGW on satellite mention N4, N19 and Iq; a query naming the reference point still lists it first.
s = await search('Iq');
expect(/^RPs*Iq/.test(s.rows[0] || '') && s.rows.some((x) => x.startsWith('NFIMS-AGW on satellite')), `exact interface first, functions that mention it after: ${s.rows[0]?.slice(0, 40)}`);

s = await search('S1-MME');
expect(/^RP\s*S1-MME/.test(s.rows[0] || ''), `S1-MME found first: ${s.rows[0]?.slice(0, 50)}`);

s = await search('RRC connection');
expect(s.rows.some((r) => r.includes('38.331')), 'RRC search reaches TS 38.331 clauses');

s = await search('29512');
expect(s.rows.some((r) => r.includes('29.512')), 'spec number without dot');

s = await search('PDU session establishment', 17);
expect(s.rows.some((r) => r.includes('23.502')), 'Rel-17 clause search finds TS 23.502');

s = await search('CS fallback');
expect(s.rows.some((r) => r.includes('23.272')), 'CS fallback finds TS 23.272');

s = await search('SUCI');
console.log('  SUCI →', s.rows.slice(0, 3).map((r) => r.slice(0, 80)).join(' || '));

// Clause titles of TS outside the catalogue are searched too.
s = await search('maximum output power');
expect(s.rows.some((r) => /^§\s*38\.101-1/.test(r) || r.startsWith('§38.101-1')), `clause titles of TS 38.101-1 are found (${s.ms} ms): ${s.rows.find((r) => r.includes('38.101'))?.slice(0, 70)}`);
s = await search('IVAS');
expect(s.rows.some((r) => r.includes('26.25')), 'IVAS finds the 26.25x codec specs');
s = await search('5.2.1');
expect(s.rows.some((r) => /§5\.2\.1/.test(r)), 'a clause number finds clauses by number');
s = await search('K_offset');
expect(s.heads.some((h) => h.startsWith('Concepts')) && s.rows.some((r) => r.includes('Common TA, K_offset and K_mac') && r.includes('38.300')), 'K_offset finds the NTN timing concept at TS 38.300');
s = await search('ephemeris');
expect(s.rows.some((r) => r.includes('SIB19')), `“ephemeris” finds the SIB19 concept: ${s.rows.find((r) => r.includes('SIB19'))?.slice(0, 60)}`);
s = await search('split MME');
expect(s.heads.some((h) => h.startsWith('Concepts')) && s.rows.some((r) => r.includes('Store and Forward models') && r.includes('23.401')), '“split MME” finds the Store and Forward models at TS 23.401 Annex O');
s = await search('quasi-Earth-fixed');
expect(s.rows.some((r) => r.includes('Earth-moving cells') && r.includes('38.300')), '“quasi-Earth-fixed” finds the NTN cell types at TS 38.300');

// Navigator: spec groups are folded by area; the selected spec's group is open.
await at('#/spec/36.413?r=19');
doc.querySelector('#navTabs button[data-tab="specs"]').click();
await tick();
expect(texts('.area-h').length === data.areas.length, `navigator shows ${data.areas.length} areas`);
expect(doc.querySelector('.grp:not(.closed) .row.on')?.dataset.go === 'spec:36.413', 'selected spec group is open in the navigator');
const g34 = () => doc.querySelector('.grp[data-key="series-34"]');
expect(texts('.area-h').includes('Other TS · by series') && g34()?.classList.contains('closed') && !g34().querySelector('.row'), 'the other TS are grouped by series, closed groups drawn without rows');
g34().querySelector('.grp-h').click();
await tick();
expect(!g34().classList.contains('closed') && g34().querySelectorAll('.row').length === Number(g34().querySelector('.count').textContent), `opening the 34 series group lists its ${g34().querySelectorAll('.row').length} specs`);
g34().querySelector('.grp-h').click();
await tick();
doc.querySelector('#navTabs button[data-tab="ifs"]').click();
await tick();
expect(texts('#navBody .grp-h').some((t) => t.startsWith('IMS')), 'interfaces are grouped by map');

doc.querySelector('#navTabs button[data-tab="specs"]').click();
await tick();
doc.querySelector('#navBody button[data-by="series"]').click();
await tick();
expect(texts('#navBody .grp-h').some((t) => t.startsWith('38 series')), 'specs can be grouped by series');
doc.querySelector('#navBody button[data-by="wg"]').click();
await tick();
expect(texts('#navBody .grp-h').some((t) => t.startsWith('CT4')), 'specs can be grouped by working group');
doc.querySelector('#navBody button[data-by="area"]').click();
await tick();

await at('#/nf/AMF?r=19');
expect(section('Other-generation counterpart')?.textContent.includes('MME'), 'AMF counterpart is MME');
await at('#/nf/PCRF?r=19');
expect(section('Other-generation counterpart')?.textContent.includes('PCF'), 'PCRF counterpart is PCF (shown both ways)');

await at('#/?r=19&m=eps');
const upBtn = doc.querySelector('#legend button[data-plane="up"]');
upBtn.click();
await tick();
const epsUp = [...doc.querySelectorAll('[data-view="eps"] .lk.up')];
expect(epsUp.length > 0 && epsUp.every((p) => p.classList.contains('hidden')), 'legend hides user-plane links');
doc.querySelector('#legend button[data-plane="up"]').click();
await tick();
expect(epsUp.some((p) => !p.classList.contains('hidden')), 'legend shows them again');

await at('#/?r=19');
expect(section('4G ↔ 5G identifiers')?.textContent.includes('SUPI'), 'home lists the 4G to 5G identifier mapping');

// Matrix: every reference point between two functions of a map, at least one of them the map's own.
const mxChips = () => [...doc.querySelectorAll('#altView .mx .mx-i')].map((a) => a.textContent);
for (const v of data.views) {
  await at(`#/?r=19&m=${v.id}&l=matrix`);
  const P = new Map(v.nodes.map(([id, , , , , ctx]) => [id, !!ctx]));
  const want = new Set(data.ifs.filter((i) => i.since == null || i.since <= 19)
    .filter((i) => i.links.some(([a, b]) => P.has(a) && P.has(b) && !(P.get(a) && P.get(b)))).map((i) => i.id));
  const got = new Set(mxChips());
  const missing = [...want].filter((x) => !got.has(x));
  expect(!doc.querySelector('#map:not([hidden])') && missing.length === 0 && got.size === want.size, `${v.label} matrix has all ${want.size} reference points${missing.length ? ` (missing ${missing.join(', ')})` : ''}`);
}
await at('#/?r=19&m=5gc&l=matrix');
const amfRow = [...doc.querySelectorAll('#altView .mx tbody tr')].find((tr) => tr.cells[0].dataset.go === 'nf:AMF');
const smfCol = [...doc.querySelectorAll('#altView .mx thead th')].findIndex((th) => th.dataset.go === 'nf:SMF');
expect(amfRow?.cells[smfCol]?.textContent === 'N11', 'AMF × SMF cell is N11');
amfRow.cells[smfCol].querySelector('a').click();
await tick();
expect(w.location.hash.startsWith('#/if/N11') && w.location.hash.includes('l=matrix') && text('.insp-title') === 'N11', 'clicking a cell opens N11 and stays in the matrix');
expect(doc.querySelector('#altView .mx thead th.hit[data-go="nf:SMF"]') !== null, 'the endpoints of the selected reference point are marked');
await at('#/?r=15&m=5gc&l=matrix');
const r17If = data.ifs.find((i) => i.home === '5gc' && i.since === 17).id;
expect(!mxChips().includes(r17If) && text('#altView .alt-notes').includes(r17If), `Rel-15 matrix leaves out ${r17If} (Rel-17) and lists it as introduced later`);
await at('#/?r=19&m=5gc&l=matrix');
doc.querySelector('#legend button[data-plane="sbi"]').click();
await tick();
expect(!mxChips().includes('N11') && mxChips().includes('N4'), 'legend hides service-based reference points in the matrix');
doc.querySelector('#legend button[data-plane="sbi"]').click();
await tick();
await at('#/?r=19&m=5gc&l=matrix');
expect(mxChips().includes('N32'), 'N32 to the peer SEPP is in the matrix');

// 4G → 5G: every counterpart between generations, the identifiers and the interworking clause.
await at('#/?r=19&l=evo');
const [fnT, ifT] = doc.querySelectorAll('#altView .evo-t');
const inT = (t, kind) => new Set([...t.querySelectorAll(`[data-go^="${kind}:"]`)].map((a) => a.dataset.go.slice(kind.length + 1)));
const fnIds = inT(fnT, 'nf'), ifIds = inT(ifT, 'if');
const nfMiss = data.nfs.filter((n) => n.cp?.some((c) => !!data.nfs.find((m) => m.id === c).pre15 !== !!n.pre15) && !fnIds.has(n.id) && n.id !== 'PSA-UPF').map((n) => n.id);
expect(nfMiss.length === 0, `4G → 5G lists every cross-generation function counterpart${nfMiss.length ? ` (missing ${nfMiss.join(', ')})` : ''}`);
const gen = (i) => (!i.pre15 ? 5 : i.home === 'cs' ? 2 : 4);
const IFD = new Map(data.ifs.map((i) => [i.id, i]));
const ifMiss = data.ifs.filter((i) => i.cp.some((c) => gen(IFD.get(c)) !== gen(i)) && !ifIds.has(i.id)).map((i) => i.id);
expect(ifMiss.length === 0, `4G → 5G lists every cross-generation reference point counterpart${ifMiss.length ? ` (missing ${ifMiss.join(', ')})` : ''}`);
const s1 = [...ifT.tBodies[0].rows].find((r) => r.cells[1].textContent.trim() === 'S1-MME');
expect(!!s1 && ['N1', 'N2', 'NG-C'].every((x) => s1.cells[3].textContent.includes(x)), 'S1-MME maps to N1, N2 and NG-C');
const s5 = [...ifT.tBodies[0].rows].find((r) => r.cells[1].textContent.trim() === 'S5-C');
expect(!!s5 && s5.cells[0].textContent.includes('Gn') && s5.cells[3].textContent.includes('N16'), 'Gn → S5-C → N16 across three generations');
expect([...doc.querySelectorAll('#altView .idmap button')].some((b) => b.textContent === 'SUCI'), '4G → 5G lists the identifiers');
expect((doc.querySelector('.evo-card a.pg')?.getAttribute('href') || '').includes('ts_123501v19'), 'interworking card opens TS 23.501 Rel-19 at the EPC interworking clause');
doc.querySelector('#altView [data-go="nf:MME"]').click();
await tick();
expect(w.location.hash.includes('l=evo') && text('.insp-title') === 'MME' && doc.querySelector('#altView .evo-t tr.on [data-go="nf:AMF"]') !== null, 'clicking MME opens it, stays in 4G → 5G and marks its row');
doc.querySelector('#layoutSeg [data-go="layout:map"]').click();
await tick();
expect(!doc.querySelector('#map[hidden]') && doc.querySelector('#altView[hidden]') && text('.insp-title') === 'MME', 'Map button returns to the map with the selection kept');
await at('#/?r=15&l=evo');
expect(doc.querySelector('#altView [data-go="nf:NSACF"]')?.getAttribute('style')?.includes('opacity'), 'functions introduced after the chosen release (NSACF, Rel-17) are faded');

// Release changes: what each release added, and the clause changes of every spec.
const R = data.meta.releases;
const NFD = new Map(data.nfs.map((n) => [n.id, n]));
const isRole = (n) => !!n.label && n.label !== n.id && NFD.has(n.label);
const firstRel = (s) => R.find((r) => data.specs[s].rel[r]);
const chgIds = (h3, kind) => {
  const head = [...doc.querySelectorAll('#altView .chg h3')].find((x) => x.textContent.startsWith(h3));
  const out = [];
  for (let e = head?.nextElementSibling; e && e.tagName !== 'H3'; e = e.nextElementSibling) out.push(...[...e.querySelectorAll(`[data-go^="${kind}:"]`)].map((a) => a.dataset.go.slice(kind.length + 1)));
  return out;
};
const sameSet = (a, b) => a.length === b.length && new Set(a).size === a.length && b.every((x) => a.includes(x));
expect(!!doc.querySelector('#layoutSeg [data-go="layout:chg"]'), 'canvas switcher has a Changes button');
for (const [r, b] of [[16, 15], [17, 16], [18, 17], [19, 18], [19, 15]]) {
  await at(`#/?r=${r}&l=chg${b < r - 1 ? `&b=${b}` : ''}`);
  const wantNf = data.nfs.filter((n) => !n.ghost && !isRole(n) && !n.pre15 && n.since > b && n.since <= r).map((n) => n.id);
  const wantIf = data.ifs.filter((i) => !i.pre15 && i.since > b && i.since <= r).map((i) => i.id);
  const wantNew = Object.keys(data.specs).filter((s) => firstRel(s) > b && firstRel(s) <= r);
  const gotSpecs = chgIds('Specifications', 'spec');
  const wantGone = Object.keys(data.specs).filter((s) => data.specs[s].rel[b] && !data.specs[s].rel[r]);
  expect(!doc.querySelector('#map:not([hidden])') && sameSet(chgIds('Network functions', 'nf'), wantNf) && sameSet(chgIds('Reference points', 'if'), wantIf),
    `Rel-${b} → Rel-${r}: lists all ${wantNf.length} new functions and ${wantIf.length} new reference points`);
  expect(sameSet(gotSpecs, [...wantNew, ...wantGone]), `Rel-${b} → Rel-${r}: ${wantNew.length} specs first published, ${wantGone.length} no longer published (${wantGone.join(', ') || 'none'})`);
  // Every spec published and indexed in both releases is either in the table or counted as unchanged.
  const rows = [...doc.querySelectorAll('#chgRows tr[data-go]')].map((tr) => tr.dataset.go.slice(5));
  const both = Object.keys(data.specs).filter((s) => data.toc[s]?.r[b] && data.toc[s]?.r[r] && data.specs[s].rel[b] && data.specs[s].rel[r]);
  const C = w.AtlasChanges;
  const changedSpecs = both.filter((s) => { const c = C.counts(C.compare(data.toc[s], b, r)); return c[5] || c.slice(0, 5).some(Boolean); });
  const same = Number((text('#altView .chg').match(/([\d,]+) specs have the same numbered clauses/) || [])[1]?.replace(/,/g, ''));
  expect(sameSet(rows, changedSpecs) && same === both.length - changedSpecs.length, `Rel-${b} → Rel-${r}: clause table lists the ${changedSpecs.length} changed specs, ${same} unchanged`);
}
// The counts the build precomputed match the page's own comparison, and every clause is accounted for once.
{
  const C = w.AtlasChanges;
  let mismatch = [], unbalanced = [];
  for (const [s, z] of Object.entries(data.toc)) {
    for (const r of R.slice(1)) {
      if (!z.r[r] || !z.r[r - 1]) continue;
      const d = C.compare(z, r - 1, r);
      const pre = data.changes[s]?.find((x) => x[0] === r);
      if (!pre || pre.slice(1).join() !== C.counts(d).join()) mismatch.push(`${s} Rel-${r}`);
      const moves = d.moved.length + d.retitled.length + d.voided.length;
      if (d.a !== d.same + d.removed.length + moves + d.ignored[0] || d.b !== d.same + d.added.length + moves + d.ignored[1]) unbalanced.push(`${s} Rel-${r}`);
    }
  }
  expect(mismatch.length === 0, `precomputed clause changes match the page for every spec and release${mismatch.length ? ` (${mismatch.slice(0, 5).join(', ')})` : ''}`);
  expect(unbalanced.length === 0, `every clause of both versions is counted exactly once${unbalanced.length ? ` (${unbalanced.slice(0, 5).join(', ')})` : ''}`);
}
await at('#/spec/23.501?r=18&l=chg');
const card = doc.querySelector('#altView .chg-card');
const listOf = (cls) => [...(card?.querySelectorAll(`.chg-list.${cls} .cd`) || [])].map((x) => x.textContent.replace(/\s+/g, ' ').trim());
expect(listOf('add').some((x) => x.startsWith('5.4.13Support of discontinuous network coverage for satellite access')), 'TS 23.501 Rel-17 → 18 adds 5.4.13 satellite coverage');
expect(listOf('mov').some((x) => x.startsWith('5.8.2.11 → 5.8.5Parameters for N4 session management')), 'TS 23.501 Rel-18 moves 5.8.2.11 to 5.8.5 (N4 session parameters)');
expect(listOf('ren').some((x) => x.startsWith('4.4.8') && x.includes('Deterministic Networking')), 'TS 23.501 Rel-18 retitles 4.4.8 for Deterministic Networking');
const addHref = card?.querySelector('.chg-list.add a.pg')?.getAttribute('href') || '';
const delHref = card?.querySelector('.chg-list.del a.pg')?.getAttribute('href') || '';
expect(addHref.includes('ts_123501v18') && delHref.includes('ts_123501v17'), `added clauses open the Rel-18 PDF, removed ones the Rel-17 PDF (${addHref.split('/').pop()}, ${delHref.split('/').pop()})`);
expect(/Clauses since Rel-17: 158 added/.test(text('#inspector .card')), `inspector sums up the changes: ${(text('#inspector .card').match(/Clauses since[^.]*/) || [''])[0]}`);
card.querySelector('.chg-list.add .cd[data-go$="#5.4.13"]').click();
await tick();
expect(w.location.hash.includes('c=5.4.13') && w.location.hash.includes('l=chg') && doc.querySelector('.cl.focus .nw') !== null, 'clicking an added clause focuses it in the clause list, marked as new');
await at('#/spec/23.501?r=18&c=5.8.5');
expect(doc.querySelector('.cl.focus .nw.mv')?.getAttribute('title') === '§5.8.2.11 in Rel-17', 'the clause list marks 5.8.5 as moved from 5.8.2.11');
await at('#/spec/38.463?r=17&l=chg');
expect(/cannot be compared/.test(text('#altView .chg-card')) && /changed shape/.test(text('#inspector .card')), 'TS 38.463 Rel-17 (top-level bookmarks only) is flagged instead of listing 343 removals');
await at('#/?r=15&l=chg');
expect(/earliest release/.test(text('#altView .chg')) && !doc.querySelector('#altView select') && chgIds('Network functions', 'nf').includes('AMF'), 'Rel-15 shows the 5G baseline and nothing to compare with');
await at('#/?r=18&l=chg');
doc.querySelector('#chgRows tr[data-go="spec:23.502"]').click();
await tick();
expect(w.location.hash.startsWith('#/spec/23.502') && w.location.hash.includes('l=chg') && text('#altView .chg-card').startsWith('TS 23.502'), 'clicking a table row shows that spec’s clause changes');
const sel = doc.querySelector('#altView select[data-opt="base"]');
sel.value = '15';
sel.dispatchEvent(new w.Event('change', { bubbles: true }));
await tick();
expect(w.location.hash.includes('b=15') && /Rel-15 v15/.test(text('#altView .chg-card')), 'choosing Rel-15 to compare with updates the link and the comparison');
await at('#/?r=19&l=chg');
const filter = doc.querySelector('#altView input[data-opt="chgFilter"]');
filter.value = 'NAS';
filter.dispatchEvent(new w.Event('input', { bubbles: true }));
await tick();
const shown = [...doc.querySelectorAll('#chgRows tr[data-go]')].map((tr) => tr.dataset.go);
expect(doc.querySelector('#altView input[data-opt="chgFilter"]') === filter && shown.length > 0 && shown.length < 10 && shown.includes('spec:24.501'), `filter narrows the table to ${shown.length} specs and keeps the field`);
filter.value = '';
filter.dispatchEvent(new w.Event('input', { bubbles: true }));
doc.querySelector('#altView [data-go="nf:EIF"]').click();
await tick();
expect(w.location.hash.includes('l=chg') && text('.insp-title') === 'EIF' && doc.querySelector('#altView .chip.on[data-go="nf:EIF"]') !== null, 'clicking a new function opens it, stays in Changes and marks it');
doc.querySelector('#layoutSeg [data-go="layout:map"]').click();
await tick();
expect(!doc.querySelector('#map[hidden]') && text('.insp-title') === 'EIF', 'Map button leaves Changes with the selection kept');

// Full text: the index holds the words of the clause texts, per release, and search shows them.
{
  const T = w.AtlasText;
  const vocab = T.decodeVocab(data.ft.v);
  const lists = data.ft.p.split(' ');
  const bases = [];
  let total = 0;
  for (const s of data.ft.specs) { bases.push(total); total += data.toc[s].c.length; }
  const specAt = (g) => { let k = bases.length - 1; while (bases[k] > g) k--; return [data.ft.specs[k], g - bases[k]]; };
  const exists = new Map();
  const existsOf = (s) => {
    if (!exists.has(s)) {
      const z = data.toc[s], m = new Uint8Array(z.c.length);
      for (const r of R) if (z.r[r]) for (let j = 0, i = -1; j < z.r[r].length; j += 2) m[(i += z.r[r][j])] |= 1 << (r - R[0]);
      exists.set(s, m);
    }
    return exists.get(s);
  };
  let bad = 0, count = 0;
  for (const l of lists) {
    let prev = -1;
    T.eachPosting(l, (g, mask) => {
      count++;
      const [s, k] = specAt(g);
      if (g <= prev || g >= total || (mask & ~existsOf(s)[k]) || mask === existsOf(s)[k]) bad++;
      prev = g;
    });
  }
  expect(vocab.length === lists.length && bad === 0 && new Set(vocab).size === vocab.length, `full-text index decodes: ${vocab.length} terms, ${count} postings in ascending order, release masks within each clause's releases`);
  // Sampled against the extracted text: a word from a random page of a clause body is found in that spec and release.
  const zlib = await import('zlib');
  const textDir = path.join(workDir, 'cache/text');
  const files = fs.existsSync(textDir) ? fs.readdirSync(textDir) : [];
  const at = new Map(vocab.map((t, k) => [t, k]));
  const common = new Set(data.ft.common);
  let seed = 7;
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const misses = [];
  let tried = 0;
  for (let k = 0; k < 400 && tried < 300 && files.length; k++) {
    const f = files[rnd(files.length)];
    const m = f.match(/^t[sr]_1(\d{2})(\d{3})(-\d+)?v(\d\d)/);
    const s = `${m[1]}.${m[2]}${m[3] || ''}`, r = Number(m[4]);
    const z = data.toc[s];
    if (!z?.r[r]) continue;
    const rows = [];
    for (let j = 0, i = -1, p = 0; j < z.r[r].length; j += 2) { i += z.r[r][j]; p += z.r[r][j + 1]; rows.push([z.c[i], p]); }
    const first = rows.find(([c]) => /^\d/.test(c[0]))?.[1];
    const last = rows.find(([c]) => /change history/i.test(c[1]))?.[1] || Infinity;
    const pages = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(textDir, f)))).pages;
    if (!first || last - first < 3) continue;
    const p = first + 1 + rnd(Math.min(last, pages.length + 1) - first - 2);
    const words = [...T.terms(pages[p - 1] || '').keys()].filter((t) => !common.has(t) && /[a-z]/.test(t));
    if (!words.length) continue;
    tried++;
    const word = words[rnd(words.length)];
    let found = false;
    if (at.has(word)) T.eachPosting(lists[at.get(word)], (g, mask) => { const [s2, i] = specAt(g); if (s2 === s && ((mask || existsOf(s)[i]) & (1 << (r - R[0])))) found = true; });
    if (!found) misses.push(`${word} (TS ${s} Rel-${r} p.${p})`);
  }
  expect(tried >= 250 && misses.length <= tried * 0.01, `${tried - misses.length} of ${tried} words sampled from the PDF text are found in their spec and release${misses.length ? ` (missed: ${misses.slice(0, 4).join(', ')})` : ''}`);
}
const textRows = async (q, rel = 19) => {
  await at(`#/?r=${rel}`);
  doc.querySelector('#searchBtn').click();
  const input = doc.querySelector('#q');
  input.value = q;
  input.dispatchEvent(new w.Event('input'));
  await until(() => doc.querySelector('#results').dataset.q === q);
  const ms = Number(doc.querySelector('#results').dataset.ms);
  let on = false;
  const rows = [];
  let head = '';
  for (const e of doc.querySelector('#results').children) {
    if (e.classList.contains('res-h')) { on = e.textContent.startsWith('In the text'); if (on) head = e.textContent; } else if (on) rows.push(e);
  }
  return { rows, head, ms, text: rows.map((e) => e.textContent.replace(/\s+/g, ' ').trim()), hrefs: rows.map((e) => e.querySelector('a.pg')?.getAttribute('href') || '') };
};
let ft = await textRows('T3512');
expect(ft.text.some((x) => x.includes('24.501') && x.includes('10.2 Timers of 5GS mobility management')) && ft.hrefs.every((h) => /v19\d{4}p\.pdf#page=\d+$/.test(h)), `“T3512” finds the 5GS mobility management timers of TS 24.501 in the text, with Rel-19 page links (${ft.ms} ms)`);
ft.rows.find((e) => e.textContent.includes('24.501')).click();
await tick();
expect(w.location.hash.startsWith('#/spec/24.501') && w.location.hash.includes('c=10.2') && doc.querySelector('#palette').hidden, 'choosing a text hit opens the spec at that clause');
ft = await textRows('T3512', 15);
expect(ft.rows.length > 0 && ft.hrefs.every((h) => /v15\d{4}p\.pdf#page=\d+$/.test(h)), 'Rel-15 text hits open Rel-15 PDFs');
ft = await textRows('maxNrofCellMeas');
expect(ft.text.some((x) => x.startsWith('Tx38.331§6.3.2 ›')), 'ASN.1 names in TS 38.331 are searchable and shown under their clause');
ft = await textRows('satellite-gateway');
expect(ft.text.some((x) => x.includes('38.108')), `the text of the NTN RF specs is searched: “satellite-gateway” → ${ft.text.map((x) => x.slice(2, 10)).join(', ')}`);
ft = await textRows('N32-f');
expect(ft.text.some((x) => x.includes('29.573') && x.includes('N32-f')), 'hyphenated terms such as N32-f are searched as one word');
ft = await textRows('ue network');
expect(/too common/.test(ft.head) && ft.rows.length === 0, `common words are named, not searched: ${ft.head}`);
// A term new in a later release does not hit the earlier one.
const lateTerm = 'aiotf';
const late = await textRows(lateTerm, 19), early = await textRows(lateTerm, 17);
expect(late.rows.length > 0 && early.rows.length === 0, `“${lateTerm}” (Rel-19) has text hits in Rel-19 (${late.rows.length}) and none in Rel-17`);
doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));

// Search perspectives (v0.11.0): one topic grouped by angle, weighted towards a system.
if (data.persp) {
  const persp = async (q, sys = 'auto', rel = 19) => {
    await at(`#/?r=${rel}`);
    doc.querySelector('#searchBtn').click();
    const box = doc.querySelector('#results');
    const input = doc.querySelector('#q');
    input.value = q;
    box.dataset.q = '';
    const sel = doc.querySelector('#paletteSys');
    sel.value = sys;
    sel.dispatchEvent(new w.Event('change'));
    await until(() => box.dataset.q === q);
    const heads = [...box.querySelectorAll('.res-h')].map((e) => e.textContent);
    const groups = {};
    let on = false, cur = null, head = '';
    for (const e of box.children) {
      if (e.classList.contains('res-h')) { on = e.textContent.startsWith('By perspective'); if (on) head = e.textContent; } else if (on && e.classList.contains('res-sub')) groups[cur = e.textContent] = [];
      else if (on && cur) groups[cur].push(e.textContent.replace(/\s+/g, ' ').trim());
    }
    return { head, groups, heads, ms: Number(box.dataset.ms) };
  };
  const order = (heads) => ['Specifications', 'By perspective', 'Clauses'].map((h) => heads.findIndex((x) => x.startsWith(h)));
  let p = await persp('PDU session');
  expect(['Architecture', 'Procedures', 'Protocol behaviour', 'Messages and IEs'].every((g) => p.groups[g]?.length) && /5GS from “pdu session”/.test(p.head),
    `“PDU session” is grouped by perspective and weighted towards 5GS: ${Object.keys(p.groups).join(', ')} (${p.ms} ms)`);
  expect(p.groups.Procedures[0].includes('23.502') && p.groups['Protocol behaviour'][0].includes('24.501') && p.groups.Architecture[0].includes('23.501'),
    `“PDU session” leads with 23.501 architecture, 23.502 procedures and 24.501 protocol: ${p.groups.Procedures[0].slice(0, 40)} / ${p.groups['Protocol behaviour'][0].slice(0, 40)}`);
  const [iSpec, iPersp, iClause] = order(p.heads);
  expect(iPersp > iSpec && iClause > iPersp, 'the perspective block sits between Specifications and Clauses');
  expect(Object.values(p.groups).every((rows) => rows.length <= data.persp.perPerspective), `at most ${data.persp.perPerspective} hits per perspective`);
  p = await persp('registration');
  expect(!Object.values(p.groups).flat().some((x) => /^Pv(2[2-9])\.0\d\d /.test(x)) && /5GS by default/.test(p.head), '“registration” defaults to 5GS: no 2G/3G-era spec in the perspective block');
  p = await persp('registration', 'IMS');
  expect(/IMS/.test(p.head) && (p.groups.Procedures || p.groups.Architecture || []).some((x) => x.includes('23.228')), `the system menu moves “registration” to IMS: ${(p.groups.Procedures || [])[0]?.slice(0, 40)}`);
  p = await persp('attach');
  expect(/EPS from “attach”/.test(p.head) && p.groups.Procedures?.[0]?.includes('23.401'), `“attach” is detected as EPS and leads with TS 23.401 procedures: ${p.groups.Procedures?.[0]?.slice(0, 40)}`);
  p = await persp('handover', 'any');
  expect(/all systems/.test(p.head), 'the “Any system” choice turns the weighting off');
  p = await persp('RRC setup', 'auto', 17);
  expect(p.groups['Messages and IEs']?.some((x) => x.includes('RRCSetup')), 'ASN.1 messages such as RRCSetup appear under Messages and IEs');
  // Ranking fixes after the owner's review of the eval set (v0.11.1).
  p = await persp('authentication');
  expect(p.groups.Security?.[0]?.includes('§6.1 ') && !p.groups.Security.some((x) => /\(informative\)/.test(x)),
    `informative annexes no longer lead: “authentication” security starts with 33.501 §6.1: ${p.groups.Security?.[0]?.slice(0, 50)}`);
  expect(p.groups['Service APIs']?.some((x) => x.includes('Nausf_UEAuthentication')),
    `SBI service names are split into words: “authentication” finds Nausf_UEAuthentication: ${(p.groups['Service APIs'] || []).map((x) => x.slice(0, 30)).join(' / ')}`);
  p = await persp('IMS registration');
  expect(p.groups.Procedures?.some((x) => x.includes('23.228') && x.includes('§5.2.2 ')),
    `a word that only names the system counts as matched in its specs: “IMS registration” finds 23.228 §5.2.2 Registration flows: ${p.groups.Procedures?.[0]?.slice(0, 50)}`);
  // Exact names still lead with their function or reference point.
  for (const [q, want] of [['AMF', 'AMF'], ['N4', 'N4']]) {
    await persp(q);
    const first = doc.querySelector('#results .res-h + *')?.textContent.replace(/\s+/g, ' ').trim() || '';
    expect(first.includes(want) && !first.startsWith('Pv'), `“${q}” still lists ${want} first: ${first.slice(0, 40)}`);
  }
  await persp('AMF', 'auto');
  doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
}

console.log(errors.length ? `script errors:\n${errors.join('\n')}` : 'no script errors');
console.log(fail.length ? `${fail.length} check(s) failed` : 'all checks passed');
process.exitCode = fail.length || errors.length ? 1 : 0;
