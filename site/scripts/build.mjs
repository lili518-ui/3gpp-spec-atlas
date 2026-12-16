// Builds the offline Spec Atlas page.
//
// Usage: node scripts/build.mjs [--snapshot YYYY-MM-DD] [--release] [--force] [--artifact <path>]
//
// Merges the curated catalogue (data/specs.json), every other TS of the 21 to
// 38 series that 3GPP lists (grouped by series), the architecture maps
// (data/topology.json, data/maps/*.json), the ETSI version listings and the
// per-PDF extracts into one data object, and inlines it gzipped with src/ into
// a single HTML file. Without --release the page goes to <workDir>/build/dev/ and may be
// overwritten. With --release it goes to <workDir>/build/3gpp-atlas-v<version>.html
// and an existing file of that version is never overwritten unless --force is
// given. A coverage audit is written next to the page.

import fs from 'fs';
import path from 'path';
import vm from 'vm';
import crypto from 'crypto';
import zlib from 'zlib';
import { loadConfig, projectDir } from './config.mjs';
import { buildFullText } from './fulltext-index.mjs';
import { RELEASES, etsiLabel, etsiFolder, releaseVersions as releaseVersionsOf } from './etsi.mjs';
import { allTs, extraTitles } from './specs3gpp.mjs';

const { workDir } = loadConfig();
const BASELINE = 19;
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const snapshot = arg('--snapshot') || new Date().toISOString().slice(0, 10);
const release = process.argv.includes('--release');
const force = process.argv.includes('--force');

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const versionInfo = readJson(path.join(projectDir, 'version.json'));
const catalogue = readJson(path.join(projectDir, 'data/specs.json'));
const topology = readJson(path.join(projectDir, 'data/topology.json'));
const maps = topology.maps.map((id) => readJson(path.join(projectDir, 'data/maps', `${id}.json`)));
const perspectives = readJson(path.join(projectDir, 'data/perspectives.json'));
// Search perspectives (src/perspective.js): every rule names a known perspective, and every pattern compiles.
{
  const ids = new Set(perspectives.perspectives.map((p) => p.id));
  const bad = [];
  for (const [k, r] of perspectives.rules.entries()) {
    if (r.perspective && !ids.has(r.perspective)) bad.push(`rule ${k}: unknown perspective ${r.perspective}`);
    for (const f of ['ts', 'clause', 'up', 'title']) {
      try { if (r[f] != null) new RegExp(r[f]); } catch (e) { bad.push(`rule ${k}: ${f} ${e.message}`); }
    }
  }
  for (const r of perspectives.specSystem) if (!perspectives.systems.includes(r.system)) bad.push(`specSystem: unknown system ${r.system}`);
  if (!perspectives.systems.includes(perspectives.defaultSystem)) bad.push(`unknown defaultSystem ${perspectives.defaultSystem}`);
  for (const [k, d] of (perspectives.demote || []).entries()) {
    try { new RegExp(d.title); } catch (e) { bad.push(`demote ${k}: title ${e.message}`); }
    if (typeof d.weight !== 'number') bad.push(`demote ${k}: weight must be a number`);
  }
  for (const s of Object.keys(perspectives.systemNames || {})) if (!perspectives.systems.includes(s)) bad.push(`systemNames: unknown system ${s}`);
  if (perspectives.systemNames && typeof perspectives.systemNamePenalty !== 'number') bad.push('systemNamePenalty must be a number');
  if (perspectives.serviceName) {
    const { pattern, base, span } = perspectives.serviceName;
    try { new RegExp(pattern, 'g'); } catch (e) { bad.push(`serviceName: pattern ${e.message}`); }
    if (typeof base !== 'number' || typeof span !== 'number') bad.push('serviceName: base and span must be numbers');
  }
  if (bad.length) throw new Error(`data/perspectives.json: ${bad.join('; ')}`);
}
const listings = readJson(path.join(workDir, 'cache/etsi/listings/versions.json'));
const extractDir = path.join(workDir, 'cache/extracted');
const extracts = fs.readdirSync(extractDir).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(extractDir, f)));
const byKey = new Map(extracts.map((x) => [`${x.spec}|${x.release}`, x]));
const warnings = [];
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ---------- versions and URLs ----------

const releaseVersions = (spec) => releaseVersionsOf(listings, spec);

