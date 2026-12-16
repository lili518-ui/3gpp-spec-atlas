(async () => {
  'use strict';

  // The page data is stored gzipped and base64-encoded (see scripts/build.mjs).
  const boot = document.getElementById('boot');
  async function unpack(node) {
    const bin = atob(node.textContent);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  let D;
  try {
    D = await unpack(document.getElementById('atlas-data'));
  } catch (e) {
    boot.textContent = typeof DecompressionStream === 'undefined'
      ? 'This browser cannot unpack the atlas data. Open the page in a current Edge, Chrome, Firefox or Safari.'
      : `The atlas data could not be read (${e.message}).`;
    boot.classList.add('err');
    return;
  }
  const RELS = D.meta.releases;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fmt = (n) => n.toLocaleString('en-US');
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
  };

  // ---------------------------------------------------------------- model

  const SPEC = D.specs;
  const NF = new Map(D.nfs.map((n) => [n.id, n]));
  const IF = new Map(D.ifs.map((i) => [i.id, i]));
  const GROUP = new Map(D.groups.map((g) => [g.id, g]));
  const AREA = new Map(D.areas.map((a) => [a.id, a]));
  const DOMAIN = new Map(D.domains.map((d) => [d.id, d]));
  const VIEWS = D.views;
  const VIEW = new Map(VIEWS.map((v) => [v.id, v]));
  const POS = new Map(VIEWS.map((v) => [v.id, new Map(v.nodes.map(([id, x, y, vl, vs, ctx]) => [id, { id, x, y, vl, vs, ctx: !!ctx }]))]));
  const specIds = Object.keys(SPEC).sort();
  // Specs whose clause texts are in the full-text index (the catalogue).
  const inText = new Set(D.ft?.specs || []);

  const ifSpecs = (i) => [...new Set([...i.specs, ...(i.stack || []).flatMap((l) => l.slice(1))])];
  const specUse = {};
  for (const n of D.nfs) for (const s of n.specs || []) (specUse[s] ||= { nfs: [], ifs: [] }).nfs.push(n.id);
  for (const i of D.ifs) for (const s of ifSpecs(i)) (specUse[s] ||= { nfs: [], ifs: [] }).ifs.push(i.id);
  const nfIfs = {};
  for (const i of D.ifs) for (const [a, b] of i.links) for (const e of [a, b]) if (e !== '*') (nfIfs[e] ||= new Set()).add(i.id);
  // Maps on which a spec shows up: through a function, a drawn reference point or the map's own document list.
  const specViews = {};
  for (const v of VIEWS) {
    const P = POS.get(v.id);
    const add = (s) => (specViews[s] ||= new Set()).add(v.id);
    for (const d of v.docs) d.specs.forEach(add);
    for (const [id, p] of P) if (!p.ctx) (NF.get(id)?.specs || []).forEach(add);
    for (const i of D.ifs) if (i.views.includes(v.id)) ifSpecs(i).forEach(add);
  }

  const state = {
    rel: D.meta.baseline,
    sel: { type: 'home' },
    view: VIEWS[0].id,
    layout: 'map',
    mxAll: false,
    base: null,
    chgFilter: '',
    mode: 'sba',
    tab: 'specs',
    filter: '',
    clauseFilter: '',
    expanded: new Set(),
    specBy: ['area', 'series', 'wg', 'stage'].includes(store.get('atlas-spec-by')) ? store.get('atlas-spec-by') : 'area',
    hiddenPlanes: new Set(),
    openGroups: new Set(),
    closedGroups: new Set(),
    notice: '',
  };

  const hasNF = (n, r = state.rel) => !!n && (n.since == null || r >= n.since);
  const linkOn = ([a, b], r = state.rel) => [a, b].every((e) => e === '*' || hasNF(NF.get(e), r));
  const hasIF = (i, r = state.rel) => (i.since == null || r >= i.since) && i.links.some((l) => linkOn(l, r));
  const connOn = (c, r = state.rel) => !!c.since && r >= c.since;
  const relOf = (s, r = state.rel) => SPEC[s]?.rel[r];
  // Expands the compact clause index (see build.mjs) into [clause, title, page, depth] rows.
  const tocCache = new Map();
  const hasToc = (s, r = state.rel) => !!D.toc[s]?.r[r];
  const tocOf = (s, r = state.rel) => {
    const k = `${s}|${r}`;
    if (tocCache.has(k)) return tocCache.get(k);
    const z = D.toc[s];
    const seq = z?.r[r];
    let out;
    if (seq) {
      out = [];
      for (let j = 0, i = -1, p = 0; j < seq.length; j += 2) {
        i += seq[j];
        p += seq[j + 1];
        const c = z.c[i];
        out.push([c[0], c[1], p, c[2]]);
      }
    }
    tocCache.set(k, out);
    return out;
  };
  const refsOf = (s, r = state.rel) => D.refs[`${s}|${r}`];
  const firstRel = (s) => RELS.find((r) => SPEC[s]?.rel[r]);
  const pdf = (s, r, p) => {
    const v = relOf(s, r);
    return v ? v.u + (p ? `#page=${p}` : '') : null;
  };
  // As in scripts/etsi.mjs: "23.501" is 123501; a multi-part "38.101-1" is 13810101.
  const etsiNo = (s) => {
    const [num, part] = s.split('-');
    return '1' + num.replace('.', '') + (part ? part.padStart(2, '0') : '');
  };
  const etsiKind = (s) => (Number(s.split('.')[1][0]) >= 8 ? 'tr' : 'ts');
  const etsiFolder = (s) => {
    const n = etsiNo(s);
    const lo = Math.floor(Number(n.slice(0, 6)) / 100) * 100;
    return `https://www.etsi.org/deliver/etsi_${etsiKind(s)}/${lo}_${lo + 99}/${n}/`;
  };
  const versionUrl = (s, v) => {
    const parts = v.split('.').map((x) => x.padStart(2, '0'));
    return `${etsiFolder(s)}${parts.join('.')}_60/${etsiKind(s)}_${etsiNo(s)}v${parts.join('')}p.pdf`;
  };
  const archiveUrl = (s) => `https://www.3gpp.org/ftp/Specs/archive/${s.slice(0, 2)}_series/${s}/`;
  const shortTitle = (t) => t
    .replace(/^(5G; )?5G System( \(5GS\))?; /, '')
    .replace(/^Telecommunication management; Charging management; /, '')
    .replace(/^Telecommunication management; /, '')
    .replace(/^(NR|NG-RAN|Evolved Universal Terrestrial Radio Access( Network)? \(E-UTRAN?\)); /, '')
    .replace(/; Stage[- ]?\d$/i, '');
  const kindOf = (s) => etsiKind(s).toUpperCase();
  const domColor = (d) => `var(--d-${d})`;
  const sinceText = (x) => (x.pre15 ? 'Before Rel-15' : `Since Rel-${x.since}`);
  const nfLabel = (id, vid = state.view) => POS.get(vid)?.get(id)?.vl || NF.get(id)?.label || id;

  const invCache = {};
  function referencedBy(s, r = state.rel) {
    if (!invCache[r]) {
      invCache[r] = {};
      for (const k of specIds) for (const t of refsOf(k, r) || []) (invCache[r][t] ||= []).push(k);
    }
    return invCache[r][s] || [];
  }
  const indexedCount = (r) => specIds.filter((s) => hasToc(s, r)).length;
  const publishedCount = (r) => specIds.filter((s) => relOf(s, r)).length;
  // Spec counts for a release, with the specs that open at the cover named when there are few.
  function indexNote(r) {
    const missing = specIds.filter((s) => relOf(s, r) && !hasToc(s, r));
    const base = `Rel-${r} has a clause index for ${indexedCount(r)} of the ${publishedCount(r)} specs published in it`;
    if (!missing.length) return `${base}.`;
    return missing.length <= 3 ? `${base}; ${missing.map((s) => `TS ${s}`).join(', ')} opens at the cover.` : `${base}; the others open at the cover.`;
  }

  // The map that shows an item best: the current one if it holds the item, otherwise where the item lives.
  function preferredView(sel, cur = state.view, layout = state.layout) {
    // The 4G → 5G table and the release changes do not depend on the map; the matrix keeps its map while the item is in it.
    if (layout === 'evo' || layout === 'chg') return cur;
    if (layout === 'matrix' && sel.type === 'nf' && POS.get(cur).has(sel.id)) return cur;
    if (layout === 'matrix' && sel.type === 'if' && inMatrix(IF.get(sel.id), cur)) return cur;
    if (sel.type === 'nf') {
      const n = NF.get(sel.id);
      const own = (v) => POS.get(v).has(sel.id) && !POS.get(v).get(sel.id).ctx;
      if (own(cur)) return cur;
      return n.views.find(own) || (n.views.includes(cur) ? cur : n.views[0]) || cur;
    }
    if (sel.type === 'if') {
      const i = IF.get(sel.id);
      if (i.views.includes(cur)) return cur;
      return i.home || cur;
    }
    if (sel.type === 'spec') {
      const vs = specViews[sel.id];
      if (!vs || vs.has(cur)) return cur;
      const u = specUse[sel.id] || { nfs: [], ifs: [] };
      let best = cur, bestN = -1;
      for (const v of VIEWS) {
        if (!vs.has(v.id)) continue;
        const P = POS.get(v.id);
        const n = u.nfs.filter((x) => P.has(x) && !P.get(x).ctx).length + u.ifs.filter((x) => IF.get(x).views.includes(v.id)).length;
        if (n > bestN) { best = v.id; bestN = n; }
      }
      return best;
    }
    return cur;
  }

  // ---------------------------------------------------------------- routing

  const LAYOUTS = ['map', 'matrix', 'evo', 'chg'];
  function hashFor(sel, rel, view, layout = state.layout, base = state.base) {
    let p = '#/';
    if (sel.type !== 'home') p += `${sel.type}/${encodeURIComponent(sel.id)}`;
    const q = new URLSearchParams({ r: rel });
    if (view) q.set('m', view);
    if (layout !== 'map') q.set('l', layout);
    // The release changes compare with the previous release unless another one is chosen.
    if (layout === 'chg' && base != null && base < rel - 1) q.set('b', base);
    if (sel.c) q.set('c', sel.c);
    return `${p}?${q}`;
  }
  function parseHash() {
    const m = location.hash.match(/^#\/(?:(spec|nf|if)\/([^?]+))?(?:\?(.*))?$/);
    const sel = { type: 'home' };
    let rel = state.rel;
    let view = null;
    let layout = 'map';
    let base = null;
    if (m) {
      if (m[1]) Object.assign(sel, { type: m[1], id: decodeURIComponent(m[2]) });
      const q = new URLSearchParams(m[3] || '');
      if (RELS.includes(Number(q.get('r')))) rel = Number(q.get('r'));
      if (VIEW.has(q.get('m'))) view = q.get('m');
      if (LAYOUTS.includes(q.get('l'))) layout = q.get('l');
      if (RELS.includes(Number(q.get('b'))) && Number(q.get('b')) < rel) base = Number(q.get('b'));
      if (q.get('c')) sel.c = q.get('c');
    }
    const ok = sel.type === 'home' || (sel.type === 'spec' && SPEC[sel.id]) || (sel.type === 'nf' && NF.has(sel.id)) || (sel.type === 'if' && IF.has(sel.id));
    return { sel: ok ? sel : { type: 'home' }, rel, view, layout, base };
  }
  function go(sel, rel = state.rel, view, layout = state.layout, base = state.base) {
    const h = hashFor(sel, rel, view || preferredView(sel, state.view, layout), layout, base);
    if (location.hash === h) apply();
    else location.hash = h;
  }
  function apply() {
    const { sel, rel, view, layout, base } = parseHash();
    const sameItem = sel.type === state.sel.type && sel.id === state.sel.id;
    if (!sameItem) state.clauseFilter = '';
    state.sel = sel;
    state.rel = rel;
    state.layout = layout;
    state.base = base;
    state.view = view || preferredView(sel);
    renderAll();
    state.notice = '';
  }
  function setRel(r) {
    if (r === state.rel) return;
    const sel = { ...state.sel };
    if (sel.type === 'spec' && sel.c) {
      const old = (tocOf(sel.id, state.rel) || []).find((x) => x[0] === sel.c);
      const t = tocOf(sel.id, r);
      if (t && !t.some((x) => x[0] === sel.c)) {
        const same = old && t.find((x) => x[1] === old[1]);
        if (same) {
          state.notice = `§${sel.c} “${old[1]}” is §${same[0]} in Rel-${r}.`;
          sel.c = same[0];
        } else {
          state.notice = `§${sel.c} is not in the Rel-${r} version.`;
          delete sel.c;
        }
      }
    }
    go(sel, r, state.view);
  }
  window.addEventListener('hashchange', apply);

  document.addEventListener('click', (e) => {
    // The copy button sits inside a row that navigates; copying must not navigate.
    const cite = e.target.closest('button.cite');
    if (cite) { e.preventDefault(); return copyCite(cite); }
    if (e.target.closest('.cite-text')) return;
    const t = e.target.closest('[data-go]');
    if (!t || e.target.closest('a[href^="http"]')) return;
    e.preventDefault();
    const v = t.dataset.go;
    if (v === 'home') return go({ type: 'home' }, state.rel, state.view);
    const [kind, rest] = [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)];
    if (kind === 'rel') return setRel(Number(rest));
    if (kind === 'q') return openPalette(rest);
    if (kind === 'layout') return go(state.sel, state.rel, state.view, rest);
    // Asking for a particular map leaves the 4G → 5G table and the release changes, which have no map.
    const mapLayout = state.layout === 'evo' || state.layout === 'chg' ? 'map' : state.layout;
    if (kind === 'view') return go(state.sel, state.rel, rest, mapLayout);
    const [idPart, c] = rest.split('#');
    const [id, m] = idPart.split('@');
    const sel = { type: kind, id };
    if (c) sel.c = c;
    $('#app').classList.remove('nav-open');
    if (m && VIEW.has(m)) go(sel, state.rel, m, mapLayout);
    else go(sel, state.rel);
  });

  // ---------------------------------------------------------------- header

  function renderRelSwitch() {
    $('#relSwitch').innerHTML = RELS.map((r) => `<button role="radio" aria-checked="${r === state.rel}" data-go="rel:${r}" title="Release ${r}${r === D.meta.baseline ? ' (baseline)' : ''}">R${r}</button>`).join('');
  }

  function initTheme() {
    const saved = store.get('atlas-theme');
    if (saved) document.documentElement.dataset.theme = saved;
    $('#themeBtn').addEventListener('click', () => {
      const dark = document.documentElement.dataset.theme
        ? document.documentElement.dataset.theme === 'dark'
        : matchMedia('(prefers-color-scheme: dark)').matches;
      const next = dark ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      store.set('atlas-theme', next);
    });
  }

  // ---------------------------------------------------------------- navigator

  const SERIES = D.series;
  function matchesFilter(text) {
    const f = state.filter.trim().toLowerCase();
    return !f || f.split(/\s+/).every((w) => text.toLowerCase().includes(w));
  }
  const ifOrder = (id) => {
    const m = id.match(/^([A-Za-z]+)(\d*)([a-z]*)/);
    return m ? [m[1] === 'N' ? 0 : 1, m[1].toLowerCase(), Number(m[2] || 0), m[3]] : [2, id, 0, ''];
  };
  const byIfOrder = (a, b) => {
    const x = ifOrder(a.id), y = ifOrder(b.id);
    for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  };

  function renderNav() {
    $$('#navTabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.tab === state.tab));
    const sel = state.sel;
    const r = state.rel;
    let html = '';
    // Spec groups start closed and open for the selection or a filter; the other lists start open.
    // A closed group gets its rows when it is opened, which keeps most of the 1,381 spec rows out of the page.
    const group = (key, label, list, row, color, defaultOpen) => {
      if (!list.length) return '';
      const open = state.filter || (defaultOpen ? !state.closedGroups.has(key) : state.openGroups.has(key));
      return `<div class="grp${open ? '' : ' closed'}" data-key="${esc(key)}" data-default="${defaultOpen ? 'open' : 'closed'}">
        <button class="grp-h">${color ? `<span class="dot" style="--dc:${color}"></span>` : ''}<svg class="chev" width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5l3 3 3-3" stroke="currentColor" stroke-width="1.4" fill="none"/></svg>${esc(label)}<span class="count">${list.length}</span></button>
        <div class="grp-b">${open ? list.map(row).join('') : ''}</div></div>`;
    };
    const specRow = (s) => {
      const v = relOf(s, r);
      const on = sel.type === 'spec' && sel.id === s;
      return `<button class="row${on ? ' on' : ''}${v ? '' : ' absent'}" data-go="spec:${s}" title="${esc(SPEC[s].t)}">
        <span class="num">${s}</span><span class="lbl">${esc(shortTitle(SPEC[s].t))}</span><span class="tag">${v ? v.v : '—'}</span></button>`;
    };
    if (state.tab === 'specs') {
      html += `<div class="seg group-by" role="radiogroup" aria-label="Group specifications by">${[['area', 'System'], ['series', 'Series'], ['wg', 'WG'], ['stage', 'Stage']].map(([k, l]) => `<button role="radio" data-by="${k}" aria-checked="${state.specBy === k}">${l}</button>`).join('')}</div>`;
      const shown = specIds.filter((s) => matchesFilter(`${s} ${SPEC[s].t} ${SPEC[s].wg} ${SPEC[s].st}`));
      const shownSet = new Set(shown);
      if (state.specBy === 'area') {
        if (sel.type === 'spec') state.openGroups.add(SPEC[sel.id].g);
        for (const a of D.areas) {
          let part = '';
          for (const g of D.groups.filter((x) => x.area === a.id)) part += group(g.id, g.label, g.specs.filter((s) => shownSet.has(s)), specRow, null, false);
          if (part) html += `<div class="area-h">${esc(a.label)}</div>${part}`;
        }
      } else {
        const keyOf = { series: (s) => s.slice(0, 2), wg: (s) => SPEC[s].wg || 'Other', stage: (s) => SPEC[s].st || 'Other' }[state.specBy];
        const keys = [...new Set(shown.map(keyOf))].sort((a, b) => (a === 'Other') - (b === 'Other') || a.localeCompare(b, 'en', { numeric: true }));
        if (sel.type === 'spec') state.openGroups.add(`${state.specBy}:${keyOf(sel.id)}`);
        for (const k of keys) {
          const label = state.specBy === 'series' ? `${k} series · ${SERIES[k] || ''}` : k;
          html += group(`${state.specBy}:${k}`, label, shown.filter((s) => keyOf(s) === k), specRow, null, false);
        }
      }
    } else if (state.tab === 'nfs') {
      for (const d of D.domains) {
        const list = D.nfs.filter((n) => n.domain === d.id && !n.ghost && matchesFilter(`${n.id} ${n.label || ''} ${n.name} ${n.svc || ''}`))
          .sort((a, b) => (a.label || a.id).localeCompare(b.label || b.id));
        html += group('d-' + d.id, d.label, list, (n) => {
          const on = sel.type === 'nf' && sel.id === n.id;
          return `<button class="row${on ? ' on' : ''}${hasNF(n) ? '' : ' absent'}" data-go="nf:${esc(n.id)}" title="${esc(n.name)}">
            <span class="dot" style="--dc:${domColor(n.domain)}"></span><span class="num">${esc(n.label || n.id)}</span><span class="lbl">${esc(n.name)}</span>${n.since > 15 ? `<span class="tag">R${n.since}</span>` : ''}</button>`;
        }, domColor(d.id), true);
      }
    } else {
      for (const v of VIEWS) {
        const list = D.ifs.filter((i) => i.home === v.id && matchesFilter(`${i.id} ${i.desc} ${i.links.flat().join(' ')} ${i.protocol || ''}`)).sort(byIfOrder);
        html += group('v-' + v.id, v.label, list, (i) => {
          const on = sel.type === 'if' && sel.id === i.id;
          const ends = i.links.map(([a, b]) => `${NF.get(a)?.label || a} ↔ ${b === '*' ? 'any NF' : NF.get(b)?.label || b}`).join(', ');
          return `<button class="row${on ? ' on' : ''}${hasIF(i) ? '' : ' absent'}" data-go="if:${esc(i.id)}" title="${esc(i.desc)}">
            <span class="num">${esc(i.id)}</span><span class="lbl">${esc(ends)}</span>${i.since > 15 ? `<span class="tag">R${i.since}</span>` : ''}</button>`;
        }, null, true);
      }
    }
    $('#navBody').innerHTML = html || '<div class="empty" style="padding:12px">Nothing matches this filter.</div>';
    const on = $('.row.on', $('#navBody'));
    if (on && state.navScroll !== `${state.tab}|${sel.type}|${sel.id}`) {
      state.navScroll = `${state.tab}|${sel.type}|${sel.id}`;
      on.scrollIntoView({ block: 'nearest' });
    }
  }

  function initNav() {
    $('#navTabs').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-tab]');
      if (!b) return;
      state.tab = b.dataset.tab;
      renderNav();
    });
    $('#navFilter').addEventListener('input', (e) => {
      state.filter = e.target.value;
      renderNav();
    });
    $('#navBody').addEventListener('click', (e) => {
      const by = e.target.closest('button[data-by]');
      if (by) {
        state.specBy = by.dataset.by;
        store.set('atlas-spec-by', state.specBy);
        renderNav();
        return;
      }
      const h = e.target.closest('.grp-h');
      if (!h) return;
      const g = h.parentElement;
      const key = g.dataset.key;
      const set = g.dataset.default === 'open' ? state.closedGroups : state.openGroups;
      if (set.has(key)) set.delete(key);
      else set.add(key);
      // A group drawn closed has no rows yet.
      if ($('.grp-b', g).children.length) {
        g.classList.toggle('closed');
        return;
      }
      const body = $('#navBody'), top = body.scrollTop;
      renderNav();
      body.scrollTop = top;
    });
    $('#navToggle').addEventListener('click', () => $('#app').classList.toggle('nav-open'));
  }

  // ---------------------------------------------------------------- map

  const map = $('#map');
  const NODE_W = 96;
  const nodeH = (sub) => (sub ? 44 : 38);
  const onBus = (n) => !!n.svc || n.id === 'SCP' || n.id === 'SEPP';
  const hiddenPlane = (p) => p === 'sbi' || p === 'app';
  const mapEls = new Map();
  let cur = null;
  let vb = null;

  function curvePoint(a, c, b, t) {
    const u = 1 - t;
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
  }
  function hits(P, a, c, b, skip) {
    let n = 0;
    for (const p of P.values()) {
      if (skip.includes(p.id)) continue;
      const hw = NODE_W / 2 + 5, hh = nodeH(p.sub) / 2 + 5;
      for (let t = 0.08; t < 0.95; t += 0.04) {
        const [x, y] = curvePoint(a, c, b, t);
        if (Math.abs(x - p.x) < hw && Math.abs(y - p.y) < hh) { n++; break; }
      }
    }
    return n;
  }
  function route(P, A, B, plane, seed) {
    const a = [A.x, A.y], b = [B.x, B.y];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const sign = seed % 2 ? -1 : 1;
    const bends = hiddenPlane(plane) ? [0.16, -0.16, 0.28, -0.28, 0.42, -0.42, 0.6, -0.6] : [0, 0.14, -0.14, 0.28, -0.28, 0.4, -0.4];
    let best = null;
    for (const k of bends) {
      const off = k * sign * len;
      const c = [mx + nx * off, my + ny * off];
      const n = hits(P, a, c, b, [A.id, B.id]);
      if (!best || n < best.n) best = { n, c };
      if (n === 0) break;
    }
    const lp = curvePoint(a, best.c, b, 0.5);
    return { d: `M${a[0]},${a[1]} Q${best.c[0]},${best.c[1]} ${b[0]},${b[1]}`, lx: lp[0], ly: lp[1] };
  }
  // Self links (N14, S10, Xn ...): bottom, right, left, then top of the node.
  function loop(A, k) {
    const h = nodeH(A.sub) / 2, w = NODE_W / 2;
    const side = k % 4;
    if (side === 0) return { d: `M${A.x - 16},${A.y + h} C${A.x - 44},${A.y + h + 46} ${A.x + 44},${A.y + h + 46} ${A.x + 16},${A.y + h}`, lx: A.x, ly: A.y + h + 34 };
    if (side === 1) return { d: `M${A.x + w},${A.y - 9} C${A.x + w + 50},${A.y - 34} ${A.x + w + 50},${A.y + 34} ${A.x + w},${A.y + 9}`, lx: A.x + w + 38, ly: A.y };
    if (side === 2) return { d: `M${A.x - w},${A.y - 9} C${A.x - w - 50},${A.y - 34} ${A.x - w - 50},${A.y + 34} ${A.x - w},${A.y + 9}`, lx: A.x - w - 38, ly: A.y };
    return { d: `M${A.x - 16},${A.y - h} C${A.x - 44},${A.y - h - 46} ${A.x + 44},${A.y - h - 46} ${A.x + 16},${A.y - h}`, lx: A.x, ly: A.y - h - 34 };
  }

  function buildView(v) {
    const root = el('g', { class: 'view-g', 'data-view': v.id }, map);
    root.setAttribute('hidden', '');
    const gReg = el('g', {}, root);
    const gBus = el('g', {}, root);
    const gVia = el('g', {}, root);
    const gLinks = el('g', {}, root);
    const gNodes = el('g', {}, root);
    const gLabels = el('g', {}, root);
    const P = POS.get(v.id);
    for (const p of P.values()) p.sub = p.vs ?? NF.get(p.id)?.sub;
    const E = { g: root, nodes: new Map(), stubs: new Map(), links: [], conns: [], base: null, vb: null, zoomed: false };

    for (const r of v.regions) {
      const g = el('g', { class: 'region' }, gReg);
      el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, rx: 14 }, g);
      el('text', { x: r.x + 12, y: r.y + 16 }, g).textContent = r.label;
    }

    const bus = v.bus;
    if (bus) {
      el('line', { x1: bus.x1, y1: bus.y, x2: bus.x2, y2: bus.y, class: 'bus' }, gBus);
      el('text', { x: bus.x1, y: bus.y - 8, class: 'bus-label' }, gBus).textContent = 'SERVICE-BASED INTERFACE';
      for (const p of P.values()) {
        const n = NF.get(p.id);
        if (!onBus(n) || p.ctx) continue;
        const h = nodeH(p.sub);
        const above = p.y < bus.y;
        const st = el('line', { x1: p.x, y1: above ? p.y + h / 2 : p.y - h / 2, x2: p.x, y2: bus.y, class: 'stub' }, gBus);
        let tx = null;
        if (n.svc) {
          tx = el('text', { x: p.x + 5, y: above ? bus.y - 6 : bus.y + 13, class: 'svc' }, gBus);
          tx.textContent = n.svc;
        }
        E.stubs.set(p.id, [st, tx].filter(Boolean));
      }
    }

    let seed = 0;
    const loops = {};
    // Links that run over a transport such as a satellite backhaul get a band behind the line.
    const via = new Set((v.transport || []).flatMap((t) => t.links.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`])));
    for (const itf of D.ifs) {
      if (!itf.views.includes(v.id)) continue;
      for (const lk of itf.links) {
        const [a, b] = lk;
        if (b === '*') continue;
        const A = P.get(a), B = P.get(b);
        if (!A || !B || (A.ctx && B.ctx)) continue;
        const g = a === b ? loop(A, (loops[a] = (loops[a] ?? -1) + 1)) : route(P, A, B, itf.plane, seed++);
        const band = via.has(`${a}|${b}`) ? el('path', { d: g.d, class: 'lk-via' }, gVia) : null;
        const path = el('path', { d: g.d, class: `lk ${itf.plane}` }, gLinks);
        const hit = el('path', { d: g.d, class: 'lk-hit' }, gLinks);
        hit.dataset.go = `if:${itf.id}`;
        const lab = el('g', { class: 'll', transform: `translate(${g.lx},${g.ly})` }, gLabels);
        lab.dataset.go = `if:${itf.id}`;
        const w = 8 + itf.id.length * 6.2;
        el('rect', { x: -w / 2, y: -8, width: w, height: 16, rx: 5 }, lab);
        el('text', {}, lab).textContent = itf.id;
        E.links.push({ itf, lk, key: `${itf.id}|${a}|${b}`, path, hit, lab, band });
      }
    }
    // Connections the specs draw without an interface name, such as the NTN Gateway to the gNB: a line of their own
    // without a label, routed after the reference points so their routes stay as they were.
    for (const c of v.connections || []) {
      for (const lk of c.links) {
        const [a, b] = lk;
        const A = P.get(a), B = P.get(b);
        if (!A || !B) continue;
        const g = a === b ? loop(A, (loops[a] = (loops[a] ?? -1) + 1)) : route(P, A, B, 'conn', seed++);
        const path = el('path', { d: g.d, class: 'lk-conn' }, gLinks);
        const hit = el('path', { d: g.d, class: 'lk-hit' }, gLinks);
        el('title', {}, hit).textContent = `${c.label}: ${c.desc}`;
        E.conns.push({ c, lk, key: `${a}|${b}`, path, hit });
      }
    }

    for (const p of P.values()) {
      const n = NF.get(p.id);
      const h = nodeH(p.sub);
      const g = el('g', { class: `nf${n.ghost ? ' ghost' : ''}${p.ctx ? ' ctx' : ''}`, transform: `translate(${p.x},${p.y})`, style: `--dc:${domColor(n.domain)}`, tabindex: n.ghost ? -1 : 0 }, gNodes);
      if (!n.ghost) g.dataset.go = `nf:${n.id}`;
      el('rect', { class: 'box', x: -NODE_W / 2, y: -h / 2, width: NODE_W, height: h, rx: 9 }, g);
      el('rect', { class: 'bar', x: -NODE_W / 2 + 4, y: -h / 2 + 7, width: 3, height: h - 14, rx: 1.5 }, g);
      el('text', { class: 'id', x: 2, y: p.sub ? -6 : 0 }, g).textContent = p.vl || n.label || n.id;
      if (p.sub) el('text', { class: 'sub', x: 2, y: 12 }, g).textContent = p.sub;
      if (n.since > 15) el('text', { class: 'since', x: NODE_W / 2 - 6, y: -h / 2 + 10 }, g).textContent = `R${n.since}`;
      g.addEventListener('pointerenter', (e) => showTip(n, e));
      g.addEventListener('pointermove', moveTip);
      g.addEventListener('pointerleave', hideTip);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !n.ghost) go({ type: 'nf', id: n.id }); });
      E.nodes.set(p.id, g);
    }

    const xs = [...P.values()].map((p) => p.x), ys = [...P.values()].map((p) => p.y);
    for (const r of v.regions) { xs.push(r.x + 50, r.x + r.w - 50); ys.push(r.y + 70, r.y + r.h - 70); }
    if (bus) xs.push(bus.x1, bus.x2);
    E.base = { x: Math.min(...xs) - 60, y: Math.min(...ys) - 70, w: 0, h: 0 };
    E.base.w = Math.max(...xs) + 60 - E.base.x;
    E.base.h = Math.max(...ys) + 80 - E.base.y;
    mapEls.set(v.id, E);
  }

  function buildMap() {
    for (const v of VIEWS) buildView(v);
    $('#viewSeg').innerHTML = VIEWS.map((v) => `<button role="radio" data-go="view:${v.id}" title="${esc(v.title)}">${esc(v.label)}</button>`).join('');
    initPanZoom();
  }

  function showView(id) {
    if (cur && cur.id === id) return;
    for (const [vid, E] of mapEls) {
      if (vid === id) E.g.removeAttribute('hidden');
      else E.g.setAttribute('hidden', '');
    }
    cur = { id, E: mapEls.get(id) };
    if (cur.E.vb) setView({ ...cur.E.vb });
    else fit();
    renderLegend();
  }

  function setView(v) {
    const cw = map.clientWidth || 800, ch = map.clientHeight || 500;
    v.h = v.w * (ch / cw);
    vb = v;
    if (cur) cur.E.vb = v;
    map.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    map.classList.toggle('z-low', cw / v.w < 0.62);
  }
  // The view box that shows a box of map coordinates between the toolbar and the legend.
  function boxView(box, maxScale = Infinity) {
    const cw = map.clientWidth || 800, ch = map.clientHeight || 500;
    const top = 86, bottom = 58;
    const scale = Math.min(maxScale, cw / box.w, (ch - top - bottom) / box.h);
    const w = cw / scale;
    const h = ch / scale;
    return { x: box.x - (w - box.w) / 2, y: box.y - (h - box.h) / 2 - (top - bottom) / 2 / scale, w };
  }
  function fit() {
    setView(boxView(cur.E.base));
    cur.E.zoomed = false;
  }
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let anim = 0;
  function animateTo(target) {
    const from = { ...vb };
    const t0 = performance.now();
    const id = ++anim;
    if (reduceMotion()) return setView(target);
    const step = (now) => {
      if (id !== anim) return;
      const k = Math.min(1, (now - t0) / 260), e = 1 - (1 - k) ** 3;
      setView({ x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, w: from.w + (target.w - from.w) * e });
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  // Selecting something zooms to it, so its reference point labels become readable.
  function focusView(f) {
    const P = POS.get(state.view);
    if (!f) {
      animateTo(boxView(cur.E.base));
      cur.E.zoomed = false;
      return;
    }
    const pts = [...f.nodes].map((id) => P.get(id)).filter(Boolean);
    if (!pts.length) return;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const box = { x: Math.min(...xs) - 90, y: Math.min(...ys) - 70, w: 0, h: 0 };
    box.w = Math.max(...xs) + 90 - box.x;
    box.h = Math.max(...ys) + 80 - box.y;
    const base = boxView(cur.E.base);
    const target = boxView(box, 1.15);
    if (target.w >= base.w) return animateTo(base);
    animateTo(target);
    cur.E.zoomed = true;
  }
  function toSvg(cx, cy) {
    const r = map.getBoundingClientRect();
    return [vb.x + ((cx - r.left) / r.width) * vb.w, vb.y + ((cy - r.top) / r.height) * vb.h];
  }
  function zoomAt(cx, cy, k) {
    const [sx, sy] = toSvg(cx, cy);
    const base = cur.E.base;
    const w = Math.min(base.w * 2, Math.max(base.w / 7, vb.w / k));
    const f = w / vb.w;
    setView({ x: sx - (sx - vb.x) * f, y: sy - (sy - vb.y) * f, w });
    cur.E.zoomed = true;
  }
  function initPanZoom() {
    map.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0016));
    }, { passive: false });
    let drag = null;
    map.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('[data-go]')) return;
      drag = { x: e.clientX, y: e.clientY, v: { ...vb }, moved: false };
      map.setPointerCapture(e.pointerId);
      map.classList.add('panning');
    });
    map.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const r = map.getBoundingClientRect();
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      setView({ x: drag.v.x - (dx / r.width) * drag.v.w, y: drag.v.y - (dy / r.height) * drag.v.h, w: drag.v.w });
      cur.E.zoomed = true;
    });
    const end = () => {
      if (drag && !drag.moved && state.sel.type !== 'home') go({ type: 'home' }, state.rel, state.view);
      drag = null;
      map.classList.remove('panning');
    };
    map.addEventListener('pointerup', end);
    map.addEventListener('pointercancel', () => { drag = null; map.classList.remove('panning'); });
    $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => {
      const r = map.getBoundingClientRect();
      if (b.dataset.zoom === 'fit') fit();
      else zoomAt(r.left + r.width / 2, r.top + r.height / 2, b.dataset.zoom === 'in' ? 1.35 : 1 / 1.35);
    }));
    new ResizeObserver(() => {
      if (!vb || !cur) return;
      if (cur.E.zoomed) setView({ ...vb });
      else fit();
      renderGraph();
    }).observe(map);
  }

  function focusSet() {
    const s = state.sel;
    const P = POS.get(state.view);
    const nodes = new Set(), links = new Set(), conns = new Set();
    const addIf = (i, only) => {
      if (!hasIF(i) || !i.views.includes(state.view)) return;
      for (const [a, b] of i.links) {
        if (b === '*' || !linkOn([a, b]) || !P.has(a) || !P.has(b)) continue;
        if (only && a !== only && b !== only) continue;
        links.add(`${i.id}|${a}|${b}`);
        nodes.add(a);
        nodes.add(b);
      }
    };
    if (s.type === 'nf') {
      nodes.add(s.id);
      for (const id of nfIfs[s.id] || []) addIf(IF.get(id), s.id);
      for (const c of VIEW.get(state.view).connections || []) {
        if (!connOn(c)) continue;
        for (const [a, b] of c.links) {
          if ((a !== s.id && b !== s.id) || !P.has(a) || !P.has(b) || !linkOn([a, b])) continue;
          conns.add(`${a}|${b}`);
          nodes.add(a);
          nodes.add(b);
        }
      }
    } else if (s.type === 'if') {
      addIf(IF.get(s.id));
      for (const [a, b] of IF.get(s.id).links) { if (P.has(a)) nodes.add(a); if (b !== '*' && P.has(b)) nodes.add(b); }
    } else if (s.type === 'spec') {
      const u = specUse[s.id];
      if (u) {
        u.nfs.forEach((n) => { if (P.has(n)) nodes.add(n); });
        u.ifs.forEach((i) => addIf(IF.get(i)));
      }
    }
    return nodes.size ? { nodes, links, conns } : null;
  }

  let lastFocus = null;
  function updateMap() {
    showView(state.view);
    const E = cur.E;
    const v = VIEW.get(state.view);
    const f = focusSet();
    const s = state.sel;
    const focusKey = `${state.view}|${s.type}|${s.id || ''}`;
    if (focusKey !== lastFocus) {
      if (lastFocus !== null || s.type !== 'home') focusView(f);
      lastFocus = focusKey;
    }
    for (const [id, g] of E.nodes) {
      const n = NF.get(id);
      const absent = !hasNF(n);
      g.classList.toggle('absent', absent);
      g.classList.toggle('sel', s.type === 'nf' && s.id === id);
      g.classList.toggle('hl', !!f && f.nodes.has(id) && !(s.type === 'nf' && s.id === id));
      g.classList.toggle('dim', !!f && !f.nodes.has(id) && !absent);
    }
    for (const [id, els] of E.stubs) {
      const absent = !hasNF(NF.get(id));
      for (const e of els) {
        e.classList.toggle('absent', absent);
        e.classList.toggle('dim', !!f && !f.nodes.has(id) && !absent);
      }
    }
    for (const L of E.links) {
      const exists = hasIF(L.itf) && linkOn(L.lk);
      const hl = !!f && f.links.has(L.key);
      const visible = exists && (hl || (!state.hiddenPlanes.has(L.itf.plane) && (!v.bus || !hiddenPlane(L.itf.plane) || state.mode === 'rp')));
      for (const e of [L.path, L.lab, L.band].filter(Boolean)) {
        e.classList.toggle('hidden', !visible);
        e.classList.toggle('hl', hl);
        e.classList.toggle('dim', !!f && !hl);
      }
      L.hit.style.display = visible ? '' : 'none';
    }
    // A connection opens the clause whose figure draws it, in the chosen release.
    for (const L of E.conns) {
      const visible = connOn(L.c) && linkOn(L.lk);
      const hl = !!f && f.conns.has(L.key);
      L.path.classList.toggle('hidden', !visible);
      L.path.classList.toggle('hl', hl);
      L.path.classList.toggle('dim', !!f && !hl);
      const a = L.c.a[state.rel];
      if (a) L.hit.dataset.go = `spec:${a.s}#${a.n}`;
      L.hit.style.display = visible && a ? '' : 'none';
    }
    $('#modeSeg').hidden = !v.bus;
    $$('#modeSeg button').forEach((b) => b.setAttribute('aria-checked', b.dataset.mode === state.mode));
    $$('#viewSeg button').forEach((b) => b.setAttribute('aria-checked', b.dataset.go === `view:${state.view}`));
    const P = POS.get(state.view);
    const later = [...P.keys()].filter((id) => !NF.get(id).ghost && !hasNF(NF.get(id))).length;
    let hint = v.title;
    if (f && s.type === 'nf') hint = `${nfLabel(s.id)}: ${f.links.size} reference point${f.links.size === 1 ? '' : 's'} on this map in Rel-${state.rel}`;
    else if (f && s.type === 'spec') hint = `TS ${s.id} is used by ${f.nodes.size} function${f.nodes.size === 1 ? '' : 's'} on this map`;
    else if (s.type !== 'home' && !f) hint = `${s.type === 'spec' ? `TS ${s.id}` : s.id} is not drawn on the ${v.label} map`;
    else if (later) hint = `${v.title} · Rel-${state.rel}: ${later} later function${later === 1 ? '' : 's'} faded`;
    // A map whose subject starts in a later release is shown faded before it.
    const pre = v.since && state.rel < v.since;
    E.g.classList.toggle('pre-release', !!pre);
    if (pre && s.type === 'home') hint = `${v.label} starts in Rel-${v.since}: Rel-${state.rel} has none of it, so the map is faded`;
    $('#mapHint').textContent = hint;
    // The transport and connection keys name a clause of the chosen release.
    if (v.transport || v.connections) renderLegend();
  }

  function renderLegend() {
    const v = VIEW.get(state.view);
    const P = POS.get(v.id);
    const doms = new Set([...P.values()].filter((p) => !p.ctx && !NF.get(p.id).ghost).map((p) => NF.get(p.id).domain));
    const planes = new Set(D.ifs.filter((i) => i.views.includes(v.id)).map((i) => i.plane));
    const PL = [['cp', 'Control plane'], ['up', 'User plane'], ['sbi', 'Service-based'], ['air', 'Radio'], ['app', 'Application level']];
    // Transport bands (satellite backhaul, feeder link) share one swatch, each named with the clause that defines it
    // in the chosen release.
    const clause = (a) => (a ? `<a href="#" class="mono" data-go="spec:${a.s}#${esc(a.n)}">TS ${a.s} §${esc(a.n)}</a>` : '');
    const vias = (v.transport || []).filter((t) => t.since && state.rel >= t.since).map((t) => `<span title="${esc(t.desc)}">${esc(t.label)}${clause(t.a[state.rel])}</span>`);
    const via = vias.length ? `<span class="via-key"><span class="ln via"></span>${vias.join('<span class="mid">·</span>')}</span>` : '';
    const conns = (v.connections || []).filter((c) => connOn(c));
    const conn = conns.length ? `<span class="via-key conn-key" title="${esc(conns.map((c) => `${c.label}: ${c.desc}`).join('\n'))}"><span class="ln conn"></span>Not a 3GPP interface${conns.map((c) => clause(c.a[state.rel])).join('')}</span>` : '';
    $('#legend').innerHTML = D.domains.filter((d) => doms.has(d.id)).map((d) => `<span><span class="dot" style="--dc:${domColor(d.id)}"></span>${esc(d.label)}</span>`).join('')
      + '<span class="sep"></span>' + PL.filter(([p]) => planes.has(p)).map(([p, l]) => `<button class="plane${state.hiddenPlanes.has(p) ? ' off' : ''}" data-plane="${p}" aria-pressed="${!state.hiddenPlanes.has(p)}" title="Show or hide ${l.toLowerCase()} links"><span class="ln ${p === 'cp' ? '' : p}"></span>${l}</button>`).join('')
      + (via || conn ? `<span class="sep"></span>${via}${conn}` : '');
  }
  $('#legend').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-plane]');
    if (!b) return;
    const p = b.dataset.plane;
    if (state.hiddenPlanes.has(p)) state.hiddenPlanes.delete(p);
    else state.hiddenPlanes.add(p);
    renderLegend();
    renderStage();
  });

  const tip = $('#tip');
  function showTip(n, e) {
    if (n.ghost) return;
    const ifs = [...(nfIfs[n.id] || [])].filter((i) => hasIF(IF.get(i)));
    tip.innerHTML = `<b>${esc(n.label || n.id)}</b> <span class="sub">${esc(DOMAIN.get(n.domain)?.label || '')}</span>
      <div>${esc(n.name)}</div>
      <div class="sub">${hasNF(n) ? sinceText(n) : `Introduced in Rel-${n.since}`}${n.svc ? ` · ${esc(n.svc)}` : ''}${ifs.length ? ` · ${ifs.length} reference points` : ''}</div>
      ${n.views.length > 1 ? `<div class="sub">Maps: ${n.views.map((v) => esc(VIEW.get(v).label)).join(' · ')}</div>` : ''}
      ${n.specs?.length ? `<div class="sub mono">${n.specs.slice(0, 8).map((s) => `TS ${s}`).join(' · ')}${n.specs.length > 8 ? ` +${n.specs.length - 8}` : ''}</div>` : ''}`;
    tip.hidden = false;
    moveTip(e);
  }
  function moveTip(e) {
    const r = $('#mapWrap').getBoundingClientRect();
    let x = e.clientX - r.left + 14, y = e.clientY - r.top + 14;
    if (x + 300 > r.width) x = e.clientX - r.left - 300;
    if (y + 140 > r.height) y = e.clientY - r.top - 140;
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }
  function hideTip() { tip.hidden = true; }

  // ---------------------------------------------------------------- matrix and 4G → 5G

  const PLANE_LABEL = { cp: 'Control plane', up: 'User plane', sbi: 'Service-based', air: 'Radio interface', app: 'Application level' };
  const PLANE_ORDER = ['air', 'cp', 'up', 'sbi', 'app'];
  const ownOn = (id, vid) => !!POS.get(vid).get(id) && !POS.get(vid).get(id).ctx;
  // A reference point belongs to a map's matrix when both ends are placed there and at least one is the map's own.
  const pairOn = ([a, b], P) => P.has(a) && P.has(b) && !(P.get(a).ctx && P.get(b).ctx);
  function inMatrix(i, vid) {
    const P = POS.get(vid);
    return i.links.some(([a, b]) => (a === '*' || b === '*' ? P.has(a === '*' ? b : a) : pairOn([a, b], P)));
  }

  function matrixOf(vid, r = state.rel) {
    const P = POS.get(vid);
    const cells = new Map();
    const ifs = new Set();
    const later = new Set();
    const wild = [];
    const put = (a, b, id) => {
      const k = `${a}|${b}`;
      if (!cells.has(k)) cells.set(k, []);
      if (!cells.get(k).includes(id)) cells.get(k).push(id);
    };
    for (const i of D.ifs) {
      if (state.hiddenPlanes.has(i.plane)) continue;
      for (const [a, b] of i.links) {
        if (a === '*' || b === '*') {
          const e = a === '*' ? b : a;
          if (P.has(e) && hasIF(i, r) && hasNF(NF.get(e), r)) wild.push([e, i.id]);
          continue;
        }
        if (!pairOn([a, b], P)) continue;
        if (!hasIF(i, r) || !linkOn([a, b], r)) { later.add(i.id); continue; }
        put(a, b, i.id);
        if (a !== b) put(b, a, i.id);
        ifs.add(i.id);
      }
    }
    for (const id of ifs) later.delete(id);
    const linked = new Set([...cells.keys()].flatMap((k) => k.split('|')));
    const dom = new Map(D.domains.map((d, k) => [d.id, k]));
    const ids = [...P.keys()]
      .filter((id) => state.mxAll || linked.has(id))
      .sort((a, b) => (P.get(a).ctx - P.get(b).ctx) || (dom.get(NF.get(a).domain) - dom.get(NF.get(b).domain)) || nfLabel(a, vid).localeCompare(nfLabel(b, vid)));
    return { ids, cells, ifs, later, wild };
  }

  function renderMatrix() {
    const vid = state.view, r = state.rel, v = VIEW.get(vid), P = POS.get(vid);
    const M = matrixOf(vid, r);
    const s = state.sel;
    const selNf = s.type === 'nf' ? s.id : null;
    const selIf = s.type === 'if' ? s.id : null;
    const ends = new Set(selIf ? IF.get(selIf).links.flat() : []);
    const seen = {};
    for (const id of M.ids) seen[nfLabel(id, vid)] = (seen[nfLabel(id, vid)] || 0) + 1;
    const head = (id, cls) => {
      const n = NF.get(id);
      const other = P.get(id).ctx || n.ghost;
      const c = [cls, other && 'ctx', id === selNf && 'on', ends.has(id) && 'hit', !hasNF(n) && 'absent'].filter(Boolean).join(' ');
      // A peer node in another network (SEPP of the peer PLMN) is named with its role,
      // and a role that shares its map label with the function (PSA-UPF, UPF) by its own name.
      const base = nfLabel(id, vid);
      const label = n.ghost && n.sub ? `${base} · ${n.sub}` : seen[base] > 1 && base !== id ? id : base;
      return `<th class="${c}" data-go="nf:${esc(id)}" title="${esc(n.name)}${other ? ' · shown for context' : ''}"><span><i class="dot" style="--dc:${domColor(n.domain)}"></i>${esc(label)}</span></th>`;
    };
    let rows = '';
    for (const a of M.ids) {
      rows += `<tr>${head(a, 'rh')}`;
      for (const b of M.ids) {
        const list = M.cells.get(`${a}|${b}`) || [];
        const c = [a === b && 'diag', selNf && (a === selNf || b === selNf) && 'line', list.length && 'has'].filter(Boolean).join(' ');
        rows += `<td${c ? ` class="${c}"` : ''}>${list.map((id) => `<a class="mx-i p-${IF.get(id).plane}${id === selIf ? ' on' : ''}" data-go="if:${esc(id)}" href="#" title="${esc(id)} · ${esc(IF.get(id).desc || PLANE_LABEL[IF.get(id).plane])}">${esc(id)}</a>`).join('')}</td>`;
      }
      rows += '</tr>';
    }
    const notes = [];
    if (M.wild.length) notes.push(`Also to any function: ${M.wild.map(([e, i]) => `${ifChip(i)} from ${nfChip(e)}`).join(' ')}`);
    if (M.later.size) notes.push(`Introduced after Rel-${r}: ${[...M.later].sort(byIfOrder2).map(ifChip).join(' ')}`);
    if (state.hiddenPlanes.size) notes.push(`Hidden by the legend: ${[...state.hiddenPlanes].map((p) => PLANE_LABEL[p]).join(', ')}.`);
    if (M.ids.some((id) => P.get(id).ctx || NF.get(id).ghost)) notes.push('Functions in italics belong to another system or network and are shown for context.');
    const keep = altScroll(`mx:${vid}`);
    $('#altView').innerHTML = `<div class="alt-head"><b>${esc(v.label)} · who talks to whom</b><span>${M.ids.length} functions · ${M.ifs.size} reference points · Rel-${r}</span>
        <label class="alt-opt"><input type="checkbox" data-opt="mxAll"${state.mxAll ? ' checked' : ''}> Show functions without reference points</label></div>
      <div class="alt-scroll flush">${M.ids.length ? `<table class="mx"><thead><tr><th class="corner"><span>${esc(v.label)}</span></th>${M.ids.map((id) => head(id, 'ch')).join('')}</tr></thead><tbody>${rows}</tbody></table>` : '<div class="empty">No reference points on this map in this release.</div>'}</div>
      ${notes.length ? `<div class="alt-notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''}`;
    $('#mapHint').textContent = `${v.title} as a matrix: click a function or a reference point`;
    keep();
    // Bring the selected function's (or reference point's first endpoint's) row and column into view.
    const sc = $('#altView .alt-scroll');
    const box = sc.getBoundingClientRect();
    const rowH = sc.querySelector('tbody th.on, tbody th.hit');
    const colH = sc.querySelector('thead th.on, thead th.hit');
    if (rowH) {
      const top = box.top + (sc.querySelector('thead')?.offsetHeight || 0);
      const r1 = rowH.getBoundingClientRect();
      if (r1.top < top || r1.bottom > box.bottom) sc.scrollTop += r1.top - top - 8;
    }
    if (colH) {
      const left = box.left + (sc.querySelector('tbody th')?.offsetWidth || 0);
      const c1 = colH.getBoundingClientRect();
      if (c1.left < left || c1.right > box.right) sc.scrollLeft += c1.left - left - 8;
    }
  }
  // Re-rendering the matrix or the table keeps its scroll position while it shows the same thing.
  let scrollKey = '';
  function altScroll(key) {
    const sc = $('#altView .alt-scroll');
    const at = sc && key === scrollKey ? [sc.scrollLeft, sc.scrollTop] : [0, 0];
    scrollKey = key;
    return () => {
      const s2 = $('#altView .alt-scroll');
      if (s2) [s2.scrollLeft, s2.scrollTop] = at;
    };
  }
  const byIfOrder2 = (a, b) => byIfOrder(IF.get(a), IF.get(b));

  // EPC interworking per TS 23.501 clause 4.3 (Figure 4.3.1-1): N26 and the combined nodes.
  const IWK_NOTE = { AMF: 'N26 to the MME', SMF: 'Combined SMF + PGW-C', UPF: 'Combined UPF + PGW-U', PCF: 'Combined PCF + PCRF', UDM: 'Combined UDM + HSS' };
  const genOf = (i) => (!i.pre15 ? 5 : i.home === 'cs' ? 2 : 4);
  function evoData() {
    // Functions: groups of counterparts, older ones on the left.
    const seen = new Set();
    const groups = [];
    for (const n of D.nfs) {
      if (seen.has(n.id) || n.ghost || !n.cp?.length) continue;
      const comp = [];
      const todo = [n.id];
      while (todo.length) {
        const x = todo.pop();
        if (seen.has(x)) continue;
        seen.add(x);
        comp.push(x);
        todo.push(...(NF.get(x).cp || []));
      }
      // A role of another function (PSA-UPF, labelled UPF) is left out when that function is in the group.
      const roles = (ids) => ids.filter((x) => !ids.some((y) => y !== x && y === NF.get(x).label));
      const old = roles(comp.filter((x) => NF.get(x).pre15));
      const neu = roles(comp.filter((x) => !NF.get(x).pre15));
      if (old.length && neu.length) groups.push({ old: old.sort(), neu: neu.sort() });
    }
    const dom = new Map(D.domains.map((d, k) => [d.id, k]));
    groups.sort((a, b) => (dom.get(NF.get(a.neu[0]).domain) - dom.get(NF.get(b.neu[0]).domain)) || a.neu[0].localeCompare(b.neu[0]));
    const core = (n) => !n.ghost && !['ims', 'media', 'cs'].includes(n.domain);
    const newNfs = D.nfs.filter((n) => core(n) && !n.pre15 && ['5gc', 'n3gpp', 'ran'].some((v) => ownOn(n.id, v)) && !(n.cp || []).some((c) => NF.get(c).pre15)).map((n) => n.id);
    // EPC-only: no 5G counterpart and no 5G reference point (an access network that also serves the 5GC is shared).
    const on5g = (id) => [...(nfIfs[id] || [])].some((i) => genOf(IF.get(i)) === 5);
    const oldNfs = D.nfs.filter((n) => core(n) && n.pre15 && !POS.get('5gc').has(n.id) && ['eps', 'n3gpp'].some((v) => ownOn(n.id, v)) && !(n.cp || []).some((c) => !NF.get(c).pre15) && !on5g(n.id)).map((n) => n.id);
    // Reference points: one row per EPS reference point that has a 5GS counterpart.
    const rows = D.ifs.filter((i) => genOf(i) === 4 && i.cp.some((c) => genOf(IF.get(c)) === 5))
      .map((i) => ({ g2: i.cp.filter((c) => genOf(IF.get(c)) === 2).sort(byIfOrder2), g4: i.id, g5: i.cp.filter((c) => genOf(IF.get(c)) === 5).sort(byIfOrder2) }))
      .sort((a, b) => (PLANE_ORDER.indexOf(IF.get(a.g4).plane) - PLANE_ORDER.indexOf(IF.get(b.g4).plane)) || byIfOrder2(a.g5[0], b.g5[0]));
    const newIfs = D.ifs.filter((i) => genOf(i) === 5 && !i.cp.some((c) => genOf(IF.get(c)) < 5)).map((i) => i.id).sort(byIfOrder2);
    const oldIfs = D.ifs.filter((i) => genOf(i) === 4 && !i.cp.some((c) => genOf(IF.get(c)) === 5)).map((i) => i.id).sort(byIfOrder2);
    return { groups, newNfs, oldNfs, rows, newIfs, oldIfs };
  }

  const idMapTable = () => `<table class="idmap">${ID_MAP.map(([a, b]) => `<tr><td>${a ? `<button data-go="q:${esc(a)}">${esc(a)}</button>` : '<span class="na">—</span>'}</td><td class="arrow">→</td><td><button data-go="q:${esc(b)}">${esc(b)}</button></td></tr>`).join('')}</table>`;

  function renderEvolution() {
    const r = state.rel;
    const E = evoData();
    const s = state.sel;
    const on = (ids) => (s.type === 'nf' || s.type === 'if') && ids.includes(s.id);
    const iwk = (tocOf('23.501', r) || []).find((x) => /^Interworking with EPC$/i.test(x[1]));
    const fnRows = E.groups.map((g) => `<tr${on([...g.old, ...g.neu]) ? ' class="on"' : ''}><td><div class="chips">${g.old.map(nfIdChip).join('')}</div></td><td class="arrow">→</td><td><div class="chips">${g.neu.map(nfIdChip).join('')}</div></td><td class="note">${esc(g.neu.map((x) => IWK_NOTE[x]).filter(Boolean).join('; '))}</td></tr>`).join('');
    const keep = altScroll('evo');
    const ifRows = E.rows.map((x) => `<tr${on([...x.g2, x.g4, ...x.g5]) ? ' class="on"' : ''}><td><div class="chips">${x.g2.map(ifChip).join('') || '<span class="na">—</span>'}</div></td><td><div class="chips">${ifChip(x.g4)}</div></td><td class="arrow">→</td><td><div class="chips">${x.g5.map(ifChip).join('')}</div></td><td class="note"><span class="ln-key p-${IF.get(x.g4).plane}"></span>${esc(PLANE_LABEL[IF.get(x.g4).plane])}</td></tr>`).join('');
    $('#altView').innerHTML = `<div class="alt-head"><b>4G → 5G</b><span>${E.groups.length} function groups · ${E.rows.length} reference points · ${ID_MAP.length} identifiers · Rel-${r}</span></div>
      <div class="alt-scroll evo">
        <div class="evo-card">EPC and 5GC interwork through ${ifChip('N26')} between the AMF and the MME, and through combined nodes that serve both systems: SMF + PGW-C, UPF + PGW-U, PCF + PCRF and UDM + HSS. ${iwk ? pgLink('23.501', r, iwk[2], `TS 23.501 §${iwk[0]} ${iwk[1]}`) : ''}</div>
        <h3>Network functions</h3>
        <table class="evo-t"><thead><tr><th>EPC (4G)</th><th></th><th>5GC (5G)</th><th>Interworking</th></tr></thead><tbody>${fnRows}</tbody></table>
        <div class="evo-more"><div><b>New in 5GC</b> <span class="count">${E.newNfs.length}</span>${chipList(E.newNfs.map(nfIdChip), 18)}</div><div><b>EPC only</b> <span class="count">${E.oldNfs.length}</span>${chipList(E.oldNfs.map(nfIdChip), 18)}</div></div>
        <h3>Reference points</h3>
        <table class="evo-t"><thead><tr><th>2G / 3G</th><th>4G (EPS)</th><th></th><th>5G (5GS)</th><th>Plane</th></tr></thead><tbody>${ifRows}</tbody></table>
        <div class="evo-more"><div><b>New in 5GS</b> <span class="count">${E.newIfs.length}</span>${chipList(E.newIfs.map(ifChip), 18)}</div><div><b>No 5G counterpart</b> <span class="count">${E.oldIfs.length}</span>${chipList(E.oldIfs.map(ifChip), 18)}</div></div>
        <h3>Identifiers</h3>
        ${idMapTable()}
        <p class="note">Each identifier opens a search for its definition (TS 23.003, TS 23.501). Faded items are not in Rel-${r}.</p>
      </div>`;
    $('#mapHint').textContent = 'EPS and 2G/3G counterparts of 5GS functions, reference points and identifiers';
    keep();
    const sc = $('#altView .alt-scroll');
    const row = sc.querySelector('tr.on');
    if (row) {
      const box = sc.getBoundingClientRect(), r1 = row.getBoundingClientRect();
      if (r1.top < box.top || r1.bottom > box.bottom) sc.scrollTop += r1.top - box.top - box.height / 3;
    }
  }

  // ---------------------------------------------------------------- release changes

  const CHG = window.AtlasChanges;
  // The release a change view compares with: the chosen one, else the previous release (none for the first).
  const baseOf = (r = state.rel) => (state.base != null && state.base < r ? state.base : r > RELS[0] ? r - 1 : null);
  const diffCache = new Map();
  // Clause comparison of one spec between releases a and b, or null without both clause indexes.
  function specDiff(s, a, b) {
    const k = `${s}|${a}|${b}`;
    if (!diffCache.has(k)) diffCache.set(k, a != null && D.toc[s] ? CHG.compare(D.toc[s], a, b) : null);
    return diffCache.get(k);
  }
  // [added, removed, moved, retitled, made void, outline shape]; the build precomputes consecutive releases.
  function diffCounts(s, a, b) {
    if (a === b - 1) {
      const row = D.changes[s]?.find((x) => x[0] === b);
      return row ? row.slice(1) : null;
    }
    const d = specDiff(s, a, b);
    return d && CHG.counts(d);
  }
  const changed = (c) => c.slice(0, 5).some(Boolean);
  // Functions and reference points introduced after release `from` up to `r`. A role of another
  // function (PSA-UPF, labelled UPF) is not a function of its own.
  const isRole = (n) => !!n.label && n.label !== n.id && NF.has(n.label);
  const newNfsIn = (from, r) => D.nfs.filter((n) => !n.ghost && !isRole(n) && !n.pre15 && n.since > from && n.since <= r);
  const newIfsIn = (from, r) => D.ifs.filter((i) => !i.pre15 && i.since > from && i.since <= r);
  const nfHome = (n) => n.views.find((v) => ownOn(n.id, v)) || n.views[0];

  const summaryCache = new Map();
  // What a release added over the one before (Rel-15: the 5G System baseline).
  function releaseSummary(r) {
    if (summaryCache.has(r)) return summaryCache.get(r);
    const S = { nfs: newNfsIn(r - 1, r).length, ifs: newIfsIn(r - 1, r).length, specs: 0, added: 0, changed: 0 };
    if (r === RELS[0]) S.specs = publishedCount(r);
    else {
      S.specs = specIds.filter((s) => firstRel(s) === r).length;
      for (const s of specIds) {
        const c = diffCounts(s, r - 1, r);
        if (!c || c[5]) continue;
        S.added += c[0];
        if (changed(c)) S.changed++;
      }
    }
    summaryCache.set(r, S);
    return S;
  }

  // Specs compared between releases b and r: changed ones first, by the size of the change.
  function clauseTable(r, b) {
    const rows = [], same = [], missing = [];
    for (const s of specIds) {
      if (!relOf(s, r) || !relOf(s, b)) continue;
      const c = diffCounts(s, b, r);
      if (!c) missing.push(s);
      else if (c[5] || changed(c)) rows.push([s, c]);
      else same.push(s);
    }
    const size = (c) => (c[5] ? -1 : c[0] + c[1] + c[2] + c[3] + c[4]);
    rows.sort((x, y) => size(y[1]) - size(x[1]) || x[0].localeCompare(y[0]));
    return { rows, same, missing };
  }
  function clauseTableRows(T, r, b) {
    const f = state.chgFilter.trim().toLowerCase();
    const sel = state.sel.type === 'spec' ? state.sel.id : null;
    const num = (n, cls) => `<td class="n ${cls}">${n ? fmt(n) : '<span class="na">·</span>'}</td>`;
    const html = T.rows.filter(([s]) => !f || f.split(/\s+/).every((w) => `${s} ${SPEC[s].t}`.toLowerCase().includes(w))).map(([s, c]) => `<tr data-go="spec:${s}"${s === sel ? ' class="on"' : ''}>
        <td class="s">${s}</td><td class="t" title="${esc(SPEC[s].t)}">${esc(shortTitle(SPEC[s].t))}</td><td class="v">${relOf(s, b).v} → ${relOf(s, r).v}</td>
        ${c[5] ? `<td class="shape" colspan="4">bookmarks changed shape, not compared</td>` : `${num(c[0], 'add')}${num(c[1] + c[4], 'del')}${num(c[2], 'mov')}${num(c[3], 'ren')}`}</tr>`).join('');
    return html || '<tr><td colspan="7" class="empty">No changed spec matches this filter.</td></tr>';
  }

  // The clauses one spec added, removed, moved and retitled between releases b and r.
  function specChanges(id, r, b) {
    const head = (more) => `<div class="chg-card"><div class="chg-card-h"><b>${kindOf(id)} ${id}</b><span>${esc(shortTitle(SPEC[id].t))}</span>${more || ''}</div>`;
    if (b == null) return `${head()}<p class="note">Rel-${r} is the earliest release in this atlas, so there is no earlier version to compare with.</p></div>`;
    const vA = relOf(id, b), vB = relOf(id, r);
    if (!vB) return `${head()}<p class="note">Not published for Rel-${r}.</p></div>`;
    if (!vA) return `${head()}<p class="note">${firstRel(id) > b ? `First published for Rel-${firstRel(id)}, so every clause is new since Rel-${b}.` : `Not published for Rel-${b}.`} ${pgLink(id, r, 0, `Open v${vB.v}`)}</p></div>`;
    const vers = `<span class="v">${pgLink(id, b, 0, `Rel-${b} v${vA.v}`)} → ${pgLink(id, r, 0, `Rel-${r} v${vB.v}`)}</span>`;
    const d = specDiff(id, b, r);
    if (!d) return `${head(vers)}<p class="note">No clause index for Rel-${hasToc(id, b) ? r : b}, so the clauses cannot be compared.</p></div>`;
    const z = D.toc[id];
    if (d.shape) {
      const flat = d.shape === 'a' ? b : r;
      return `${head(vers)}<p class="note">The Rel-${flat} PDF bookmarks list only ${fmt(d.shape === 'a' ? d.a : d.b)} top-level clauses, against ${fmt(d.shape === 'a' ? d.b : d.a)} in Rel-${flat === b ? r : b}, so the clauses cannot be compared. Open both versions above to compare them.</p></div>`;
    }
    const n = (x) => z.c[x.i][0], t = (x) => z.c[x.i][1], ind = (x) => Math.min(z.c[x.i][2], 6);
    const CAP = 600;
    const list = (key, label, items, line) => (items.length ? `<details class="chg-list ${key}" open><summary>${label} <span class="count">${fmt(items.length)}</span></summary>
        ${items.slice(0, CAP).map(line).join('')}${items.length > CAP ? `<p class="note">${fmt(items.length - CAP)} more; filter the clause list in the panel on the right to see them.</p>` : ''}</details>` : '');
    const open = (x) => ` data-go="spec:${id}#${esc(n(x))}"`;
    const removed = [...d.removed.map((x) => [x, null]), ...d.voided].sort((p, q) => p[0].p - q[0].p || p[0].i - q[0].i);
    const body = list('add', 'Added', d.added, (x) => `<div class="cd"${open(x)} style="--ind:${ind(x)}"><span class="cn">${esc(n(x))}</span><span class="ct">${esc(t(x))}</span>${pgLink(id, r, x.p)}</div>`)
      + list('del', 'Removed', removed, ([x, y]) => `<div class="cd" style="--ind:${ind(x)}"><span class="cn">${esc(n(x))}</span><span class="ct">${esc(t(x))}${y ? ' <small>made void</small>' : ''}</span>${pgLink(id, b, x.p, `Rel-${b} p.${x.p}`)}</div>`)
      + list('mov', 'Moved', d.moved, ([x, y]) => `<div class="cd"${open(y)} style="--ind:${ind(y)}"><span class="cn">${esc(n(x))} → ${esc(n(y))}</span><span class="ct">${esc(t(y))}</span>${pgLink(id, r, y.p)}</div>`)
      + list('ren', 'Retitled', d.retitled, ([x, y]) => `<div class="cd"${open(y)} style="--ind:${ind(y)}"><span class="cn">${esc(n(y))}</span><span class="ct"><s>${esc(t(x))}</s> → ${esc(t(y))}</span>${pgLink(id, r, y.p)}</div>`);
    const parts = [[d.added.length, 'added'], [removed.length, 'removed'], [d.moved.length, 'moved'], [d.retitled.length, 'retitled']].filter(([k]) => k).map(([k, l]) => `${fmt(k)} ${l}`);
    return `${head(vers)}<p class="note">${parts.length ? `${parts.join(' · ')}; ${fmt(d.same)} of ${fmt(d.b)} numbered clauses unchanged. Placeholders such as “Void” and the foreword are not listed.` : `Same ${fmt(d.b)} numbered clauses in both versions; the text inside them may still differ.`}</p>${body}</div>`;
  }

  function renderChanges() {
    const r = state.rel, b = baseOf(r), s = state.sel;
    const from = b ?? r - 1;
    const T = b == null ? null : clauseTable(r, b);
    const odd = T ? T.rows.filter(([, c]) => c[5]).length : 0;
    const pick = (html, yes) => (yes ? html.replace('class="chip"', 'class="chip on"') : html);
    const byMap = (items, home, chip) => {
      const out = VIEWS.map((v) => {
        const list = items.filter((x) => home(x) === v.id);
        return list.length ? `<div class="chg-row"><span>${esc(v.label)}</span><div class="chips">${list.map(chip).join('')}</div></div>` : '';
      }).join('');
      return out || '<div class="empty">None.</div>';
    };
    const since = (x) => (r - from > 1 ? `<small class="since">R${x.since}</small>` : '');
    const nfs = newNfsIn(from, r).sort((x, y) => x.since - y.since || x.id.localeCompare(y.id));
    const ifs = newIfsIn(from, r).sort((x, y) => x.since - y.since || byIfOrder(x, y));
    const nfC = (n) => pick(nfIdChip(n.id), s.type === 'nf' && s.id === n.id).replace('</a>', `${since(n)}</a>`);
    const ifC = (i) => pick(ifChip(i.id), s.type === 'if' && s.id === i.id).replace('</a>', `${since(i)}</a>`);
    const strip = `<div class="chg-strip">${RELS.map((x) => {
      const S = releaseSummary(x);
      return `<button class="${x === r ? 'cur' : ''}${x > from && x <= r ? ' in' : ''}" data-go="rel:${x}" title="Show what Rel-${x} added">
        <b>Rel-${x}</b><span>${S.nfs} functions · ${S.ifs} ref. points</span><span>${x === RELS[0] ? `${S.specs} specs` : `${S.specs} new specs · +${fmt(S.added)} clauses`}</span></button>`;
    }).join('')}</div>`;
    let h = strip;
    if (s.type === 'spec') h += specChanges(s.id, r, b);
    const span = b == null ? `in Rel-${r}` : r - b > 1 ? `in Rel-${b + 1} to Rel-${r}` : `in Rel-${r}`;
    h += `<h3>Network functions <span class="count">${nfs.length}</span></h3><p class="note">Introduced ${span}${b == null ? ', the first release of the 5G System' : ''}.</p>${byMap(nfs, nfHome, nfC)}`;
    h += `<h3>Reference points <span class="count">${ifs.length}</span></h3><p class="note">Introduced ${span}, by the map they belong to.</p>${byMap(ifs, (i) => i.home, ifC)}`;
    if (b == null) {
      h += `<h3>Specifications <span class="count">${publishedCount(r)}</span></h3><p class="note">Rel-${r} is the earliest release in this atlas, so there is no earlier version to compare clauses with. Choose a later release to see what it changed.</p>`;
    } else {
      const fresh = specIds.filter((x) => firstRel(x) > b && firstRel(x) <= r);
      const gone = specIds.filter((x) => relOf(x, b) && !relOf(x, r));

      h += `<h3>Specifications</h3><div class="chg-row"><span>First published</span>${fresh.length ? chipList(fresh.map(specChipShort), 40) : '<span class="empty">None.</span>'}</div>
        <div class="chg-row"><span>Not published for Rel-${r}</span>${gone.length ? `<div class="chips">${gone.map(specChipShort).join('')}</div>` : '<span class="empty">None.</span>'}</div>
        <h3>Clause changes <span class="count">${T.rows.length - odd} specs</span></h3>
        <p class="note">Rel-${b} → Rel-${r}, compared through the PDF bookmarks: a clause is moved when its title reappears at another number. ${fmt(T.same.length)} specs have the same numbered clauses in both releases${odd ? `; ${odd} whose bookmarks changed shape are listed last` : ''}${T.missing.length ? `; ${T.missing.map((x) => `TS ${x}`).join(', ')} ${T.missing.length > 1 ? 'have' : 'has'} no clause index in one of them` : ''}.</p>
        <div class="chg-filter"><input type="search" data-opt="chgFilter" placeholder="Filter specs by number or title" value="${esc(state.chgFilter)}"></div>
        <table class="chg-t"><thead><tr><th>Spec</th><th>Title</th><th>Versions</th><th class="n">Added</th><th class="n">Removed</th><th class="n">Moved</th><th class="n">Retitled</th></tr></thead><tbody id="chgRows">${clauseTableRows(T, r, b)}</tbody></table>`;
    }
    const keep = altScroll(`chg:${r}:${b}:${s.type === 'spec' ? s.id : ''}`);
    const baseSel = b == null ? '' : `<label class="alt-opt">Compared with <select data-opt="base">${RELS.filter((x) => x < r).map((x) => `<option value="${x}"${x === b ? ' selected' : ''}>Rel-${x}</option>`).join('')}</select></label>`;
    $('#altView').innerHTML = `<div class="alt-head"><b>Rel-${r} changes</b><span>${b == null ? 'first release in this atlas' : `${nfs.length} functions · ${ifs.length} reference points · ${T.rows.length - odd} specs with clause changes${r - b > 1 ? ` since Rel-${b}` : ''}`}</span>${baseSel}</div>
      <div class="alt-scroll chg">${h}</div>`;
    $('#mapHint').textContent = 'What each release added: functions, reference points, specifications and clauses';
    keep();
    const sc = $('#altView .alt-scroll');
    const hit = sc.querySelector('.chip.on, .chg-t tr.on');
    if (hit && s.type !== 'spec') {
      const box = sc.getBoundingClientRect(), r1 = hit.getBoundingClientRect();
      if (r1.top < box.top || r1.bottom > box.bottom) sc.scrollTop += r1.top - box.top - box.height / 3;
    }
  }
  // Shows the map, the matrix, the 4G → 5G table or the release changes in the canvas area.
  let lastLayout = 'map';
  let applyGraphState = () => {};
  function renderStage() {
    const L = state.layout;
    applyGraphState();
    $('#mapWrap').dataset.layout = L;
    $$('#layoutSeg button').forEach((b) => b.setAttribute('aria-checked', b.dataset.go === `layout:${L}`));
    $$('#viewSeg button').forEach((b) => b.setAttribute('aria-checked', b.dataset.go === `view:${state.view}`));
    $('#viewSeg').hidden = L === 'evo' || L === 'chg';
    const alt = $('#altView');
    if (L === 'map') {
      alt.hidden = true;
      alt.innerHTML = '';
      map.removeAttribute('hidden'); // an SVG element has no hidden property
      $('#legend').hidden = false;
      if (lastLayout !== 'map' && vb) setView({ ...vb });
      lastLayout = L;
      updateMap();
      return;
    }
    lastLayout = L;
    map.setAttribute('hidden', '');
    alt.hidden = false;
    $('#modeSeg').hidden = true;
    $('#legend').hidden = L !== 'matrix';
    if (L === 'matrix') {
      renderLegend();
      renderMatrix();
    } else if (L === 'chg') renderChanges();
    else renderEvolution();
    alt.style.top = `${$('.map-toolbar').offsetHeight + 20}px`;
  }
  $('#altView').addEventListener('change', (e) => {
    if (e.target.dataset.opt === 'mxAll') {
      state.mxAll = e.target.checked;
      renderStage();
    } else if (e.target.dataset.opt === 'base') {
      go(state.sel, state.rel, state.view, 'chg', Number(e.target.value));
    }
  });
  // Filtering the clause-change table redraws its rows only, so the field keeps the focus.
  $('#altView').addEventListener('input', (e) => {
    if (e.target.dataset.opt !== 'chgFilter') return;
    state.chgFilter = e.target.value;
    const r = state.rel, b = baseOf(r);
    $('#chgRows').innerHTML = clauseTableRows(clauseTable(r, b), r, b);
  });
  // Crosshair: hovering a cell marks its row and column headers.
  let crossed = [];
  $('#altView').addEventListener('mouseover', (e) => {
    const td = e.target.closest('.mx td');
    crossed.forEach((x) => x.classList.remove('x'));
    crossed = [];
    if (!td) return;
    const table = td.closest('table');
    crossed = [td.parentElement.cells[0], table.tHead.rows[0].cells[td.cellIndex]].filter(Boolean);
    crossed.forEach((x) => x.classList.add('x'));
  });

  // ---------------------------------------------------------------- inspector

  const pgLink = (s, r, p, label) => {
    const u = pdf(s, r, p);
    return u ? `<a class="pg${p ? '' : ' cover'}" href="${esc(u)}" target="_blank" rel="noopener" title="Open TS ${s} v${relOf(s, r).v} in a new tab${p ? ` at page ${p}` : ''}">${label || (p ? `p.${p}` : 'PDF')} ↗</a>` : '';
  };
  // A release-exact citation for requirements and design reviews: spec, version, release, clause, title, page and link.
  const citation = (s, r, n, t, p) => {
    const v = relOf(s, r);
    return v ? `3GPP ${kindOf(s)} ${s} V${v.v} (Rel-${r})${n ? `, clause ${n}` : ''}${t ? ` "${t}"` : ''}${p ? `, p. ${p}` : ''}, ${pdf(s, r, p)}` : '';
  };
  const citeBtn = (s, r, n, t, p) => {
    const c = citation(s, r, n, t, p);
    return c ? `<button class="cite" type="button" data-cite="${esc(c)}" title="Copy citation: ${esc(c)}">Copy</button>` : '';
  };
  function copyCite(b) {
    const text = b.dataset.cite;
    const show = (label, ok) => {
      b.textContent = label;
      b.classList.toggle('ok', ok);
      setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('ok'); }, 1600);
    };
    // Where the clipboard API is refused, the citation is selected in a field and copied with the older copy command;
    // if that fails too, the field stays so that Ctrl+C copies it.
    const fallback = () => {
      const row = b.closest('.li, .cl');
      let box = row?.nextElementSibling?.classList.contains('cite-text') ? row.nextElementSibling : null;
      if (!box && row) {
        box = document.createElement('input');
        box.className = 'cite-text';
        box.readOnly = true;
        row.after(box);
      }
      if (!box) return show('Press Ctrl+C', false);
      box.value = text;
      box.focus();
      box.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      if (ok) { box.remove(); show('Copied', true); } else show('Press Ctrl+C', false);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => show('Copied', true), fallback);
    else fallback();
  }
  const specChip = (s) => `<a class="chip" data-go="spec:${s}" href="#" title="${esc(SPEC[s].t)}"><span class="n">${s}</span>${esc(shortTitle(SPEC[s].t)).slice(0, 48)}</a>`;
  const specChipShort = (s) => `<a class="chip" data-go="spec:${s}" href="#" title="${esc(SPEC[s].t)}"><span class="n">${s}</span></a>`;
  const extChip = (s) => `<a class="chip ext" href="${esc(etsiFolder(s))}" target="_blank" rel="noopener" title="Not in this atlas. Opens the ETSI folder for 3GPP ${kindOf(s)} ${s}"><span class="n">${s}</span>↗</a>`;
  // byId shows the function's own name (TWAN, NG-RAN) instead of its map label (Trusted, (R)AN).
  const nfChip = (id, byId = false) => {
    const n = NF.get(id);
    return `<a class="chip" data-go="nf:${esc(id)}" href="#" title="${esc(n.name)}"${hasNF(n) ? '' : ' style="opacity:.45"'}><span class="dot" style="--dc:${domColor(n.domain)}"></span><span class="n">${esc(byId ? n.id : n.label || n.id)}</span></a>`;
  };
  const nfIdChip = (id) => nfChip(id, true);
  const ifChip = (id) => `<a class="chip" data-go="if:${esc(id)}" href="#" title="${esc(IF.get(id).desc)}"${hasIF(IF.get(id)) ? '' : ' style="opacity:.45"'}><span class="n">${esc(id)}</span></a>`;
  const viewChips = (ids, go) => `<div class="chips views-chips">${ids.map((v) => `<a class="chip${v === state.view ? ' on' : ''}" data-go="${go(v)}" href="#" title="${esc(VIEW.get(v).title)}">${esc(VIEW.get(v).label)}</a>`).join('')}</div>`;
  // Long chip lists show the first part and fold the rest.
  const chipList = (chips, limit = 24) => (chips.length <= limit
    ? `<div class="chips">${chips.join('')}</div>`
    : `<div class="chips">${chips.slice(0, limit).join('')}</div><details class="more-chips"><summary>Show all ${chips.length}</summary><div class="chips" style="margin-top:6px">${chips.slice(limit).join('')}</div></details>`);

  function relStrip(has, label) {
    return `<div class="relstrip">${RELS.map((r) => {
      const v = has(r);
      return `<button class="${r === state.rel ? 'cur' : ''}${v ? '' : ' na'}" ${v ? `data-go="rel:${r}"` : 'disabled'} title="${v ? `Show Rel-${r}` : `Not in Rel-${r}`}"><b>R${r}</b><small>${v ? esc(label(r)) : '—'}</small></button>`;
    }).join('')}</div>`;
  }
  const sec = (title, count, body, color) => `<div class="sec"><div class="sec-h">${color ? `<span class="sw" style="--sw:${color}"></span>` : ''}${title}${count != null ? `<span class="count">${count}</span>` : ''}</div>${body}</div>`;

  function renderInspector() {
    const s = state.sel;
    const box = $('#inspector');
    if (s.type === 'spec') box.innerHTML = specView(s.id, s.c);
    else if (s.type === 'nf') box.innerHTML = nfView(s.id);
    else if (s.type === 'if') box.innerHTML = ifView(s.id);
    else box.innerHTML = homeView();
    box.scrollTop = 0;
    if (s.type === 'spec') initClauses(s.id);
  }

  function viewDocs(v) {
    return `<div class="docs">${v.docs.map((d) => `<div class="doc-row"><span>${esc(d.label)}</span><div class="chips">${d.specs.map(specChipShort).join('')}</div></div>`).join('')}</div>`;
  }

  function homeView() {
    const r = state.rel;
    const v = VIEW.get(state.view);
    const tries = ['slice admission', 'N4', 'S1-MME', 'Cx', 'SUCI', 'RRC', 'PDU session establishment', 'NR-Uu', 'CS fallback', 'AKMA'];
    return `<div class="home">
      <div class="insp-kicker">Overview · v${esc(D.meta.version)}</div>
      <h1>3GPP Spec Atlas</h1>
      <p>Explore how 3GPP functions, reference points and specifications fit together across 5GS, EPS, IMS, the 2G/3G core and the radio access, then open the exact page of the ETSI PDF for the release you work with.</p>
      <p class="note">The ${fmt(D.meta.catalogue)} specs of the maps are indexed in every release and searchable in full text. The other ${fmt(specIds.length - D.meta.catalogue)} TS of the 21 to 38 series are listed by series, with clause titles searchable where indexed.</p>
      <div class="stats">
        <div class="stat"><b>${specIds.length}</b><span>specifications</span></div>
        <div class="stat"><b>${D.nfs.filter((n) => !n.ghost).length} · ${D.ifs.length}</b><span>functions · reference points</span></div>
        <div class="stat"><b>${D.meta.pdfs}</b><span>ETSI PDFs indexed</span></div>
        <div class="stat"><b>${fmt(D.meta.clauses)}</b><span>clauses with page links</span></div>
      </div>
      <div class="card"><div class="insp-kicker">Map · ${esc(v.label)}</div>
        <div style="font-weight:600;margin:4px 0 2px">${esc(v.title)}</div>
        <p class="note" style="margin-top:2px">${esc(v.source)}</p>
        <div style="margin-top:10px">${viewDocs(v)}</div></div>
      ${v.concepts ? sec(`${esc(v.label)} concepts by release`, v.concepts.length, conceptList(v, r), 'var(--d-ntn)') : ''}
      ${v.background ? sec('Background studies (TR)', v.background.length, `<div class="list">${v.background.map((b) => `<a class="li" href="${esc(archiveUrl(b.spec))}" target="_blank" rel="noopener"><span class="n">${esc(b.spec)}</span><span class="t">${esc(b.title)}<small>Rel-${b.rel} study · 3GPP archive</small></span><span class="pg cover">↗</span></a>`).join('')}</div>
        <p class="note">Technical Reports are not published as ETSI PDFs with page links, so they open the 3GPP archive and have no clause index.</p>`) : ''}
      ${sec('Maps', VIEWS.length, viewChips(VIEWS.map((x) => x.id), (x) => `view:${x}`))}
      ${sec('4G ↔ 5G identifiers', null, `${idMapTable()}<p class="note">Each identifier opens a search for its definition (TS 23.003, TS 23.501). <a href="#" data-go="layout:evo">All 4G → 5G counterparts</a></p>`)}
      ${sec('Try a search', null, `<div class="try">${tries.map((t) => `<button class="chip" data-go="q:${esc(t)}">${esc(t)}</button>`).join('')}</div>`)}
      ${sec('How it works', null, `<ul>
        <li>Pick a map above the canvas, then click a function or reference point to see its specs, protocol stack and neighbours.</li>
        <li>Switch the canvas to <b>Matrix</b> to see which reference point joins each pair of functions, or to <b>4G → 5G</b> for the EPS and 2G/3G counterparts of 5GS functions, reference points and identifiers.</li>
        <li><b>Changes</b> lists what a release added over the one before: functions, reference points, new specifications, and for every spec the clauses added, removed, moved or retitled. Clauses new since the previous release are marked in each spec's clause list.</li>
        <li>Switch <b>Release</b> at the top: every link then opens the latest ETSI version within that release, and the maps show only what existed then.</li>
        <li>Page links open the ETSI PDF online at the clause. ${indexNote(r)}</li>
        <li>Press <kbd>Ctrl</kbd> <kbd>K</kbd> or <kbd>/</kbd> to search, <kbd>[</kbd> and <kbd>]</kbd> to go back and forward.</li></ul>`)}
    </div>`;
  }

  // A map's key concepts grouped by the release that introduced them, each opening
  // its defining clause in the chosen release.
  function conceptList(v, r) {
    const rels = [...new Set(v.concepts.map((c) => c.since))].sort();
    const row = (c) => {
      const a = c.a[r];
      return `<div class="li"${a ? ` data-go="spec:${a.s}#${esc(a.n)}"` : ''}><span class="t"><b>${esc(c.term)}</b><small>${esc(c.desc)}</small>
        <small class="mono">${a ? `TS ${a.s} §${esc(a.n)}` : `From Rel-${c.since}`} · ${esc(c.area)}</small></span>${a ? citeBtn(a.s, r, a.n, a.t, a.p) + pgLink(a.s, r, a.p) : `<span class="pg cover">R${c.since}</span>`}</div>`;
    };
    return rels.map((x) => `<div class="concept-rel"><span class="badge${x <= r ? ' accent' : ''}">Rel-${x}</span><small>${x <= r ? 'introduced' : `not in Rel-${r}`}</small></div>
      <div class="list">${v.concepts.filter((c) => c.since === x).map(row).join('')}</div>`).join('');
  }

  // EPS identifiers and their 5GS counterparts (TS 23.003, TS 23.501 clause 5.9).
  const ID_MAP = [['IMSI', 'SUPI'], ['NAI', 'SUPI'], ['', 'SUCI'], ['IMEI', 'PEI'], ['GUTI', '5G-GUTI'], ['APN', 'DNN'],
    ['ECGI', 'NCGI'], ['ECI', 'NCI'], ['MSISDN', 'GPSI'], ['External Identifier', 'GPSI'], ['', 'S-NSSAI']];

  // Stage 1 → 2 → 3 neighbours of a spec, found through its references.
  function stageChain(id, r) {
    const st = SPEC[id].st;
    const stageOf = (s) => SPEC[s]?.st;
    const out = { 'Stage 1': new Set(), 'Stage 2': new Set(), 'Stage 3': new Set() };
    if (!out[st]) return null;
    out[st].add(id);
    const refs = (s) => (refsOf(s, r) || refsOf(s, D.meta.baseline) || []).filter((x) => SPEC[x]);
    const by = (s) => referencedBy(s, r);
    if (st === 'Stage 3') {
      for (const x of refs(id)) if (stageOf(x) === 'Stage 2') out['Stage 2'].add(x);
      for (const x of out['Stage 2']) for (const y of refs(x)) if (stageOf(y) === 'Stage 1') out['Stage 1'].add(y);
    } else if (st === 'Stage 2') {
      for (const x of refs(id)) if (stageOf(x) === 'Stage 1') out['Stage 1'].add(x);
      for (const x of by(id)) if (stageOf(x) === 'Stage 3') out['Stage 3'].add(x);
    } else {
      for (const x of by(id)) if (stageOf(x) === 'Stage 2') out['Stage 2'].add(x);
    }
    const col = (k) => {
      const list = [...out[k]].sort();
      return `<div class="col${k === st ? ' cur' : ''}"><h4>${k}</h4>${list.length ? chipList(list.filter((x) => x !== id || k !== st).map(specChipShort).concat(k === st ? [`<span class="chip" style="cursor:default"><span class="n">${id}</span></span>`] : []), 10) : '<div class="empty">—</div>'}</div>`;
    };
    if (out['Stage 1'].size + out['Stage 2'].size + out['Stage 3'].size <= 1) return null;
    return `<div class="chain">${col('Stage 1')}${col('Stage 2')}${col('Stage 3')}</div>`;
  }

  function specView(id, clause) {
    const s = SPEC[id], r = state.rel, v = s.rel[r], t = tocOf(id, r);
    const g = GROUP.get(s.g);
    const intro = firstRel(id);
    let h = `<div class="insp-kicker">${esc(AREA.get(g?.area)?.label || '')} · ${esc(g?.label || '')}</div>
      <div class="insp-title"><span class="big">${kindOf(id)} ${id}</span></div>
      <div class="insp-sub">${esc(s.t)}</div>
      <div class="badges">${s.st ? `<span class="badge accent">${esc(s.st)}</span>` : ''}${s.wg ? `<span class="badge">${esc(s.wg)}</span>` : ''}<span class="badge mono">${esc(s.etsi)}</span></div>
      ${relStrip((x) => s.rel[x], (x) => s.rel[x].v)}`;
    if (state.notice) h += `<div class="card"><span class="badge warn">Release changed</span><p class="note">${esc(state.notice)}</p></div>`;
    if (v) {
      h += `<div class="card"><div class="card-row">
          <span class="meta">Rel-${r} · <b>v${v.v}</b>${v.d ? ` · ${v.d}` : ''}${v.pg ? ` · ${v.pg} pages` : ''}</span></div>
          <div class="card-row" style="margin-top:10px">
            <a class="btn primary" href="${esc(v.u)}" target="_blank" rel="noopener">Open PDF ↗</a>
            <a class="btn" href="${esc(s.f)}" target="_blank" rel="noopener" title="All versions published by ETSI">ETSI versions ↗</a>
            <a class="btn" href="${esc(archiveUrl(id))}" target="_blank" rel="noopener" title="3GPP archive of this spec">3GPP ↗</a></div>
          <p class="note">${t ? `${fmt(t.length)} bookmarks indexed · page links open this exact version.${inText.has(id) ? '' : ' Search finds its clause titles; its text is not in the full-text index.'}` : `No clause index for Rel-${r}. The PDF opens at the cover; use its bookmarks panel to reach a clause.`}</p>
          ${changeNote(id, r)}
        </div>`;
    } else {
      const have = RELS.filter((x) => s.rel[x]);
      const target = intro > r ? have[0] : have[have.length - 1];
      h += `<div class="card"><span class="badge warn">Not in Rel-${r}</span><p class="note">${intro ? `TS ${id} is ${intro > r ? 'first' : 'last'} published by ETSI for Rel-${target}.` : 'No ETSI publication found for Rel-15 to Rel-19.'}</p>
        ${intro ? `<div class="card-row" style="margin-top:8px"><button class="btn" data-go="rel:${target}">Show Rel-${target}</button></div>` : ''}</div>`;
    }
    const vs = [...(specViews[id] || [])];
    if (vs.length) h += sec('On the maps', vs.length, viewChips(vs, (x) => `spec:${id}@${x}`), 'var(--r-arch)');
    const u = specUse[id];
    if (u) h += sec('In the architecture', u.nfs.length + u.ifs.length, chipList([...u.nfs.map(nfChip), ...u.ifs.map(ifChip)], 30), 'var(--r-arch)');
    const chain = stageChain(id, r);
    if (chain) h += sec('Stage chain', null, chain);
    const c = baseOf(r) != null && relOf(id, baseOf(r)) ? diffCounts(id, baseOf(r), r) : null;
    const key = c && !c[5] && (c[0] || c[2]) ? `<p class="note"><i class="nw"></i> new since Rel-${baseOf(r)}${c[2] ? ' · <i class="nw mv"></i> moved' : ''}</p>` : '';
    if (v && t) h += sec('Clauses', fmt(t.length), `<div class="clause-filter"><input id="clauseFilter" type="search" placeholder="Filter clauses by number or title" value="${esc(state.clauseFilter)}"></div><div class="clauses" id="clauses"></div>${key}`);

    const ownRefs = refsOf(id, r);
    const refRel = ownRefs ? r : RELS.slice().reverse().find((x) => refsOf(id, x));
    const refs = ownRefs || (refRel ? refsOf(id, refRel) : null);
    if (refs) {
      const inAtlas = refs.filter((x) => SPEC[x]).sort();
      const other = refs.filter((x) => !SPEC[x]).sort();
      h += sec(`References${refRel !== r ? ` <span style="text-transform:none;letter-spacing:0">(from Rel-${refRel})</span>` : ''}`, `${refs.length} · ${inAtlas.length} in atlas`,
        `${inAtlas.length ? chipList(inAtlas.map(specChip), 16) : '<span class="empty">None in this atlas.</span>'}
        ${other.length ? `<details style="margin-top:8px"><summary class="note" style="cursor:pointer">${other.length} other specifications</summary><div class="chips" style="margin-top:8px">${other.map(extChip).join('')}</div></details>` : ''}`, 'var(--r-out)');
    }
    const by = referencedBy(id, r).sort();
    h += sec('Referenced by', by.length, by.length ? `${chipList(by.map(specChip), 16)}${indexedCount(r) < publishedCount(r) ? `<p class="note">Among the ${indexedCount(r)} specs indexed for Rel-${r}.</p>` : ''}` : '<div class="empty">No indexed spec in this release references it.</div>', 'var(--r-in)');
    const fam = g ? g.specs.filter((x) => x !== id) : [];
    if (fam.length) h += sec(`Same group · ${esc(g.label)}`, fam.length, chipList(fam.map(specChipShort), 40));
    if (v && v.all?.length > 1) {
      h += `<details class="sec"><summary class="sec-h" style="cursor:pointer">All Rel-${r} versions on ETSI <span class="count">${v.all.length}</span></summary>
        <div class="chips">${v.all.slice().reverse().map((x) => `<a class="chip${x === v.v ? '' : ' ext'}" href="${esc(versionUrl(id, x))}" target="_blank" rel="noopener"><span class="n">v${x}</span>${x === v.v ? 'latest' : ''}</a>`).join('')}</div>
        <p class="note">Page links are computed for the latest version only.</p></details>`;
    }
    return h;
  }

  // One line on the clause changes since the compared release, with a link to the full list.
  function changeNote(id, r) {
    const b = baseOf(r);
    if (b == null || !relOf(id, r)) return '';
    const link = state.layout === 'chg' ? '' : ' <a href="#" data-go="layout:chg">Show changes</a>';
    if (!relOf(id, b)) return firstRel(id) > b ? `<p class="note">First published for Rel-${firstRel(id)}.${link}</p>` : '';
    const c = diffCounts(id, b, r);
    if (!c) return '';
    if (c[5]) return `<p class="note">Since Rel-${b}: the PDF bookmarks changed shape, so the clauses are not compared.${link}</p>`;
    const parts = [[c[0], 'added'], [c[1] + c[4], 'removed'], [c[2], 'moved'], [c[3], 'retitled']].filter(([n]) => n).map(([n, l]) => `${fmt(n)} ${l}`);
    return `<p class="note">Clauses since Rel-${b}: ${parts.length ? parts.join(' · ') : 'none added, removed or renamed'}.${link}</p>`;
  }

  function clauseRows(id) {
    const t = tocOf(id);
    // Clauses new or moved since the compared release are marked.
    const b = baseOf();
    const d = b != null && relOf(id, b) ? specDiff(id, b, state.rel) : null;
    const fresh = new Set(), was = new Map();
    if (d && !d.shape) {
      const z = D.toc[id];
      for (const x of d.added) fresh.add(z.c[x.i][0]);
      for (const [x, y] of d.moved) was.set(z.c[y.i][0], z.c[x.i][0]);
    }
    const f = state.clauseFilter.trim().toLowerCase();
    const focus = state.sel.c;
    const out = [];
    const stack = [];
    const show = new Array(t.length).fill(false);
    const hasKids = (i) => i + 1 < t.length && t[i + 1][3] > t[i][3];
    const parents = [];
    for (let i = 0; i < t.length; i++) {
      while (stack.length && t[stack[stack.length - 1]][3] >= t[i][3]) stack.pop();
      parents[i] = stack.slice();
      stack.push(i);
    }
    const key = (i) => `${id}|${state.rel}|${t[i][0] || i}`;
    if (focus) {
      const fi = t.findIndex((x) => x[0] === focus);
      if (fi >= 0) for (const p of parents[fi]) state.expanded.add(key(p));
    }
    if (f) {
      const words = f.split(/\s+/);
      t.forEach((row, i) => {
        const text = `${row[0]} ${row[1]}`.toLowerCase();
        if (words.every((w) => text.includes(w))) {
          show[i] = true;
          for (const p of parents[i]) show[p] = true;
        }
      });
    } else {
      t.forEach((row, i) => { show[i] = parents[i].every((p) => state.expanded.has(key(p))); });
    }
    const mark = (s) => {
      let x = esc(s);
      if (f) for (const w of f.split(/\s+/).filter(Boolean)) x = x.replace(new RegExp(`(${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'), '<mark>$1</mark>');
      return x;
    };
    let shown = 0;
    for (let i = 0; i < t.length; i++) {
      if (!show[i]) continue;
      if (++shown > 1500) break;
      const [n, title, p, d] = t[i];
      const open = f || state.expanded.has(key(i));
      out.push(`<div class="cl${focus && n === focus ? ' focus' : ''}" style="--ind:${d}" data-i="${i}" data-c="${esc(n)}">
        ${hasKids(i) && !f ? `<button class="tw" aria-label="${open ? 'Collapse' : 'Expand'}">${open ? '▾' : '▸'}</button>` : '<span></span>'}
        <span class="cn">${mark(n || '·')}${fresh.has(n) ? `<i class="nw" title="New since Rel-${b}"></i>` : was.has(n) ? `<i class="nw mv" title="§${esc(was.get(n))} in Rel-${b}"></i>` : ''}</span><span class="ct" title="${esc(title)}">${mark(title)}</span>${focus && n === focus ? `<span class="cl-end">${citeBtn(id, state.rel, n, title, p)}${pgLink(id, state.rel, p)}</span>` : pgLink(id, state.rel, p)}</div>`);
    }
    return out.join('') || '<div class="empty" style="padding:10px">No clause matches.</div>';
  }

  function initClauses(id) {
    const box = $('#clauses');
    if (!box) return;
    const t = tocOf(id);
    const draw = () => {
      box.innerHTML = clauseRows(id);
      const fo = $('.cl.focus', box);
      if (fo) box.scrollTop = fo.offsetTop - box.clientHeight / 2;
    };
    draw();
    $('#clauseFilter').addEventListener('input', (e) => {
      state.clauseFilter = e.target.value;
      box.innerHTML = clauseRows(id);
    });
    box.addEventListener('click', (e) => {
      if (e.target.closest('a, .cite, .cite-text')) return;
      const row = e.target.closest('.cl');
      if (!row) return;
      const i = Number(row.dataset.i);
      if (e.target.closest('.tw')) {
        const k = `${id}|${state.rel}|${t[i][0] || i}`;
        if (state.expanded.has(k)) state.expanded.delete(k);
        else state.expanded.add(k);
        const top = box.scrollTop;
        box.innerHTML = clauseRows(id);
        box.scrollTop = top;
        return;
      }
      if (t[i][0]) go({ type: 'spec', id, c: t[i][0] });
    });
  }

  function anchorLine(a, r) {
    if (!a) return '';
    return `<div class="li" data-go="spec:${a.s}${a.n ? '#' + esc(a.n) : ''}"><span class="n">${a.s}</span><span class="t">${a.n ? `§${esc(a.n)} ` : ''}${esc(a.t || '')}<small>${esc(shortTitle(SPEC[a.s]?.t || ''))}</small></span>${citeBtn(a.s, r, a.n, a.t, a.p)}${pgLink(a.s, r, a.p)}</div>`;
  }
  const specRows = (list, r) => `<div class="list">${list.map((s) => `<div class="li" data-go="spec:${s}"><span class="n">${s}</span><span class="t">${esc(shortTitle(SPEC[s].t))}<small>${esc(SPEC[s].st)}${SPEC[s].wg ? ' · ' + esc(SPEC[s].wg) : ''}</small></span>${relOf(s, r) ? pgLink(s, r, 0, `v${relOf(s, r).v}`) : '<span class="pg cover">—</span>'}</div>`).join('')}</div>`;

  function nfView(id) {
    const n = NF.get(id), r = state.rel;
    const present = hasNF(n);
    const a = n.anchors[r];
    const fallbackSpec = Object.values(n.anchors)[0]?.s;
    let h = `<div class="insp-kicker"><span class="dot" style="--dc:${domColor(n.domain)}"></span>Network function · ${esc(DOMAIN.get(n.domain)?.label || '')}</div>
      <div class="insp-title"><span class="big">${esc(n.label || n.id)}</span></div>
      <div class="insp-sub">${esc(n.name)}</div>
      <div class="badges"><span class="badge accent">${sinceText(n)}</span>${n.svc ? `<span class="badge mono">${esc(n.svc)}</span>` : ''}${n.sub ? `<span class="badge">${esc(n.sub)}</span>` : ''}</div>
      ${relStrip((x) => x >= n.since, () => 'yes')}`;
    if (!present) {
      h += `<div class="card"><span class="badge warn">Not in Rel-${r}</span><p class="note">${esc(n.label || n.id)} is introduced in Rel-${n.since}.</p><div class="card-row" style="margin-top:8px"><button class="btn" data-go="rel:${n.since}">Show Rel-${n.since}</button></div></div>`;
    }
    if (n.views.length) h += sec('On the maps', n.views.length, viewChips(n.views, (x) => `nf:${id}@${x}`), 'var(--r-arch)');
    if (n.cp?.length) h += sec('Other-generation counterpart', n.cp.length, `<div class="chips">${n.cp.map(nfChip).join('')}</div>`);
    h += sec('Defined in', null, a ? `<div class="list">${anchorLine(a, r)}</div>` : `<div class="empty">${fallbackSpec && relOf(fallbackSpec, r) ? `No clause index for TS ${fallbackSpec} in Rel-${r}. ${pgLink(fallbackSpec, r, 0, 'Open PDF')}` : 'No defining clause in this release.'}</div>`);
    if (n.specs?.length) h += sec('Specifications', n.specs.length, specRows(n.specs, r), 'var(--r-arch)');
    const ifs = [...(nfIfs[id] || [])].map((i) => IF.get(i)).sort(byIfOrder);
    if (ifs.length) {
      const rows = ifs.map((i) => {
        const peers = i.links.filter(([a2, b]) => a2 === id || b === id).map(([a2, b]) => (a2 === id ? b : a2)).map((p) => (p === '*' ? 'any NF' : p === id ? `${n.label || id} (peer)` : NF.get(p)?.label || p));
        return `<div class="li" data-go="if:${esc(i.id)}"${hasIF(i) ? '' : ' style="opacity:.45"'}><span class="n">${esc(i.id)}</span><span class="t">↔ ${esc([...new Set(peers)].join(', '))}<small>${i.specs.length ? i.specs.slice(0, 4).map((s) => 'TS ' + s).join(' · ') : esc(i.desc)}</small></span>${i.since > r ? `<span class="badge">R${i.since}</span>` : ''}</div>`;
      });
      h += sec('Reference points', ifs.filter((i) => hasIF(i)).length, `<div class="list">${rows.join('')}</div>`, 'var(--r-out)');
    }
    // Connections without an interface name (NTN Gateway to the gNB), each with the clause whose figure draws it.
    const conns = VIEWS.flatMap((v) => (v.connections || []).flatMap((c) => c.links.filter((l) => l.includes(id)).map((l) => ({ c, peer: l[0] === id ? l[1] : l[0] }))));
    if (conns.length) {
      const on = ({ c, peer }) => connOn(c) && present && hasNF(NF.get(peer));
      const rows = conns.map((x) => {
        const ca = x.c.a[r];
        return `<div class="li"${ca ? ` data-go="spec:${ca.s}#${esc(ca.n)}"` : ''} title="${esc(x.c.desc)}"${on(x) ? '' : ' style="opacity:.45"'}><span class="n">—</span><span class="t">↔ ${esc(NF.get(x.peer)?.label || x.peer)}<small>Not a 3GPP interface${ca ? ` · TS ${ca.s} §${esc(ca.n)}` : ''}</small></span>${ca ? citeBtn(ca.s, r, ca.n, ca.t, ca.p) + pgLink(ca.s, r, ca.p) : `<span class="badge">R${x.c.since}</span>`}</div>`;
      });
      h += sec('Other connections', conns.filter(on).length, `<div class="list">${rows.join('')}</div>`, 'var(--r-out)');
    }
    return h;
  }

  function stackView(i, r) {
    return `<div class="stack">${i.stack.map(([layer, ...ss]) => `<div class="layer"><b>${esc(layer)}</b><div class="chips">${ss.map((s) => `<a class="chip" data-go="spec:${s}" href="#" title="${esc(SPEC[s]?.t || '')}"${relOf(s, r) ? '' : ' style="opacity:.45"'}><span class="n">${s}</span></a>`).join('')}</div></div>`).join('')}</div>`;
  }

  function ifView(id) {
    const i = IF.get(id), r = state.rel;
    const a = i.anchors[r];
    const plane = { cp: 'Control plane', up: 'User plane', sbi: 'Service-based', air: 'Radio interface', app: 'Application level' }[i.plane];
    let h = `<div class="insp-kicker">Reference point · ${plane}</div>
      <div class="insp-title"><span class="big">${esc(id)}</span></div>
      <div class="insp-sub">${esc(i.desc || i.links.map(([x, y]) => `${x} – ${y}`).join(', '))}</div>
      <div class="badges"><span class="badge accent">${sinceText(i)}</span>${i.protocol ? `<span class="badge">${esc(i.protocol)}</span>` : i.plane === 'sbi' ? '<span class="badge">HTTP/2 · JSON (SBI)</span>' : ''}${i.draw === false ? '<span class="badge" title="Shares the drawn line of a related reference point">not drawn separately</span>' : ''}</div>
      ${relStrip((x) => x >= i.since, () => 'yes')}`;
    if (!hasIF(i)) h += `<div class="card"><span class="badge warn">Not in Rel-${r}</span><p class="note">${esc(id)} is introduced in Rel-${i.since}.</p><div class="card-row" style="margin-top:8px"><button class="btn" data-go="rel:${i.since}">Show Rel-${i.since}</button></div></div>`;
    if (i.views.length) h += sec('On the maps', i.views.length, viewChips(i.views, (x) => `if:${id}@${x}`), 'var(--r-arch)');
    h += sec('Defined in', null, a ? `<div class="list">${anchorLine(a, r)}</div>` : '<div class="empty">No defining clause indexed for this release.</div>');
    const ends = [...new Set(i.links.flat())].filter((e) => e !== '*');
    h += sec('Endpoints', null, `<div class="chips">${ends.map(nfChip).join('')}${i.links.some((l) => l[1] === '*') ? '<span class="chip">any NF</span>' : ''}</div>`, 'var(--r-arch)');
    if (i.stack?.length) h += sec('Protocol stack', i.stack.length, stackView(i, r), 'var(--r-out)');
    if (i.cp.length || i.cpText) h += sec('Other-generation counterpart', i.cp.length || null, i.cp.length ? `<div class="chips">${i.cp.map(ifChip).join('')}</div>` : `<div class="empty">${esc(i.cpText)}</div>`);
    if (i.related?.length) h += sec('Related reference points', i.related.length, `<div class="chips">${i.related.map(ifChip).join('')}</div>`);
    const list = ifSpecs(i);
    if (list.length) h += sec('Specifications', list.length, specRows(list, r), 'var(--r-out)');
    const shared = D.ifs.filter((o) => o.id !== id && o.specs.some((s) => i.specs.includes(s))).map((o) => o.id);
    if (shared.length) h += sec('Shares a specification with', shared.length, chipList(shared.map(ifChip), 30));
    return h;
  }

  // ---------------------------------------------------------------- relations graph

  const graph = $('#graph');
  function renderGraph() {
    graph.innerHTML = '';
    const W = graph.clientWidth || 800, H = graph.clientHeight || 200;
    graph.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const s = state.sel, r = state.rel;
    if (s.type === 'home') return drawHubs(W, H);
    let center, left, right, mid;
    if (s.type === 'spec') {
      center = `TS ${s.id}`;
      const refs = (refsOf(s.id, r) || []).filter((x) => SPEC[x]);
      left = { label: 'References', color: 'var(--r-out)', items: refs.map((x) => ({ label: x, go: `spec:${x}`, title: SPEC[x].t, w: referencedBy(x, r).length })) };
      right = { label: 'Referenced by', color: 'var(--r-in)', items: referencedBy(s.id, r).map((x) => ({ label: x, go: `spec:${x}`, title: SPEC[x].t, w: referencedBy(x, r).length })) };
      const u = specUse[s.id] || { nfs: [], ifs: [] };
      mid = { label: 'Architecture', color: 'var(--r-arch)', items: [...u.nfs.map((x) => ({ label: NF.get(x).label || x, go: `nf:${x}`, title: NF.get(x).name })), ...u.ifs.map((x) => ({ label: x, go: `if:${x}`, title: IF.get(x).desc }))] };
      $('#graphTitle').textContent = `TS ${s.id} · ${shortTitle(SPEC[s.id].t)} · Rel-${r}`;
    } else if (s.type === 'nf') {
      const n = NF.get(s.id);
      center = n.label || n.id;
      left = { label: 'Specifications', color: 'var(--r-out)', items: (n.specs || []).map((x) => ({ label: x, go: `spec:${x}`, title: SPEC[x].t })) };
      const peers = [];
      for (const iid of nfIfs[s.id] || []) {
        const i = IF.get(iid);
        if (!hasIF(i)) continue;
        for (const [a, b] of i.links) {
          if (a !== s.id && b !== s.id) continue;
          const p = a === s.id ? b : a;
          if (p === '*' || p === s.id) continue;
          peers.push({ label: `${NF.get(p).label || p}`, sub: iid, go: `nf:${p}`, title: `${iid}: ${i.desc}` });
        }
      }
      right = { label: 'Peers', color: 'var(--r-arch)', items: peers };
      mid = { label: 'Reference points', color: 'var(--r-in)', items: [...(nfIfs[s.id] || [])].filter((x) => hasIF(IF.get(x))).map((x) => ({ label: x, go: `if:${x}`, title: IF.get(x).desc })) };
      $('#graphTitle').textContent = `${n.label || n.id} · ${n.name} · Rel-${r}`;
    } else {
      const i = IF.get(s.id);
      center = s.id;
      left = { label: 'Specifications', color: 'var(--r-out)', items: ifSpecs(i).map((x) => ({ label: x, go: `spec:${x}`, title: SPEC[x].t })) };
      right = { label: 'Endpoints', color: 'var(--r-arch)', items: [...new Set(i.links.flat())].filter((x) => x !== '*').map((x) => ({ label: NF.get(x).label || x, go: `nf:${x}`, title: NF.get(x).name })) };
      const rel = [...i.cp, ...(i.related || [])];
      mid = rel.length
        ? { label: 'Related & counterpart', color: 'var(--r-in)', items: [...new Set(rel)].map((x) => ({ label: x, go: `if:${x}`, title: IF.get(x).desc })) }
        : { label: 'Shares a spec with', color: 'var(--r-in)', items: D.ifs.filter((o) => o.id !== s.id && o.specs.some((x) => i.specs.includes(x))).map((o) => ({ label: o.id, go: `if:${o.id}`, title: o.desc })) };
      $('#graphTitle').textContent = `${s.id} · ${i.desc} · Rel-${r}`;
    }
    drawEgo(W, H, center, left, right, mid);
  }

  function pill(parent, x, y, w, h, label, cls, go, title) {
    const g = el('g', { class: `g-node ${cls || ''}`, transform: `translate(${x},${y})` }, parent);
    if (go) g.dataset.go = go;
    el('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: h / 2 }, g);
    el('text', {}, g).textContent = label;
    if (title) el('title', {}, g).textContent = title;
    return g;
  }

  function drawEgo(W, H, center, left, right, mid) {
    const cx = W / 2, cy = Math.max(46, H * 0.36);
    const gE = el('g', {}, graph), gN = el('g', {}, graph);
    const PH = 20, ROW = 25, top = 30;
    const rows = Math.max(1, Math.floor((H - top - 10) / ROW));
    const colW = 74;
    const sideW = cx - 90 - 24;
    const maxCols = Math.max(1, Math.floor(sideW / (colW + 8)));
    const side = (sec, dir) => {
      if (!sec?.items.length) return;
      const items = sec.items.slice().sort((a, b) => (b.w || 0) - (a.w || 0));
      const cap = rows * maxCols;
      const shown = items.length > cap ? items.slice(0, cap - 1) : items;
      el('text', { x: dir < 0 ? 16 : W - 16, y: 16, class: 'g-sector', 'text-anchor': dir < 0 ? 'start' : 'end', fill: sec.color }, gN).textContent = `${sec.label} · ${items.length}`;
      const placed = shown.map((it, k) => ({ it, col: Math.floor(k / rows), row: k % rows }));
      if (items.length > cap) placed.push({ it: { label: `+${items.length - shown.length}`, more: true }, col: Math.floor(shown.length / rows), row: shown.length % rows });
      const nCols = Math.max(1, Math.ceil(placed.length / rows));
      for (const p of placed) {
        const colX = dir < 0 ? 16 + colW / 2 + p.col * (colW + 8) : W - 16 - colW / 2 - p.col * (colW + 8);
        const perCol = Math.min(rows, placed.length - p.col * rows);
        const y = top + 4 + PH / 2 + p.row * ROW + Math.max(0, (rows - perCol) * ROW) / 2;
        if (!p.it.more) {
          const x1 = dir < 0 ? colX + colW / 2 : colX - colW / 2, x2 = dir < 0 ? cx - 56 : cx + 56;
          el('path', { d: `M${x1},${y} C${(x1 + x2) / 2},${y} ${(x1 + x2) / 2},${cy} ${x2},${cy}`, class: 'g-edge', stroke: sec.color, opacity: p.col === nCols - 1 ? 0.55 : 0.25 }, gE);
        }
        pill(gN, colX, y, colW, PH, p.it.sub ? `${p.it.label}·${p.it.sub}` : p.it.label, p.it.more ? 'more' : '', p.it.go, p.it.title);
      }
    };
    side(left, -1);
    side(right, 1);
    if (mid?.items.length) {
      const per = 3;
      const items = mid.items.slice(0, per * 2);
      const y0 = cy + 46;
      el('text', { x: cx, y: Math.min(H - 6, y0 + (items.length > per ? 2 : 1) * 26 + 4), class: 'g-sector', 'text-anchor': 'middle', fill: mid.color }, gN).textContent = `${mid.label} · ${mid.items.length}`;
      items.forEach((it, k) => {
        const row = Math.floor(k / per), inRow = Math.min(per, items.length - row * per), col = k % per;
        const x = cx + (col - (inRow - 1) / 2) * 62, y = y0 + row * 26;
        el('path', { d: `M${cx},${cy + 15} C${cx},${(cy + y) / 2} ${x},${(cy + y) / 2} ${x},${y - 10}`, class: 'g-edge', stroke: mid.color }, gE);
        pill(gN, x, y, 56, 20, it.label, '', it.go, it.title);
      });
    }
    pill(gN, cx, cy, Math.max(96, center.length * 8.5 + 24), 30, center, 'center');
  }

  function drawHubs(W, H) {
    const r = state.rel;
    const rows = specIds.map((s) => [s, referencedBy(s, r).length]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    $('#graphTitle').textContent = `Most referenced specifications among the ${indexedCount(r)} indexed for Rel-${r}`;
    const g = el('g', { class: 'bars' }, graph);
    const per = Math.max(1, Math.floor((H - 16) / 22));
    const cols = W > 900 ? 2 : 1;
    const colW = (W - 32 - (cols - 1) * 24) / cols;
    const max = rows[0]?.[1] || 1;
    rows.slice(0, per * cols).forEach(([s, n], k) => {
      const col = Math.floor(k / per), row = k % per;
      const x = 16 + col * (colW + 24), y = 10 + row * 22;
      const b = el('g', {}, g);
      b.dataset.go = `spec:${s}`;
      el('text', { x, y: y + 12 }, b).textContent = s;
      const bx = x + 58, bw = colW - 58 - 240;
      el('rect', { x: bx, y: y + 3, width: Math.max(40, bw), height: 12, rx: 3, class: 'bg' }, b);
      el('rect', { x: bx, y: y + 3, width: Math.max(4, Math.max(40, bw) * (n / max)), height: 12, rx: 3, class: 'fg' }, b);
      el('text', { x: bx + Math.max(40, bw) + 8, y: y + 12, class: 'bt' }, b).textContent = `${n} · ${shortTitle(SPEC[s].t).slice(0, 34)}`;
      el('title', {}, b).textContent = `TS ${s} is referenced by ${n} indexed specs`;
    });
  }

  // ---------------------------------------------------------------- status

  function renderStatus() {
    const s = state.sel;
    const c = ['<a href="#" data-go="home">Atlas</a>', state.layout === 'evo' ? '<a href="#" data-go="layout:evo">4G → 5G</a>'
      : state.layout === 'chg' ? `<a href="#" data-go="layout:chg">Rel-${state.rel} changes</a>`
      : `<a href="#" data-go="view:${state.view}">${esc(VIEW.get(state.view).label)}${state.layout === 'matrix' ? ' matrix' : ''}</a>`];
    if (s.type === 'spec') {
      const g = GROUP.get(SPEC[s.id].g);
      c.push(esc(AREA.get(g?.area)?.label || ''), esc(g?.label || ''), `<a href="#" data-go="spec:${s.id}">TS ${s.id}</a>`);
      if (s.c) c.push(`§${esc(s.c)}`);
    } else if (s.type === 'nf') {
      c.push('Functions', esc(DOMAIN.get(NF.get(s.id).domain)?.label || ''), esc(NF.get(s.id).label || s.id));
    } else if (s.type === 'if') {
      c.push('Reference points', esc(s.id));
    }
    $('#crumbs').innerHTML = c.join('<span class="sep">›</span>');
    $('#statusMeta').textContent = `v${D.meta.version} · Rel-${state.rel} · snapshot ${D.meta.snapshot} · ${D.meta.pdfs} ETSI PDFs · ${fmt(D.meta.clauses)} clauses`;
  }

  // ---------------------------------------------------------------- search

  const stem = (w) => (w.length > 3 && /[a-z]s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
  function tokens(s) {
    const out = [];
    for (let w of String(s).toLowerCase().split(/[^a-z0-9.\-]+/)) {
      w = w.replace(/^[.\-]+|[.\-]+$/g, '');
      if (!w) continue;
      out.push(stem(w));
      if (w.includes('-')) for (const p of w.split('-')) if (p) out.push(stem(p));
    }
    return out;
  }
  const textOf = (s) => ` ${tokens(s).join(' ')} `;
  const hasTok = (x, t) => x.includes(' ' + t);

  const TERM = new Map();
  const EXPANSION = [];
  for (const [abbr, exp, specs] of D.terms) {
    const k = abbr.toLowerCase();
    if (!TERM.has(k)) TERM.set(k, { abbr, exp, specs });
    const et = tokens(exp);
    if (et.length >= 2) EXPANSION.push([` ${et.join(' ')} `, k]);
  }

  // The numbered clauses of a release with an index of their title words: `words` maps a
  // word to the entries whose title has it, and "#" + clause number to that clause. The
  // entries of a spec are contiguous, from range[s][0] to range[s][1].
  const clauseIdx = {};
  function clauseIndex(r) {
    if (clauseIdx[r]) return clauseIdx[r];
    const list = [], range = new Map(), words = new Map();
    const add = (w, k) => { const l = words.get(w); if (!l) words.set(w, [k]); else if (l[l.length - 1] !== k) l.push(k); };
    for (const s of specIds) {
      const t = tocOf(s, r);
      if (!t) continue;
      const from = list.length;
      for (const row of t) {
        if (!row[0]) continue;
        const k = list.length;
        const x = textOf(row[1]);
        list.push({ s, n: row[0], t: row[1], p: row[2], d: row[3], x });
        for (const w of x.split(' ')) if (w) add(w, k);
        add('#' + row[0], k);
      }
      range.set(s, [from, list.length]);
    }
    return (clauseIdx[r] = { list, range, words, vocab: [...words.keys()].sort() });
  }
  // Entries with a title word that starts with t (or, for a number, a clause number that does).
  function entriesFor(ix, t) {
    const lists = [];
    const scan = (pre) => {
      const v = ix.vocab;
      let lo = 0, hi = v.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (v[mid] < pre) lo = mid + 1; else hi = mid; }
      for (let k = lo; k < v.length && v[k].startsWith(pre); k++) lists.push(ix.words.get(v[k]));
    };
    scan(t);
    if (/^\d+(\.\d+)*$/.test(t)) scan('#' + t);
    return lists;
  }
  // Clause entries that match every word of one of the query variants, with their best score.
  function titleHits(ix, vs) {
    const best = new Map();
    for (const v of vs) {
      // Start from the word with the fewest entries and check the others on each entry.
      let seed = null, size = Infinity;
      for (const t of v) {
        const lists = entriesFor(ix, t);
        const n = lists.reduce((a, l) => a + l.length, 0);
        if (n < size) { seed = lists; size = n; }
      }
      if (!size) continue;
      const seen = new Set();
      for (const l of seed) {
        for (const k of l) {
          if (seen.has(k)) continue;
          seen.add(k);
          const c = ix.list[k];
          if (!v.every((t) => hasTok(c.x, t) || (/^\d+(\.\d+)*$/.test(t) && c.n.startsWith(t)))) continue;
          let sc = 10 * v.length;
          if (c.x.includes(` ${v.join(' ')}`)) sc += 8;
          if (c.x.trim() === v.join(' ')) sc += 8;
          sc -= c.d * 0.7 + c.x.length / 45;
          if (SPEC[c.s].core) sc += 1.5;
          if (specUse[c.s]) sc += 0.5;
          if (sc > 0 && sc > (best.get(k) ?? -1)) best.set(k, sc);
        }
      }
    }
    return [...best].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([k, sc]) => ({ ...ix.list[k], sc }));
  }
  const nfText = new Map(D.nfs.map((n) => [n.id, textOf(`${n.id} ${n.label || ''} ${n.name} ${n.svc || ''} ${n.sub || ''}`)]));
  const ifText = new Map(D.ifs.map((i) => [i.id, textOf(`${i.id} ${i.desc} ${i.protocol || ''} ${i.links.flat().join(' ')}`)]));
  const specText = new Map(specIds.map((s) => [s, textOf(`${s} ${SPEC[s].t}`)]));
  const CONCEPTS = VIEWS.flatMap((v) => (v.concepts || []).map((c) => ({ ...c, view: v.id, x: textOf(`${c.term} ${c.desc}`) })));
  // Search perspectives (src/perspective.js, rules in data/perspectives.json).
  const PERSP = D.persp ? AtlasPerspective.create(D.persp, (s) => ({ area: GROUP.get(SPEC[s]?.g)?.area, group: SPEC[s]?.g, stage: SPEC[s]?.st }), textOf) : null;
  const nameIdx = {}, svcIdx = {};
  // Unnumbered entries (ASN.1 definitions) of a release, with the numbered clause that encloses each, as entryInfo() finds it.
  function nameIndex(r) {
    if (nameIdx[r]) return nameIdx[r];
    const list = [];
    for (const s of specIds) {
      const z = D.toc[s];
      const seq = z?.r[r];
      if (!seq) continue;
      const stack = [];
      for (let j = 0, i = -1, p = 0; j < seq.length; j += 2) {
        i += seq[j];
        p += seq[j + 1];
        const [n, t, d] = z.c[i];
        while (stack.length && z.c[stack[stack.length - 1]][2] >= d) stack.pop();
        if (!n) {
          const a = [...stack].reverse().find((k) => z.c[k][0]);
          if (a != null) list.push({ s, n: '', t, p, d, up: z.c[a][0], k: AtlasPerspective.compact(t) });
        }
        stack.push(i);
      }
    }
    return (nameIdx[r] = list);
  }
  // Clause hits grouped by perspective: title matches, full-text matches and ASN.1 names, weighted
  // towards the system the query is about.
  function perspectiveSearch(q, r, vs, ft, choice) {
    if (!PERSP) return null;
    const det = PERSP.detect(q, choice);
    // One candidate per entry: the strongest of its title, text and name matches.
    const cands = [], seen = new Map();
    const add = (c) => {
      const key = `${c.s}|${c.n}|${c.t}`;
      const e = seen.get(key);
      if (!e) { seen.set(key, c); cands.push(c); } else if (c.sc > e.sc) Object.assign(e, { sc: c.sc, via: c.via, up: c.up || e.up });
    };
    const known = new Set(vs.map((v) => v.join(' ')));
    const vx = [...vs, ...PERSP.expand(q).map(tokens).filter((v) => v.length && !known.has(v.join(' ')) && known.add(v.join(' ')))];
    for (const h of titleHits(clauseIndex(r), vx).slice(0, 400)) add({ s: h.s, n: h.n, t: h.t, p: h.p, up: '', sc: h.sc, via: 'title' });
    // A word that only names the system counts as matched in that system's specs.
    const sf = det.system !== 'any' ? PERSP.systemFree(q, det.system) : null;
    if (sf) {
      for (const h of titleHits(clauseIndex(r), [sf]).filter((h) => PERSP.specSystem(h.s) === det.system).slice(0, 200)) {
        add({ s: h.s, n: h.n, t: h.t, p: h.p, up: '', sc: PERSP.systemFreeScore(h.sc, h.t, sf, q), via: 'title' });
      }
    }
    for (const h of (ft.all || []).slice(0, 400)) add({ s: h.s, n: h.n, t: h.t, p: h.p, up: h.in || '', sc: h.sc, via: 'text' });
    for (const e of nameIndex(r)) {
      const sc = AtlasPerspective.nameScore(e.t, q);
      if (sc > 0) add({ s: e.s, n: '', t: e.t, p: e.p, up: e.up, sc, via: 'name' });
    }
    for (const e of serviceIndex(r)) {
      const sc = PERSP.serviceScore(e.w, q);
      if (sc > 0) add({ s: e.s, n: e.n, t: e.t, p: e.p, up: '', sc, via: 'name' });
    }
    return { det, groups: PERSP.rank(cands, det.system) };
  }
  // Numbered clauses whose title names an SBI service (Nausf_UEAuthentication), with its words.
  function serviceIndex(r) {
    if (svcIdx[r]) return svcIdx[r];
    const list = [];
    for (const c of clauseIndex(r).list) {
      const w = PERSP.serviceWords(c.s, c.n, c.t);
      if (w) list.push({ s: c.s, n: c.n, t: c.t, p: c.p, w });
    }
    return (svcIdx[r] = list);
  }

  function variants(q) {
    const toks = tokens(q);
    const out = [toks];
    toks.forEach((t, i) => {
      const term = TERM.get(t);
      if (term && !/^\d/.test(t)) out.push([...toks.slice(0, i), ...tokens(term.exp), ...toks.slice(i + 1)]);
    });
    const qn = ` ${toks.join(' ')} `;
    for (const [phrase, abbr] of EXPANSION) {
      if (qn.includes(phrase)) out.push(tokens(qn.replace(phrase, ` ${abbr} `)));
      if (out.length > 5) break;
    }
    const seen = new Set();
    return out.filter((v) => v.length && !seen.has(v.join(' ')) && seen.add(v.join(' ')));
  }

  function scoreText(x, toks) {
    let n = 0;
    for (const t of toks) if (hasTok(x, t)) n++;
    return n;
  }

  function search(q) {
    const r = state.rel;
    const vs = variants(q);
    const toks = vs[0];
    const res = { nfs: [], ifs: [], concepts: [], specs: [], clauses: [], terms: [], related: [], toks: [...new Set(vs.flat())], vs };
    if (!toks.length) return res;
    const ql = q.trim().toLowerCase();
    const all = (x) => vs.some((v) => v.every((t) => hasTok(x, t)));

    for (const n of D.nfs) {
      if (n.ghost) continue;
      const exact = n.id.toLowerCase() === ql || (n.label || '').toLowerCase() === ql;
      if (exact || all(nfText.get(n.id))) res.nfs.push({ n, sc: exact ? 100 : 10 });
    }
    for (const i of D.ifs) {
      const exact = i.id.toLowerCase() === ql;
      if (exact || all(ifText.get(i.id))) res.ifs.push({ i, sc: exact ? 100 : 10 });
    }
    for (const c of CONCEPTS) if (all(c.x)) res.concepts.push(c);
    const num = ql.replace(/^(ts|tr)\s*/, '').replace(/^(\d{2})(\d{1,3})$/, '$1.$2');
    for (const s of specIds) {
      const byNum = /^\d{2}\.?\d*$/.test(num) && s.startsWith(num);
      if (byNum || all(specText.get(s))) res.specs.push({ s, sc: byNum ? 100 - s.length : 10 + (SPEC[s].core ? 2 : 0) });
    }
    res.nfs.sort((a, b) => b.sc - a.sc);
    res.ifs.sort((a, b) => b.sc - a.sc);
    res.specs.sort((a, b) => b.sc - a.sc);

    const ix = clauseIndex(r);
    const hits = titleHits(ix, vs);
    const perSpec = {};
    for (const h of hits) {
      if ((perSpec[h.s] = (perSpec[h.s] || 0) + 1) > 4) continue;
      res.clauses.push(h);
      if (res.clauses.length >= 24) break;
    }
    res.clauseTotal = hits.length;

    for (const [k, t] of TERM) {
      const exactAbbr = k === ql;
      if (exactAbbr || (toks.length === 1 && k.startsWith(ql) && ql.length >= 2) || (toks.length > 1 && toks.every((x) => hasTok(textOf(t.exp), x)))) {
        res.terms.push({ ...t, sc: exactAbbr ? 100 : 10 - k.length / 10 });
      }
    }
    res.terms.sort((a, b) => b.sc - a.sc);
    res.terms = res.terms.slice(0, 5);

    // Specs one hop away from the strongest hits, with their best clause for the query.
    const seeds = [];
    const addSeed = (s) => { if (s && SPEC[s] && !seeds.includes(s)) seeds.push(s); };
    res.specs.slice(0, 2).forEach((x) => addSeed(x.s));
    res.clauses.slice(0, 6).forEach((c) => addSeed(c.s));
    res.nfs.slice(0, 1).forEach((x) => (x.n.specs || []).forEach(addSeed));
    res.ifs.slice(0, 1).forEach((x) => ifSpecs(x.i).forEach(addSeed));
    const top = seeds.slice(0, 3);
    const shown = new Set([...res.specs.slice(0, 6).map((x) => x.s), ...res.clauses.map((c) => c.s)]);
    const cand = new Map();
    const bump = (s, via, why, w) => {
      if (!SPEC[s] || top.includes(s) || shown.has(s)) return;
      const c = cand.get(s) || { s, w: 0, via, why };
      c.w += w;
      cand.set(s, c);
    };
    for (const s of top) {
      for (const x of refsOf(s, r) || []) bump(x, s, 'referenced by', 1);
      for (const x of referencedBy(s, r)) bump(x, s, 'references', 1.2);
      const u = specUse[s];
      if (u) {
        for (const id of u.ifs) for (const x of ifSpecs(IF.get(id))) bump(x, s, `shares ${id} with`, 2);
        for (const id of u.nfs) for (const x of NF.get(id).specs || []) bump(x, s, `shares ${id} with`, 1.5);
      }
    }
    const need = Math.max(1, Math.ceil(toks.length * 0.6));
    for (const c of [...cand.values()].sort((a, b) => b.w - a.w).slice(0, 30)) {
      let best = null;
      const [from, to] = ix.range.get(c.s) || [0, 0];
      for (let k = from; k < to; k++) {
        const e = ix.list[k];
        const m = Math.max(...vs.map((v) => scoreText(e.x, v)));
        if (m >= need) {
          const sc = m * 10 - e.d - e.x.length / 45;
          if (!best || sc > best.sc) best = { ...e, sc };
        }
      }
      c.best = best;
      c.rank = c.w + (best ? best.sc / 5 : 0);
    }
    res.related = [...cand.values()].filter((c) => c.rank != null).sort((a, b) => b.rank - a.rank).slice(0, 6);
    return res;
  }

  // ---------------------------------------------------------------- full text

  // The index (see src/fulltext.js) is decoded on the first full-text search.
  const TXT = window.AtlasText;
  let FT = null;
  function fullText() {
    if (FT || !D.ft) return FT;
    const vocab = TXT.decodeVocab(D.ft.v);
    const bases = [];
    let n = 0;
    for (const s of D.ft.specs) { bases.push(n); n += D.toc[s].c.length; }
    FT = { vocab, lists: D.ft.p.split(' '), at: new Map(vocab.map((t, k) => [t, k])), common: new Set(D.ft.common), bases, entries: n, specInfo: new Map() };
    return FT;
  }
  // Per spec: the releases each clause entry exists in, its page in each release, and for an
  // unnumbered entry (an ASN.1 definition in TS 38.331) the numbered clause it sits in.
  function entryInfo(s) {
    let x = FT.specInfo.get(s);
    if (!x) {
      const z = D.toc[s];
      x = { exists: new Uint8Array(z.c.length), page: {}, up: {} };
      for (const r of RELS) {
        const seq = z.r[r];
        if (!seq) continue;
        const pg = (x.page[r] = new Map()), up = (x.up[r] = new Map());
        const stack = [];
        for (let j = 0, i = -1, p = 0; j < seq.length; j += 2) {
          i += seq[j];
          p += seq[j + 1];
          x.exists[i] |= 1 << (r - RELS[0]);
          if (!pg.has(i)) pg.set(i, p);
          const [n, , d] = z.c[i];
          while (stack.length && z.c[stack[stack.length - 1]][2] >= d) stack.pop();
          if (!n) { const a = [...stack].reverse().find((k) => z.c[k][0]); if (a != null) up.set(i, a); }
          stack.push(i);
        }
      }
      FT.specInfo.set(s, x);
    }
    return x;
  }
  const entryAt = (g) => {
    let lo = 0, hi = FT.bases.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (FT.bases[mid] <= g) lo = mid; else hi = mid - 1;
    }
    return [D.ft.specs[lo], g - FT.bases[lo]];
  };
  // Index terms for a query word: the term itself, or the terms it begins (up to 40) when the index lacks it.
  function termsFor(t) {
    if (FT.at.has(t)) return [FT.at.get(t)];
    if (t.length < 4) return [];
    const v = FT.vocab;
    let lo = 0, hi = v.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (v[mid] < t) lo = mid + 1; else hi = mid; }
    const out = [];
    for (let k = lo; k < v.length && v[k].startsWith(t) && out.length < 40; k++) out.push(k);
    return out;
  }

  // Decoded posting lists as flat [entry, mask, frequent, ...], kept for the words typed recently.
  const postCache = new Map();
  function postingsOf(k) {
    let l = postCache.get(k);
    if (!l) {
      l = [];
      TXT.eachPosting(FT.lists[k], (g, mask, freq) => l.push(g, mask, freq));
      if (postCache.size > 300) postCache.delete(postCache.keys().next().value);
      postCache.set(k, l);
    }
    return l;
  }

  // Clauses whose text in release r holds every word of the query.
  function textSearch(q, r) {
    const res = { hits: [], total: 0, ignored: [], missing: [], prefix: [] };
    if (!fullText()) return res;
    const bit = 1 << (r - RELS[0]);
    const words = TXT.queryWords(q, (t) => FT.at.has(t) || FT.common.has(t));
    const groups = []; // one per required term: Map entry → [mask, frequent]
    for (const w of words) {
      for (const t of w.need) {
        // A word being typed that begins a common word ("netw") is passed over like the common word.
        if (FT.common.has(t) || (!FT.at.has(t) && [...FT.common].some((c) => c.startsWith(t)))) { res.ignored.push(t); continue; }
        const ks = termsFor(t);
        if (!ks.length) { res.missing.push(t); continue; }
        if (ks.length > 1 || FT.vocab[ks[0]] !== t) res.prefix.push(t);
        const m = new Map();
        for (const k of ks) {
          const l = postingsOf(k);
          for (let j = 0; j < l.length; j += 3) {
            const e = m.get(l[j]);
            m.set(l[j], e ? [e[0] | l[j + 1], e[1] | l[j + 2], e[2] | (l[j + 1] ? 0 : 1)] : [l[j + 1], l[j + 2], l[j + 1] ? 0 : 1]);
          }
        }
        groups.push({ t, m, df: m.size });
      }
    }
    res.searched = groups.length;
    if (!groups.length || res.missing.length) return res;
    groups.sort((a, b) => a.df - b.df);
    const titleWords = groups.map((g) => g.t);
    const hits = [];
    for (const [g, first] of groups[0].m) {
      const [s, k] = entryAt(g);
      const info = entryInfo(s);
      let ok = true, freq = 0;
      for (const G of groups) {
        const e = G === groups[0] ? first : G.m.get(g);
        // e = [release masks, frequent, has a posting without mask (in every release of the entry)].
        if (!e || !(((e[2] ? info.exists[k] : 0) | e[0]) & bit)) { ok = false; break; }
        freq += e[1];
      }
      if (!ok || !(info.exists[k] & bit)) continue;
      const [n, t, d] = D.toc[s].c[k];
      const tt = textOf(t);
      let sc = freq * 3 + titleWords.filter((w) => hasTok(tt, w)).length * 4 - d * 0.5;
      if (SPEC[s].core) sc += 1.5;
      if (specUse[s]) sc += 0.5;
      const up = n ? null : info.up[r].get(k);
      hits.push({ s, n, t, d, p: info.page[r].get(k), sc, c: n || (up != null ? D.toc[s].c[up][0] : ''), in: up != null ? D.toc[s].c[up][0] : '' });
    }
    hits.sort((a, b) => b.sc - a.sc || a.s.localeCompare(b.s));
    res.all = hits;
    res.total = hits.length;
    res.specs = new Set(hits.map((h) => h.s)).size;
    const perSpec = {};
    for (const h of hits) {
      if ((perSpec[h.s] = (perSpec[h.s] || 0) + 1) > 3) continue;
      res.hits.push(h);
      if (res.hits.length >= 30) break;
    }
    return res;
  }

  function highlight(text, toks) {
    let x = esc(text);
    const words = toks.filter((t) => t.length > 1 && !/^\d+$/.test(t)).sort((a, b) => b.length - a.length);
    if (!words.length) return x;
    const re = new RegExp(`(^|[^a-z0-9])(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
    return x.replace(re, '$1<mark>$2</mark>');
  }

  const palette = $('#palette');
  const qInput = $('#q');
  let items = [];
  let active = 0;
  // The system the perspective ranking leans towards: auto (from the query, else 5GS), a system, or any.
  let searchSystem = 'auto';
  const sysSelect = $('#paletteSys');
  if (sysSelect && D.persp) {
    sysSelect.innerHTML = [['auto', 'Auto'], ...D.persp.systems.map((s) => [s, s]), ['any', 'Any system']].map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    sysSelect.addEventListener('change', () => { searchSystem = sysSelect.value; runSearch(); qInput.focus(); });
  } else if (sysSelect) sysSelect.hidden = true;

  function openPalette(text) {
    palette.hidden = false;
    if (typeof text === 'string') qInput.value = text;
    qInput.focus();
    qInput.select();
    runSearch();
  }
  function closePalette() {
    palette.hidden = true;
  }

  // A search runs once typing pauses when the last one was slow, otherwise right away.
  let searchTimer = 0, searchMs = 0;
  function scheduleSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, searchMs > 40 ? 150 : 0);
  }
  function flushSearch() {
    if (!searchTimer) return;
    clearTimeout(searchTimer);
    runSearch();
  }

  function runSearch() {
    searchTimer = 0;
    const t0 = performance.now();
    const q = qInput.value;
    const r = state.rel;
    const n = indexedCount(r);
    $('#paletteRel').textContent = `Rel-${r} · ${n}/${publishedCount(r)} specs with clause index`;
    const box = $('#results');
    items = [];
    if (!q.trim()) {
      box.innerHTML = `<div class="palette-empty">Search across ${fmt(specIds.length)} specifications, ${D.nfs.filter((x) => !x.ghost).length} functions, ${D.ifs.length} reference points and ${fmt(D.meta.titles[r])} clause titles in Rel-${r}${D.ft ? `, and the clause texts of the ${D.ft.specs.length} specs on the maps` : ''}.<br>Abbreviations are expanded, so “NSAC” also finds “network slice admission control”.${D.ft ? ' In the text, all words must appear in the same clause; try “T3512”, “maxNrofCellMeas” or “Allowed NSSAI”.' : ''}</div>`;
      box.dataset.q = q;
      // Prepare the clause titles of this release while the box is empty.
      setTimeout(() => clauseIndex(r), 0);
      return;
    }
    const res = search(q);
    const T = res.toks;
    let html = '';
    const section = (title, note, rows) => {
      if (!rows.length) return;
      html += `<div class="res-h">${title}${note ? `<small>${note}</small>` : ''}</div>${rows.join('')}`;
    };
    const row = (item, ic, color, main, right) => {
      items.push(item);
      const k = items.length - 1;
      return `<div class="res" data-k="${k}"><span class="ic" style="--ic:${color}">${ic}</span><div class="main">${main}</div>${right || ''}</div>`;
    };
    const nfSec = () => section('Functions', '', res.nfs.slice(0, 5).map(({ n }) => row({ go: { type: 'nf', id: n.id } }, 'NF', domColor(n.domain),
      `<div class="ttl"><b>${esc(n.label || n.id)}</b><span class="t">${highlight(n.name, T)}</span></div><small>${esc(DOMAIN.get(n.domain)?.label || '')} · ${sinceText(n).toLowerCase()}${hasNF(n) ? '' : ' · not in this release'} · ${n.views.map((v) => esc(VIEW.get(v).label)).join(', ')}</small>`)));
    const ifSec = () => section('Reference points', '', res.ifs.slice(0, 6).map(({ i }) => row({ go: { type: 'if', id: i.id } }, 'RP', 'var(--accent)',
      `<div class="ttl"><b>${esc(i.id)}</b><span class="t">${highlight(i.desc, T)}</span></div><small>${i.home ? esc(VIEW.get(i.home).label) + ' · ' : ''}${ifSpecs(i).slice(0, 5).map((s) => 'TS ' + s).join(' · ')}</small>`)));
    // A query that names a reference point exactly ("N4", "Iq") lists it before functions that only mention it.
    if (res.ifs[0]?.sc === 100 && res.nfs[0]?.sc !== 100) { ifSec(); nfSec(); } else { nfSec(); ifSec(); }
    section('Concepts', 'key concepts of a map, at their defining clause', res.concepts.slice(0, 5).map((c) => {
      const a = c.a[r];
      return row({ go: a ? { type: 'spec', id: a.s, c: a.n } : { type: 'spec', id: c.a[c.since].s }, pdf: a ? pdf(a.s, r, a.p) : null }, 'Co', domColor('ntn'),
        `<div class="ttl"><b>${esc(c.term)}</b><span class="t">${highlight(c.desc, T)}</span></div><small>${a ? `TS ${a.s} §${esc(a.n)}` : `From Rel-${c.since}`} · ${esc(VIEW.get(c.view).label)} concepts</small>`,
        a ? pgLink(a.s, r, a.p) : '');
    }));
    section('Specifications', '', res.specs.slice(0, 6).map(({ s }) => {
      const v = relOf(s, r);
      return row({ go: { type: 'spec', id: s }, pdf: v ? pdf(s, r) : null }, 'TS', 'var(--d-infra)',
        `<div class="ttl"><b>${s}</b><span class="t">${highlight(SPEC[s].t, T)}</span></div><small>${esc(SPEC[s].st)}${SPEC[s].wg ? ' · ' + esc(SPEC[s].wg) : ''} · ${v ? 'v' + v.v : 'not in Rel-' + r}</small>`,
        v ? pgLink(s, r, 0, `v${v.v}`) : '');
    }));
    const ft = textSearch(q, r);
    // The same topic from several angles: architecture, procedures, protocol behaviour, messages and IEs ...
    const ps = perspectiveSearch(q, r, res.vs, ft, searchSystem);
    if (ps && ps.groups.length) {
      const sysNote = `${esc(ps.det.system)}${ps.det.auto ? (ps.det.phrases.length ? ` from “${esc(ps.det.phrases[0])}”` : ' by default') : ''} · change it with the system menu above`;
      html += `<div class="res-h">By perspective<small>${ps.det.system === 'any' ? 'all systems' : `weighted towards ${sysNote}`}</small></div>`;
      for (const g of ps.groups) {
        html += `<div class="res-sub">${esc(g.label)}</div>` + g.hits.map((h) => row({ go: { type: 'spec', id: h.s, c: h.n || h.up || undefined }, pdf: pdf(h.s, r, h.p) }, 'Pv', 'var(--d-policy)',
          `<div class="ttl"><b>${h.s}</b><span class="t">${h.n ? `§${esc(h.n)} ` : h.up ? `§${esc(h.up)} › ` : ''}${highlight(h.t, T)}</span></div><small>${esc(h.note)} · ${esc(shortTitle(SPEC[h.s].t))}${h.dup ? ` · ${h.dup} more with this title` : ''}</small>`,
          pgLink(h.s, r, h.p))).join('');
      }
    }
    section('Clauses', res.clauseTotal > res.clauses.length ? `${res.clauses.length} of ${fmt(res.clauseTotal)} · up to 4 per spec` : '', res.clauses.map((c) => row({ go: { type: 'spec', id: c.s, c: c.n }, pdf: pdf(c.s, r, c.p) }, '§', 'var(--r-out)',
      `<div class="ttl"><b>${c.s}</b><span class="t">§${esc(c.n)} ${highlight(c.t, T)}</span></div><small>${esc(shortTitle(SPEC[c.s].t))}</small>`,
      pgLink(c.s, r, c.p))));
    const titled = new Set(res.clauses.map((c) => `${c.s}|${c.n}`));
    const ftHits = ft.hits.filter((h) => !titled.has(`${h.s}|${h.n}`));
    const ftNote = [ft.total ? `${fmt(ft.total)} clauses in ${ft.specs} specs · up to 3 per spec` : '',
      ft.ignored.length ? `${ft.ignored.map((w) => `“${esc(w)}”`).join(', ')} too common to search in the text` : '',
      ft.prefix.length ? `${ft.prefix.map((w) => `“${esc(w)}…”`).join(', ')} matched as the start of a word` : ''].filter(Boolean).join(' · ');
    section('In the text', ftNote, ftHits.map((h) => row({ go: { type: 'spec', id: h.s, c: h.c || undefined }, pdf: pdf(h.s, r, h.p) }, 'Tx', 'var(--d-media)',
      `<div class="ttl"><b>${h.s}</b><span class="t">${h.n ? `§${esc(h.n)} ` : h.in ? `§${esc(h.in)} › ` : ''}${highlight(h.t, T)}</span></div><small>${esc(shortTitle(SPEC[h.s].t))}</small>`,
      pgLink(h.s, r, h.p))));
    // Without full-text rows, a line says why.
    if (!ftHits.length && D.ft) {
      const quote = (ws) => ws.map((w) => `“${esc(w)}”`).join(', ');
      const why = ft.missing.length ? `no clause has ${quote(ft.missing)}`
        : ft.total ? 'the clauses that match are listed above'
          : !ft.searched && ft.ignored.length ? `${quote(ft.ignored)} too common to search in the text`
            : 'no clause has all the words';
      html += `<div class="res-h">In the text<small>${why}</small></div>`;
    }
    section('Related specifications', 'one hop from the top results, by references or shared interfaces', res.related.map((c) => {
      const b = c.best;
      return row({ go: { type: 'spec', id: c.s, c: b?.n }, pdf: pdf(c.s, r, b?.p) }, '↔', 'var(--r-in)',
        `<div class="ttl"><b>${c.s}</b><span class="t">${b ? `§${esc(b.n)} ${highlight(b.t, T)}` : esc(shortTitle(SPEC[c.s].t))}</span></div><small>${esc(c.why)} TS ${c.via} · ${esc(shortTitle(SPEC[c.s].t))}</small>`,
        relOf(c.s, r) ? pgLink(c.s, r, b?.p || 0) : '');
    }));
    section('Abbreviations', 'from clause 3 of the Rel-19 specs', res.terms.map((t) => row({ go: { type: 'spec', id: t.specs.find((s) => SPEC[s]) || t.specs[0] }, query: t.exp }, 'Ab', 'var(--d-exposure)',
      `<div class="ttl"><b>${esc(t.abbr)}</b><span class="t">${highlight(t.exp, T)}</span></div><small>Defined in ${t.specs.slice(0, 6).map((s) => 'TS ' + s).join(', ')}${t.specs.length > 6 ? ` +${t.specs.length - 6}` : ''} · Enter searches the expansion</small>`)));
    if (!items.length) html = `<div class="palette-empty">No match in Rel-${r}.${r !== D.meta.baseline ? ` Rel-${r} has ${publishedCount(r)} of the ${specIds.length} specs; try Rel-${D.meta.baseline} for items introduced later.` : ''}</div>`;
    box.innerHTML = html;
    active = 0;
    markActive();
    searchMs = performance.now() - t0;
    box.dataset.q = q;
    box.dataset.ms = Math.round(searchMs);
  }

  function markActive() {
    $$('.res', $('#results')).forEach((e) => e.classList.toggle('on', Number(e.dataset.k) === active));
    const on = $('.res.on', $('#results'));
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function choose(k, openPdf) {
    const it = items[k];
    if (!it) return;
    if (it.query) {
      qInput.value = it.query;
      runSearch();
      return;
    }
    if (openPdf && it.pdf) {
      window.open(it.pdf, '_blank', 'noopener');
      return;
    }
    closePalette();
    go(it.go);
  }

  function initSearch() {
    $('#searchBtn').addEventListener('click', () => openPalette());
    qInput.addEventListener('input', scheduleSearch);
    qInput.addEventListener('keydown', (e) => {
      if (['ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) flushSearch();
      if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); markActive(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); markActive(); }
      else if (e.key === 'Enter') { e.preventDefault(); choose(active, e.ctrlKey || e.metaKey); }
      else if (e.key === 'Escape') closePalette();
    });
    $('#results').addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const r = e.target.closest('.res');
      if (r) choose(Number(r.dataset.k), e.ctrlKey || e.metaKey);
    });
    $('#results').addEventListener('mousemove', (e) => {
      const r = e.target.closest('.res');
      if (r && Number(r.dataset.k) !== active) { active = Number(r.dataset.k); markActive(); }
    });
    palette.addEventListener('mousedown', (e) => { if (e.target === palette) closePalette(); });
    document.addEventListener('keydown', (e) => {
      const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
      else if (e.key === '/' && !typing && palette.hidden) { e.preventDefault(); openPalette(); }
      else if (e.key === 'Escape' && !palette.hidden) closePalette();
      else if (e.key === 'Escape') $('#app').classList.remove('nav-open');
      else if (e.key === '[' && !typing && palette.hidden) history.back();
      else if (e.key === ']' && !typing && palette.hidden) history.forward();
    });
  }

  // ---------------------------------------------------------------- boot

  function renderAll() {
    renderRelSwitch();
    renderNav();
    renderStage();
    renderInspector();
    renderGraph();
    renderStatus();
    if (!palette.hidden) runSearch();
  }

  $('#brandVer').textContent = `v${D.meta.version}`;
  const stageEl = $('.stage');
  // The matrix and the 4G → 5G table need the height, so their relations panel starts folded.
  const graphKey = () => (state.layout === 'map' ? 'atlas-graph' : 'atlas-graph-alt');
  applyGraphState = () => stageEl.classList.toggle('graph-min', state.layout === 'map' ? store.get(graphKey()) === 'min' : store.get(graphKey()) !== 'open');
  $('#graphToggle').addEventListener('click', () => {
    const min = stageEl.classList.toggle('graph-min');
    store.set(graphKey(), min ? 'min' : 'open');
    if (!min) renderGraph();
    if (state.layout !== 'map') renderStage();
  });
  initTheme();
  initNav();
  initSearch();
  $('#modeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    state.mode = b.dataset.mode;
    updateMap();
  });
  buildMap();
  apply();
  boot.hidden = true;
  document.documentElement.dataset.ready = '1';
  performance.mark?.('atlas-ready');
})();
