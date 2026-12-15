// The specs 3GPP lists for each release, read from the "latest" folders
// (https://www.3gpp.org/ftp/Specs/latest/Rel-NN/<series>_series/) and saved in
// <workDir>/cache/3gpp/latest/Rel-NN.txt. Each file holds spec numbers as
// 3GPP writes them ("38101-1"); the Rel-19 file has one spec per line with its
// zip size in KB.

import fs from 'fs';
import path from 'path';
import { RELEASES } from './etsi.mjs';

// "38101-1" -> "38.101-1"
export const idOf = (name) => name.slice(0, 2) + '.' + name.slice(2);

// ts, tr9 (a TR that ETSI publishes) or internal (a TR numbered 7xx or 8xx,
// which ETSI does not publish; 28.7xx are TS).
export function kindOf(id) {
  const series = id.slice(0, 2), d = id[3];
  if (d === '9') return 'tr9';
  if (d === '8') return 'internal';
  if (d === '7' && series !== '28') return 'internal';
  return 'ts';
}

// Numeric order: series, number, part.
export const bySpec = (a, b) => {
  const k = (s) => s.split(/[.-]/).map(Number);
  const x = k(a), y = k(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

// release -> Map(id -> zip KB, or null where the list has no sizes)
export function releaseLists(workDir) {
  const out = {};
  for (const r of RELEASES) {
    const m = new Map();
    for (const line of fs.readFileSync(path.join(workDir, `cache/3gpp/latest/Rel-${r}.txt`), 'utf8').split(/\r?\n/)) {
      if (!line.trim() || line.startsWith('#')) continue;
      const t = line.trim().split(/\s+/);
      if (r === 19) m.set(idOf(t[0]), Number(t[1]));
      else for (const x of t) m.set(idOf(x), null);
    }
    out[r] = m;
  }
  return out;
}

// Titles of specs that no extract names (their PDF is over the fetch limit),
// from <workDir>/cache/3gpp/titles.tsv: spec -> title.
export function extraTitles(workDir) {
  const f = path.join(workDir, 'cache/3gpp/titles.tsv');
  if (!fs.existsSync(f)) return new Map();
  return new Map(fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => /^\d/.test(l)).map((l) => l.split('\t')));
}

// Every TS of the 21 to 38 series that 3GPP lists in any release, in numeric order.
export function allTs(workDir) {
  const lists = releaseLists(workDir);
  const ids = new Set();
  for (const r of RELEASES) for (const id of lists[r].keys()) if (kindOf(id) === 'ts') ids.add(id);
  return [...ids].sort(bySpec);
}