function stageOf(spec, title) {
  if (spec.startsWith('22.') || /Stage[- ]?1\b/i.test(title)) return 'Stage 1';
  if (/Stage[- ]?2\b/i.test(title)) return 'Stage 2';
  if (/Stage[- ]?3\b/i.test(title)) return 'Stage 3';
  if (/^23\.00[23]$/.test(spec)) return 'Common';
  if (spec.startsWith('23.') || /^3[68]\.(300|401)$/.test(spec) || spec === '25.401') return 'Stage 2';
  if (/^(24|29)\./.test(spec)) return 'Stage 3';
  if (/^34\./.test(spec) || /^3[678]\.5/.test(spec) || /conformance spec|test specification/i.test(title)) return 'Conformance test';
  if (/^(25|36|37|38)\.1/.test(spec)) return 'Radio performance';
  if (/^(25|36|38)\.2/.test(spec)) return 'Physical layer';
  if (/^(25|36|37|38)\.3/.test(spec)) return 'Radio protocol';
  if (/^(25|36|37|38)\.4/.test(spec)) return 'RAN interface';
  if (spec.startsWith('26.')) return 'Codec';
  if (spec.startsWith('28.')) return 'Management';
  if (spec.startsWith('31.')) return 'UICC';
  if (spec.startsWith('32.')) return 'Charging';
  if (/^3[35]\./.test(spec)) return 'Security';
  return '';
}

// ---------- specifications ----------

// The curated groups come first; every other TS goes into a group for its series.
const SERIES = {
  21: 'Requirements', 22: 'Service requirements (Stage 1)', 23: 'Technical realization (Stage 2)', 24: 'Signalling protocols, UE to network',
  25: 'UTRA radio aspects', 26: 'Codecs and media', 27: 'Data', 28: 'Management', 29: 'Core network signalling (Stage 3)', 31: 'UICC and USIM',
  32: 'Charging and OAM', 33: 'Security', 34: 'UE and (U)SIM tests', 35: 'Security algorithms', 36: 'LTE (E-UTRA)',
  37: 'Multiple radio access technologies', 38: 'NR',
};
const curated = new Set(catalogue.groups.flatMap((g) => g.specs));
const others = allTs(workDir).filter((s) => !curated.has(s));
const areas = [...catalogue.areas, { id: 'more', label: 'Other TS · by series' }];
const groups = [...catalogue.groups, ...[...new Set(others.map((s) => s.slice(0, 2)))].map((k) => {
  if (!SERIES[k]) warnings.push(`series ${k} has no label`);
  return { id: `series-${k}`, area: 'more', label: `${k} · ${SERIES[k] || ''}`, specs: others.filter((s) => s.startsWith(k)) };
})];
const titles = extraTitles(workDir);

const groupOf = {};
for (const g of groups) for (const s of g.specs) groupOf[s] = g.id;
const allSpecs = groups.flatMap((g) => g.specs);
const specs = {};
const toc = {};
const refs = {};

for (const spec of allSpecs) {
  const versions = releaseVersions(spec);
  if (!Object.keys(versions).length) warnings.push(`${spec}: no ETSI versions in Rel-15..19`);
  const latest = RELEASES.slice().reverse().map((r) => byKey.get(`${spec}|${r}`)).find(Boolean);
  if (!latest && curated.has(spec)) warnings.push(`${spec}: no extracted PDF`);
  const title = latest?.title || titles.get(spec) || '';
  if (!title) warnings.push(`${spec}: no title`);
  const rel = {};
  for (const [r, v] of Object.entries(versions)) {
    const x = byKey.get(`${spec}|${r}`);
    if (x && x.version !== v.v) warnings.push(`${spec} Rel-${r}: extracted v${x.version} but latest listed is v${v.v}`);
    rel[r] = { v: v.v, u: v.url, all: v.all };
    if (x && x.version === v.v) {
      rel[r].d = x.date;
      rel[r].pg = x.pages;
      toc[`${spec}|${r}`] = x.outline.filter((o) => o.p).map((o) => [o.n, o.t, o.p, o.d]);
      refs[`${spec}|${r}`] = x.refs.filter((s) => s !== spec);
    }
  }
  specs[spec] = {
    t: title,
    wg: latest?.wg || '',
    st: stageOf(spec, title),
    g: groupOf[spec],
    core: catalogue.core.includes(spec),
    etsi: etsiLabel(spec),
    f: etsiFolder(spec),
    rel,
  };
}

// ---------- merge the architecture maps ----------

