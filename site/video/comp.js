// The product film as a function of time: renderAt(t) draws the frame at t
// seconds. The same t always gives the same frame, so frames can be rendered in
// any order and in parallel. EVENTS lists the clicks, keystrokes and cuts that
// the soundtrack (score.mjs) follows. The footage comes from capture.mjs; its
// element boxes (META) are fractions of the 1600 × 900 page, and a camera box
// [x, y, w] says which part of the page fills the frame (its height is w too,
// since page and frame are both 16:9).
(() => {
  'use strict';
  const W = 1920, H = 1080, DUR = 120;
  const M = window.META;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------- maths

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const lerp = (a, b, k) => a + (b - a) * k;
  const E = {
    lin: (k) => k,
    inOut: (k) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2),
    out: (k) => 1 - (1 - k) ** 3,
    outExpo: (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k)),
    outBack: (k) => 1 + 2.6 * (k - 1) ** 3 + 1.6 * (k - 1) ** 2,
    in: (k) => k * k * k,
  };
  // Shown from a to b, fading in over fi seconds and out over fo.
  const win = (t, a, b, fi = 0.35, fo = 0.35) => Math.max(0, Math.min(seg(t, a, a + fi), 1 - seg(t, b - fo, b)));
  const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const fmtN = (n) => Math.round(n).toLocaleString('en-US');

  // Interpolates numeric fields (and arrays of numbers) between keyframes.
  function keyed(keys, t) {
    if (t <= keys[0].t) return keys[0];
    for (let i = 1; i < keys.length; i++) {
      if (t >= keys[i].t) continue;
      const a = keys[i - 1], b = keys[i];
      const k = (b.ease || E.inOut)((t - a.t) / (b.t - a.t));
      const o = {};
      for (const f in b) if (f !== 't' && f !== 'ease') o[f] = Array.isArray(b[f]) ? b[f].map((v, j) => lerp(a[f][j], v, k)) : lerp(a[f], b[f], k);
      return o;
    }
    return keys[keys.length - 1];
  }
  // The camera zooms on a log scale and pans on the centre, which reads as one smooth move.
  function camAt(t) {
    if (t <= CAM[0].t) return CAM[0].cam;
    for (let i = 1; i < CAM.length; i++) {
      if (t >= CAM[i].t) continue;
      const a = CAM[i - 1], b = CAM[i];
      const k = (b.ease || E.inOut)((t - a.t) / (b.t - a.t));
      const w = Math.exp(lerp(Math.log(a.cam[2]), Math.log(b.cam[2]), k));
      const cx = lerp(a.cam[0] + a.cam[2] / 2, b.cam[0] + b.cam[2] / 2, k), cy = lerp(a.cam[1] + a.cam[2] / 2, b.cam[1] + b.cam[2] / 2, k);
      return [cx - w / 2, cy - w / 2, w];
    }
    return CAM[CAM.length - 1].cam;
  }

  // ---------------------------------------------------------------- footage geometry

  const box = (img, key) => M[img].boxes[key];
  const mid = (b) => [b[0] + b[2] / 2, b[1] + b[3] / 2];
  const at = (img, key) => mid(box(img, key));
  // The camera box that frames b with a margin.
  function fit(b, pad = 0.08, min = 0.2) {
    const w = clamp(Math.max(b[2], b[3]) * (1 + pad), min, 1);
    const [cx, cy] = mid(b);
    return [clamp(cx - w / 2, 0, 1 - w), clamp(cy - w / 2, 0, 1 - w), w];
  }
  // A page point to frame pixels, through the camera and the card's scale and lift.
  function toFrame(p, cam, card) {
    const x = ((p[0] - cam[0]) / cam[2]) * W, y = ((p[1] - cam[1]) / cam[2]) * H;
    return [W / 2 + (x - W / 2) * card.s, H / 2 + (y - H / 2) * card.s + card.y];
  }
  function rectToFrame(b, cam, card) {
    const a = toFrame([b[0], b[1]], cam, card), c = toFrame([b[0] + b[2], b[1] + b[3]], cam, card);
    return [a[0], a[1], c[0] - a[0], c[1] - a[1]];
  }

  const FULL = [0, 0, 1];
  const MAP = fit(box('arch_home', 'map'), 0.04);
  const AMFCAM = [0.2, 0.1, 0.54];
  const RELP = fit(box('arch_home', 'graph'), 0.05);
  const N4MAP = [0.25, 0.17, 0.42];
  // The N4 title and its "Defined in" row, which lands in the middle of the frame, above the caption.
  const INSP = [0.455, 0.075, 0.545];
  const PGZOOM = (() => { const [x, y] = at('src_n4', 'definedPg'); return [x - 0.03, y - 0.03, 0.06]; })();
  const RELS = [0.17, 0, 0.83];
  const CHG = [0.17, 0.06, 0.58];
  const CHG2 = [0.18, 0.24, 0.56];
  const MX = fit(box('mx_amf', 'alt'), 0.03);
  const CELL = [box('mx_n11', 'smfCol')[0] + box('mx_n11', 'smfCol')[2] / 2, box('mx_n11', 'amfRow')[1] + box('mx_n11', 'amfRow')[3] / 2];
  const MXCELL = [CELL[0] - 0.19, CELL[1] - 0.16, 0.34];
  const EVO = fit(box('evo_s5c', 'alt'), 0.02);
  const EVOROW = [0.17, 0.15, 0.58];
  const SRCH = [0.12, 0, 0.76];
  const PAL = [0.24, 0.06, 0.52];
  const CL = [0.47, 0.25, 0.53];
  const XG = fit(box('xref_23501', 'graph'), 0.05);
  // The stage chain sits in the right half of the frame, clear of the caption.
  const XC = [0.5, 0.48, 0.5];
  // src_home is the same view as arch_home, which has the SMF and UPF boxes.
  const N4LINK = (() => { const s = at('arch_home', 'smf'), u = at('arch_home', 'upf'); return [s[0], (s[1] + u[1]) / 2]; })();

  // ---------------------------------------------------------------- timeline

  // The footage card: scale, tilt (deg), lift (px), opacity, corner radius.
  const CARD = [
    { t: 0, s: 0.56, rx: 24, y: 470, o: 0, r: 30 },
    { t: 17.3, s: 0.56, rx: 24, y: 470, o: 0, r: 30 },
    { t: 18.9, s: 0.84, rx: 5, y: 26, o: 1, r: 24, ease: E.outExpo },
    { t: 20.5, s: 0.86, rx: 0, y: 0, o: 1, r: 22 },
    { t: 21.3, s: 1, rx: 0, y: 0, o: 1, r: 0 },
    { t: 45.0, s: 1, rx: 0, y: 0, o: 1, r: 0 },
    { t: 45.4, s: 1, rx: 0, y: 0, o: 0, r: 0 },
    { t: 55.0, s: 0.94, rx: 0, y: 0, o: 0, r: 0 },
    { t: 55.9, s: 1, rx: 0, y: 0, o: 1, r: 0, ease: E.out },
    { t: 111.3, s: 1, rx: 0, y: 0, o: 1, r: 0 },
    { t: 112.6, s: 0.8, rx: 10, y: -14, o: 0, r: 24 },
  ];
  const CAM = [
    { t: 0, cam: FULL }, { t: 20.6, cam: FULL }, { t: 21.6, cam: MAP }, { t: 25.2, cam: MAP }, { t: 27.0, cam: AMFCAM },
    { t: 32.8, cam: AMFCAM }, { t: 34.2, cam: RELP }, { t: 37.0, cam: RELP }, { t: 37.85, cam: FULL, ease: E.in },
    { t: 38.0, cam: FULL }, { t: 38.9, cam: N4MAP }, { t: 39.9, cam: N4MAP }, { t: 41.0, cam: INSP }, { t: 44.5, cam: INSP }, { t: 45.3, cam: PGZOOM, ease: E.in },
    { t: 54.9, cam: RELS }, { t: 63.9, cam: RELS }, { t: 64.24, cam: RELS }, { t: 64.26, cam: CHG, ease: E.lin }, { t: 67.6, cam: CHG }, { t: 68.5, cam: CHG2 },
    { t: 72.24, cam: CHG2 }, { t: 72.26, cam: MX, ease: E.lin }, { t: 75.2, cam: MX }, { t: 76.4, cam: MXCELL },
    { t: 79.24, cam: MXCELL }, { t: 79.26, cam: EVO, ease: E.lin }, { t: 80.0, cam: EVO }, { t: 81.0, cam: EVOROW },
    { t: 86.24, cam: EVOROW }, { t: 86.26, cam: SRCH, ease: E.lin }, { t: 87.0, cam: SRCH }, { t: 88.0, cam: PAL }, { t: 93.25, cam: PAL }, { t: 94.4, cam: CL },
    { t: 97.24, cam: CL }, { t: 97.26, cam: PAL, ease: E.lin }, { t: 104.24, cam: PAL }, { t: 104.26, cam: XG, ease: E.lin },
    { t: 107.6, cam: XG }, { t: 108.8, cam: XC }, { t: 111.0, cam: XC }, { t: 112.4, cam: FULL },
  ];
  // Which still is on screen, and how fast it fades in over the one before.
  const IMGS = [
    { t: 0, img: 'arch_home', fade: 0 },
    { t: 21.85, img: 'arch_map_ran', fade: 0.14 }, { t: 22.45, img: 'arch_map_n3gpp', fade: 0.14 }, { t: 23.05, img: 'arch_map_eps', fade: 0.14 },
    { t: 23.65, img: 'arch_map_ims', fade: 0.14 }, { t: 24.25, img: 'arch_map_cs', fade: 0.14 }, { t: 24.95, img: 'arch_home', fade: 0.14 },
    { t: 26.15, img: 'arch_amf', fade: 0.22 }, { t: 31.05, img: 'arch_amf_rp', fade: 0.2 },
    { t: 38.0, img: 'src_home', fade: 0 }, { t: 39.65, img: 'src_n4', fade: 0.22 },
    { t: 54.9, img: 'rel_19', fade: 0 }, { t: 57.65, img: 'rel_15', fade: 0.18 }, { t: 58.85, img: 'rel_16', fade: 0.18 }, { t: 60.05, img: 'rel_17', fade: 0.18 },
    { t: 61.25, img: 'rel_18', fade: 0.18 }, { t: 62.45, img: 'rel_19', fade: 0.18 },
    { t: 64.25, img: 'chg_19', fade: 0.05 }, { t: 67.75, img: 'chg_23501', fade: 0.3 },
    { t: 72.25, img: 'mx_amf', fade: 0.05 }, { t: 75.25, img: 'mx_n11', fade: 0.18 }, { t: 79.25, img: 'evo_s5c', fade: 0.05 },
    { t: 86.25, img: 'search_home', fade: 0.05 }, { t: 87.05, img: 'search_q0', fade: 0.18 },
    { t: 88.2, img: 'search_q1', fade: 0.05 }, { t: 88.45, img: 'search_q2', fade: 0.05 }, { t: 88.7, img: 'search_q3', fade: 0.05 },
    { t: 88.95, img: 'search_q4', fade: 0.05 }, { t: 89.2, img: 'search_q5', fade: 0.05 }, { t: 93.25, img: 'search_open', fade: 0.22 },
    { t: 97.25, img: 'search_nsac', fade: 0.05 }, { t: 104.25, img: 'xref_23501', fade: 0.05 },
  ];
  const SPOTS = [
    { t0: 33.5, t1: 37.3, b: box('arch_home', 'graph'), pad: 0.004 },
    { t0: 40.9, t1: 43.9, b: box('src_n4', 'defined'), pad: 0.006 },
    { t0: 64.7, t1: 67.4, b: box('chg_19', 'strip'), pad: 0.006 },
    { t0: 68.5, t1: 71.6, b: [0.206, 0.339, 0.512, 0.3], pad: 0.004 },
    { t0: 79.9, t1: 85.6, b: box('evo_s5c', 'row'), pad: 0.004 },
    { t0: 89.7, t1: 93.0, b: box('search_q5', 'hit'), pad: 0.004 },
    { t0: 94.5, t1: 96.9, b: box('search_open', 'focus'), pad: 0.004 },
    { t0: 97.8, t1: 103.2, b: [0.263, 0.152, 0.474, 0.24], pad: 0.002 },
    { t0: 104.7, t1: 107.6, b: box('xref_23501', 'graph'), pad: 0.004 },
    { t0: 109.0, t1: 111.2, b: box('xref_23501', 'chain'), pad: 0.006 },
  ];
  const mxAlt = box('mx_amf', 'alt'), mxRow = box('mx_amf', 'amfRow'), mxCol = box('mx_amf', 'smfCol');
  const BANDS = [{ t0: 72.9, t1: 78.8, rects: [[mxAlt[0], mxRow[1], mxAlt[2], mxRow[3]], [mxCol[0], mxAlt[1], mxCol[2], mxAlt[3]]] }];
  const TAGS = [
    { t0: 26.7, t1: 29.9, p: at('arch_amf', 'amf'), text: 'AMF', sub: '23 reference points', dx: 150, dy: -120 },
    { t0: 60.25, t1: 61.95, p: at('rel_17', 'nsacf'), text: 'NSACF', sub: 'Rel-17', dx: 120, dy: 110 },
    { t0: 62.65, t1: 63.95, p: at('rel_19', 'aiotf'), text: 'AIOTF', sub: 'Rel-19', dx: -330, dy: 110 },
    { t0: 75.5, t1: 78.8, p: CELL, text: 'N11', sub: 'AMF × SMF', dx: 120, dy: -130 },
  ];
  const CURSOR = {
    shows: [[20.9, 37.3], [38.3, 44.9], [56.3, 63.9], [72.5, 78.9], [86.3, 93.6]],
    keys: [
      { t: 21.0, p: [0.55, 0.45] }, { t: 21.75, p: at('arch_home', 'view_ran'), move: 0.55 }, { t: 22.35, p: at('arch_home', 'view_n3gpp'), move: 0.45 },
      { t: 22.95, p: at('arch_home', 'view_eps'), move: 0.45 }, { t: 23.55, p: at('arch_home', 'view_ims'), move: 0.45 }, { t: 24.15, p: at('arch_home', 'view_cs'), move: 0.45 },
      { t: 24.85, p: at('arch_home', 'view_5gc'), move: 0.5 }, { t: 26.0, p: at('arch_home', 'amf'), move: 0.9 }, { t: 27.2, p: at('arch_amf', 'amf'), move: 1.0 },
      { t: 30.9, p: at('arch_amf', 'modeRp'), move: 0.8 }, { t: 32.6, p: [0.52, 0.46], move: 1.0 },
      { t: 38.3, p: [0.55, 0.3] }, { t: 39.45, p: N4LINK, move: 0.9 }, { t: 40.7, p: [0.7, 0.3], move: 0.9 }, { t: 44.35, p: at('src_n4', 'definedPg'), move: 1.0 },
      { t: 56.3, p: [0.6, 0.5] }, { t: 57.45, p: at('rel_19', 'r15'), move: 0.9 }, { t: 58.65, p: at('rel_19', 'r16'), move: 0.35 }, { t: 59.85, p: at('rel_19', 'r17'), move: 0.35 },
      { t: 61.05, p: at('rel_19', 'r18'), move: 0.35 }, { t: 62.25, p: at('rel_19', 'r19'), move: 0.35 }, { t: 63.3, p: [0.75, 0.3], move: 0.8 },
      { t: 72.5, p: [0.5, 0.7] }, { t: 75.0, p: CELL, move: 1.4 }, { t: 76.5, p: [CELL[0] + 0.05, CELL[1] + 0.07], move: 0.8 },
      { t: 86.3, p: [0.5, 0.6] }, { t: 86.85, p: at('search_home', 'search'), move: 0.5 }, { t: 92.9, p: at('search_q5', 'hit'), move: 1.0 },
    ],
    clicks: [21.8, 22.4, 23.0, 23.6, 24.2, 24.9, 26.1, 31.0, 39.6, 44.55, 57.6, 58.8, 60.0, 61.2, 62.4, 75.2, 87.0, 93.15],
  };
  const KEYS = [88.15, 88.4, 88.65, 88.9, 89.15];
  const WIPES = [64.0, 72.0, 79.0, 86.0, 97.0, 104.0];
  const FLASHES = [{ t: 9.75, k: 1 }, { t: 37.9, k: 0.55 }, { t: 116.0, k: 0.7 }];
  const CAPS = [
    { t0: 18.7, t1: 24.9, kicker: 'Architecture', head: 'Six linked maps of the 3GPP system', maps: true },
    { t0: 25.3, t1: 30.2, kicker: 'Architecture', head: 'Pick a function. Every reference point lights up.', detail: 'AMF · 23 reference points on the 5G Core map' },
    { t0: 30.6, t1: 33.2, kicker: 'Architecture', head: 'Service-based or reference-point view', detail: 'Both 3GPP representations of the same network' },
    { t0: 33.6, t1: 37.5, kicker: 'Architecture', head: 'Every relation, one click away', detail: 'Specifications · reference points · peer functions', top: true },
    { t0: 38.5, t1: 44.6, kicker: 'Exact source', head: 'From a reference point to the clause that defines it', chips: ['N4', 'TS 23.501', '§4.2.7 Reference points', 'p.59'], chipT: 41.0 },
    { t0: 45.9, t1: 52.3, kicker: 'Exact source', head: 'Opens the ETSI PDF of your release, at the exact page', detail: 'ETSI TS 123 501 V19.9.0  ·  #page=59' },
    { t0: 53.0, t1: 55.4, kicker: 'Exact source', head: '111 functions. 240 reference points.', detail: 'Each one anchored to its defining clause, in every release' },
    { t0: 56.4, t1: 63.9, kicker: 'Evolution', head: 'Switch release. The network changes with it.', detail: 'Functions appear in the release that introduced them' },
    { t0: 64.6, t1: 67.65, kicker: 'Evolution', head: 'See what each release added, down to the clause', detail: 'Rel-18 → Rel-19  ·  145 specs changed  ·  +4,380 clauses' },
    { t0: 67.65, t1: 71.7, kicker: 'Evolution', head: 'See what each release added, down to the clause', detail: 'TS 23.501  ·  +109 clauses  ·  2 moved  ·  3 retitled', cont: true },
    { t0: 72.6, t1: 78.9, kicker: 'Interfaces', head: 'Which reference point joins any two functions', detail: 'AMF × SMF  →  N11' },
    { t0: 79.6, t1: 85.7, kicker: 'Interfaces', head: 'Trace every interface across generations', chips: ['Gn', 'S5-C', 'N16'], chipT: 80.6, tail: '2G/3G → 4G → 5G' },
    { t0: 87.6, t1: 93.0, kicker: 'Search', head: 'Search clause titles and the full text', detail: 'T3512  →  TS 24.501 §10.2 Timers of 5GS mobility management' },
    { t0: 93.6, t1: 96.9, kicker: 'Search', head: 'A timer, a parameter, an ASN.1 field', detail: 'Straight to the clause, and to its page in the PDF' },
    { t0: 97.6, t1: 103.5, kicker: 'Search', head: 'Abbreviations expand automatically', detail: 'NSAC  →  network slice admission control' },
    { t0: 104.5, t1: 107.9, kicker: 'Cross-references', head: 'Follow references both ways', detail: 'TS 23.501  ·  126 references  ·  referenced by 246', top: true },
    { t0: 108.3, t1: 111.4, kicker: 'Cross-references', head: 'Stage 1 → Stage 2 → Stage 3', detail: 'Requirements, architecture and protocols, linked' },
  ];
  const RELBADGE = { t0: 56.8, t1: 63.9, steps: [[0, 'Rel-19'], [57.65, 'Rel-15'], [58.85, 'Rel-16'], [60.05, 'Rel-17'], [61.25, 'Rel-18'], [62.45, 'Rel-19']] };
  const ROWS = [
    ['AMF', 'TS 23.501', '§6.2.1', 'p.573'], ['N4', 'TS 23.501', '§4.2.7', 'p.59'], ['Cx', 'TS 23.002', '§6a.7.1', 'p.95'],
    ['F1-C', 'TS 38.401', '§10.3', 'p.174'], ['S1-MME', 'TS 23.401', '§4.2.3', 'p.26'], ['NSACF', 'TS 23.501', '§6.2.28', 'p.593'],
  ];
  const c = M.data.counts;
  const STATS = [
    [c.specs, '', 'Technical specifications'], [c.clauses, '', 'Clauses with page links'], [c.pdfs, '', 'ETSI PDFs indexed'],
    [null, `${c.nfs} · ${c.ifs}`, 'Functions · reference points'], [null, 'Rel-15 → 19', 'Five releases'], [null, '1 file', 'Offline HTML · 9 MB'],
  ];

  window.EVENTS = {
    clicks: CURSOR.clicks, keys: KEYS, wipes: WIPES, flashes: FLASHES.map((f) => f.t), impacts: [10.0, 116.0], glitch: [8.95], counters: [3.1, 3.4, 3.7],
    chips: [41.0, 41.45, 41.9, 42.35, 80.6, 81.05, 81.5], releases: RELBADGE.steps.slice(1).map((s) => s[0]), pdfOpen: [45.15], rows: ROWS.map((_, i) => 52.85 + i * 0.16),
    stats: STATS.map((_, i) => 112.7 + i * 0.12), whooshes: [17.3, 37.6, 44.9, 52.4, 55.0, 111.4], typing: [[6.9, 8.3]],
  };

  // ---------------------------------------------------------------- background

  const bg = $('bg').getContext('2d');
  const dotTile = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 36;
    const g = cv.getContext('2d');
    g.fillStyle = 'rgba(148, 170, 220, .085)';
    g.beginPath(); g.arc(18, 18, 1.3, 0, Math.PI * 2); g.fill();
    return bg.createPattern(cv, 'repeat');
  })();
  // Orthogonal "reference point" lines with signal pulses running along them.
  const NET = (() => {
    const r = rng(11), lines = [];
    for (let i = 0; i < 18; i++) {
      let x = r() * W, y = r() * H, horiz = r() < 0.5;
      const pts = [[x, y]];
      for (let k = 0; k < 5; k++, horiz = !horiz) {
        if (horiz) x = clamp(x + (r() < 0.5 ? -1 : 1) * (200 + r() * 700), -120, W + 120);
        else y = clamp(y + (r() < 0.5 ? -1 : 1) * (120 + r() * 420), -120, H + 120);
        pts.push([x, y]);
      }
      const lens = pts.slice(1).map((p, k) => Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]));
      lines.push({ pts, lens, len: lens.reduce((a, b) => a + b, 0), speed: 160 + r() * 260, off: r() * 4000, col: r() < 0.7 ? '110,168,254' : r() < 0.5 ? '45,212,191' : '167,139,250' });
    }
    return lines;
  })();
  const pointOn = (l, d) => {
    for (let k = 0; k < l.lens.length; k++) {
      if (d <= l.lens[k]) { const a = l.pts[k], b = l.pts[k + 1], q = d / l.lens[k]; return [lerp(a[0], b[0], q), lerp(a[1], b[1], q)]; }
      d -= l.lens[k];
    }
    return l.pts[l.pts.length - 1];
  };
  function drawBackground(t, k) {
    const g = bg.createRadialGradient(W * 0.5, H * 0.42, 60, W * 0.5, H * 0.5, W * 0.75);
    g.addColorStop(0, '#0d1830');
    g.addColorStop(0.55, '#070c18');
    g.addColorStop(1, '#03050b');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
    bg.save();
    bg.translate(-((t * 9) % 36), -((t * 5) % 36));
    bg.fillStyle = dotTile;
    bg.fillRect(0, 0, W + 72, H + 72);
    bg.restore();
    bg.lineCap = 'round';
    for (const l of NET) {
      bg.strokeStyle = `rgba(${l.col}, ${0.07 * k})`;
      bg.lineWidth = 1.2;
      bg.beginPath();
      l.pts.forEach((p, i) => (i ? bg.lineTo(p[0], p[1]) : bg.moveTo(p[0], p[1])));
      bg.stroke();
      const d = ((l.off + t * l.speed) % (l.len + 600)) - 300;
      for (let s = 0; s < 14; s++) {
        const dd = d - s * 11;
        if (dd < 0 || dd > l.len) continue;
        const [x, y] = pointOn(l, dd);
        bg.fillStyle = `rgba(${l.col}, ${(1 - s / 14) * 0.75 * k})`;
        bg.beginPath(); bg.arc(x, y, s ? 2.2 : 3.4, 0, Math.PI * 2); bg.fill();
      }
    }
  }

  // The opening: spec, clause and page numbers rushing past.
  const CLOUD = (() => {
    const r = rng(5), specs = M.data.specs, cl = M.data.clauses, items = [];
    for (let i = 0; i < 220; i++) {
      const kind = r();
      const text = kind < 0.6 ? `TS ${specs[Math.floor(r() * specs.length)][0]}` : kind < 0.85 ? `§${cl[Math.floor(r() * cl.length)][0]}` : `p.${1 + Math.floor(r() * 790)}`;
      const hue = r();
      items.push({ text, x: (r() * 2 - 1) * 1.7, y: (r() * 2 - 1) * 0.95, z0: r() * 1.3, col: hue < 0.72 ? '150,175,220' : hue < 0.9 ? '110,168,254' : hue < 0.96 ? '45,212,191' : '251,191,36' });
    }
    return items;
  })();
  // Distance travelled into the cloud: slow, then a warp towards the question.
  const travel = (t) => 0.07 * t + 0.9 * E.in(seg(t, 6.0, 9.7)) * 2.4;
  // `clear` keeps the band behind the centred line readable.
  function drawCloud(t, k, clear) {
    if (k <= 0) return;
    const d = travel(t), dPrev = travel(t - 1 / 60), warp = seg(t, 6.6, 9.7);
    bg.textAlign = 'center';
    bg.textBaseline = 'middle';
    for (const it of CLOUD) {
      const z = 0.12 + ((((it.z0 - d) % 1.3) + 1.3) % 1.3);
      const zp = 0.12 + ((((it.z0 - dPrev) % 1.3) + 1.3) % 1.3);
      const sx = W / 2 + (it.x / z) * 560, sy = H / 2 + (it.y / z) * 560;
      const inBand = clamp(1 - ((sx - W / 2) / 900) ** 2 - ((sy - H / 2) / 230) ** 2);
      const a = clamp((1.42 - z) / 0.35) * clamp((z - 0.12) / 0.12) * k * 0.72 * (1 - 0.88 * clear * Math.sqrt(inBand));
      if (a <= 0.01 || sx < -300 || sx > W + 300 || sy < -200 || sy > H + 200) continue;
      const size = Math.min(78, 14 / z);
      if (warp > 0.05 && zp > z) {
        const px = W / 2 + (it.x / zp) * 560, py = H / 2 + (it.y / zp) * 560;
        bg.strokeStyle = `rgba(${it.col}, ${a * 0.5 * warp})`;
        bg.lineWidth = Math.max(1, size / 14);
        bg.beginPath(); bg.moveTo(px, py); bg.lineTo(sx, sy); bg.stroke();
      }
      bg.fillStyle = `rgba(${it.col}, ${a * 0.85})`;
      bg.font = `500 ${size.toFixed(1)}px "Cascadia Mono", Consolas, monospace`;
      bg.fillText(it.text, sx, sy);
    }
    // A dark band behind the centred line.
    if (clear > 0) {
      const g = bg.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, 760);
      g.addColorStop(0, `rgba(3, 6, 12, ${0.82 * clear})`);
      g.addColorStop(0.55, `rgba(3, 6, 12, ${0.45 * clear})`);
      g.addColorStop(1, 'rgba(3, 6, 12, 0)');
      bg.save();
      bg.setTransform(1, 0, 0, 0.42, 0, H / 2 * 0.58);
      bg.fillStyle = g;
      bg.fillRect(0, 0, W, H / 0.42);
      bg.restore();
    }
  }
  // A soft accent glow behind the logo and wordmark.
  function drawGlow(k) {
    if (k <= 0) return;
    const g = bg.createRadialGradient(W / 2, 430, 0, W / 2, 430, 820);
    g.addColorStop(0, `rgba(80, 140, 255, ${0.22 * k})`);
    g.addColorStop(0.45, `rgba(60, 110, 230, ${0.08 * k})`);
    g.addColorStop(1, 'rgba(40, 80, 200, 0)');
    bg.fillStyle = g;
    bg.fillRect(0, 0, W, H);
  }

  // ---------------------------------------------------------------- elements

  const card = $('card'), screen = $('screen'), imgA = $('imgA'), imgB = $('imgB');
  const spotMask = $('spotMask'), spotRing = $('spotRing'), spotGlow = $('spotGlow'), bands = $('bands');
  const fx = $('fx'), cap = $('caption'), scrim = $('scrim');
  const capK = cap.querySelector('.kicker'), capH = cap.querySelector('.head'), capD = cap.querySelector('.detail');
  const cursor = $('arrow'), ripple = document.querySelector('#cursor .ripple');
  const grain = $('grain').getContext('2d');

  const noise = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g = cv.getContext('2d'), d = g.createImageData(256, 256), r = rng(3);
    for (let i = 0; i < d.data.length; i += 4) { const v = 110 + r() * 145; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0);
    return grain.createPattern(cv, 'repeat');
  })();

  $('counters').innerHTML = [[c.specs, 'Specifications'], [5, 'Releases · Rel-15 → 19'], [c.clauses, 'Clauses']]
    .map(([n, l]) => `<div class="counter" data-n="${n}"><i></i><b>0</b><span>${l}</span></div>`).join('');
  const counters = [...document.querySelectorAll('.counter')];
  const wordmark = $('wordmark');
  wordmark.innerHTML = [...'3GPP Spec Atlas'].map((ch) => `<span>${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
  const wmChars = [...wordmark.children];
  $('rows').innerHTML = ROWS.map(([id, s, n, p], i) => `<div class="row" style="top:${i * 92}px"><span class="id">${id}</span><span class="ar">→</span><span class="cl"><b>${s}</b> ${n}</span><span class="ar">→</span><span class="pg">${p}</span></div>`).join('');
  const rows = [...document.querySelectorAll('.row')];
  $('stats').innerHTML = STATS.map(([n, txt, l]) => `<div class="stat"><i></i><b>${txt || '0'}</b><span>${l}</span></div>`).join('');
  const stats = [...document.querySelectorAll('.stat')];
  const pdf = $('pdf'), pdfPage = pdf.querySelector('.page'), pdfMark = $('pdfMark');
  const ask2 = $('ask2').querySelector('.txt'), caret = $('ask2').querySelector('.caret');
  $('line1').innerHTML = 'Every mobile network runs on <b>3GPP</b>.';

  // ---------------------------------------------------------------- title and logo

  const logo = $('logo'), logoBg = logo.querySelector('.bg'), logoBus = logo.querySelector('.bus');
  const stubs = [...logo.querySelectorAll('.stub')], nodes = [...logo.querySelectorAll('.node')], pulses = [...logo.querySelectorAll('.pulse')];
  let titleLayout = null;
  function layoutTitle() {
    const size = 196, gap = 46, wmW = wordmark.offsetWidth, total = size + gap + wmW, x0 = (W - total) / 2;
    titleLayout = { size, x0, wmX: x0 + size + gap };
    Object.assign(logo.style, { left: `${x0}px`, top: '330px', width: `${size}px`, height: `${size}px` });
    Object.assign(wordmark.style, { left: `${x0 + size + gap}px`, top: '366px' });
  }
  // The logo assembles from T: the square, the bus, the stubs, then the nodes.
  // `pace` below 1 plays it faster (the end card has less time).
  function drawTitle(t, T, meta, pace = 1) {
    const u = (t - T) / pace;
    const sq = E.outBack(seg(u, 0, 0.5));
    logoBg.setAttribute('transform', `translate(16 16) scale(${Math.max(0.001, sq)}) translate(-16 -16)`);
    logoBg.style.opacity = seg(u, 0, 0.15);
    logoBus.style.strokeDasharray = 18;
    logoBus.style.strokeDashoffset = 18 * (1 - E.out(seg(u, 0.35, 0.75)));
    stubs.forEach((s, i) => { s.style.strokeDasharray = 7; s.style.strokeDashoffset = 7 * (1 - E.out(seg(u, 0.6 + i * 0.06, 0.85 + i * 0.06))); });
    nodes.forEach((n, i) => n.setAttribute('r', (2.2 * Math.max(0, E.outBack(seg(u, 0.85 + i * 0.07, 1.15 + i * 0.07)))).toFixed(3)));
    pulses.forEach((p, i) => {
      const q = ((u - 1.4 + i * 0.8) / 1.6) % 1;
      p.setAttribute('cx', (7 + 18 * (q < 0 ? 0 : q)).toFixed(2));
      p.setAttribute('cy', 16);
      p.style.opacity = u > 1.4 ? Math.sin(Math.PI * clamp(q)) : 0;
    });
    wmChars.forEach((s, i) => {
      const k = E.out(seg(u, 1.35 + i * 0.035, 1.75 + i * 0.035));
      s.style.opacity = k;
      s.style.transform = `translateY(${(1 - k) * 46}px)`;
    });
    const tg = $('tagline'), ml = $('metaline');
    const tk = E.out(seg(u, 2.45, 3.1)), mk = E.out(seg(u, 3.15, 3.7));
    tg.style.opacity = tk;
    tg.style.transform = `translateY(${(1 - tk) * 24}px)`;
    ml.textContent = meta;
    ml.style.opacity = mk;
    for (const [e2, top] of [[tg, 590], [ml, 676]]) { e2.style.top = `${top}px`; e2.style.left = `${(W - e2.offsetWidth) / 2}px`; }
  }

  // ---------------------------------------------------------------- frame

  const shown = { a: '', b: '' };
  async function setImg(el, name, slot) {
    if (shown[slot] === name) return;
    shown[slot] = name;
    el.src = `../capture/${name}.png`;
    await el.decode().catch(() => {});
  }
  let capKey = -1;

  window.renderAt = async function renderAt(t) {
    // Footage still(s) for this time.
    let i = 0;
    while (i + 1 < IMGS.length && IMGS[i + 1].t <= t) i++;
    const curI = IMGS[i], prevI = IMGS[i - 1];
    const mixK = prevI && curI.fade > 0 ? seg(t, curI.t, curI.t + curI.fade) : 1;
    await setImg(imgA, mixK < 1 ? prevI.img : curI.img, 'a');
    await setImg(imgB, curI.img, 'b');
    imgB.style.opacity = mixK < 1 ? mixK : 0;

    const cd = keyed(CARD, t), cam = camAt(t);
    const camT = `translate(${(-cam[0] / cam[2]) * W}px, ${(-cam[1] / cam[2]) * H}px) scale(${1 / cam[2]})`;
    imgA.style.transform = imgB.style.transform = camT;
    card.style.opacity = cd.o;
    card.hidden = cd.o <= 0.001;
    card.style.transform = `perspective(2400px) translateY(${cd.y}px) rotateX(${cd.rx}deg) scale(${cd.s})`;
    screen.style.borderRadius = $('cardEdge').style.borderRadius = `${cd.r / cd.s}px`;
    $('cardEdge').style.opacity = clamp((1 - cd.s) * 8);
    card.style.boxShadow = cd.s < 0.999 ? `0 ${60 * (1 - cd.s) + 20}px 140px rgba(0,0,0,.65)` : 'none';
    const full = cd.s > 0.999 && cd.o > 0.999 ? 1 : 0;

    // Background: hidden behind the full-frame footage.
    if (!full) {
      const netK = t < 10 ? 0.6 + 0.4 * seg(t, 0, 3) : 1;
      drawBackground(t, netK);
      const clear = Math.max(win(t, 0.3, 3.0, 0.4, 0.3), win(t, 6.2, 9.8, 0.4, 0.2));
      drawCloud(t, win(t, 0, 10.1, 0.6, 0.5) * (t > 3 && t < 6.4 ? lerp(1, 0.3, win(t, 3, 6.4, 0.4, 0.4)) : 1), clear);
      drawGlow(Math.max(win(t, 10.0, 17.6, 0.6, 0.8), win(t, 115.9, 120, 0.6, 0.6)));
    }

    // Spotlight
    const sp = SPOTS.find((s) => t >= s.t0 && t <= s.t1);
    const spK = sp ? win(t, sp.t0, sp.t1) * full : 0;
    $('spot').style.opacity = 1;
    if (spK > 0) {
      const p = sp.pad;
      const [x, y, w, h] = rectToFrame([sp.b[0] - p, sp.b[1] - p, sp.b[2] + 2 * p, sp.b[3] + 2 * p], cam, cd);
      const r = 14;
      spotMask.setAttribute('d', `M0 0H${W}V${H}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`);
      for (const e2 of [spotRing, spotGlow]) { e2.setAttribute('x', x); e2.setAttribute('y', y); e2.setAttribute('width', Math.max(0, w)); e2.setAttribute('height', Math.max(0, h)); e2.setAttribute('rx', r); }
      spotMask.style.opacity = spK;
      spotRing.style.opacity = spotGlow.style.opacity = spK;
    } else spotMask.style.opacity = spotRing.style.opacity = spotGlow.style.opacity = 0;

    // Matrix row and column bands
    const bd = BANDS.find((b) => t >= b.t0 && t <= b.t1);
    bands.innerHTML = bd && full ? bd.rects.map((b) => { const [x, y, w, h] = rectToFrame(b, cam, cd); return `<rect class="band" x="${x}" y="${y}" width="${w}" height="${h}" rx="6" opacity="${win(t, bd.t0, bd.t1, 0.4, 0.3)}"/>`; }).join('') : '';

    // Callout tags with leader lines
    let html = '';
    for (const g of TAGS) {
      const k = win(t, g.t0, g.t1, 0.3, 0.25) * full;
      if (k <= 0) continue;
      const [px, py] = toFrame(g.p, cam, cd), tx = px + g.dx, ty = py + g.dy;
      const len = Math.hypot(g.dx, g.dy) * E.out(seg(t, g.t0, g.t0 + 0.35)), ang = Math.atan2(g.dy, g.dx);
      html += `<div class="dot" style="left:${px}px;top:${py}px;opacity:${k}"></div><div class="lead" style="left:${px}px;top:${py}px;width:${len}px;transform:rotate(${ang}rad);opacity:${k}"></div>`;
      html += `<div class="tag" style="left:${g.dx > 0 ? tx : tx - 10}px;top:${ty - 26}px;opacity:${k * seg(t, g.t0 + 0.2, g.t0 + 0.45)};transform:translateX(${g.dx > 0 ? 0 : -100}%) scale(${0.9 + 0.1 * E.outBack(seg(t, g.t0 + 0.2, g.t0 + 0.5))})">${g.text}<small>${g.sub}</small></div>`;
    }
    fx.innerHTML = html;

    // Captions
    const ci = CAPS.findIndex((e2) => t >= e2.t0 && t <= e2.t1);
    if (ci !== capKey) {
      capKey = ci;
      const e2 = CAPS[ci];
      if (e2) {
        capK.textContent = e2.kicker;
        capH.innerHTML = e2.head.split(' ').map((w2) => `<span>${w2} </span>`).join('');
        capD.innerHTML = e2.maps ? ['5G Core', 'RAN', 'Non-3GPP', 'EPS', 'IMS', 'CS & GPRS'].map((m) => `<span class="chip">${m}</span>`).join('')
          : e2.chips ? e2.chips.map((ch, j) => `${j ? '<span class="sep">›</span>' : ''}<span class="chip${j === e2.chips.length - 1 ? ' last' : ''}">${ch}</span>`).join('') + (e2.tail ? `<span class="sep">  ${e2.tail}</span>` : '')
            : e2.detail;
      }
    }
    const ce = CAPS[ci];
    if (ce) {
      const out = seg(t, ce.t1 - 0.35, ce.t1);
      const keep = ce.cont ? 1 : 0;
      cap.hidden = false;
      cap.classList.toggle('top', !!ce.top);
      scrim.classList.toggle('top', !!ce.top);
      cap.style.opacity = 1 - out;
      cap.style.transform = `translateY(${out * 12}px)`;
      const kk = keep || E.out(seg(t, ce.t0, ce.t0 + 0.45));
      capK.style.opacity = kk;
      capK.style.transform = `translateX(${(1 - kk) * -24}px)`;
      [...capH.children].forEach((s, j) => {
        const k = keep || E.out(seg(t, ce.t0 + 0.1 + j * 0.055, ce.t0 + 0.55 + j * 0.055));
        s.style.opacity = k;
        s.style.transform = `translateY(${(1 - k) * 34}px)`;
      });
      const dk = E.out(seg(t, ce.t0 + 0.45, ce.t0 + 0.9));
      capD.style.opacity = dk;
      capD.style.transform = `translateY(${(1 - dk) * 14}px)`;
      if (ce.maps) {
        const cur = ['arch_home', 'arch_map_ran', 'arch_map_n3gpp', 'arch_map_eps', 'arch_map_ims', 'arch_map_cs'].indexOf(curI.img);
        [...capD.children].forEach((ch, j) => ch.classList.toggle('last', j === (cur < 0 ? 0 : cur) && t > 21.0));
      }
      if (ce.chips) {
        const parts = [...capD.children];
        let j = 0;
        for (const p of parts) {
          if (p.classList.contains('chip')) {
            const k = E.outBack(seg(t, ce.chipT + j * 0.45, ce.chipT + j * 0.45 + 0.35));
            p.style.opacity = clamp(k);
            p.style.transform = `scale(${0.6 + 0.4 * k})`;
            j++;
          } else p.style.opacity = seg(t, ce.chipT + (j - 0.5) * 0.45, ce.chipT + (j - 0.5) * 0.45 + 0.3) || (p.textContent.includes('→') ? seg(t, ce.chipT + 1.6, ce.chipT + 2.0) : 0);
        }
      }
      scrim.style.opacity = win(t, ce.t0 - 0.2, ce.t1 + 0.1, 0.4, 0.4) * (full ? 1 : 0.85);
    } else {
      cap.hidden = true;
      scrim.style.opacity = 0;
    }

    // Cold open
    const l1 = win(t, 0.45, 2.95, 0.55, 0.4);
    $('line1').style.opacity = l1;
    $('line1').style.letterSpacing = `${lerp(0.06, -0.01, E.out(seg(t, 0.45, 2.6)))}em`;
    $('line1').hidden = l1 <= 0;
    counters.forEach((ce2, j) => {
      const k = win(t, 3.0 + j * 0.3, 6.2, 0.4, 0.35);
      ce2.style.opacity = k;
      ce2.style.transform = `translateY(${(1 - E.out(seg(t, 3.0 + j * 0.3, 3.5 + j * 0.3))) * 40}px)`;
      ce2.querySelector('b').textContent = fmtN(Number(ce2.dataset.n) * E.outExpo(seg(t, 3.1 + j * 0.3, 4.7 + j * 0.3)));
    });
    $('counters').hidden = !(t > 2.9 && t < 6.3);
    const a1 = win(t, 6.3, 9.7, 0.4, 0.3);
    $('ask1').style.opacity = a1;
    $('ask1').hidden = a1 <= 0;
    const q = 'Where exactly is it defined?';
    const typed = Math.floor(q.length * seg(t, 6.9, 8.3));
    ask2.textContent = q.slice(0, typed);
    caret.style.opacity = t < 8.3 || Math.floor(t * 2.4) % 2 === 0 ? 1 : 0;
    const a2 = win(t, 6.8, 9.78, 0.2, 0.25);
    const ask2El = $('ask2');
    ask2El.hidden = a2 <= 0;
    ask2El.style.opacity = a2;
    const gl = win(t, 8.95, 9.5, 0.05, 0.1);
    if (gl > 0) {
      const r = rng(Math.floor(t * 60) + 7);
      const dx = (r() - 0.5) * 18 * gl, dy = (r() - 0.5) * 6 * gl;
      ask2El.style.textShadow = `${dx}px ${dy}px 0 rgba(255,60,90,.75), ${-dx}px ${-dy}px 0 rgba(60,220,255,.75)`;
      ask2El.style.transform = `skewX(${(r() - 0.5) * 8 * gl}deg) translateX(${(r() - 0.5) * 20 * gl}px)`;
    } else {
      ask2El.style.textShadow = 'none';
      ask2El.style.transform = `scale(${1 + 0.25 * E.in(seg(t, 9.45, 9.78))})`;
    }

    // Title (10–17.6) and end card (from 116)
    const titleK = t < 60 ? win(t, 9.9, 17.6, 0.05, 0.8) : win(t, 115.9, 120, 0.05, 0.6);
    const title = $('title');
    title.hidden = titleK <= 0;
    if (titleK > 0) {
      if (!titleLayout) layoutTitle();
      drawTitle(t, t < 60 ? 10.0 : 116.0, t < 60 ? 'REL-15 → REL-19  ·  1,381 3GPP TECHNICAL SPECIFICATIONS  ·  ETSI PDFs' : 'ONE OFFLINE HTML FILE  ·  9 MB  ·  v0.7.0', t < 60 ? 1 : 0.6);
      const exit = t < 60 ? seg(t, 16.8, 17.6) : 0;
      title.style.opacity = titleK;
      title.style.transform = `translateY(${-40 * E.in(exit)}px) scale(${1 - 0.04 * exit})`;
    }

    // PDF viewer (45.15–52.75)
    const pk = win(t, 45.15, 52.75, 0.5, 0.45);
    pdf.hidden = pk <= 0;
    if (pk > 0) {
      const img = $('pdfImg');
      if (!img.getAttribute('src')) { img.src = '../capture/pdf_n4.png'; await img.decode().catch(() => {}); }
      pdf.style.opacity = pk;
      pdf.style.transform = `scale(${lerp(0.72, 1, E.outExpo(seg(t, 45.15, 45.95))) * (1 - 0.05 * seg(t, 52.3, 52.75))})`;
      const ratio = M.pdf_n4.h / M.pdf_n4.w, bw = 1460, bh = 892;
      const v = keyed([{ t: 45.2, z: 1180, cx: 0.5, cy: 0.215 }, { t: 46.9, z: 1180, cx: 0.5, cy: 0.225 }, { t: 48.3, z: 2350, cx: 0.33, cy: 0.166 }, { t: 52.75, z: 2480, cx: 0.335, cy: 0.166, ease: E.lin }], t);
      Object.assign(pdfPage.style, { width: `${v.z}px`, height: `${v.z * ratio}px`, left: `${bw / 2 - v.cx * v.z}px`, top: `${bh / 2 - v.cy * v.z * ratio}px` });
      const ln = M.pdf_n4.line, de = M.pdf_n4.desc, mk = E.inOut(seg(t, 48.45, 49.2));
      Object.assign(pdfMark.style, { left: `${(ln.x - 0.012) * 100}%`, top: `${(ln.y - 0.004) * 100}%`, width: `${(de.x + de.w - ln.x + 0.024) * 100 * mk}%`, height: `${(ln.h + 0.006) * 100}%`, opacity: mk > 0 ? 1 : 0 });
    }

    // Montage rows (52.85–55.4)
    const rk = win(t, 52.7, 55.45, 0.1, 0.4);
    $('rows').hidden = rk <= 0;
    rows.forEach((r2, j) => {
      const k = E.out(seg(t, 52.85 + j * 0.16, 53.35 + j * 0.16));
      r2.style.opacity = k * rk;
      r2.style.transform = `translateX(${(1 - k) * 90}px)`;
    });

    // Release badge
    const rb = $('relBadge');
    const rbk = win(t, RELBADGE.t0, RELBADGE.t1, 0.35, 0.3);
    rb.hidden = rbk <= 0;
    if (rbk > 0) {
      let s = RELBADGE.steps[0];
      for (const st of RELBADGE.steps) if (t >= st[0]) s = st;
      rb.style.opacity = rbk;
      rb.querySelector('b').textContent = s[1];
      rb.style.transform = `scale(${1 + 0.1 * (1 - E.out(seg(t, s[0], s[0] + 0.35))) * (s[0] > 0 ? 1 : 0)})`;
    }

    // Search badges: Ctrl K, then the speed
    const kk2 = win(t, 86.55, 87.45, 0.15, 0.25) * full;
    const keys = $('keys');
    keys.hidden = kk2 <= 0;
    if (kk2 > 0) {
      const [sx, sy] = toFrame(at('search_home', 'search'), cam, cd);
      Object.assign(keys.style, { left: `${sx - 80}px`, top: `${sy + 60}px`, opacity: kk2, transform: `translateY(${(1 - E.outBack(seg(t, 86.55, 86.85))) * 20}px)` });
      keys.lastChild.style.transform = keys.firstChild.style.transform = `translateY(${t > 86.95 && t < 87.15 ? 4 : 0}px)`;
    }
    const spd = $('speedBadge'), sk = win(t, 90.4, 93.0, 0.35, 0.3) * full;
    spd.hidden = sk <= 0;
    if (sk > 0) Object.assign(spd.style, { right: '110px', top: '120px', opacity: sk, transform: `translateY(${(1 - E.out(seg(t, 90.4, 90.8))) * -16}px)` });

    // End figures (112.6–115.9)
    const stK = win(t, 112.5, 115.9, 0.1, 0.45);
    $('stats').hidden = stK <= 0;
    stats.forEach((s, j) => {
      const k = E.out(seg(t, 112.7 + j * 0.12, 113.25 + j * 0.12));
      s.style.opacity = k * stK;
      s.style.transform = `translateY(${(1 - k) * 40}px) scale(${1 - 0.03 * seg(t, 115.4, 115.9)})`;
      if (STATS[j][0] != null) s.querySelector('b').textContent = fmtN(STATS[j][0] * E.outExpo(seg(t, 112.8 + j * 0.12, 114.4 + j * 0.12)));
    });

    // Pointer
    const show = CURSOR.shows.find(([a, b]) => t >= a && t <= b);
    const ck = show ? win(t, show[0], show[1], 0.25, 0.25) * full : 0;
    $('cursor').style.opacity = ck;
    if (ck > 0) {
      let j = 0;
      while (j + 1 < CURSOR.keys.length && CURSOR.keys[j + 1].t <= t) j++;
      const k0 = CURSOR.keys[j], k1 = CURSOR.keys[j + 1];
      let p = k0.p;
      if (k1 && k1.t - t < (k1.move || 0.7)) {
        const q2 = E.inOut(1 - (k1.t - t) / (k1.move || 0.7));
        p = [lerp(k0.p[0], k1.p[0], q2), lerp(k0.p[1], k1.p[1], q2)];
      }
      const [x, y] = toFrame(p, cam, cd);
      const last = CURSOR.clicks.filter((c2) => c2 <= t).pop();
      const since = last == null ? 9 : t - last;
      const press = since < 0.14 ? 0.86 : 1;
      cursor.setAttribute('transform', `translate(${x} ${y}) scale(${press * 1.05})`);
      ripple.setAttribute('cx', x);
      ripple.setAttribute('cy', y);
      ripple.setAttribute('r', since < 0.55 ? 8 + 46 * E.out(since / 0.55) : 0);
      ripple.style.opacity = since < 0.55 ? 1 - since / 0.55 : 0;
    }

    // Light sweep across a cut
    const wp = WIPES.find((w2) => t >= w2 - 0.05 && t <= w2 + 0.65);
    $('wipe').style.opacity = wp != null ? 1 : 0;
    if (wp != null) $('wipe').style.transform = `translateX(${lerp(-2900, 1100, E.inOut(seg(t, wp, wp + 0.6)))}px)`;

    // Grain, flashes and fades
    grain.clearRect(0, 0, W, H);
    grain.save();
    const r3 = rng(Math.floor(t * 60) + 1);
    grain.translate(-r3() * 256, -r3() * 256);
    grain.fillStyle = noise;
    grain.fillRect(0, 0, W + 256, H + 256);
    grain.restore();
    $('grain').style.opacity = 0.045;
    let fl = 0;
    for (const f of FLASHES) fl = Math.max(fl, f.k * Math.min(seg(t, f.t - 0.12, f.t), 1 - seg(t, f.t, f.t + 0.5)));
    $('flash').style.opacity = fl;
    $('fade').style.opacity = Math.max(1 - seg(t, 0, 0.6), seg(t, 119.2, 120));
  };

  // Ready once the fonts and the first still are loaded.
  (async () => {
    await document.fonts.load('600 128px Bahnschrift');
    await document.fonts.load('300 46px Bahnschrift');
    await document.fonts.load('500 24px "Cascadia Mono"');
    await document.fonts.ready;
    await window.renderAt(0);
    window.compReady = true;
  })();
})();
