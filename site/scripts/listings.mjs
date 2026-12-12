// Keeps the ETSI version listings in <workDir>/cache/etsi/listings/versions.json:
// spec -> the version folders ETSI publishes ("19.05.00_60"), or [] when ETSI
// has no folder for the spec.
//
// Usage:
//   node scripts/listings.mjs [--all]                  count the specs without a listing
//   node scripts/listings.mjs --urls [--all] [--limit N]  their ETSI folder URLs, one per line
//   node scripts/listings.mjs --add <file>             merge lines "spec|dir, dir, ..." (empty: no folder)
//   node scripts/listings.mjs --from-transcript <file.jsonl>
//
// Without --all the specs are those of the catalogue; with --all every TS that
// 3GPP lists in Rel-15 to Rel-19 (see specs3gpp.mjs). ETSI refuses scripted HTTP
// clients, so the folders are read with Claude's WebFetch tool. --from-transcript
// takes the results straight from a Claude Code session transcript: every
// WebFetch of an ETSI spec folder whose answer lists version folders, or that
// failed with 404.

import fs from 'fs';
import path from 'path';
import { loadConfig, projectDir } from './config.mjs';
import { etsiFolder, parseDir, cmpVer } from './etsi.mjs';
import { allTs } from './specs3gpp.mjs';

const { workDir } = loadConfig();
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const FILE = path.join(workDir, 'cache/etsi/listings/versions.json');
const listings = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const catalogue = JSON.parse(fs.readFileSync(path.join(projectDir, 'data/specs.json'), 'utf8')).groups.flatMap((g) => g.specs);
const scope = process.argv.includes('--all') ? [...new Set([...catalogue, ...allTs(workDir)])] : catalogue;

const DIR = /\b\d{2}\.\d{2}\.\d{2}_\d{2}\b/g;
const sortDirs = (dirs) => [...new Set(dirs)].sort((a, b) => cmpVer(parseDir(a), parseDir(b)));

function merge(found) {
  let added = 0, changed = 0;
  for (const [spec, dirs] of found) {
    const before = listings[spec];
    const after = sortDirs([...(before || []), ...dirs]);
    if (!before) added++;
    else if (after.length !== before.length) changed++;
    listings[spec] = after;
  }
  const sorted = Object.fromEntries(Object.keys(listings).sort().map((k) => [k, listings[k]]));
  fs.writeFileSync(FILE, JSON.stringify(sorted, null, 1));
  console.log(`Listings: ${added} added, ${changed} extended, ${Object.keys(listings).length} in all`);
}

if (arg('--add')) {
  const found = [];
  for (const line of fs.readFileSync(arg('--add'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(\d{2}\.\d{3}(?:-\d+)?)\s*\|(.*)$/);
    if (m) found.push([m[1], m[2].match(DIR) || []]);
  }
  merge(found);
} else if (arg('--from-transcript')) {
  // The folder number names the spec; map it back over every TS in scope.
  const byFolder = new Map(scope.map((s) => [etsiFolder(s), s]));
  const urls = new Map(); // tool_use id -> folder URL
  const found = [];
  for (const line of fs.readFileSync(arg('--from-transcript'), 'utf8').split('\n')) {
    if (!line.includes('etsi.org/deliver/') && !line.includes('tool_result')) continue;
    let rec;
    try { rec = JSON.parse(line); } catch { continue; }
    for (const c of rec.message?.content || []) {
      if (c.type === 'tool_use' && c.name === 'WebFetch' && byFolder.has(c.input?.url)) urls.set(c.id, c.input.url);
      if (c.type === 'tool_result' && urls.has(c.tool_use_id)) {
        const text = typeof c.content === 'string' ? c.content : (c.content || []).map((x) => x.text || '').join(' ');
        const spec = byFolder.get(urls.get(c.tool_use_id));
        const dirs = text.match(DIR) || [];
        if (dirs.length) found.push([spec, dirs]);
        else if (c.is_error && /\b404\b/.test(text)) found.push([spec, []]);
      }
    }
  }
  merge(found);
} else {
  const missing = scope.filter((s) => !listings[s]);
  if (process.argv.includes('--urls')) {
    const n = Number(arg('--limit')) || missing.length;
    console.log(missing.slice(0, n).map(etsiFolder).join('\n'));
  } else {
    const none = scope.filter((s) => listings[s] && !listings[s].length);
    console.log(`Specs: ${scope.length}, without a listing: ${missing.length}, not on ETSI: ${none.length}${none.length ? ` (${none.join(', ')})` : ''}`);
  }
}