const VIEW_KEYS = new Set(['x', 'y', 'ctx', 'vlabel', 'vsub']);
const union = (a = [], b = []) => [...new Set([...a, ...b])];
const nfDefs = new Map();
const ifDefs = new Map();
const views = [];

function mergeInto(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (['specs', 'related'].includes(k)) target[k] = union(target[k], v);
    else if (k === 'links') {
      const have = new Set(target.links.map((l) => l.join('|')));
      for (const l of v) if (!have.has(l.join('|'))) target.links.push(l);
    } else if (target[k] == null || target[k] === '') target[k] = v;
  }
}

// An anchor may hold `minRel`, the first release whose clause it may point to, and `under`, a clause number prefix
// for titles such as "Overview" that occur many times.
const anchorAt = (anchor, r) => (anchor && !(anchor.minRel > r) ? findClause(anchor.spec, r, new RegExp(anchor.title, 'i'), anchor.under) : null);

for (const m of maps) {
  // `background` lists study reports (TR) that are linked to the 3GPP archive only, without a clause index.
  const view = { id: m.id, label: m.label, title: m.title, source: m.source, bus: m.bus || null, regions: m.regions || [], docs: m.docs || [], nodes: [], since: m.since || null, background: m.background || null };
  for (const d of view.docs) for (const s of d.specs) if (!curated.has(s)) warnings.push(`Map ${m.id}: spec ${s} not in catalogue`);
  // Key concepts of the map, each anchored to its defining clause in every release that has it.
  if (m.concepts) {
    view.concepts = m.concepts.map((cn) => {
      const a = {};
      for (const r of RELEASES) { const x = anchorAt(cn, r); if (x) a[r] = x; }
      const since = Number(Object.keys(a)[0]) || null;
      if (!since) warnings.push(`Map ${m.id}: concept "${cn.term}" has no clause in TS ${cn.spec}`);
      if (!curated.has(cn.spec)) warnings.push(`Map ${m.id}: concept "${cn.term}" spec ${cn.spec} not in catalogue`);
      return { area: cn.area, term: cn.term, desc: cn.desc, since, a };
    });
  }
  // Links carried over a transport that is not a 3GPP node, such as a satellite backhaul, drawn with a band behind them.
  if (m.transport) {
    view.transport = m.transport.map((t) => {
      const a = {};
      for (const r of RELEASES) { const x = anchorAt(t, r); if (x) a[r] = x; }
      const since = Number(Object.keys(a)[0]) || null;
      if (!since) warnings.push(`Map ${m.id}: transport "${t.label}" has no clause in TS ${t.spec}`);
      for (const [x, y] of t.links) {
        if (!m.interfaces.some((i) => (i.links || []).some(([p, q]) => (p === x && q === y) || (p === y && q === x)))) warnings.push(`Map ${m.id}: transport link ${x}–${y} is not a link of this map`);
      }
      return { label: t.label, desc: t.desc, links: t.links, since, a };
    });
  }
  // Connections that the specs draw but give no interface name, such as the NTN Gateway to the gNB. They are
  // not reference points, so they stay out of the interface list, the matrix and the counts.
  if (m.connections) {
    view.connections = m.connections.map((c) => {
      const a = {};
      for (const r of RELEASES) { const x = anchorAt(c, r); if (x) a[r] = x; }
      const since = Number(Object.keys(a)[0]) || null;
      if (!since) warnings.push(`Map ${m.id}: connection "${c.label}" has no clause in TS ${c.spec}`);
      for (const [x, y] of c.links) for (const e of [x, y]) if (!m.nfs.some((n) => n.id === e)) warnings.push(`Map ${m.id}: connection end ${e} is not placed on the map`);
      return { label: c.label, desc: c.desc, links: c.links, since, a };
    });
  }
  for (const n of m.nfs) {
    view.nodes.push([n.id, n.x, n.y, n.vlabel || null, n.vsub || null, n.ctx ? 1 : 0]);
    const meta = Object.fromEntries(Object.entries(n).filter(([k]) => !VIEW_KEYS.has(k)));
    if (!nfDefs.has(n.id)) nfDefs.set(n.id, { specs: [], ...meta });
    else mergeInto(nfDefs.get(n.id), meta);
  }
  for (const i of m.interfaces) {
    if (!ifDefs.has(i.id)) ifDefs.set(i.id, { specs: [], links: [], ...structuredClone(i), maps: [] });
    else mergeInto(ifDefs.get(i.id), i);
    ifDefs.get(i.id).maps.push(m.id);
  }
  views.push(view);
}

