// ETSI numbering, folder URLs and per-release version selection, shared by
// the build and the fetch list.

export const RELEASES = [15, 16, 17, 18, 19];

// "23.501" -> 123501. A multi-part spec adds its part as two digits: "38.101-1" -> 13810101.
export function etsiNumber(spec) {
  const [num, part] = spec.split('-');
  return '1' + num.replace('.', '') + (part ? part.padStart(2, '0') : '');
}
export const etsiKind = (spec) => (Number(spec.split('.')[1][0]) >= 8 ? 'tr' : 'ts');
// "ETSI TS 123 501", "ETSI TS 138 101-1"
export function etsiLabel(spec) {
  const [num, part] = spec.split('-');
  const n = '1' + num.replace('.', '');
  return `ETSI ${etsiKind(spec).toUpperCase()} ${n.slice(0, 3)} ${n.slice(3)}${part ? '-' + part : ''}`;
}
export function etsiFolder(spec) {
  const lo = Math.floor(Number(etsiNumber(spec).slice(0, 6)) / 100) * 100;
  return `https://www.etsi.org/deliver/etsi_${etsiKind(spec)}/${lo}_${lo + 99}/${etsiNumber(spec)}/`;
}
export const parseDir = (d) => d.replace(/_\d+$/, '').split('.').map(Number);
export const cmpVer = (a, b) => { for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
export const verText = (v) => v.join('.');

// For each release, the latest version ETSI lists for the spec.
export function releaseVersions(listings, spec) {
  const dirs = (listings[spec] || []).slice().sort((a, b) => cmpVer(parseDir(a), parseDir(b)));
  const out = {};
  for (const r of RELEASES) {
    const mine = dirs.filter((d) => parseDir(d)[0] === r);
    if (!mine.length) continue;
    const dir = mine[mine.length - 1];
    const v = parseDir(dir);
    const file = `${etsiKind(spec)}_${etsiNumber(spec)}v${v.map((x) => String(x).padStart(2, '0')).join('')}p.pdf`;
    out[r] = { dir, v: verText(v), url: etsiFolder(spec) + dir + '/' + file, all: mine.map((d) => verText(parseDir(d))) };
  }
  return out;
}
