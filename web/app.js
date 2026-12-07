/* Untouched web UI. Vanilla JS, no build step.
 * Live mode: talks to the engine (/api/...) and streams SSE events.
 * Mock mode (?mock=1, or engine unreachable): replays mock_events.json with realistic timing.
 *
 * Layout of this file:
 *   constants & icons → state → helpers → markdown → layout (resize/collapse) → boot & models
 *   → explorer → composer & menus → tabs & code → rail & feed → evidence → trace & explain
 *   → event handlers → run control → wiring
 */
(function () {
  'use strict';

  // ================================================================== constants
  const PHASES = ['INDEX', 'BASELINE', 'PLAN', 'SCOUT', 'FIX', 'VERIFY', 'REVIEW', 'DONE'];
  const GUARDS = [
    { name: 'tests_intact', label: 'Tests intact', icon: 'lock' },
    { name: 'path_allowed', label: 'Path allowed', icon: 'folder' },
    { name: 'diff_size', label: 'Diff size within cap', icon: 'diff' },
    { name: 'compiles', label: 'Compiles', icon: 'code' },
    { name: 'probe_ran', label: 'Probe ran after last edit', icon: 'probe' },
  ];
  const AGENTS = {
    orchestrator: { name: 'Orchestrator', role: 'plans and delegates', icon: 'orchestrator' },
    scout: { name: 'Scout', role: 'read-only search', icon: 'scout' },
    fixer: { name: 'Fixer', role: 'edits in a sandbox', icon: 'fixer' },
    'fixer-strong': { name: 'Fixer (strong)', role: 'edits in a sandbox', icon: 'fixer' },
    reviewer: { name: 'Reviewer', role: 'fresh-context review', icon: 'reviewer' },
    verifier: { name: 'Verifier', role: 'runs the gate in code', icon: 'verifier' },
    gate: { name: 'Gate', role: 'finish gate, in code', icon: 'verifier' },
    system: { name: 'System', role: '', icon: 'code' },
  };
  // minimal 24-grid line icons (stroke set in CSS: 1.5px, round caps)
  const ICONS = {
    orchestrator: '<circle cx="12" cy="5.5" r="2"/><circle cx="5.5" cy="18" r="2"/><circle cx="18.5" cy="18" r="2"/><path d="M12 7.5v4M12 11.5l-5 5M12 11.5l5 5"/>',
    scout: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="M15 15l4.5 4.5"/>',
    fixer: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4.5 15.5l4 4 5-5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
    reviewer: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/>',
    verifier: '<path d="M12 3.5l7 2.8v5.2c0 4.3-3 7.6-7 9-4-1.4-7-4.7-7-9V6.3z"/><path d="M9 12l2.2 2.2L15.5 10"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/>',
    folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h3.8l2 2.2h7.2a2 2 0 0 1 2 2v7.8a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M13.5 3.5v4h4"/>',
    testfile: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M9.5 14l1.8 1.8 3.2-3.6"/>',
    diff: '<path d="M7 4v8M3 8h8M13 17h8"/>',
    code: '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5"/>',
    probe: '<path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.3 1.3 0 0 0 1.1 2h11.8a1.3 1.3 0 0 0 1.1-2l-5.5-9.5v-6"/>',
    eye: '<path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/>',
    chev: '<path d="M7 10l5 5 5-5"/>',
    chevr: '<path d="M10 7l5 5-5 5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    up: '<path d="M7 14l5-5 5 5"/>',
    read_file: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M9.5 12.5h5M9.5 16h5"/>',
    search: '<circle cx="10.5" cy="10.5" r="5.5"/><path d="M15 15l4.5 4.5"/>',
    run_tests: '<path d="M8 5.5v13l10-6.5z"/>',
    edit: '<path d="M4.5 19.5l3.8-.9L19 7.9 16.1 5 5.4 15.7z"/>',
    probe_tool: '<path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.3 1.3 0 0 0 1.1 2h11.8a1.3 1.3 0 0 0 1.1-2l-5.5-9.5v-6"/>',
    finish: '<path d="M5.5 20.5v-16h11l-1.5 4 1.5 4h-11"/>',
    escalate: '<path d="M7 17L17 7M9 7h8v8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    attach: '<path d="M15.5 7.5l-6.8 6.8a2 2 0 0 0 2.8 2.8l7-7a4 4 0 0 0-5.6-5.6l-7 7a6 6 0 0 0 8.5 8.5l5.6-5.6"/>',
    list: '<path d="M5 7h14M5 12h14M5 17h9"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3"/>',
    at: '<circle cx="12" cy="12" r="3.5"/><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.3 6.7"/>',
    doc: '<path d="M6.5 3.5h7l4 4v13h-11z"/><path d="M9.5 11h5M9.5 14.5h5M9.5 18h3"/>',
  };
  const svg = (name, cls) => `<svg class="${cls || ''}" viewBox="0 0 24 24">${ICONS[name] || ICONS.code}</svg>`;

  // ================================================================== state
  const S = {
    mode: 'live',          // 'live' | 'mock'
    mock: null,            // mock_events.json contents
    config: null,          // /api/config
    models: { worker: [], strong: [], defaults: {} },
    pick: { worker: null, strong: null },
    project: null,         // /api/open result
    files: [],
    collapsed: new Set(),
    bugs: [],
    bugId: null,
    tabs: [],              // [{path, content}]
    activeTab: 'agent',
    focus: {},             // path -> {start,end,mode}
    focusPath: null,
    userScrolled: false,
    run: null,             // {id, status, startedAt, endedAt, es, timers, speed}
    traceLayout: null,     // 'split' | 'timeline' | 'explain'
    traceOpen: new Map(),  // trace node key -> open?
  };
  const UI = { lw: null, rw: null, lc: false, rc: false };  // pane layout (persisted)
  let R = freshRun();
  function freshRun() {
    return {
      events: [], seen: new Set(),
      phases: {}, phaseT: {}, lastGroup: null, tools: {}, diffs: [], diffView: null, failedAttempts: new Set(),
      tests: null, guards: {}, usage: {}, done: null, touched: new Set(), tCurrent: 0, currentModel: {},
      activeRole: null, escalated: false, actual: {},
    };
  }

  // ================================================================== helpers
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : (d == null ? 0 : d));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); const r = s - m * 60; return String(m).padStart(2, '0') + ':' + r.toFixed(1).padStart(4, '0'); };
  const fmtS = (s) => (s == null || !isFinite(s) ? '' : s < 10 ? s.toFixed(1) + 's' : Math.round(s) + 's');
  const fmtK = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(Math.round(n)));
  const shortModel = (m) => String(m || '').replace(/^[a-z]+:/, '');
  const niceModel = (m) => shortModel(m).replace(/-\d{4}$/, '');
  const tierOf = (m) => (/(^|[-_:.])(flash|mini|lite|haiku|fast|small|nano)(?=$|[-_.\d])/i.test(shortModel(m)) ? 'Fast' : 'Strong');
  const md = (s) => mdInline(s);
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'));
  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._h); toast._h = setTimeout(() => (t.hidden = true), ms || 2600); }
  async function api(path, opts, timeoutMs) {
    const ctl = new AbortController(); const h = setTimeout(() => ctl.abort(), timeoutMs || 15000);
    try {
      const r = await fetch(path, Object.assign({ signal: ctl.signal, headers: { 'Content-Type': 'application/json' } }, opts || {}));
      if (!r.ok) { let msg = r.status + ' ' + r.statusText; try { const j = await r.json(); msg = (typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail)) || j.error || msg; } catch (e) {} const err = new Error(msg); err.status = r.status; throw err; }
      return await r.json();
    } finally { clearTimeout(h); }
  }
  const post = (path, body, t) => api(path, { method: 'POST', body: JSON.stringify(body || {}) }, t);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('untouched.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('untouched.' + k, JSON.stringify(v)); } catch (e) {} },
  };
  function download(name, text, type) {
    const blob = new Blob([text], { type: type || 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function countTo(node, target, dur) {
    const from = parseInt(node.textContent, 10); const start = isNaN(from) ? 0 : from;
    if (start === target) { node.textContent = target; return; }
    const t0 = performance.now(); dur = dur || 600;
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); node.textContent = Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ================================================================== markdown (safe: everything is escaped first)
  function mdInline(s) {
    const codes = [];
    s = String(s == null ? '' : s).replace(/\u0000/g, '');
    s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = esc(s)
      .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
      .replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
      .replace(/(^|[^*\w])\*(?=\S)([^*\n]*?\S)\*(?![*\w])/g, '$1<em>$2</em>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, n) => `<code>${esc(codes[+n])}</code>`);
  }
  function mdCode(lines, lang) {
    const isDiff = /^(diff|patch)$/i.test(lang) || (lines.some((l) => l.startsWith('@@')) && lines.some((l) => /^[+-]/.test(l)));
    const body = lines.map((l) => {
      if (!isDiff) return esc(l);
      const c = l.startsWith('@@') ? 'd-hunk' : (l.startsWith('+') && !l.startsWith('+++')) ? 'd-add' : (l.startsWith('-') && !l.startsWith('---')) ? 'd-del' : '';
      return c ? `<span class="${c}">${esc(l)}</span>` : esc(l);
    }).join('\n');
    return `<pre><code>${body}</code></pre>`;
  }
  function mdRender(src, depth) {
    depth = depth || 0;
    if (depth > 6) return `<p>${mdInline(src)}</p>`;
    const lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    const out = []; let i = 0;
    const isSep = (l) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l || '');
    const cells = (l) => { let t = l.trim(); if (t.startsWith('|')) t = t.slice(1); if (t.endsWith('|')) t = t.slice(0, -1); return t.split('|').map((c) => c.trim()); };
    const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
    const blockStart = (l, next) => /^\s*(```|~~~)/.test(l) || /^#{1,6}\s/.test(l) || /^\s*>/.test(l) || LIST.test(l) || (l.includes('|') && isSep(next));
    while (i < lines.length) {
      const l = lines[i]; let m;
      if ((m = l.match(/^\s*(```|~~~)\s*([\w+-]*)/))) {
        const fence = m[1]; const buf = []; i++;
        while (i < lines.length && !lines[i].trim().startsWith(fence)) buf.push(lines[i++]);
        i++; out.push(mdCode(buf, m[2])); continue;
      }
      if (!l.trim()) { i++; continue; }
      if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/))) { const n = Math.min(4, m[1].length); out.push(`<h${n}>${mdInline(m[2])}</h${n}>`); i++; continue; }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push('<hr>'); i++; continue; }
      if (l.includes('|') && isSep(lines[i + 1])) {
        const head = cells(l); i += 2; const rows = [];
        while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
        out.push(`<table><thead><tr>${head.map((c) => `<th>${mdInline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${head.map((_, k) => `<td>${mdInline(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
        continue;
      }
      if (/^\s*>/.test(l)) {
        const buf = []; while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
        out.push(`<blockquote>${mdRender(buf.join('\n'), depth + 1)}</blockquote>`); continue;
      }
      if ((m = l.match(LIST))) {
        const base = m[1].length; const ordered = /\d/.test(m[2]); const items = [];
        while (i < lines.length) {
          const li = lines[i]; const mm = li.match(LIST);
          if (mm && mm[1].length === base) { items.push([mm[3]]); i++; continue; }
          if (!li.trim()) { if (i + 1 < lines.length && (lines[i + 1].match(/^(\s*)/)[1].length > base) && items.length) { i++; continue; } break; }
          if (li.match(/^(\s*)/)[1].length > base && items.length) { items[items.length - 1].push(li.slice(Math.min(li.match(/^(\s*)/)[1].length, base + 2))); i++; continue; }
          if (!mm && items.length && !blockStart(li, lines[i + 1])) { items[items.length - 1].push(li.trim()); i++; continue; }
          break;
        }
        const tag = ordered ? 'ol' : 'ul';
        out.push(`<${tag}>${items.map((it) => {
          const first = it[0]; const rest = it.slice(1);
          const nested = rest.some((x) => LIST.test(x) || /^\s*(```|~~~)/.test(x));
          return `<li>${mdInline(first)}${rest.length ? (nested ? mdRender(rest.join('\n'), depth + 1) : ' ' + mdInline(rest.join(' '))) : ''}</li>`;
        }).join('')}</${tag}>`);
        continue;
      }
      const buf = [l]; i++;
      while (i < lines.length && lines[i].trim() && !blockStart(lines[i], lines[i + 1])) buf.push(lines[i++]);
      out.push(`<p>${mdInline(buf.join('\n')).replace(/\n/g, ' ')}</p>`);
    }
    return out.join('\n');
  }

  // ================================================================== theme
  function initTheme() {
    $('themeToggle').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('untouched.theme', next); } catch (e) {}
    });
  }

  // ================================================================== layout: resizable + collapsible side panes
  const PANE = { lMin: 200, lMax: 520, rMin: 300, rMax: 680, cMin: 540, collapsed: 36 };
  function defaultWidths() {
    const w = window.innerWidth;
    if (w >= 1800) return { lw: 290, rw: 440 };
    if (w >= 1440) return { lw: 264, rw: 390 };
    return { lw: 240, rw: 340 };
  }
  function loadLayout() { Object.assign(UI, store.get('layout', {})); }
  function saveLayout() { store.set('layout', UI); }
  function applyLayout() {
    const d = defaultWidths();
    const W = Math.max(1100, window.innerWidth);
    let lw = UI.lc ? PANE.collapsed : clamp(UI.lw || d.lw, PANE.lMin, PANE.lMax);
    let rw = UI.rc ? PANE.collapsed : clamp(UI.rw || d.rw, PANE.rMin, PANE.rMax);
    let over = lw + rw + 10 + PANE.cMin - W;
    if (over > 0 && !UI.rc) { const k = Math.min(over, rw - PANE.rMin); rw -= k; over -= k; }
    if (over > 0 && !UI.lc) { const k = Math.min(over, lw - PANE.lMin); lw -= k; over -= k; }
    const panes = $('panes');
    panes.style.setProperty('--lw', lw + 'px'); panes.style.setProperty('--rw', rw + 'px');
    $('paneLeft').classList.toggle('collapsed', !!UI.lc); $('paneRight').classList.toggle('collapsed', !!UI.rc);
    updateRail();
  }
  function wireLayout() {
    const setCollapsed = (side, v) => { if (side === 'left') UI.lc = v; else UI.rc = v; saveLayout(); applyLayout(); };
    $('collapseLeft').addEventListener('click', () => setCollapsed('left', true));
    $('expandLeft').addEventListener('click', () => setCollapsed('left', false));
    $('collapseRight').addEventListener('click', () => setCollapsed('right', true));
    $('expandRight').addEventListener('click', () => setCollapsed('right', false));
    document.querySelectorAll('.resizer').forEach((rz) => {
      const side = rz.dataset.side;
      rz.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); rz.setPointerCapture(ev.pointerId);
        const pane = side === 'left' ? $('paneLeft') : $('paneRight');
        const startX = ev.clientX; const startW = pane.getBoundingClientRect().width;
        rz.classList.add('drag'); document.body.classList.add('resizing');
        const move = (e) => {
          const dx = e.clientX - startX; let w = side === 'left' ? startW + dx : startW - dx;
          const min = side === 'left' ? PANE.lMin : PANE.rMin;
          if (w < min - 70) { if (side === 'left') UI.lc = true; else UI.rc = true; }
          else { w = clamp(w, min, side === 'left' ? PANE.lMax : PANE.rMax); if (side === 'left') { UI.lc = false; UI.lw = w; } else { UI.rc = false; UI.rw = w; } }
          applyLayout();
        };
        const up = () => { rz.classList.remove('drag'); document.body.classList.remove('resizing'); rz.removeEventListener('pointermove', move); rz.removeEventListener('pointerup', up); rz.removeEventListener('pointercancel', up); saveLayout(); };
        rz.addEventListener('pointermove', move); rz.addEventListener('pointerup', up); rz.addEventListener('pointercancel', up);
      });
      rz.addEventListener('dblclick', () => { if (side === 'left') { UI.lw = null; UI.lc = false; } else { UI.rw = null; UI.rc = false; } saveLayout(); applyLayout(); });
    });
    window.addEventListener('resize', () => { applyLayout(); closeMenu(); });
  }

  // ================================================================== boot & models
  async function boot() {
    initTheme(); loadLayout(); wireLayout(); applyLayout();
    renderRail(); renderGuards(); wireUI(); renderComposer(); renderTrace();
    const params = new URLSearchParams(location.search);
    let wantMock = params.get('mock') === '1';
    if (!wantMock) {
      try { S.config = await api('/api/config', null, 2500); }
      catch (e) { wantMock = true; }
    }
    if (wantMock) await enterMock();
    await loadModels();
    if (S.mode === 'live') {
      try { const bugs = await api('/api/bugs', null, 4000); if (Array.isArray(bugs)) setBugs(bugs); } catch (e) {}
      const p = params.get('path') || (S.config && S.config.root);
      if (p) { $('openPath').value = p; if (params.get('path')) openFolder(p); }
    }
  }

  async function enterMock() {
    S.mode = 'mock';
    $('modeChip').hidden = false;
    try { S.mock = await (await fetch('mock_events.json', { cache: 'no-store' })).json(); }
    catch (e) { S.mock = { config: { models: {} }, open: { root: '(mock data unavailable)', files: [] }, bugs: [], files: {}, events: [] }; toast('mock_events.json could not be loaded'); }
    S.config = S.mock.config || { models: {} };
    const root = (S.mock.open && S.mock.open.root) || '';
    $('openPath').value = root;
    setTimeout(() => openFolder(root), 400);
  }

  async function loadModels() {
    const cm = (S.config && S.config.models) || {};
    const fallback = () => ({
      worker: [cm.worker].filter(Boolean),
      strong: [cm.escalate || cm.strong].filter(Boolean),
      defaults: { worker: cm.worker, strong: cm.escalate || cm.strong, orchestrator: cm.orchestrator },
    });
    let m = null;
    if (S.mode === 'mock') m = S.mock && S.mock.models;
    else { try { m = await api('/api/models', null, 3000); } catch (e) { m = null; } }
    if (!m || typeof m !== 'object' || (!Array.isArray(m.worker) && !Array.isArray(m.strong))) m = fallback();
    const fb = fallback();
    const uniq = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x))];
    S.models = {
      worker: uniq((m.worker || []).concat(fb.worker)),
      strong: uniq((m.strong || []).concat(fb.strong)),
      defaults: Object.assign({}, fb.defaults, m.defaults || {}),
    };
    const saved = store.get('pick', {});
    S.pick.worker = S.models.worker.includes(saved.worker) ? saved.worker : (S.models.defaults.worker || S.models.worker[0] || null);
    S.pick.strong = S.models.strong.includes(saved.strong) ? saved.strong : (S.models.defaults.strong || S.models.strong[0] || null);
    renderModelChips(); renderComposer(); renderRoute();
  }
  const orchestratorModel = () => S.models.defaults.orchestrator || (S.config && S.config.models && S.config.models.orchestrator) || S.pick.strong;

  function renderModelChips() {
    const roles = [
      { role: 'orchestrator', k: 'orch', model: R.actual.orchestrator || orchestratorModel() },
      { role: 'worker', k: 'worker', model: R.actual.worker || S.pick.worker },
      { role: 'strong', k: 'strong', model: R.actual.strong || S.pick.strong },
    ].filter((r) => r.model);
    $('modelChips').innerHTML = roles.map((r) => {
      const cls = ['mchip', r.role === 'strong' ? 'strong' : '', R.activeRole === r.role ? 'active' : '', r.role === 'worker' && R.escalated ? 'dimmed' : ''].join(' ');
      return `<span class="${cls}" data-role="${r.role}" title="${esc(r.role)}: ${esc(r.model)}"><span class="ld"></span><span class="k">${esc(r.k)}</span><b>${esc(niceModel(r.model))}</b></span>`;
    }).join('');
  }
  function routingSweep() {
    document.querySelectorAll('.mchip').forEach((c, i) => { c.style.setProperty('--d', (i * 0.18) + 's'); c.classList.remove('routing'); void c.offsetWidth; c.classList.add('routing'); });
    setTimeout(() => document.querySelectorAll('.mchip.routing').forEach((c) => c.classList.remove('routing')), 2000);
  }
  function setActiveRole(role, opts) {
    R.activeRole = role; renderModelChips();
    if (opts && opts.switching) { const c = document.querySelector(`.mchip[data-role="${role}"]`); if (c) c.classList.add('switching'); }
  }
  function renderRoute() {
    const box = $('route');
    if (!S.project) { box.hidden = true; return; }
    const rows = [['plan', orchestratorModel()], ['scout · fix', S.pick.worker], ['escalate · review', S.pick.strong]].filter((r) => r[1]);
    box.hidden = !rows.length;
    box.innerHTML = rows.map((r, i) => `<span class="rk" style="animation-delay:${i * 90}ms">${esc(r[0])}</span><span class="rv" title="${esc(r[1])}" style="animation-delay:${i * 90 + 40}ms">${esc(niceModel(r[1]))}</span>`).join('');
  }

  // ================================================================== explorer
  async function openFolder(path) {
    path = (path || '').trim();
    if (!path) { toast('Enter a folder path'); return; }
    const bar = $('indexBar'); bar.className = 'index-bar on';
    const stats = $('indexStats'); stats.className = 'index-stats pending'; stats.textContent = 'Indexing… files, AST symbols, test map';
    $('route').hidden = true;
    const tree = $('tree'); tree.classList.add('scan');
    tree.innerHTML = Array.from({ length: 12 }, (_, i) => `<div class="skel" style="padding-left:${6 + (i % 3 === 0 ? 0 : 14)}px"><i></i><i style="width:${40 + ((i * 37) % 50)}%"></i></div>`).join('');
    $('openBtn').disabled = true;
    const t0 = performance.now();
    try {
      let res;
      if (S.mode === 'mock') { await sleep(1100); res = JSON.parse(JSON.stringify(S.mock.open || {})); }
      else res = await post('/api/open', { path }, 60000);
      if (performance.now() - t0 < 500) await sleep(500 - (performance.now() - t0)); // let the shimmer read as a scan
      S.project = res || {};
      S.files = Array.isArray(res.files) ? res.files : [];
      S.tabs = [];
      $('folderPath').textContent = res.root || path;
      $('folderPath').title = res.root || path;
      const symbols = res.symbols != null ? res.symbols : (Array.isArray(res.symbols_list) ? res.symbols_list.length : null);
      stats.className = 'index-stats';
      stats.innerHTML = `<b data-n="${S.files.length}">0</b> files` + (symbols != null ? ` · <b data-n="${num(+symbols)}">0</b> symbols` : Array.isArray(res.markers) ? ` · <b data-n="${res.markers.length}">0</b> markers` : '') + (res.index_ms != null ? ` · <b data-n="${Math.round(res.index_ms)}">0</b> ms` : '');
      stats.querySelectorAll('b[data-n]').forEach((b) => countTo(b, +b.dataset.n, 700));
      if (res.test_command) $('testsCmd').textContent = res.test_command;
      bar.className = 'index-bar on done';
      setTimeout(() => (bar.className = 'index-bar'), 700);
      tree.classList.remove('scan');
      renderTree(); renderRoute(); renderTabs();
      if (S.mode === 'mock') setBugs(S.mock.bugs || res.bugs || []);
      else {
        let bugs = res.bugs || [];
        try { const b2 = await api('/api/bugs', null, 4000); if (Array.isArray(b2) && b2.length) bugs = mergeBugs(bugs, b2); } catch (e) {}
        S.bugId = null; setBugs(bugs);
      }
    } catch (e) {
      bar.className = 'index-bar'; tree.classList.remove('scan'); tree.innerHTML = '';
      stats.className = 'index-stats';
      stats.innerHTML = `<span style="color:var(--red)">Open failed: ${esc(e.message)}</span>`;
    } finally { $('openBtn').disabled = false; }
  }
  function mergeBugs(a, b) { const m = new Map(); [...a, ...b].forEach((x) => { if (x && x.id != null) m.set(String(x.id), Object.assign({}, m.get(String(x.id)) || {}, x)); }); return [...m.values()]; }

  function buildTree(files) {
    const root = { dirs: {}, files: [] };
    files.forEach((f) => {
      if (!f || !f.path) return;
      const parts = String(f.path).replace(/\\/g, '/').split('/');
      let node = root;
      for (let i = 0; i < parts.length - 1; i++) { node = node.dirs[parts[i]] = node.dirs[parts[i]] || { dirs: {}, files: [] }; }
      node.files.push(Object.assign({ name: parts[parts.length - 1] }, f));
    });
    return root;
  }
  function renderTree() {
    const tree = $('tree');
    $('fileCount').textContent = S.files.length;
    if (!S.files.length) { tree.innerHTML = S.project ? '<div class="placeholder">No files</div>' : ''; return; }
    const out = []; let i = 0;
    const walk = (node, depth, prefix) => {
      Object.keys(node.dirs).sort().forEach((d) => {
        const p = prefix + d; const col = S.collapsed.has(p);
        out.push(`<div class="node dir ${col ? 'collapsed' : ''}" data-dir="${esc(p)}" style="padding-left:${6 + depth * 13}px;animation-delay:${Math.min(i++, 40) * 14}ms">${svg('chev', 'chev')}<span class="name">${esc(d)}</span></div>`);
        if (!col) walk(node.dirs[d], depth + 1, p + '/');
      });
      node.files.sort((a, b) => a.name.localeCompare(b.name)).forEach((f) => {
        const p = String(f.path).replace(/\\/g, '/');
        out.push(`<div class="node file ${S.activeTab === p ? 'selected' : ''} ${R.touched.has(p) ? 'touched' : ''}" data-path="${esc(p)}" style="padding-left:${20 + depth * 13}px;animation-delay:${Math.min(i++, 40) * 14}ms" title="${esc(p)}">${svg(f.is_test ? 'testfile' : 'file', 'ic')}<span class="name">${esc(f.name)}</span>${f.protected ? svg('lock', 'lock') : ''}<span class="lines">${f.lines != null ? esc(f.lines) : ''}</span>${svg('eye', 'eye')}</div>`);
      });
    };
    walk(buildTree(S.files), 0, '');
    tree.innerHTML = out.join('');
    applyFocusClass();
  }
  function applyFocusClass() {
    document.querySelectorAll('.node.focus-read,.node.focus-edit').forEach((n) => n.classList.remove('focus-read', 'focus-edit'));
    if (!S.focusPath || !S.run || S.run.status !== 'RUNNING') return;
    const f = S.focus[S.focusPath]; if (!f) return;
    const n = document.querySelector(`.node.file[data-path="${cssEsc(S.focusPath)}"]`);
    if (n) { n.classList.add(f.mode === 'edit' ? 'focus-edit' : 'focus-read'); n.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  function normPath(p) {
    p = String(p || '').replace(/\\/g, '/');
    const roots = [S.project && S.project.root, S.project && S.project.project_root].filter(Boolean).map((r) => String(r).replace(/\\/g, '/').replace(/\/$/, '') + '/');
    roots.forEach((root) => { if (p.toLowerCase().startsWith(root.toLowerCase())) p = p.slice(root.length); });
    return p.replace(/^\.\//, '');
  }

  // ================================================================== bugs
  function setBugs(list) {
    S.bugs = (Array.isArray(list) ? list : []).filter((b) => b && b.id != null);
    if ((S.bugId == null || !S.bugs.some((b) => String(b.id) === S.bugId)) && S.bugs.length) S.bugId = String(S.bugs[0].id);
    renderBugs();
  }
  function renderBugs() {
    $('bugCount').textContent = S.bugs.length;
    $('bugs').innerHTML = S.bugs.length ? S.bugs.map((b, i) => `<button class="bug ${String(b.id) === S.bugId ? 'selected' : ''}" data-bug="${esc(b.id)}" style="animation-delay:${Math.min(i, 20) * 30}ms" title="${esc(b.title || '')}"><span class="bid">${esc(b.id)}</span><span class="btitle">${esc(b.title || b.dir || 'Untitled bug')}</span></button>`).join('') : '<div class="muted">No bugs found. Describe one in the composer.</div>';
    renderComposer();
  }
  function selectBug(id) { S.bugId = id ? String(id) : null; renderBugs(); }
  const currentBug = () => S.bugs.find((b) => String(b.id) === S.bugId) || null;

  async function createBug(text, test) {
    const first = (text.split('\n').find((l) => l.trim()) || 'New bug').replace(/^[#>*\-\s]+/, '').trim();
    const title = first.length > 80 ? first.slice(0, 77) + '…' : first;
    let res;
    if (S.mode === 'mock') { await sleep(300); res = { id: 'NEW-' + (S.bugs.filter((b) => String(b.id).startsWith('NEW-')).length + 1), dir: '.untouched/bugs/new' }; }
    else res = await post('/api/bugs', Object.assign({ title, report: text }, test ? { test_code: test } : {}));
    if (!res || res.id == null) throw new Error('engine returned no bug id');
    const bug = { id: res.id, dir: res.dir, title, report: text };
    S.bugs = mergeBugs(S.bugs, [bug]);
    selectBug(res.id);
    return bug;
  }

  // ================================================================== composer & menus
  const M = { anchor: null, items: [], idx: -1, onPick: null, kind: null };
  function openMenu(anchor, items, onPick, kind) {
    const menu = $('menu');
    M.anchor = anchor; M.items = items; M.onPick = onPick; M.kind = kind || null;
    M.idx = items.findIndex((x) => x.id != null && x.sel); if (kind === 'mention') M.idx = items.findIndex((x) => x.id != null);
    menu.innerHTML = items.length ? items.map((it, i) => {
      if (it.type === 'h') return `<div class="mh">${esc(it.label)}</div>`;
      if (it.type === 'sep') return '<div class="sep"></div>';
      if (it.type === 'empty') return `<div class="empty-mi">${esc(it.label)}</div>`;
      return `<button type="button" class="mi ${it.sel ? 'sel' : ''} ${i === M.idx ? 'kb' : ''}" data-i="${i}" title="${esc(it.title || it.label)}">${it.icon ? svg(it.icon) : ''}${it.badge ? `<b>${esc(it.badge)}</b>` : ''}<span class="ml ${it.mono ? 'mono' : ''}">${esc(it.label)}</span>${it.sub ? `<span class="ms">${esc(it.sub)}</span>` : ''}${it.check ? svg('check', 'ck') : ''}</button>`;
    }).join('') : '<div class="empty-mi">Nothing here</div>';
    menu.hidden = false;
    const r = anchor.getBoundingClientRect(); const mw = menu.offsetWidth; const mh = menu.offsetHeight;
    let left = clamp(r.left, 8, window.innerWidth - mw - 8);
    let top = r.top - mh - 6; if (top < 8) top = r.bottom + 6;
    menu.style.left = left + 'px'; menu.style.top = top + 'px';
    document.querySelectorAll('.cchip.open,.cbtn.on').forEach((c) => c.classList.remove('open', 'on'));
    if (anchor.classList.contains('cchip')) anchor.classList.add('open');
    if (anchor.classList.contains('cbtn')) anchor.classList.add('on');
  }
  function closeMenu() {
    $('menu').hidden = true; M.anchor = null; M.kind = null;
    document.querySelectorAll('.cchip.open,.cbtn.on').forEach((c) => c.classList.remove('open', 'on'));
  }
  const menuOpen = () => !$('menu').hidden;
  function menuMove(d) {
    const idxs = M.items.map((x, i) => (x.id != null ? i : -1)).filter((i) => i >= 0); if (!idxs.length) return;
    let p = idxs.indexOf(M.idx); p = p < 0 ? 0 : (p + d + idxs.length) % idxs.length; M.idx = idxs[p];
    $('menu').querySelectorAll('.mi').forEach((b) => b.classList.toggle('kb', +b.dataset.i === M.idx));
    const cur = $('menu').querySelector('.mi.kb'); if (cur) cur.scrollIntoView({ block: 'nearest' });
  }
  function menuPick(i) { const it = M.items[i]; const fn = M.onPick; closeMenu(); if (it && fn) fn(it); }

  function renderComposer() {
    const text = $('cmpText') ? $('cmpText').value.trim() : '';
    const bug = currentBug();
    const ctx = $('cmpCtx');
    if (text) ctx.innerHTML = `<span class="pill"><b>NEW</b><span>new bug report</span></span><span>saved with the project, then run unattended</span>`;
    else if (bug) ctx.innerHTML = `<span>Run</span><span class="pill" title="${esc(bug.title || '')}"><b>${esc(bug.id)}</b><span>${esc(bug.title || bug.dir || '')}</span></span>`;
    else ctx.innerHTML = '<span>Pick a bug or describe a new one</span>';
    $('bugChipText').textContent = bug ? String(bug.id) : 'Bugs';
    const w = S.pick.worker;
    $('modelChipText').innerHTML = w ? `${esc(niceModel(w))} <span class="tier">· ${tierOf(w)}</span>` : 'model';
    $('modelChip').title = w ? `Worker model (scout + fixer): ${w}${S.pick.strong ? '\nStrong model (plan, escalation, review): ' + S.pick.strong : ''}` : 'Models';
    const running = !!(S.run && S.run.status === 'RUNNING');
    $('sendBtn').disabled = running;
  }
  function autoGrow() { const t = $('cmpText'); t.style.height = 'auto'; t.style.height = Math.min(160, t.scrollHeight) + 'px'; }

  function openModelMenu() {
    const items = [];
    const add = (label, list, role) => {
      if (!list.length) return;
      if (items.length) items.push({ type: 'sep' });
      items.push({ type: 'h', label });
      list.forEach((m) => items.push({ id: role + ':' + m, role, model: m, label: niceModel(m), sub: tierOf(m), title: m, mono: true, sel: S.pick[role] === m, check: true }));
    };
    add('Worker · scout + fixer', S.models.worker, 'worker');
    add('Strong · plan, escalate, review', S.models.strong, 'strong');
    if (!items.length) items.push({ type: 'empty', label: 'No models reported by the engine' });
    openMenu($('modelChip'), items, (it) => {
      S.pick[it.role] = it.model; store.set('pick', S.pick);
      renderComposer(); renderModelChips(); renderRoute();
      toast(`${it.role === 'worker' ? 'Worker' : 'Strong'} model: ${niceModel(it.model)}`, 1600);
    });
  }
  function openBugMenu() {
    const items = S.bugs.map((b) => ({ id: String(b.id), label: b.title || b.dir || 'Untitled', badge: String(b.id), sel: String(b.id) === S.bugId, check: true, title: b.title }));
    if (!items.length) items.push({ type: 'empty', label: S.project ? 'No bugs found in this folder' : 'Open a folder first' });
    items.push({ type: 'sep' }, { id: '__new', icon: 'plus', label: 'Describe a new bug' });
    openMenu($('bugChip'), items, (it) => {
      if (it.id === '__new') { $('cmpText').focus(); return; }
      selectBug(it.id);
    });
  }
  function openPlusMenu() {
    const testOpen = !$('cmpTest').hidden;
    openMenu($('cmpPlus'), [
      { id: 'test', icon: 'attach', label: testOpen ? 'Remove failing test' : 'Attach a failing test' },
      { id: 'mention', icon: 'at', label: 'Mention a file' },
      { type: 'sep' },
      { id: 'folder', icon: 'folder', label: 'Open another folder' },
    ], (it) => {
      if (it.id === 'test') { const t = $('cmpTest'); t.hidden = !t.hidden; if (!t.hidden) t.focus(); else t.value = ''; }
      else if (it.id === 'mention') { const t = $('cmpText'); t.focus(); const v = t.value; t.value = v + (v && !/\s$/.test(v) ? ' @' : '@'); t.setSelectionRange(t.value.length, t.value.length); onComposerInput(); }
      else if (it.id === 'folder') { if (UI.lc) { UI.lc = false; saveLayout(); applyLayout(); } $('openPath').focus(); $('openPath').select(); }
    });
  }
  function mentionQuery() {
    const t = $('cmpText'); const upto = t.value.slice(0, t.selectionStart);
    const m = upto.match(/(^|\s)@([\w./\\-]*)$/); return m ? m[2] : null;
  }
  function onComposerInput() {
    autoGrow(); renderComposer();
    const q = mentionQuery();
    if (q == null || !S.files.length) { if (M.kind === 'mention') closeMenu(); return; }
    const ql = q.toLowerCase();
    const hits = S.files.map((f) => String(f.path).replace(/\\/g, '/')).filter((p) => p.toLowerCase().includes(ql))
      .sort((a, b) => (a.toLowerCase().indexOf(ql) - b.toLowerCase().indexOf(ql)) || a.length - b.length).slice(0, 8);
    const items = hits.length ? [{ type: 'h', label: 'Files' }].concat(hits.map((p) => ({ id: p, label: p, icon: 'file', mono: true }))) : [{ type: 'empty', label: 'No matching file' }];
    openMenu($('cmpText'), items, (it) => {
      const t = $('cmpText'); const pos = t.selectionStart; const before = t.value.slice(0, pos).replace(/@([\w./\\-]*)$/, '@' + it.id + ' ');
      t.value = before + t.value.slice(pos); t.focus(); t.setSelectionRange(before.length, before.length); autoGrow(); renderComposer();
    }, 'mention');
  }
  async function send() {
    if (S.run && S.run.status === 'RUNNING') return;
    const text = $('cmpText').value.trim(); const test = $('cmpTest').value.trim();
    if (text) {
      if (S.mode === 'live' && !S.project && !(S.config && S.config.root)) { toast('Open a project folder first'); return; }
      $('sendBtn').classList.add('busy'); $('sendBtn').disabled = true;
      try {
        const bug = await createBug(text, test);
        $('cmpText').value = ''; $('cmpTest').value = ''; $('cmpTest').hidden = true; autoGrow();
        toast(`Bug ${bug.id} saved · running`);
      } catch (e) { toast('Could not save the bug: ' + e.message, 4000); $('sendBtn').classList.remove('busy'); $('sendBtn').disabled = false; return; }
      $('sendBtn').classList.remove('busy');
    }
    startRun();
  }

  // ================================================================== tabs & code viewer
  async function openFile(path) {
    path = String(path).replace(/\\/g, '/');
    let tab = S.tabs.find((t) => t.path === path);
    if (!tab) {
      tab = { path, content: null };
      S.tabs.push(tab);
      try {
        if (S.mode === 'mock') tab.content = (S.mock.files && S.mock.files[path]) != null ? S.mock.files[path] : '# (content not available in demo mode)\n';
        else { const r = await api('/api/file?path=' + encodeURIComponent(path)); tab.content = r.content != null ? r.content : ''; }
      } catch (e) { tab.content = '# could not load file: ' + e.message + '\n'; }
    }
    return tab;
  }
  async function showFile(path) { await openFile(path); switchTab(path); }
  function switchTab(id) {
    S.activeTab = id; renderTabs();
    $('agentView').hidden = id !== 'agent';
    $('traceView').hidden = id !== 'trace';
    $('codeView').hidden = id === 'agent' || id === 'trace';
    if (id === 'trace') { $('traceDot').hidden = true; if (!S.traceLayout) setTraceLayout($('centerBody').clientWidth >= 900 ? 'split' : 'timeline'); renderTrace(); }
    else if (id !== 'agent') renderCode();
    else updateRail();
    document.querySelectorAll('.node.file').forEach((n) => n.classList.toggle('selected', n.dataset.path === id));
  }
  function closeTab(path) {
    S.tabs = S.tabs.filter((t) => t.path !== path);
    if (S.activeTab === path) switchTab('agent'); else renderTabs();
  }
  function renderTabs() {
    const tabs = $('tabs');
    tabs.querySelectorAll('.tab.file').forEach((n) => n.remove());
    tabs.querySelector('[data-tab="agent"]').classList.toggle('active', S.activeTab === 'agent');
    tabs.querySelector('[data-tab="trace"]').classList.toggle('active', S.activeTab === 'trace');
    S.tabs.forEach((t) => {
      const live = S.focusPath === t.path && S.run && S.run.status === 'RUNNING';
      tabs.appendChild(el(`<button class="tab file ${S.activeTab === t.path ? 'active' : ''} ${live ? 'live' : ''}" data-tab="${esc(t.path)}" title="${esc(t.path)}">${live ? '<span class="ldot"></span>' : svg('file')}${esc(t.path.split('/').pop())}<span class="x" data-close="${esc(t.path)}" title="Close">${svg('x')}</span></button>`));
    });
  }
  function renderCode() {
    const tab = S.tabs.find((t) => t.path === S.activeTab); if (!tab) return;
    const f = S.files.find((x) => String(x.path).replace(/\\/g, '/') === tab.path) || {};
    const lang = f.lang || (tab.path.endsWith('.py') ? 'python' : 'text');
    const foc = S.focus[tab.path];
    $('codeHead').innerHTML = `${svg('file')}<span>${esc(tab.path)}</span>${f.protected ? `<span class="mtag">${svg('lock')} protected</span>` : ''}${foc ? `<span class="mtag ${foc.mode === 'edit' ? 'strong' : ''}">${foc.mode === 'edit' ? 'agent editing' : 'agent reading'} L${esc(foc.start)}–${esc(foc.end)}</span>` : ''}<span class="ro">read-only</span>`;
    $('codeHead').querySelectorAll('.mtag svg').forEach((s) => { s.style.width = '11px'; s.style.height = '11px'; });
    const lines = lang === 'python' ? highlightPy(tab.content || '') : (tab.content || '').split('\n').map(esc);
    if (lines.length && lines[lines.length - 1] === '') lines.pop();
    const s = foc ? num(foc.start, 0) : 0, e = foc ? num(foc.end, s) : -1;
    const cls = foc && foc.mode === 'edit' ? 'hl-edit' : 'hl-read';
    $('code').innerHTML = lines.map((l, i) => `<div class="ln ${i + 1 >= s && i + 1 <= e ? cls : ''}"><span class="n">${i + 1}</span><span class="c">${l || ' '}</span></div>`).join('');
    if (foc) { const first = $('code').children[Math.max(0, s - 4)]; if (first) first.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  }
  const PY_KW = new Set('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield self'.split(' '));
  function highlightPy(src) {
    const re = /("""[\s\S]*?(?:"""|$)|'''[\s\S]*?(?:'''|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|#[^\n]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b)/g;
    const lines = ['']; let last = 0, m, prevWord = '';
    const push = (text, cls) => {
      text.split('\n').forEach((part, i) => {
        if (i > 0) lines.push('');
        if (part) lines[lines.length - 1] += cls ? `<span class="${cls}">${esc(part)}</span>` : esc(part);
      });
    };
    while ((m = re.exec(src))) {
      if (m.index > last) push(src.slice(last, m.index));
      const t = m[0]; let cls = null;
      if (t[0] === '"' || t[0] === "'") cls = 'tok-str';
      else if (t[0] === '#') cls = 'tok-com';
      else if (/^\d/.test(t)) cls = 'tok-num';
      else if (PY_KW.has(t)) cls = 'tok-kw';
      else if (prevWord === 'def' || prevWord === 'class') cls = 'tok-fn';
      push(t, cls); if (/^[A-Za-z_]/.test(t)) prevWord = t;
      last = m.index + t.length;
      if (t.length === 0) re.lastIndex++;
    }
    if (last < src.length) push(src.slice(last));
    return lines;
  }

  // ================================================================== phase rail
  function renderRail() {
    $('rail').innerHTML = '<div class="rail-fill" id="railFill"></div>' + PHASES.map((p) => `<div class="phase" data-phase="${p}"><span class="pdot">${svg('check')}</span><span>${p}</span><span class="pt"></span></div>`).join('');
  }
  function updateRail() {
    let lastIdx = -1;
    PHASES.forEach((p, i) => {
      const node = document.querySelector(`.phase[data-phase="${p}"]`); if (!node) return;
      const st = R.phases[p];
      node.className = 'phase' + (st === 'start' ? ' active' : st === 'ok' ? ' ok' : st === 'fail' ? ' fail' : '');
      if (p === 'DONE' && R.done && (R.done.status === 'FIXED' || R.done.status === 'ALREADY_PASSING')) node.className = 'phase ok done-fixed';
      node.querySelector('.pdot').innerHTML = st === 'fail' ? svg('x') : svg('check');
      node.querySelector('.pt').textContent = R.phaseT[p] != null ? R.phaseT[p].toFixed(1) + 's' : '';
      if (st) lastIdx = i;
    });
    const fill = $('railFill'); if (!fill) return;
    if (lastIdx < 0) { fill.style.height = '0'; return; }
    const target = document.querySelector(`.phase[data-phase="${PHASES[lastIdx]}"]`);
    fill.style.height = Math.max(0, target.offsetTop + target.offsetHeight / 2 - 30) + 'px';
  }

  // ================================================================== feed
  function feedAppend(node) {
    const wrap = $('feedWrap');
    const empty = $('emptyState'); if (empty) empty.remove();
    $('feed').appendChild(node);
    if (!S.userScrolled) wrap.scrollTop = wrap.scrollHeight;
    else $('jumpBtn').hidden = false;
  }
  function agentInfo(a) { a = String(a || 'orchestrator').toLowerCase(); return Object.assign({ key: a }, AGENTS[a] || { name: a.charAt(0).toUpperCase() + a.slice(1), role: '', icon: a.includes('fix') ? 'fixer' : 'code' }); }
  function avatarHtml(a, cls) { const i = agentInfo(a); return `<div class="avatar ${esc(i.key)} ${cls || ''}">${svg(i.icon)}</div>`; }
  function groupFor(agent, t) {
    agent = String(agent || 'orchestrator').toLowerCase();
    if (R.lastGroup && R.lastGroup.agent === agent) return R.lastGroup.body;
    const i = agentInfo(agent);
    const model = R.currentModel[agent] || (agent === 'orchestrator' ? orchestratorModel() : '');
    const g = el(`<div class="group"><div>${avatarHtml(agent)}</div><div class="gbody"><div class="ghead"><span class="gname">${esc(i.name)}</span><span class="grole">${esc(i.role)}</span><span class="gmodel" title="${esc(model)}">${esc(niceModel(model))}${model ? ' · ' : ''}<span class="ts">${fmtT(num(t))}</span></span></div></div></div>`);
    feedAppend(g);
    R.lastGroup = { agent, body: g.querySelector('.gbody') };
    return R.lastGroup.body;
  }
  function addToGroup(agent, t, node) {
    const body = groupFor(agent, t); body.appendChild(node);
    if (!S.userScrolled) $('feedWrap').scrollTop = $('feedWrap').scrollHeight;
  }
  function argsText(args) {
    if (args == null) return '';
    if (typeof args !== 'object') return String(args);
    if (args.path) return args.path + (args.start ? `:${args.start}${args.end ? '-' + args.end : ''}` : '') + (args.new != null ? '  ' + JSON.stringify(args.old || '') + ' → ' + JSON.stringify(args.new) : '');
    if (args.query) return JSON.stringify(args.query);
    if (args.cmd) return args.cmd;
    if (args.code) return args.code;
    return Object.keys(args).map((k) => k + '=' + (typeof args[k] === 'string' ? args[k] : JSON.stringify(args[k]))).join('  ');
  }
  const toolIcon = (tool) => (tool === 'probe' ? 'probe_tool' : ICONS[tool] ? tool : 'code');

  // ================================================================== evidence
  function diffLinesHtml(unified, animate) {
    const lines = String(unified || '').replace(/\n$/, '').split('\n');
    let add = 0, del = 0;
    const html = lines.map((l, i) => {
      let cls = 'ctx', g = ' ', body = l;
      if (l.startsWith('+++') || l.startsWith('---')) { cls = 'file'; g = ''; }
      else if (l.startsWith('@@')) { cls = 'hunk'; g = ''; }
      else if (l.startsWith('+')) { cls = 'add'; g = '+'; body = l.slice(1); add++; }
      else if (l.startsWith('-')) { cls = 'del'; g = '−'; body = l.slice(1); del++; }
      else if (l.startsWith(' ')) body = l.slice(1);
      return `<div class="dl ${cls}" style="animation-delay:${animate ? Math.min(i, 60) * 45 : 0}ms"><span class="g">${g}</span>${esc(body)}</div>`;
    }).join('');
    return { html, add, del };
  }
  function renderDiff(d, animate) {
    if (!d) return;
    R.diffView = d.attempt;
    const { html, add, del } = diffLinesHtml(d.unified, animate);
    const attempts = R.diffs.length > 1 ? `<div class="attempts">${R.diffs.map((x) => `<button data-attempt="${esc(x.attempt)}" class="${x.attempt === d.attempt ? 'on' : ''} ${R.failedAttempts.has(x.attempt) ? 'bad' : ''}">attempt ${esc(x.attempt)}</button>`).join('')}</div>` : '';
    $('diff').innerHTML = (d.unified && html) || '<div class="placeholder">(empty diff)</div>';
    const old = $('diffCard').querySelector('.attempts'); if (old) old.remove();
    if (attempts) $('diffCard').appendChild(el(attempts));
    $('diffMeta').innerHTML = `${esc(d.file || '')} · <b>attempt ${esc(d.attempt != null ? d.attempt : '?')}</b> · +${add} −${del}`;
  }
  function renderTests() {
    const t = R.tests, card = $('testsCard');
    if (!t) { card.className = 'card'; $('testsPassed').textContent = '–'; $('testsTotal').textContent = '–'; $('testsBarFill').style.width = '0'; $('testsLabel').textContent = 'not run yet'; $('failing').innerHTML = ''; return; }
    const total = num(t.total, num(t.passed) + num(t.failed) + num(t.errors));
    const passed = num(t.passed); const bad = num(t.failed) + num(t.errors);
    const green = total > 0 && bad === 0 && passed >= total;
    card.className = 'card ' + (green ? 'green' : 'red');
    countTo($('testsPassed'), passed); $('testsTotal').textContent = total;
    $('testsBarFill').style.width = (total ? (passed / total) * 100 : 0) + '%';
    $('testsLabel').textContent = green ? 'all tests pass' : `${num(t.failed)} failed · ${num(t.errors)} errors`;
    const failing = Array.isArray(t.failing) ? t.failing : [];
    let html = failing.slice(0, 12).map((f, i) => `<li title="${esc(f)}" style="animation-delay:${i * 60}ms">${svg('x')}<span>${esc(String(f).split('.').slice(-2).join('.'))}</span></li>`).join('');
    if (!green && t.tail) { const last = String(t.tail).trim().split('\n').filter((x) => /Error|assert|FAIL/i.test(x))[0]; if (last) html += `<li class="tail">${esc(last)}</li>`; }
    $('failing').innerHTML = html;
  }
  function renderGuards() {
    const extra = Object.keys(R.guards).filter((n) => !GUARDS.some((g) => g.name === n)).map((n) => ({ name: n, label: n.replace(/_/g, ' '), icon: 'verifier' }));
    $('guards').innerHTML = GUARDS.concat(extra).map((g) => {
      const st = R.guards[g.name];
      const cls = st ? (st.ok ? 'ok' : 'bad') : '';
      return `<li class="guard ${cls}" data-guard="${esc(g.name)}"><span class="gi">${svg(st && !st.ok ? 'x' : 'check')}</span><span class="gn">${svg(g.icon)}${esc(g.label)}</span><span class="gd" title="${st ? esc(st.detail || '') : ''}">${st ? esc(st.detail || '') : 'pending'}</span></li>`;
    }).join('');
  }
  function renderUsage(flashModel) {
    const rows = Object.values(R.usage);
    if (!rows.length) { $('usageBody').innerHTML = '<tr class="muted-row"><td colspan="4">no model calls yet</td></tr>'; $('usageTotal').textContent = '$0.0000'; return; }
    $('usageBody').innerHTML = rows.map((u) => `<tr class="${u.model === flashModel ? 'flash' : ''}"><td title="${esc(u.model)}">${esc(niceModel(u.model))}</td><td>${num(u.calls)}</td><td>${fmtK(num(u.tokens_in))} / ${fmtK(num(u.tokens_out))}</td><td>$${num(u.cost_usd).toFixed(4)}</td></tr>`).join('');
    $('usageTotal').textContent = '$' + totalCost().toFixed(4);
  }
  const totalCost = () => Object.values(R.usage).reduce((a, u) => a + num(u.cost_usd), 0);

  // ================================================================== trace: build a tree from the raw events
  function buildTrace(events) {
    const T = { phases: [], pre: null, start: null, done: null, totals: { tools: 0, calls: 0, tin: 0, tout: 0, cost: 0 }, lastT: 0 };
    let phase = null, deleg = null, key = 0;
    const tools = {}; const lastU = {};
    const newPhase = (name, t) => { phase = { kind: 'phase', key: 'p' + (key++), name, t0: t, t1: null, status: 'start', kids: [], usage: null, models: new Set(), gates: [] }; T.phases.push(phase); deleg = null; return phase; };
    const cur = () => phase || newPhase('START', 0);
    const container = (agent) => (deleg && deleg.phase === phase && String(agent || '').toLowerCase() !== 'orchestrator' ? deleg : cur());
    const touch = (t) => { if (deleg) deleg.t1 = Math.max(deleg.t1 || 0, t); };
    const addUsage = (node, m, d) => { node.usage = node.usage || { tin: 0, tout: 0, calls: 0, cost: 0 }; node.usage.tin += d.tin; node.usage.tout += d.tout; node.usage.calls += d.calls; node.usage.cost += d.cost; node.models.add(m); };
    (events || []).forEach((e) => {
      if (!e || typeof e !== 'object') return;
      const t = num(e.t, T.lastT); T.lastT = Math.max(T.lastT, t);
      try {
        switch (e.type) {
          case 'run_start': T.start = e; break;
          case 'phase': {
            const name = String(e.name || '').toUpperCase(); if (!name) break;
            const st = e.status || 'start';
            const inFix = phase && phase.name === 'FIX' && phase.status === 'start';
            if (name === 'VERIFY' && inFix) {
              if (st === 'start') { const g = { kind: 'gate', key: 'g' + (key++), t0: t, status: 'start' }; phase.gates.push(g); container('gate').kids.push(g); }
              else { const g = phase.gates[phase.gates.length - 1]; if (g) { g.status = st; g.t1 = t; } }
              touch(t); break;
            }
            if (st === 'start') { if (phase && phase.t1 == null) phase.t1 = t; newPhase(name, t); if (e.detail) phase.detail = e.detail; }
            else {
              let p = null; for (let i = T.phases.length - 1; i >= 0; i--) if (T.phases[i].name === name) { p = T.phases[i]; break; }
              if (!p) p = newPhase(name, t);
              p.status = st; p.t1 = t; if (e.detail) p.detail = e.detail;
              if (e.files != null) p.detail = (p.detail ? p.detail + ' · ' : '') + e.files + ' files' + (e.index_ms != null ? ' · ' + Math.round(e.index_ms) + ' ms' : '');
            }
            break;
          }
          case 'delegate': {
            const p = cur();
            deleg = { kind: 'delegate', key: 'd' + (key++), phase: p, from: e.from || 'orchestrator', to: e.to || 'agent', model: e.model, brief: e.brief, t0: t, t1: t, kids: [], usage: null, models: new Set() };
            if (e.model) deleg.models.add(e.model);
            p.kids.push(deleg); break;
          }
          case 'tool_call': {
            const n = { kind: 'tool', key: 't' + (e.id != null ? e.id : key++), agent: e.agent, tool: e.tool || 'tool', args: e.args, t0: t, result: null };
            if (e.id != null) tools[String(e.id)] = n;
            container(e.agent).kids.push(n); T.totals.tools++; touch(t); break;
          }
          case 'tool_result': {
            let n = e.id != null ? tools[String(e.id)] : null;
            if (!n) { n = { kind: 'tool', key: 't' + (key++), agent: e.agent, tool: e.tool || 'tool', args: null, t0: t }; container(e.agent).kids.push(n); T.totals.tools++; }
            n.result = { ok: e.ok !== false, summary: e.summary, t }; touch(t); break;
          }
          case 'message': if (e.text) { container(e.agent).kids.push({ kind: 'msg', role: e.role === 'thought' ? 'thought' : 'say', agent: e.agent, text: String(e.text), t0: t }); touch(t); } break;
          case 'tests': container(e.agent).kids.push({ kind: 'tests', t0: t, passed: num(e.passed), failed: num(e.failed), errors: num(e.errors), total: num(e.total, num(e.passed) + num(e.failed) + num(e.errors)), failing: Array.isArray(e.failing) ? e.failing : [] }); touch(t); break;
          case 'diff': if (e.unified) { container(e.agent || 'fixer').kids.push({ kind: 'diff', key: 'x' + (key++), t0: t, file: e.file ? normPath(e.file) : '', unified: e.unified, attempt: e.attempt }); touch(t); } break;
          case 'guard': if (e.name) { container(e.agent).kids.push({ kind: 'guard', t0: t, name: e.name, ok: e.ok !== false, detail: e.detail }); touch(t); } break;
          case 'escalate': cur().kids.push({ kind: 'escalate', t0: t, from: e.from_model, to: e.to_model, reason: e.reason }); break;
          case 'usage': {
            if (!e.model) break;
            const prev = lastU[e.model] || { tin: 0, tout: 0, calls: 0, cost: 0 };
            const now = { tin: num(e.tokens_in), tout: num(e.tokens_out), calls: num(e.calls), cost: num(e.cost_usd) };
            const d = { tin: Math.max(0, now.tin - prev.tin), tout: Math.max(0, now.tout - prev.tout), calls: Math.max(0, now.calls - prev.calls), cost: Math.max(0, now.cost - prev.cost) };
            lastU[e.model] = now;
            addUsage(deleg && deleg.phase === phase ? deleg : cur(), e.model, d);
            T.totals.calls += d.calls; T.totals.tin += d.tin; T.totals.tout += d.tout; T.totals.cost += d.cost;
            break;
          }
          case 'done': T.done = e; break;
          default: break; // file_focus and unknown types are not part of the trace
        }
      } catch (err) { console.warn('trace: skipped event', e.type, err); }
    });
    // close open phases; infer the result of a FIX attempt that was superseded
    T.phases.forEach((p, i) => {
      if (p.t1 == null) p.t1 = i + 1 < T.phases.length ? T.phases[i + 1].t0 : (T.done ? num(T.done.t, T.lastT) : T.lastT);
      if (p.status === 'start' && (i + 1 < T.phases.length || T.done)) { const g = p.gates[p.gates.length - 1]; p.status = g && g.status === 'fail' ? 'fail' : (g && g.status === 'ok' ? 'ok' : 'skip'); }
    });
    T.elapsed = T.done && T.done.elapsed_s != null ? num(T.done.elapsed_s) : T.lastT;
    return T;
  }

  // ================================================================== trace: render
  function setTraceLayout(v) {
    S.traceLayout = v; $('traceBody').dataset.layout = v;
    $('traceSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.tv === v));
  }
  const stIcon = (st) => `<span class="t-st ${st === 'ok' ? 'ok' : st === 'fail' ? 'fail' : st === 'start' ? 'run' : ''}">${st === 'ok' ? svg('check') : st === 'fail' ? svg('x') : ''}</span>`;
  const isOpen = (k, def) => (S.traceOpen.has(k) ? S.traceOpen.get(k) : def);
  const tokHtml = (u) => (u && (u.tin || u.tout) ? `<span class="tok" title="tokens in / out · ${u.calls} call(s)"><b>${fmtK(u.tin)}</b>/<b>${fmtK(u.tout)}</b> tok</span>${u.cost ? `<span>$${u.cost.toFixed(4)}</span>` : ''}` : '');
  const atHtml = (t) => `<span class="at">+${num(t).toFixed(1)}s</span>`;
  function sumUsage(p) {
    const u = { tin: 0, tout: 0, calls: 0, cost: 0 }; const models = new Set(p.models);
    const add = (x) => { if (!x) return; u.tin += x.tin; u.tout += x.tout; u.calls += x.calls; u.cost += x.cost; };
    add(p.usage); p.kids.forEach((k) => { if (k.kind === 'delegate') { add(k.usage); k.models.forEach((m) => models.add(m)); } });
    return { u, models };
  }
  function kidHtml(k) {
    switch (k.kind) {
      case 'delegate': {
        const ti = agentInfo(k.to); const fi = agentInfo(k.from);
        const strong = k.model && k.model === (R.actual.strong || S.pick.strong);
        return `<details class="t-node t-del" data-key="${k.key}" ${isOpen(k.key, true) ? 'open' : ''}><summary>${svg('chevr', 'tw')}<span class="who">${esc(fi.name)}</span>${svg('arrow', 'arr')}<span class="who">${esc(ti.name)}</span>${k.model ? `<span class="mtag ${strong ? 'strong' : ''}" style="margin-left:4px" title="${esc(k.model)}">${esc(niceModel(k.model))}</span>` : ''}<span class="t-meta">${tokHtml(k.usage)}<span>${fmtS(Math.max(0, num(k.t1) - num(k.t0)))}</span><span>+${num(k.t0).toFixed(1)}s</span></span></summary>${k.brief ? `<div class="brief">${md(k.brief)}</div>` : ''}<div class="t-kids">${k.kids.map(kidHtml).join('') || '<div class="t-row"><span class="tx muted">no steps recorded</span></div>'}</div></details>`;
      }
      case 'tool': {
        const r = k.result; const dur = r ? Math.max(0, num(r.t) - num(k.t0)) : null;
        const args = k.args == null ? '' : (typeof k.args === 'object' ? JSON.stringify(k.args, null, 2) : String(k.args));
        return `<details class="t-tool" data-key="${esc(k.key)}" ${isOpen(k.key, false) ? 'open' : ''}><summary>${atHtml(k.t0)}${svg(toolIcon(k.tool), 'tic')}<span class="tn">${esc(k.tool)}</span><span class="ta">${esc(argsText(k.args))}</span><span class="tr ${r && !r.ok ? 'fail' : ''}">${r ? esc(r.summary || (r.ok ? 'ok' : 'failed')) : '<span class="spinner" style="display:inline-block"></span>'}</span>${dur != null ? `<span class="dur">${dur.toFixed(1)}s</span>` : ''}</summary><div class="io">${args ? `<label>args</label><pre>${esc(args)}</pre>` : ''}${r ? `<label>result · ${r.ok ? 'ok' : 'failed'}</label><pre>${esc(r.summary || '')}</pre>` : ''}</div></details>`;
      }
      case 'msg': return `<div class="t-row ${k.role}">${atHtml(k.t0)}<span class="tx">${k.role === 'thought' ? '' : `<b>${esc(agentInfo(k.agent).name)}:</b> `}${md(k.text.length > 600 ? k.text.slice(0, 600) + '…' : k.text)}</span></div>`;
      case 'tests': {
        const bad = k.failed + k.errors; const green = k.total > 0 && bad === 0;
        return `<div class="t-tests ${green ? 'green' : ''}">${atHtml(k.t0)}<span class="bar"><i style="width:${k.total ? (k.passed / k.total) * 100 : 0}%"></i></span><span class="lbl">${k.passed}/${k.total} pass${bad ? ` · ${bad} failing` : ''}</span><span class="fl" title="${esc(k.failing.join('\n'))}">${esc(k.failing.slice(0, 3).map((f) => String(f).split('.').pop()).join(', '))}</span></div>`;
      }
      case 'diff': {
        const { html, add, del } = diffLinesHtml(k.unified, false);
        return `<details class="t-diff" data-key="${k.key}" ${isOpen(k.key, false) ? 'open' : ''}><summary>${atHtml(k.t0)}${svg('diff')}<span>patch <b>attempt ${esc(k.attempt != null ? k.attempt : '?')}</b> · ${esc(k.file)} · +${add} −${del}</span></summary><div class="diff">${html}</div></details>`;
      }
      case 'guard': return `<div class="t-row guard ${k.ok ? 'ok' : 'bad'}">${atHtml(k.t0)}<span class="tx"><b>${k.ok ? 'pass' : 'FAIL'}</b> ${esc(k.name.replace(/_/g, ' '))}${k.detail ? ` <span class="muted">· ${esc(k.detail)}</span>` : ''}</span></div>`;
      case 'gate': return `<div class="t-row guard ${k.status === 'ok' ? 'ok' : k.status === 'fail' ? 'bad' : ''}">${atHtml(k.t0)}<span class="tx"><b>${k.status === 'ok' ? 'GATE PASSED' : k.status === 'fail' ? 'GATE REJECTED' : 'gate running'}</b> <span class="muted">finish gate (verify)</span></span></div>`;
      case 'escalate': return `<div class="t-row esc">${atHtml(k.t0)}<span class="tx">Escalate <s>${esc(niceModel(k.from))}</s> → <b>${esc(niceModel(k.to))}</b>${k.reason ? ` <span class="muted">· ${md(k.reason)}</span>` : ''}</span></div>`;
      default: return '';
    }
  }
  function renderTrace() {
    const tl = $('traceTl'); if (!tl) return;
    const T = buildTrace(R.events);
    // toolbar stats
    $('traceStats').innerHTML = R.events.length ? `<span><b>${fmtS(T.elapsed)}</b> elapsed</span><span><b>${T.totals.tools}</b> tool calls</span><span class="opt"><b>${T.totals.calls}</b> model calls</span><span class="opt"><b>${fmtK(T.totals.tin + T.totals.tout)}</b> tokens</span><span><b>$${T.totals.cost.toFixed(4)}</b></span>` : '';
    $('dlTrace').disabled = !R.events.length; $('dlReport').disabled = !R.done;
    if (!R.events.length) {
      tl.innerHTML = '<div class="trace-empty">Run a bug to record a trace. Every phase, delegation, tool call, test run and diff shows up here, with the model and tokens for each step.</div>';
    } else {
      const total = Math.max(0.1, T.elapsed, T.lastT);
      const top = T.phases.filter((p) => p.name !== 'START' || p.kids.length);
      const gantt = `<div class="gantt">${top.map((p) => `<div class="gs ${p.status} ${esc(p.name)}" data-jump="${p.key}" style="flex:${Math.max(0.6, (num(p.t1) - num(p.t0)))} 0 0" title="${esc(p.name)} · ${fmtS(num(p.t1) - num(p.t0))}">${esc(p.name)}</div>`).join('')}</div><div class="gaxis"><span>0s</span><span>${fmtS(total / 2)}</span><span>${fmtS(total)}</span></div>`;
      const phases = top.map((p) => {
        const { u, models } = sumUsage(p);
        const ms = [...models].map((m) => `<span class="mtag" style="margin-left:0" title="${esc(m)}">${esc(niceModel(m))}</span>`).join('');
        return `<details class="t-node t-phase" id="tp-${p.key}" data-key="${p.key}" ${isOpen(p.key, true) ? 'open' : ''}><summary>${svg('chevr', 'tw')}${stIcon(p.status)}<span class="pn">${esc(p.name)}</span>${p.detail ? `<span class="muted" style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0">${esc(p.detail)}</span>` : ''}<span class="t-meta">${ms}${tokHtml(u)}<span>${fmtS(num(p.t1) - num(p.t0))}</span><span>+${num(p.t0).toFixed(1)}s</span></span></summary>${p.kids.length ? `<div class="t-kids">${p.kids.map(kidHtml).join('')}</div>` : ''}</details>`;
      }).join('');
      const d = T.done;
      const doneHtml = d ? (() => { const st = String(d.status || 'ERROR').toUpperCase(); const good = st === 'FIXED' || st === 'ALREADY_PASSING'; return `<div class="t-done ${good ? '' : 'bad'}">${svg(good ? 'check' : 'x')}${esc(st.replace('_', ' '))}<span>${fmtS(T.elapsed)} · $${T.totals.cost.toFixed(4)}</span></div>`; })() : '';
      const keepScroll = tl.scrollTop;
      tl.innerHTML = gantt + phases + doneHtml;
      tl.scrollTop = keepScroll;
    }
    renderExplain(T);
  }
  let traceQueued = false;
  function queueTrace() { if (traceQueued || S.activeTab !== 'trace') return; traceQueued = true; requestAnimationFrame(() => { traceQueued = false; renderTrace(); }); }

  function synthReport(d) {
    const st = String(d.status || 'ERROR').toUpperCase();
    return `# Fix report${R.runStart && R.runStart.bug_id ? ' ' + R.runStart.bug_id : ''}\n\n**Status:** ${st}\n\n## Root cause\n${d.root_cause || '–'}\n\n## Change\n${d.summary || '–'}\n` + (d.diff ? `\n## Patch\n\`\`\`diff\n${String(d.diff).replace(/\n$/, '')}\n\`\`\`\n` : '');
  }
  function glanceMd(T) {
    const lines = ['## How the agent got there', ''];
    T.phases.filter((p) => p.name !== 'START').forEach((p) => {
      const dels = p.kids.filter((k) => k.kind === 'delegate');
      const res = p.status === 'ok' ? 'ok' : p.status === 'fail' ? '**failed**' : p.status === 'skip' ? 'superseded' : 'running';
      lines.push(`- **${p.name}** (${fmtS(num(p.t1) - num(p.t0))}, ${res})${p.detail ? ': ' + p.detail : ''}`);
      dels.forEach((k) => {
        const toolsN = k.kids.filter((x) => x.kind === 'tool').length;
        lines.push(`  - ${agentInfo(k.from).name} delegated to **${agentInfo(k.to).name}** on \`${niceModel(k.model) || 'model'}\`, ${toolsN} tool call${toolsN === 1 ? '' : 's'}${k.usage ? `, ${fmtK(k.usage.tin + k.usage.tout)} tokens` : ''}.${k.brief ? ' Why: ' + String(k.brief).replace(/\n+/g, ' ').slice(0, 220) : ''}`);
      });
      p.kids.filter((k) => k.kind === 'escalate').forEach((k) => lines.push(`  - Escalated \`${niceModel(k.from)}\` → \`${niceModel(k.to)}\`${k.reason ? ': ' + String(k.reason).replace(/\n+/g, ' ') : ''}`));
    });
    const guards = Object.entries(R.guards);
    if (guards.length) {
      lines.push('', '## Guards (enforced in code)', '', '| Guard | Result | Detail |', '|---|---|---|');
      guards.forEach(([n, g]) => lines.push(`| ${n.replace(/_/g, ' ')} | ${g.ok ? 'pass' : '**FAIL**'} | ${String(g.detail || '').replace(/\|/g, '/')} |`));
    }
    const us = Object.values(R.usage);
    if (us.length) {
      lines.push('', '## Models and cost', '', '| Model | Calls | Tokens in / out | Cost |', '|---|---|---|---|');
      us.forEach((u) => lines.push(`| \`${shortModel(u.model)}\` | ${u.calls} | ${fmtK(u.tokens_in)} / ${fmtK(u.tokens_out)} | $${num(u.cost_usd).toFixed(4)} |`));
    }
    return lines.join('\n');
  }
  function reportMarkdown(T) {
    const d = R.done; if (!d) return '';
    const base = (typeof d.report_md === 'string' && d.report_md.trim()) ? d.report_md.trim() : synthReport(d);
    let glance = glanceMd(T || buildTrace(R.events));
    if (/^#{1,3}\s*(usage|models|cost)/im.test(base)) glance = glance.replace(/\n## Models and cost[\s\S]*$/, '');
    return base + '\n\n---\n\n' + glance + '\n';
  }
  function renderExplain(T) {
    const box = $('explain');
    if (!R.done) {
      box.innerHTML = `<div class="explain-head">Explain</div><div class="trace-empty">${S.run && S.run.status === 'RUNNING' ? 'The run is in progress. The explanation appears when it finishes.' : 'After a run finishes, this panel explains what the agent changed and why, rendered from its fix report.'}</div>`;
      return;
    }
    const st = String(R.done.status || 'ERROR').toUpperCase(); const good = st === 'FIXED' || st === 'ALREADY_PASSING';
    box.innerHTML = `<div class="explain-head">Explain <span class="badge ${good ? '' : 'bad'}">${esc(st.replace('_', ' '))}</span></div><div class="md">${mdRender(reportMarkdown(T))}</div>`;
  }
  function downloadTrace() {
    if (!R.events.length) return;
    const T = buildTrace(R.events);
    const bug = (R.runStart && R.runStart.bug_id) || (currentBug() && currentBug().id) || 'run';
    const strip = (n) => { const o = Object.assign({}, n); delete o.phase; if (o.models instanceof Set) o.models = [...o.models]; if (o.kids) o.kids = o.kids.map(strip); if (o.gates) delete o.gates; return o; };
    const payload = {
      app: 'untouched', exported_at: new Date().toISOString(), mode: S.mode, run_id: S.run && S.run.id,
      bug: R.runStart || null, models: { orchestrator: orchestratorModel(), worker: S.pick.worker, strong: S.pick.strong, used: Object.keys(R.usage) },
      totals: Object.assign({ elapsed_s: T.elapsed }, T.totals), status: R.done ? R.done.status : (S.run ? S.run.status : null),
      timeline: T.phases.map(strip), events: R.events,
    };
    download(`untouched-trace-${bug}.json`, JSON.stringify(payload, null, 2), 'application/json');
  }
  function downloadReport() {
    if (!R.done) return;
    const bug = (R.runStart && R.runStart.bug_id) || 'run';
    download(`FIX_REPORT-${bug}.md`, reportMarkdown(), 'text/markdown');
  }

  // ================================================================== run status / timer
  function setStatus(st) {
    const label = st === 'NOT_FIXED' ? 'NOT FIXED' : st === 'ALREADY_PASSING' ? 'FIXED' : st;
    $('statusPill').dataset.status = label; $('statusText').textContent = st === 'ALREADY_PASSING' ? 'PASSING' : label;
    const running = st === 'RUNNING';
    $('handsoff').hidden = !running;
    $('runBtn').disabled = running; $('runBtn').classList.toggle('running', running);
    $('runBtnText').textContent = running ? 'Running…' : (st === 'IDLE' ? 'Run unattended' : 'Run again');
    if (S.run) S.run.status = st;
    if (!running) { S.focusPath = null; applyFocusClass(); renderTabs(); }
    renderComposer();
  }
  function tickTimer() {
    if (S.run && S.run.startedAt) {
      const end = S.run.endedAt || performance.now();
      $('timerText').textContent = fmtT((end - S.run.startedAt) / 1000 * (S.run.speed || 1));
    }
    requestAnimationFrame(tickTimer);
  }

  // ================================================================== event handlers
  const strongModelNow = () => R.actual.strong || S.pick.strong || (S.config && S.config.models && (S.config.models.escalate || S.config.models.strong));
  const H = {
    run_start(e) {
      R.runStart = e;
      if (e.test_command) $('testsCmd').textContent = e.test_command;
      addToGroup('orchestrator', e.t, el(`<div class="item msg"><b>${esc(e.bug_id || '')}</b> ${esc(e.title || '')}${e.budget_s ? ` <span class="ts">· budget ${esc(e.budget_s)} s</span>` : ''}</div>`));
    },
    phase(e) {
      const name = String(e.name || '').toUpperCase(); if (!name) return;
      if (e.status === 'start' && name === 'FIX') { R.phases.VERIFY = undefined; }
      if (e.status === 'start' && name === 'VERIFY' && R.phases.VERIFY === 'fail') R.phases.VERIFY = undefined;
      R.phases[name] = e.status || 'start';
      if (e.status === 'start' || R.phaseT[name] == null) R.phaseT[name] = num(e.t);
      if (name === 'VERIFY' && e.status === 'fail' && R.diffs.length) { R.failedAttempts.add(R.diffs[R.diffs.length - 1].attempt); if (R.diffView != null) renderDiff(R.diffs.find((d) => d.attempt === R.diffView), false); }
      if (name === 'PLAN' && e.status === 'start') setActiveRole('orchestrator');
      updateRail();
    },
    delegate(e) {
      const to = String(e.to || 'agent').toLowerCase(); const from = String(e.from || 'orchestrator').toLowerCase();
      if (e.model) R.currentModel[to] = e.model;
      const strong = !!(e.model && (e.model === strongModelNow() || to === 'reviewer' || to.includes('strong') || (R.escalated && to.includes('fix'))));
      if (e.model) { if (strong) R.actual.strong = e.model; else R.actual.worker = e.model; }
      setActiveRole(strong ? 'strong' : 'worker');
      const fi = agentInfo(from), ti = agentInfo(to);
      const n = el(`<div class="handoff ${strong ? 'strong' : ''}"><div class="hrow"><span class="who">${avatarHtml(from, 'mini')}${esc(fi.name)}</span><span class="flow"><i></i></span><span class="label">delegates to</span><span class="flow"><i></i></span><span class="who">${avatarHtml(to, 'mini')}${esc(ti.name)}</span>${e.model ? `<span class="mtag ${strong ? 'strong' : ''}" title="${esc(e.model)}">${esc(niceModel(e.model))}</span>` : ''}</div>${e.brief ? `<div class="hbrief">${md(e.brief)}</div>` : ''}</div>`);
      R.lastGroup = null; feedAppend(n);
      $('handsoffAgent').textContent = `${ti.name} working`;
    },
    message(e) {
      const role = e.role === 'thought' ? 'thought' : 'say';
      addToGroup(e.agent, e.t, el(`<div class="item msg ${role}">${md(e.text || '')}</div>`));
    },
    tool_call(e) {
      const id = e.id != null ? String(e.id) : 'anon' + Math.random();
      const tool = e.tool || 'tool';
      const n = el(`<details class="item toolrow"><summary>${svg(toolIcon(tool), 'tic')}<span class="tname">${esc(tool)}</span><span class="targs">${esc(argsText(e.args))}</span><span class="tstate pending"><span class="spinner"></span>running</span></summary><pre>${esc(typeof e.args === 'object' ? JSON.stringify(e.args, null, 2) : String(e.args || ''))}</pre></details>`);
      R.tools[id] = n; addToGroup(e.agent, e.t, n);
      $('handsoffAgent').textContent = `${agentInfo(e.agent).name} · ${tool}`;
    },
    tool_result(e) {
      const id = e.id != null ? String(e.id) : null;
      let n = id && R.tools[id];
      if (!n) { H.tool_call(Object.assign({}, e, { id: id || undefined, args: '' })); n = id && R.tools[id]; if (!n) return; }
      const st = n.querySelector('.tstate');
      const ok = e.ok !== false;
      st.className = 'tstate ' + (ok ? 'ok' : 'fail') + (e.tool === 'run_tests' ? ' tests' : '');
      st.innerHTML = `<span class="tsum" title="${esc(e.summary || '')}">${esc(e.summary || (ok ? 'ok' : 'failed'))}</span>${svg(ok ? 'check' : 'x')}`;
      if (e.summary) n.querySelector('pre').textContent += '\n→ ' + e.summary;
    },
    file_focus(e) {
      if (!e.path) return;
      const p = normPath(e.path);
      S.focus[p] = { start: num(e.start, 1), end: num(e.end, num(e.start, 1)), mode: e.mode === 'edit' ? 'edit' : 'read' };
      S.focusPath = p;
      if (e.mode === 'edit') R.touched.add(p);
      if (e.mode === 'edit' && !S.tabs.some((t) => t.path === p)) openFile(p).then(renderTabs);
      applyFocusClass();
      if (R.touched.has(p)) { const n = document.querySelector(`.node.file[data-path="${cssEsc(p)}"]`); if (n) n.classList.add('touched'); }
      renderTabs();
      if (S.activeTab === p) renderCode();
      $('handsoffAgent').textContent = `${agentInfo(e.agent).name} ${e.mode === 'edit' ? 'editing' : 'reading'} ${p}:${S.focus[p].start}-${S.focus[p].end}`;
    },
    diff(e) {
      if (!e.unified) return; // the engine emits an empty diff to reset between attempts
      const d = { file: e.file ? normPath(e.file) : '', unified: e.unified || '', attempt: e.attempt != null ? e.attempt : R.diffs.length + 1 };
      R.diffs = R.diffs.filter((x) => x.attempt !== d.attempt).concat([d]);
      renderDiff(d, true);
      const lines = String(d.unified).split('\n');
      const add = lines.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length, del = lines.filter((l) => l.startsWith('-') && !l.startsWith('---')).length;
      addToGroup(e.agent || 'fixer', e.t, el(`<div class="item inline-diff">${svg('diff')} patch <b>attempt ${esc(d.attempt)}</b> · ${esc(d.file)} · +${add} −${del}</div>`));
      if (S.mode === 'live' && d.file) { const t = S.tabs.find((x) => x.path === d.file); if (t && S.run && S.run.id) api('/api/runs/' + encodeURIComponent(S.run.id) + '/file?path=' + encodeURIComponent(d.file)).then((r) => { t.content = r.content; if (S.activeTab === d.file) renderCode(); }).catch(() => {}); }
    },
    tests(e) {
      R.tests = e; renderTests();
      const total = num(e.total, num(e.passed) + num(e.failed) + num(e.errors)); const bad = num(e.failed) + num(e.errors);
      const green = total > 0 && bad === 0;
      addToGroup(e.agent || 'verifier', e.t, el(`<div class="item inline-tests ${green ? 'green' : 'red'}">${svg(green ? 'check' : 'x')} ${num(e.passed)}/${total} tests pass${bad ? ` · ${bad} failing` : ''}</div>`));
    },
    guard(e) {
      if (!e.name) return;
      R.guards[e.name] = { ok: e.ok !== false, detail: e.detail };
      renderGuards();
      const n = document.querySelector(`.guard[data-guard="${cssEsc(e.name)}"]`); if (n) n.classList.add('pop');
    },
    escalate(e) {
      R.lastGroup = null; R.escalated = true;
      if (e.to_model) R.actual.strong = e.to_model;
      setActiveRole('strong', { switching: true });
      feedAppend(el(`<div class="escalate"><div class="etitle">${svg('escalate')}Escalating to the strong model</div><div class="models"><s>${esc(niceModel(e.from_model) || 'worker')}</s>${svg('arrow')}<b>${esc(niceModel(e.to_model) || 'strong')}</b></div>${e.reason ? `<p>${md(e.reason)}</p>` : ''}</div>`));
    },
    usage(e) {
      if (!e.model) return;
      R.usage[e.model] = { model: e.model, tokens_in: num(e.tokens_in), tokens_out: num(e.tokens_out), calls: num(e.calls), cost_usd: num(e.cost_usd) };
      renderUsage(e.model);
    },
    done(e) {
      R.done = e;
      const st = String(e.status || 'ERROR').toUpperCase();
      const good = st === 'FIXED' || st === 'ALREADY_PASSING';
      if (S.run) S.run.endedAt = performance.now();
      if (e.elapsed_s != null) { $('timerText').textContent = fmtT(num(e.elapsed_s)); if (S.run) { S.run.startedAt = S.run.endedAt - num(e.elapsed_s) * 1000 / (S.run.speed || 1); } }
      setStatus(st); setActiveRole(null);
      R.phases.DONE = R.phases.DONE || (good ? 'ok' : 'fail'); updateRail();
      if (e.diff && !R.diffs.length) H.diff({ file: '', unified: e.diff, attempt: 1, agent: 'fixer', t: e.t });
      R.lastGroup = null;
      const card = el(`<div class="done-card ${good ? '' : 'bad'}"><h3>${svg(good ? 'check' : 'x')}${esc(st.replace('_', ' '))}</h3><p>${md(e.summary || '')}</p><div class="row"><button class="btn" data-open-trace="timeline">${svg('list')}Trace</button><button class="btn" data-open-trace="explain">${svg('doc')}Explain</button></div></div>`);
      feedAppend(card);
      const rc = $('reportCard'); rc.hidden = false; rc.classList.toggle('bad', !good);
      $('reportStatus').innerHTML = svg(good ? 'check' : 'x') + esc(st.replace('_', ' '));
      $('reportRoot').innerHTML = md(e.root_cause || '–');
      $('reportSummary').innerHTML = md(e.summary || '–');
      $('reportElapsed').textContent = e.elapsed_s != null ? num(e.elapsed_s).toFixed(1) + ' s' : '–';
      $('reportCost').textContent = '$' + totalCost().toFixed(4);
      $('reportAttempts').textContent = R.diffs.length || '–';
      $('applyBtn').hidden = st !== 'FIXED'; $('applyBtn').disabled = false; $('applyBtn').textContent = 'Apply fix to project'; $('applyMsg').textContent = ''; $('applyMsg').className = 'apply-msg muted';
      setTimeout(() => { const ev = document.querySelector('.evidence'); if (ev) ev.scrollTo({ top: 0, behavior: 'smooth' }); }, 300);
      if (S.activeTab !== 'trace') $('traceDot').hidden = false;
      if (S.run && S.run.es) { try { S.run.es.close(); } catch (x) {} }
    },
  };
  function handleEvent(e) {
    if (!e || typeof e !== 'object') return;
    if (e.seq != null) { if (R.seen.has(e.seq)) return; R.seen.add(e.seq); }
    R.events.push(e);
    if (typeof e.t === 'number') R.tCurrent = e.t;
    const fn = H[e.type];
    if (fn) { try { fn(e); } catch (err) { console.warn('event handler failed', e.type, err); } }
    queueTrace();
  }

  // ================================================================== run control
  function resetRunUI() {
    if (S.run) { (S.run.timers || []).forEach(clearTimeout); if (S.run.es) try { S.run.es.close(); } catch (e) {} }
    R = freshRun(); S.focus = {}; S.focusPath = null; S.userScrolled = false; S.traceOpen = new Map();
    $('feed').innerHTML = ''; updateRail(); renderGuards(); renderUsage(); renderTests(); renderModelChips();
    $('diff').innerHTML = '<div class="placeholder">The Fixer\'s patch appears here, line by line.</div>'; $('diffMeta').textContent = 'no edits yet';
    const a = $('diffCard').querySelector('.attempts'); if (a) a.remove();
    $('reportCard').hidden = true; $('jumpBtn').hidden = true; $('traceDot').hidden = true;
    renderTree(); renderTrace();
  }
  async function startRun() {
    if (S.run && S.run.status === 'RUNNING') return;
    closeMenu();
    const bug = currentBug();
    if (S.mode === 'live' && !bug) { toast(S.project ? 'Pick a bug or describe one first' : 'Open a folder and pick a bug first'); return; }
    resetRunUI(); switchTab('agent');
    S.run = { id: null, status: 'RUNNING', startedAt: performance.now(), endedAt: null, timers: [], speed: 1 };
    setStatus('RUNNING'); routingSweep();
    if (S.mode === 'mock') return replayMock();
    try {
      const body = {};
      if (bug && bug.dir) body.bug_dir = bug.dir; else if (bug && bug.report) body.report = bug.report;
      // a bug folder carries its own project/; only pass project_dir for pasted reports
      if (!body.bug_dir && S.project && (S.project.project_root || S.project.root)) body.project_dir = S.project.project_root || S.project.root;
      if (S.pick.worker) body.worker = S.pick.worker;
      if (S.pick.strong) body.strong = S.pick.strong;
      const res = await post('/api/run', body);
      S.run.id = res.run_id;
      connectSSE(res.run_id);
    } catch (e) {
      toast('Run failed to start: ' + e.message, 4000);
      setStatus('ERROR'); S.run.endedAt = performance.now();
    }
  }
  function connectSSE(id) {
    const run = S.run;
    const es = new EventSource('/api/runs/' + encodeURIComponent(id) + '/events');
    run.es = es; run.rx = 0; run.processed = 0;
    es.onopen = () => { run.rx = 0; };          // server replays history on (re)connect
    es.onmessage = (m) => {
      if (S.run !== run) { try { es.close(); } catch (x) {} return; }
      let e; try { e = JSON.parse(m.data); } catch (err) { return; }
      run.rx++;
      if (e && e.seq == null) { if (run.rx <= run.processed) return; run.processed++; } // no seq: dedupe by position
      handleEvent(e);
    };
    es.onerror = () => { if (run.status !== 'RUNNING') { try { es.close(); } catch (x) {} } };
  }
  function replayMock() {
    const evs = (S.mock && Array.isArray(S.mock.events)) ? S.mock.events : [];
    const speed = num(parseFloat(new URLSearchParams(location.search).get('speed')), 1) || 1;
    S.run.speed = speed; S.run.id = 'mock';
    evs.forEach((e) => { S.run.timers.push(setTimeout(() => handleEvent(e), (num(e.t) * 1000) / speed + 250)); });
    if (!evs.length) S.run.timers.push(setTimeout(() => handleEvent({ type: 'done', status: 'ERROR', summary: 'No mock events.' }), 500));
  }
  async function applyFix() {
    const btn = $('applyBtn'); btn.disabled = true; btn.textContent = 'Applying…';
    try {
      let res;
      if (S.mode === 'mock') { await sleep(700); res = { applied: true, files: [...new Set(R.diffs.map((d) => d.file).filter(Boolean))] }; }
      else res = await post('/api/runs/' + encodeURIComponent(S.run.id) + '/apply', {});
      if (res && res.applied) { $('applyMsg').className = 'apply-msg ok'; $('applyMsg').textContent = 'Applied to ' + ((res.files || []).join(', ') || 'project'); btn.textContent = 'Applied'; }
      else throw new Error('engine did not apply');
    } catch (e) { $('applyMsg').className = 'apply-msg err'; $('applyMsg').textContent = 'Apply failed: ' + e.message; btn.disabled = false; btn.textContent = 'Apply fix to project'; }
  }
  function openTrace(layout) { switchTab('trace'); if (layout) setTraceLayout(layout === 'timeline' && $('centerBody').clientWidth >= 900 ? 'split' : layout); renderTrace(); }

  // ================================================================== wiring
  function wireUI() {
    $('openForm').addEventListener('submit', (e) => { e.preventDefault(); openFolder($('openPath').value); });
    $('tree').addEventListener('click', (e) => {
      const n = e.target.closest('.node'); if (!n) return;
      if (n.dataset.dir) { const d = n.dataset.dir; S.collapsed.has(d) ? S.collapsed.delete(d) : S.collapsed.add(d); renderTree(); }
      else if (n.dataset.path) showFile(n.dataset.path);
    });
    $('bugs').addEventListener('click', (e) => { const b = e.target.closest('.bug'); if (b) selectBug(b.dataset.bug); });
    // composer
    $('composer').addEventListener('submit', (e) => { e.preventDefault(); send(); });
    $('cmpText').addEventListener('input', onComposerInput);
    $('cmpText').addEventListener('click', () => { if (M.kind === 'mention' && mentionQuery() == null) closeMenu(); });
    $('cmpText').addEventListener('keydown', (e) => {
      if (menuOpen()) {
        if (e.key === 'ArrowDown') { e.preventDefault(); menuMove(1); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); menuMove(-1); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && M.idx >= 0 && M.kind === 'mention') { e.preventDefault(); menuPick(M.idx); return; }
        if (e.key === 'Escape') { e.preventDefault(); closeMenu(); return; }
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    });
    $('cmpPlus').addEventListener('click', () => (M.anchor === $('cmpPlus') ? closeMenu() : openPlusMenu()));
    $('bugChip').addEventListener('click', () => (M.anchor === $('bugChip') ? closeMenu() : openBugMenu()));
    $('modelChip').addEventListener('click', () => (M.anchor === $('modelChip') ? closeMenu() : openModelMenu()));
    $('menu').addEventListener('mousedown', (e) => e.preventDefault()); // keep focus in the textarea
    $('menu').addEventListener('click', (e) => { const b = e.target.closest('.mi'); if (b) menuPick(+b.dataset.i); });
    document.addEventListener('mousedown', (e) => { if (menuOpen() && !e.target.closest('#menu') && !(M.anchor && M.anchor.contains(e.target))) closeMenu(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && menuOpen()) closeMenu();
      else if (menuOpen() && M.kind !== 'mention' && document.activeElement !== $('cmpText')) {
        if (e.key === 'ArrowDown') { e.preventDefault(); menuMove(1); } else if (e.key === 'ArrowUp') { e.preventDefault(); menuMove(-1); } else if (e.key === 'Enter' && M.idx >= 0) { e.preventDefault(); menuPick(M.idx); }
      }
    });
    // tabs
    $('tabs').addEventListener('click', (e) => {
      const x = e.target.closest('[data-close]'); if (x) { e.stopPropagation(); closeTab(x.dataset.close); return; }
      const t = e.target.closest('.tab'); if (t) switchTab(t.dataset.tab);
    });
    $('tabs').addEventListener('auxclick', (e) => { const t = e.target.closest('.tab.file'); if (t && e.button === 1) closeTab(t.dataset.tab); });
    // trace
    $('traceSeg').addEventListener('click', (e) => { const b = e.target.closest('[data-tv]'); if (b) setTraceLayout(b.dataset.tv); });
    $('traceTl').addEventListener('toggle', (e) => { const d = e.target; if (d && d.dataset && d.dataset.key) S.traceOpen.set(d.dataset.key, d.open); }, true);
    $('traceTl').addEventListener('click', (e) => { const g = e.target.closest('[data-jump]'); if (!g) return; const n = $('tp-' + g.dataset.jump); if (n) { n.open = true; n.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    $('traceExpand').addEventListener('click', () => {
      const all = [...$('traceTl').querySelectorAll('details[data-key]')]; const open = !all.every((d) => d.open);
      all.forEach((d) => { d.open = open; S.traceOpen.set(d.dataset.key, open); });
      $('traceExpand').textContent = open ? 'Collapse all' : 'Expand all';
    });
    $('dlTrace').addEventListener('click', downloadTrace);
    $('dlReport').addEventListener('click', downloadReport);
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-open-trace]'); if (b) openTrace(b.dataset.openTrace); });
    $('openTraceBtn').addEventListener('click', () => openTrace('split'));
    // run
    $('runBtn').addEventListener('click', send);
    $('applyBtn').addEventListener('click', applyFix);
    $('diffCard').addEventListener('click', (e) => { const b = e.target.closest('[data-attempt]'); if (!b) return; const d = R.diffs.find((x) => String(x.attempt) === b.dataset.attempt); if (d) renderDiff(d, true); });
    const wrap = $('feedWrap');
    wrap.addEventListener('scroll', () => { const near = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight < 140; S.userScrolled = !near; if (near) $('jumpBtn').hidden = true; });
    $('jumpBtn').addEventListener('click', () => { wrap.scrollTop = wrap.scrollHeight; S.userScrolled = false; $('jumpBtn').hidden = true; });
    requestAnimationFrame(tickTimer);
  }

  // debug hook for the console
  window.untouched = { state: S, run: () => R, handleEvent, trace: () => buildTrace(R.events), mdRender, ui: UI };
  document.addEventListener('DOMContentLoaded', boot);
})();