const placed = new Map(views.map((v) => [v.id, new Map(v.nodes.map((n) => [n[0], n]))]));

// ---------- anchors: where a function or reference point is defined ----------

function clauseAt(spec, r, page) {
  const t = toc[`${spec}|${r}`];
  if (!t) return null;
  let hit = null;
  for (const row of t) if (row[2] <= page && row[0]) hit = row;
  return hit;
}

function findClause(spec, r, re, under) {
  const t = toc[`${spec}|${r}`];
  if (!t) return null;
  const row = t.find((o) => o[0] && (!under || o[0].startsWith(under)) && re.test(o[1]));
  return row ? { s: spec, n: row[0], t: row[1], p: row[2] } : null;
}

// Specs whose "Reference points" clauses define reference points, in order of precedence.
const RP_SPECS = ['23.501', '23.401', '23.402', '23.214', '23.682', '23.272', '23.247', '23.304', '23.273', '23.288', '33.535', '32.240'];
function refPointAnchor(id, r) {
  for (const spec of RP_SPECS) {
    const rp = byKey.get(`${spec}|${r}`)?.refPoints?.[id];
    if (!rp) continue;
    const c = clauseAt(spec, r, rp.p);
    return { a: { s: spec, n: c?.[0] || '', t: c?.[1] || '', p: rp.p }, desc: rp.desc, spec };
  }
  return null;
}

// Clause headings such as "Interface between SGSN and HLR (Gr-interface)" or "Rx reference point".
const HEADING_SPECS = ['23.002', '23.203', '23.228', '23.401', '23.402', '23.682', '23.271', '23.060', '23.272', '23.216', '23.204', '23.167', '23.205', '23.273', '23.501'];
function headingAnchor(id, r) {
  const e = escapeRe(id);
  const res = [new RegExp(`\\(${e}[- ]?(interface|reference point)\\)`, 'i'), new RegExp(`^${e}[- ](interface|reference point)$`, 'i')];
  for (const spec of HEADING_SPECS) {
    const t = toc[`${spec}|${r}`];
    if (!t) continue;
    for (const re of res) {
      const row = t.find((o) => o[0] && re.test(o[1]));
      if (row) return { s: spec, n: row[0], t: row[1], p: row[2] };
    }
  }
  return null;
}
const headingDesc = (t) => t.replace(/\s*\([^)]*(interface|reference point)\)\s*$/i, '').replace(/^Reference point\s+/i, 'Reference point ').trim();

const abbr501 = byKey.get(`23.501|${BASELINE}`)?.abbrevs || {};
const abbr002 = byKey.get(`23.002|${BASELINE}`)?.abbrevs || {};

const nfs = [...nfDefs.values()].map((nf) => {
  const anchors = {};
  let since = null;
  for (const r of RELEASES) {
    const exact = new RegExp(`^(${escapeRe(nf.id).replace(/\\-/g, '[- ]')}|.*\\(${escapeRe(nf.id)}\\))$`);
    let a = nf.ghost ? null : findClause('23.501', r, exact, '6.2.');
    if (a && since === null) since = r;
    if (!a) a = anchorAt(nf.anchor, r);
    if (a) anchors[r] = a;
  }
  const pre15 = !!nf.pre && since === null;
  if (since === null) since = nf.since ?? (nf.pre ? 15 : null);
  if (since === null) warnings.push(`NF ${nf.id}: release of introduction unknown`);
  if (!nf.ghost && !Object.keys(anchors).length) warnings.push(`NF ${nf.id}: no defining clause found`);
  const name = nf.name || abbr501[nf.id] || abbr002[nf.id] || '';
  if (!name) warnings.push(`NF ${nf.id}: no full name`);
  for (const s of nf.specs || []) if (!curated.has(s)) warnings.push(`NF ${nf.id}: spec ${s} not in catalogue`);
  if (!nf.domain) warnings.push(`NF ${nf.id}: no domain`);
  const inViews = views.filter((v) => placed.get(v.id).has(nf.id)).map((v) => v.id);
  const { anchor, pre, counterpart, ...rest } = nf;
  return { ...rest, name, since, pre15: pre15 || undefined, anchors, views: inViews, cpText: counterpart };
});
const nfIds = new Set(nfs.map((n) => n.id));
const NFM = new Map(nfs.map((n) => [n.id, n]));
// Other-generation counterparts ("SGW-C / PGW-C") become links shown on both sides.
for (const n of nfs) n.cp = n.cpText ? n.cpText.split(/[\s,/]+/).filter((x) => nfIds.has(x)) : [];
for (const n of nfs) for (const c of n.cp) NFM.get(c).cp = union(NFM.get(c).cp, [n.id]);
for (const n of nfs) delete n.cpText;

