// Lists the ETSI PDFs that still have to be fetched so that every spec in the
// catalogue has a clause index in every release it exists in.
//
// Usage: node scripts/todo.mjs [--releases 15,16,17,18] [--all] [--urls] [--limit N]
//
// A PDF counts as done when its extract exists for the listed latest version,
// so run the extract after each batch of fetches. Specs that a function or
// reference point on the maps names (its specs, protocol stack or anchor) come
// first, then the rest in catalogue order, then with --all every other TS that
// 3GPP lists, in numeric order. PDFs over the 10 MB WebFetch limit are listed
// as "spec version" lines in <workDir>/cache/etsi/listings/too-big.txt and
// skipped. With --urls only the URLs are printed, one per line; otherwise a
// summary. The list is also written to <workDir>/cache/etsi/listings/todo.tsv.

import fs from 'fs';
import path from 'path';
import { loadConfig, projectDir } from './config.mjs';
import { RELEASES, releaseVersions } from './etsi.mjs';
import { allTs } from './specs3gpp.mjs';

const { workDir } = loadConfig();
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const releases = (arg('--releases') || RELEASES.join(',')).split(',').map(Number);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const catalogue = readJson(path.join(projectDir, 'data/specs.json'));
const topology = readJson(path.join(projectDir, 'data/topology.json'));
const listings = readJson(path.join(workDir, 'cache/etsi/listings/versions.json'));
const extractDir = path.join(workDir, 'cache/extracted');
const done = new Set(fs.readdirSync(extractDir).filter((f) => f.endsWith('.json'))
  .map((f) => readJson(path.join(extractDir, f))).map((x) => `${x.spec}|${x.version}`));

const onMaps = new Set();
for (const id of topology.maps) {
  const { nfs, interfaces } = readJson(path.join(projectDir, 'data/maps', `${id}.json`));
  for (const m of JSON.stringify({ nfs, interfaces }).matchAll(/\b\d{2}\.\d{3}\b/g)) onMaps.add(m[0]);
}

const tooBigFile = path.join(workDir, 'cache/etsi/listings/too-big.txt');
const tooBig = new Set(fs.existsSync(tooBigFile)
  ? fs.readFileSync(tooBigFile, 'utf8').split(/\r?\n/).map((l) => l.trim().split(/\s+/).join('|')).filter((l) => l.includes('|'))
  : []);

const all = catalogue.groups.flatMap((g) => g.specs);
const inCatalogue = new Set(all);
const order = [...all.filter((s) => onMaps.has(s)), ...all.filter((s) => !onMaps.has(s))];
if (process.argv.includes('--all')) order.push(...allTs(workDir).filter((s) => !inCatalogue.has(s)));
const rows = [];
let skipped = 0, unlisted = 0;
for (const spec of order) {
  if (!listings[spec]) { unlisted++; continue; }
  const versions = releaseVersions(listings, spec);
  for (const r of releases) {
    const v = versions[r];
    if (!v || done.has(`${spec}|${v.v}`)) continue;
    if (tooBig.has(`${spec}|${v.v}`)) { skipped++; continue; }
    rows.push({ prio: onMaps.has(spec) ? 1 : inCatalogue.has(spec) ? 2 : 3, spec, r, v: v.v, url: v.url });
  }
}

const tsv = rows.map((x) => [x.prio, x.spec, x.r, x.v, x.url].join('\t')).join('\n');
fs.writeFileSync(path.join(workDir, 'cache/etsi/listings/todo.tsv'), tsv + '\n');
if (process.argv.includes('--urls')) {
  const n = Number(process.argv[process.argv.indexOf('--limit') + 1]) || rows.length;
  console.log(rows.slice(0, n).map((x) => x.url).join('\n'));
} else {
  const count = (p, r) => rows.filter((x) => (!p || x.prio === p) && (!r || x.r === r)).length;
  console.log(`To fetch: ${rows.length} (map-linked ${count(1)}, other catalogue ${count(2)}, new ${count(3)})`);
  for (const r of releases) console.log(`  Rel-${r}: ${count(0, r)}`);
  if (skipped) console.log(`Over the fetch limit, skipped: ${skipped}`);
  if (unlisted) console.log(`Specs without an ETSI listing yet: ${unlisted} (node scripts/listings.mjs --all --urls)`);
}