// Tokens of a free-text counterpart ("Sxa / Sxb / Sxc (CUPS, TS 23.214)") that name an interface.
const ifIdSet = new Set(ifDefs.keys());
const counterpartIds = (text) => (text ? [...new Set(text.split(/[\s,/()]+/).filter((x) => ifIdSet.has(x)))] : []);

const ifs = [...ifDefs.values()].map((itf) => {
  const anchors = {};
  let since = null;
  let desc = itf.desc || '';
  const key = itf.def || itf.id;
  for (const r of RELEASES) {
    let a = anchorAt(itf.anchor, r);
    if (a && !desc && /\((.+[- ])?(interface|reference point)\)/i.test(a.t)) desc = headingDesc(a.t);
    const rp = refPointAnchor(key, r);
    if (rp) {
      if (rp.spec === '23.501' && since === null) since = r;
      if (!itf.desc && (rp.spec === '23.501' || r === BASELINE || !desc)) desc = rp.desc;
      if (!a) a = rp.a;
    }
    if (!a) {
      const h = headingAnchor(key, r);
      if (h) {
        a = h;
        if (!desc) desc = headingDesc(h.t);
      }
    }
    if (a) anchors[r] = a;
  }
  const pre15 = !!itf.pre && since === null;
  if (since === null) since = itf.since ?? (itf.pre ? 15 : Number(Object.keys(anchors)[0]) || null);
  if (!Object.keys(anchors).length) warnings.push(`Interface ${itf.id}: no defining clause found`);
  if (!desc) warnings.push(`Interface ${itf.id}: no description`);
  for (const [a, b] of itf.links) for (const e of [a, b]) if (e !== '*' && !nfIds.has(e)) warnings.push(`Interface ${itf.id}: unknown endpoint ${e}`);
  for (const s of [...itf.specs, ...(itf.stack || []).flatMap((l) => l.slice(1))]) if (!curated.has(s)) warnings.push(`Interface ${itf.id}: spec ${s} not in catalogue`);
  // A map draws the reference points its file lists, for links whose ends are both placed there
  // and are not both context nodes.
  const drawnIn = views.filter((v) => itf.draw !== false && itf.maps.includes(v.id) && itf.links.some(([a, b]) => {
    const p = placed.get(v.id);
    return p.has(a) && (b === '*' || p.has(b)) && (!p.get(a)[5] || (b !== '*' && !p.get(b)[5]));
  })).map((v) => v.id);
  // Home map: one where both ends of a link are the map's own nodes, else the first map that draws it.
  const own = (v, e) => e === '*' || (placed.get(v.id).has(e) && !placed.get(v.id).get(e)[5]);
  const home = views.find((v) => drawnIn.includes(v.id) && itf.links.some(([a, b]) => own(v, a) && own(v, b)))?.id
    || drawnIn[0] || views.find((v) => itf.links.some(([a, b]) => placed.get(v.id).has(a) && placed.get(v.id).has(b)))?.id || null;
  if (!home) warnings.push(`Interface ${itf.id}: not placed on any map`);
  const { anchor, pre, def, counterpart, maps: declared, ...rest } = itf;
  return { ...rest, desc: desc.replace(/\s+/g, ' '), since, pre15: pre15 || undefined, anchors, views: drawnIn, home, cpText: counterpart || undefined, cp: counterpartIds(counterpart) };
});

// Related and counterpart links are shown on both sides.
const IFM = new Map(ifs.map((i) => [i.id, i]));
for (const i of ifs) {
  for (const r of i.related || []) {
    if (!IFM.has(r)) { warnings.push(`Interface ${i.id}: related ${r} unknown`); continue; }
    IFM.get(r).related = union(IFM.get(r).related, [i.id]);
  }
  for (const c of i.cp) IFM.get(c).cp = union(IFM.get(c).cp, [i.id]);
}
for (const i of ifs) {
  i.related = (i.related || []).filter((x) => x !== i.id && IFM.has(x));
  i.cp = i.cp.filter((x) => x !== i.id);
}

// ---------- abbreviations ----------

// An abbreviation expands to its most common meaning in the catalogue, where it has one
// ("CM" is Connection Management there, Configuration Management in the 28 series), and
// otherwise to its most common meaning in every Rel-19 TS.
const termMap = new Map();
let seq = 0;
for (const x of extracts.filter((e) => e.release === BASELINE)) {
  const cat = curated.has(x.spec);
  for (const [k, v] of Object.entries(x.abbrevs || {})) {
    if (k.length > 16 || v.length > 140) continue;
    if (!termMap.has(k)) termMap.set(k, { exp: new Map(), specs: new Set() });
    const t = termMap.get(k);
    const e = t.exp.get(v) || { cat: 0, all: 0, first: Infinity };
    e.all++;
    if (cat) { e.cat++; e.first = Math.min(e.first, seq++); }
    t.exp.set(v, e);
    t.specs.add(x.spec);
  }
}
// Meanings kept when a larger catalogue would tie them with another one: ECI ties with "Edge and Cloud Interworking"
// (TS 23.558) since the SA6 specs joined the catalogue in 0.10.0, but "Earth-Centered Inertial" is used by 8 TS against 3.
const TERM_PINS = { ECI: 'Earth-Centered Inertial' };
const terms = [...termMap.entries()]
  .map(([k, t]) => [k, t.exp.has(TERM_PINS[k]) ? TERM_PINS[k] : [...t.exp.entries()].sort(([, a], [, b]) => b.cat - a.cat || a.first - b.first || b.all - a.all)[0][0], [...t.specs].sort()])
  .sort((a, b) => a[0].localeCompare(b[0]));

// ---------- coverage audit ----------

const attached = new Set(views.flatMap((v) => v.docs.flatMap((d) => d.specs)));
for (const n of nfs) { (n.specs || []).forEach((s) => attached.add(s)); Object.values(n.anchors).forEach((a) => attached.add(a.s)); }
for (const i of ifs) {
  i.specs.forEach((s) => attached.add(s));
  (i.stack || []).forEach((l) => l.slice(1).forEach((s) => attached.add(s)));
  Object.values(i.anchors).forEach((a) => attached.add(a.s));
}
const audit = {
  version: versionInfo.version,
  snapshot,
  specs: allSpecs.length,
  catalogueSpecs: curated.size,
  otherSpecs: others.length,
  pdfsIndexed: extracts.length,
  specsWithBaselineIndex: allSpecs.filter((s) => toc[`${s}|${BASELINE}`]).length,
  specsWithoutAnyIndex: allSpecs.filter((s) => !RELEASES.some((r) => toc[`${s}|${r}`])),
  indexByRelease: Object.fromEntries(RELEASES.map((r) => {
    const published = allSpecs.filter((s) => specs[s].rel[r]);
    const cat = published.filter((s) => curated.has(s));
    return [r, { published: published.length, indexed: published.filter((s) => toc[`${s}|${r}`]).length, cataloguePublished: cat.length, catalogueIndexed: cat.filter((s) => toc[`${s}|${r}`]).length }];
  })),
  // Rel-19 and the catalogue are complete apart from PDFs over the fetch limit; other TS before Rel-19 are counted above.
  releasesWithoutIndex: allSpecs.flatMap((s) => RELEASES.filter((r) => specs[s].rel[r] && !toc[`${s}|${r}`] && (r === BASELINE || curated.has(s))).map((r) => `${s} Rel-${r}`)),
  specsNotOnAnyMap: [...curated].filter((s) => !attached.has(s)),
  functions: nfs.length,
  interfaces: ifs.length,
  interfacesWithoutAnchor: ifs.filter((i) => !Object.keys(i.anchors).length).map((i) => i.id),
  functionsWithoutAnchor: nfs.filter((n) => !n.ghost && !Object.keys(n.anchors).length).map((n) => n.id),
  interfacesWithoutSpec: ifs.filter((i) => !i.specs.length).map((i) => i.id),
  views: views.map((v) => ({ id: v.id, nodes: v.nodes.length, interfaces: ifs.filter((i) => i.views.includes(v.id)).length })),
  warnings,
};

// ---------- assemble ----------

// The clause index of a spec is stored once for all releases: `c` lists each
// distinct [clause, title, depth] and `r` gives, per release, the entries in
// order as delta pairs [index step, page step]. Most steps are 1 and 0..3, so
// this is far smaller than repeating titles for every release.
function compactToc() {
  const out = {};
  for (const spec of allSpecs) {
    const rels = RELEASES.slice().reverse().filter((r) => toc[`${spec}|${r}`]);
    if (!rels.length) continue;
    const c = [];
    const at = new Map();
    const r = {};
    for (const rel of rels) {
      const seq = [];
      let i = -1;
      let p = 0;
      for (const [n, t, page, d] of toc[`${spec}|${rel}`]) {
        const key = `${n}\u0001${t}\u0001${d}`;
        if (!at.has(key)) { at.set(key, c.length); c.push([n, t, d]); }
        const k = at.get(key);
        seq.push(k - i, page - p);
        i = k;
        p = page;
      }
      r[rel] = seq;
    }
    out[spec] = { c, r };
  }
  return out;
}
const tocData = compactToc();

// Clause changes from each release to the next, counted with the page's own
// comparison (src/changes.js) so that the release overview opens at once:
// spec → [[release, added, removed, moved, retitled, made void, outline shape], ...].
const src = (f) => fs.readFileSync(path.join(projectDir, 'src', f), 'utf8');
const changesCtx = {};
vm.runInNewContext(src('changes.js'), changesCtx);
const { AtlasChanges } = changesCtx;
const changes = {};
for (const [spec, z] of Object.entries(tocData)) {
  const rows = RELEASES.slice(1).filter((r) => z.r[r] && z.r[r - 1]).map((r) => [r, ...AtlasChanges.counts(AtlasChanges.compare(z, r - 1, r))]);
  if (rows.length) changes[spec] = rows;
}
audit.changesByRelease = Object.fromEntries(RELEASES.slice(1).map((r) => {
  const rows = Object.values(changes).map((x) => x.find((y) => y[0] === r)).filter(Boolean);
  const cmp = rows.filter((x) => !x[6]);
  return [r, { compared: cmp.length, changed: cmp.filter((x) => x.slice(1, 6).some(Boolean)).length, added: cmp.reduce((n, x) => n + x[1], 0), outlineChanged: rows.length - cmp.length }];
}));

// Full-text index of the clause texts (scripts/fulltext.mjs extracts them). It takes a
// while to build, so it is kept in the cache and rebuilt when its inputs change. It covers
// the catalogue only: the text of every TS would not fit a single page.
const textDir = path.join(workDir, 'cache/text');
const TEXT_SHARE = 0.1;
const textCtx = {};
vm.runInNewContext(src('fulltext.js'), textCtx);
const textToc = Object.fromEntries(Object.entries(tocData).filter(([s]) => curated.has(s)));
const textKey = crypto.createHash('sha1').update(JSON.stringify([
  fs.existsSync(textDir) ? fs.readdirSync(textDir).map((f) => [f, fs.statSync(path.join(textDir, f)).size]) : [],
  textToc, src('fulltext.js'), fs.readFileSync(path.join(projectDir, 'scripts/fulltext-index.mjs'), 'utf8'), TEXT_SHARE,
])).digest('hex');
const textCache = path.join(workDir, 'cache/fulltext-index.json');
let fullText = fs.existsSync(textCache) ? JSON.parse(fs.readFileSync(textCache, 'utf8')) : null;
if (fullText?.key !== textKey) {
  const t0 = Date.now();
  fullText = { key: textKey, ...buildFullText({ toc: textToc, releases: RELEASES, textDir, T: textCtx.AtlasText, maxShare: TEXT_SHARE }) };
  fullText.stats.seconds = Math.round((Date.now() - t0) / 1000);
  fs.writeFileSync(textCache, JSON.stringify(fullText));
}
const textStats = fullText.stats;
audit.fullText = textStats;
if (textStats.missing.length) warnings.push(`full text: no extracted text for ${textStats.missing.length} spec releases (${textStats.missing.slice(0, 5).join(', ')}${textStats.missing.length > 5 ? ', …' : ''})`);

const data = {
  meta: {
    snapshot,
    version: versionInfo.version,
    versionLabel: versionInfo.label,
    releases: RELEASES,
    baseline: BASELINE,
    pdfs: extracts.length,
    clauses: Object.values(toc).reduce((n, t) => n + t.length, 0),
    // Numbered clauses per release, the ones title search covers.
    titles: Object.fromEntries(RELEASES.map((r) => [r, allSpecs.reduce((n, s) => n + (toc[`${s}|${r}`] || []).filter((o) => o[0]).length, 0)])),
    catalogue: curated.size,
  },
  series: SERIES,
  areas,
  groups: groups.map(({ id, area, label, specs: s }) => ({ id, area, label, specs: s })),
  domains: topology.domains,
  views,
  specs,
  toc: tocData,
  changes,
  ft: { specs: fullText.specs, v: fullText.v, p: fullText.p, common: fullText.common },
  refs,
  nfs,
  ifs,
  terms,
  persp: (({ note, ...rest }) => rest)(perspectives),
};

// The data is stored gzipped and base64-encoded; the page unpacks it with DecompressionStream.
const json = JSON.stringify(data);
const packed = zlib.gzipSync(json, { level: 9 }).toString('base64');
const html = src('template.html')
  .replace('/*__STYLES__*/', () => src('styles.css'))
  .replace('/*__DATA__*/', () => packed)
  .replace('/*__CHANGES__*/', () => src('changes.js'))
  .replace('/*__FULLTEXT__*/', () => src('fulltext.js'))
  .replace('/*__PERSPECTIVE__*/', () => src('perspective.js'))
  .replace('/*__APP__*/', () => src('app.js'));

const outDir = release ? path.join(workDir, 'build') : path.join(workDir, 'build', 'dev');
fs.mkdirSync(outDir, { recursive: true });
const base = release ? `3gpp-atlas-v${versionInfo.version}` : '3gpp-atlas-dev';
const outFile = path.join(outDir, `${base}.html`);
if (release && fs.existsSync(outFile) && !force) {
  console.error(`${outFile} already exists. Bump version.json for a new version, or pass --force to replace this one.`);
  process.exit(1);
}
fs.writeFileSync(outFile, html);
fs.writeFileSync(path.join(outDir, `${base}.audit.json`), JSON.stringify(audit, null, 2));

// Optional page-only variant (no document skeleton) for hosts that add their own.
const artifact = arg('--artifact');
if (artifact) {
  const body = html
    .replace(/^[\s\S]*?<head>\s*/, '')
    .replace(/<meta charset="utf-8">\s*<meta name="viewport"[^>]*>\s*/, '')
    .replace(/<\/head>\s*<body>\s*/, '')
    .replace(/<\/body>\s*<\/html>\s*$/, '');
  fs.writeFileSync(artifact, body);
  console.log(`wrote ${artifact}`);
}

for (const w of warnings) console.log('WARN', w);
console.log(`v${versionInfo.version}: specs ${allSpecs.length} (catalogue ${curated.size}, other TS ${others.length}; ${audit.specsWithBaselineIndex} with Rel-${BASELINE} index), PDFs indexed ${extracts.length}, clauses ${data.meta.clauses}, NFs ${nfs.length}, interfaces ${ifs.length}, views ${views.length}, terms ${terms.length}`);
console.log(`clause index by release: ${RELEASES.map((r) => { const x = audit.indexByRelease[r]; return `Rel-${r} ${x.indexed}/${x.published} (catalogue ${x.catalogueIndexed}/${x.cataloguePublished})`; }).join(', ')}`);
console.log(`data ${(json.length / 1e6).toFixed(2)} MB as JSON, ${(packed.length / 1e6).toFixed(2)} MB gzipped as base64; page ${(html.length / 1e6).toFixed(2)} MB`);
console.log(`clause changes: ${RELEASES.slice(1).map((r) => { const c = audit.changesByRelease[r]; return `Rel-${r - 1}→${r} ${c.changed}/${c.compared} specs, +${c.added}${c.outlineChanged ? `, ${c.outlineChanged} outline changed` : ''}`; }).join('; ')}`);
const n = (x) => x.toLocaleString('en-US');
console.log(`full text: ${n(textStats.terms)} terms, ${n(textStats.postings)} postings over ${n(textStats.entries)} clause entries from ${textStats.releases} spec releases (headings found ${(textStats.headings / Math.max(1, textStats.clauses) * 100).toFixed(1)}%), ${fullText.common.length} common terms left out; index ${((fullText.v.length + fullText.p.length) / 1e6).toFixed(2)} MB${textStats.seconds != null ? `, built in ${textStats.seconds} s` : ''}`);
console.log(`not on any map:${audit.specsNotOnAnyMap.length} · interfaces without anchor: ${audit.interfacesWithoutAnchor.length} · functions without anchor: ${audit.functionsWithoutAnchor.length}`);
console.log(`wrote ${outFile} (${(html.length / 1048576).toFixed(2)} MB)`);
