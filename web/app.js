/* Untouched web UI. Vanilla JS, no build step.
 * Live mode: talks to the engine (/api/...) and streams SSE events.
 * Mock mode (?mock=1, or engine unreachable): replays mock_events.json with realistic timing.
 */
(function () {
  'use strict';

  // ------------------------------------------------------------------ constants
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
    reviewer: { name: 'Reviewer', role: 'fresh-context review', icon: 'reviewer' },
    verifier: { name: 'Verifier', role: 'runs the gate in code', icon: 'verifier' },
  };
  const ICONS = {
    orchestrator: '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M12 7.2v4.3M12 11.5L6.3 16.2M12 11.5l5.7 4.7"/>',
    scout: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    fixer: '<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-3-1-1-3z"/>',
    reviewer: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    verifier: '<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5-4.3-1.5-7.5-4.9-7.5-9.5V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    diff: '<path d="M8 4v10M3 9h10M12 19h9"/>',
    code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5"/>',
    probe: '<path d="M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9.5V3"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
    chev: '<path d="M6 9l6 6 6-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    read_file: '<path d="M6 3h8l4 4v14H6z"/><path d="M9 12h6M9 16h6"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
    run_tests: '<path d="M7 5l12 7-12 7z"/>',
    edit: '<path d="M4 20l4-1 11-11-3-3L5 16z"/>',
    finish: '<path d="M5 21V4h11l-1.5 4L16 12H5"/>',
    bolt: '<path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z"/>',
  };
  const svg = (name, cls) => `<svg class="${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ICONS.code}</svg>`;

  // ------------------------------------------------------------------ state
  const S = {
    mode: 'live',          // 'live' | 'mock'
    mock: null,            // mock_events.json contents
    config: null,
    project: null,         // /api/open result
    files: [],
    collapsed: new Set(),
    bugs: [],
    bugId: null,
    tabs: [],              // [{path, content}]
    activeTab: 'agent',
    focus: {},             // path -> {start,end,mode}
    focusPath: null,
    run: null,             // {id, status, startedAt, endedAt, es, processed, rx, timers}
  };
  let R = freshRun();
  function freshRun() {
    return {
      phases: {}, phaseT: {}, lastGroup: null, tools: {}, diffs: [], diffView: null, failedAttempts: new Set(),
      tests: null, guards: {}, usage: {}, done: null, touched: new Set(), tCurrent: 0, currentModel: {},
    };
  }

  // ------------------------------------------------------------------ helpers
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : (d == null ? 0 : d));
  const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); const r = s - m * 60; return String(m).padStart(2, '0') + ':' + r.toFixed(1).padStart(4, '0'); };
  const fmtK = (n) => (n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n));
  const shortModel = (m) => String(m || '').replace(/^[a-z]+:/, '');
  const md = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function toast(msg, ms) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._h); toast._h = setTimeout(() => (t.hidden = true), ms || 2600); }
  async function api(path, opts, timeoutMs) {
    const ctl = new AbortController(); const h = setTimeout(() => ctl.abort(), timeoutMs || 15000);
    try {
      const r = await fetch(path, Object.assign({ signal: ctl.signal, headers: { 'Content-Type': 'application/json' } }, opts || {}));
      if (!r.ok) { let msg = r.status + ' ' + r.statusText; try { const j = await r.json(); msg = j.detail || j.error || msg; } catch (e) {} throw new Error(msg); }
      return await r.json();
    } finally { clearTimeout(h); }
  }
  const post = (path, body, t) => api(path, { method: 'POST', body: JSON.stringify(body || {}) }, t);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ------------------------------------------------------------------ theme
  function initTheme() {
    $('themeToggle').addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem('untouched.theme', next); } catch (e) {}
    });
  }

  // ------------------------------------------------------------------ boot
  async function boot() {
    initTheme();
    renderRail(); renderGuards(); wireUI();
    const params = new URLSearchParams(location.search);
    let wantMock = params.get('mock') === '1';
    if (!wantMock) {
      try { S.config = await api('/api/config', null, 2000); }
      catch (e) { wantMock = true; }
    }
    if (wantMock) await enterMock();
    renderModels();
    if (S.mode === 'live') {
      try { const bugs = await api('/api/bugs', null, 4000); if (Array.isArray(bugs)) setBugs(bugs); } catch (e) {}
      const p = params.get('path'); if (p) { $('openPath').value = p; openFolder(p); }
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
    setTimeout(() => openFolder(root), 500);
  }

  function renderModels() {
    const m = (S.config && S.config.models) || {};
    const chips = [];
    if (m.worker) chips.push(`<span class="chip" title="${esc(m.worker)}"><span class="k">worker</span><b>${esc(shortModel(m.worker))}</b></span>`);
    const strong = m.escalate || m.strong || m.orchestrator;
    if (strong) chips.push(`<span class="chip strong" title="${esc(strong)}"><span class="k">strong</span><b>${esc(shortModel(strong))}</b></span>`);
    $('modelChips').innerHTML = chips.join('');
  }

  // ------------------------------------------------------------------ explorer
  async function openFolder(path) {
    path = (path || '').trim();
    if (!path) { toast('Enter a folder path'); return; }
    const bar = $('indexBar'); bar.className = 'index-bar on';
    $('indexStats').innerHTML = '<span class="muted">Indexing… AST, symbols, test map</span>';
    $('openBtn').disabled = true;
    try {
      let res;
      if (S.mode === 'mock') { await sleep(900); res = JSON.parse(JSON.stringify(S.mock.open || {})); }
      else res = await post('/api/open', { path }, 60000);
      S.project = res || {};
      S.files = Array.isArray(res.files) ? res.files : [];
      $('folderPath').textContent = res.root || path;
      $('folderPath').title = res.root || path;
      const symbols = res.symbols != null ? res.symbols : (Array.isArray(res.symbols_list) ? res.symbols_list.length : null);
      const parts = [`<b>${S.files.length}</b> files`];
      if (symbols != null) parts.push(`<b>${symbols}</b> symbols`);
      if (res.index_ms != null) parts.push(`indexed in <b>${Math.round(res.index_ms)}</b> ms`);
      $('indexStats').innerHTML = parts.join(' · ');
      bar.className = 'index-bar on done';
      setTimeout(() => (bar.className = 'index-bar'), 600);
      renderTree();
      if (S.mode === 'mock') setBugs(S.mock.bugs || res.bugs || []);
      else {
        let bugs = res.bugs || [];
        try { const b2 = await api('/api/bugs', null, 4000); if (Array.isArray(b2) && b2.length) bugs = mergeBugs(bugs, b2); } catch (e) {}
        setBugs(bugs);
      }
    } catch (e) {
      bar.className = 'index-bar';
      $('indexStats').innerHTML = `<span style="color:var(--red)">Open failed: ${esc(e.message)}</span>`;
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
    if (!S.files.length) { tree.innerHTML = '<div class="placeholder">No files</div>'; return; }
    const out = []; let i = 0;
    const walk = (node, depth, prefix) => {
      Object.keys(node.dirs).sort().forEach((d) => {
        const p = prefix + d; const col = S.collapsed.has(p);
        const anyProt = false;
        out.push(`<div class="node dir ${col ? 'collapsed' : ''}" data-dir="${esc(p)}" style="padding-left:${8 + depth * 14}px;animation-delay:${(i++) * 18}ms">${svg('chev', 'chev')}<span class="name">${esc(d)}</span></div>`);
        if (!col) walk(node.dirs[d], depth + 1, p + '/');
        void anyProt;
      });
      node.files.sort((a, b) => a.name.localeCompare(b.name)).forEach((f) => {
        const p = String(f.path).replace(/\\/g, '/');
        out.push(`<div class="node file ${S.activeTab === p ? 'selected' : ''} ${R.touched.has(p) ? 'touched' : ''}" data-path="${esc(p)}" style="padding-left:${22 + depth * 14}px;animation-delay:${(i++) * 18}ms" title="${esc(p)}">${svg(f.is_test ? 'probe' : 'file', 'ic')}<span class="name">${esc(f.name)}</span>${f.protected ? svg('lock', 'lock') : ''}<span class="lines">${f.lines != null ? esc(f.lines) : ''}</span>${svg('eye', 'eye')}</div>`);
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
    const root = S.project && S.project.root ? String(S.project.root).replace(/\\/g, '/').replace(/\/$/, '') + '/' : null;
    if (root && p.toLowerCase().startsWith(root.toLowerCase())) p = p.slice(root.length);
    return p.replace(/^\.\//, '');
  }
  const cssEsc = (s) => (window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'));

  // ------------------------------------------------------------------ bugs
  function setBugs(list) {
    S.bugs = (Array.isArray(list) ? list : []).filter((b) => b && b.id != null);
    if (S.bugId == null && S.bugs.length) S.bugId = String(S.bugs[0].id);
    renderBugs();
  }
  function renderBugs() {
    $('bugCount').textContent = S.bugs.length;
    $('bugs').innerHTML = S.bugs.length ? S.bugs.map((b, i) => `<button class="bug ${String(b.id) === S.bugId ? 'selected' : ''}" data-bug="${esc(b.id)}" style="animation-delay:${i * 40}ms"><span class="bid">${esc(b.id)}</span><span class="btitle">${esc(b.title || b.dir || 'Untitled bug')}</span></button>`).join('') : '<div class="muted">No bugs found. Describe one below.</div>';
    const sel = $('bugSelect');
    sel.innerHTML = '<option value="">Pick an existing bug…</option>' + S.bugs.map((b) => `<option value="${esc(b.id)}" ${String(b.id) === S.bugId ? 'selected' : ''}>${esc(b.id)} · ${esc(b.title || '')}</option>`).join('');
  }
  function selectBug(id) { S.bugId = id ? String(id) : null; renderBugs(); }
  const currentBug = () => S.bugs.find((b) => String(b.id) === S.bugId) || null;

  async function addBug(ev) {
    ev.preventDefault();
    const title = $('bugTitle').value.trim(); const report = $('bugReport').value.trim(); const test = $('bugTest').value.trim();
    if (!title && !report) { toast('Give the bug a title or a description'); return; }
    $('addBugBtn').disabled = true;
    try {
      let res;
      if (S.mode === 'mock') { await sleep(300); res = { id: 'NEW-' + (S.bugs.filter((b) => String(b.id).startsWith('NEW-')).length + 1), dir: '.untouched/bugs/new' }; }
      else res = await post('/api/bugs', Object.assign({ title: title || report.slice(0, 60), report: report || title }, test ? { test_code: test } : {}));
      const bug = { id: res.id, dir: res.dir, title: title || report.slice(0, 60), report };
      S.bugs = mergeBugs(S.bugs, [bug]);
      selectBug(res.id);
      $('bugTitle').value = ''; $('bugReport').value = ''; $('bugTest').value = '';
      toast(`Bug ${res.id} added and selected`);
    } catch (e) { toast('Could not add bug: ' + e.message); }
    finally { $('addBugBtn').disabled = false; }
  }

  // ------------------------------------------------------------------ tabs & code viewer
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
    const agent = id === 'agent';
    $('agentView').hidden = !agent; $('codeView').hidden = agent;
    if (!agent) renderCode();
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
    S.tabs.forEach((t) => {
      const live = S.focusPath === t.path && S.run && S.run.status === 'RUNNING';
      const b = el(`<button class="tab file ${S.activeTab === t.path ? 'active' : ''} ${live ? 'live' : ''}" data-tab="${esc(t.path)}">${esc(t.path.split('/').pop())}<span class="x" data-close="${esc(t.path)}">×</span></button>`);
      tabs.appendChild(b);
    });
  }
  function renderCode() {
    const tab = S.tabs.find((t) => t.path === S.activeTab); if (!tab) return;
    const f = S.files.find((x) => String(x.path).replace(/\\/g, '/') === tab.path) || {};
    const lang = f.lang || (tab.path.endsWith('.py') ? 'python' : 'text');
    const foc = S.focus[tab.path];
    $('codeHead').innerHTML = `${svg('file', '')}<span>${esc(tab.path)}</span>${f.protected ? '<span class="chip" style="height:22px">' + svg('lock', '') + ' protected</span>' : ''}${foc ? `<span class="chip" style="height:22px">${foc.mode === 'edit' ? 'agent editing' : 'agent reading'} L${esc(foc.start)}–${esc(foc.end)}</span>` : ''}<span class="ro">read-only</span>`;
    $('codeHead').querySelectorAll('svg').forEach((s) => { s.style.width = '14px'; s.style.height = '14px'; });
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

  // ------------------------------------------------------------------ phase rail
  function renderRail() {
    $('rail').innerHTML = '<div class="rail-fill" id="railFill"></div>' + PHASES.map((p) => `<div class="phase" data-phase="${p}"><span class="pdot">${svg('check', '')}</span><span>${p}</span><span class="pt"></span></div>`).join('');
  }
  function updateRail() {
    let lastIdx = -1;
    PHASES.forEach((p, i) => {
      const node = document.querySelector(`.phase[data-phase="${p}"]`); if (!node) return;
      const st = R.phases[p];
      node.className = 'phase' + (st === 'start' ? ' active' : st === 'ok' ? ' ok' : st === 'fail' ? ' fail' : '');
      if (p === 'DONE' && R.done && R.done.status === 'FIXED') node.className = 'phase ok done-fixed';
      const pdot = node.querySelector('.pdot');
      pdot.innerHTML = st === 'fail' ? svg('x', '') : svg('check', '');
      if (st === 'fail') pdot.querySelector('svg').style.cssText = 'opacity:1;transform:none;color:var(--red)';
      node.querySelector('.pt').textContent = R.phaseT[p] != null ? R.phaseT[p].toFixed(1) + 's' : '';
      if (st) lastIdx = i;
    });
    const fill = $('railFill'); if (!fill) return;
    if (lastIdx < 0) { fill.style.height = '0'; return; }
    const target = document.querySelector(`.phase[data-phase="${PHASES[lastIdx]}"]`);
    fill.style.height = Math.max(0, target.offsetTop + target.offsetHeight / 2 - 30) + 'px';
  }

  // ------------------------------------------------------------------ feed
  function feedAppend(node) {
    const wrap = $('feedWrap');
    const nearBottom = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight < 140;
    const empty = $('emptyState'); if (empty) empty.remove();
    $('feed').appendChild(node);
    if (nearBottom || !S.userScrolled) wrap.scrollTop = wrap.scrollHeight;
    else $('jumpBtn').hidden = false;
  }
  function agentInfo(a) { a = String(a || 'orchestrator').toLowerCase(); return Object.assign({ key: a }, AGENTS[a] || { name: a.charAt(0).toUpperCase() + a.slice(1), role: '', icon: 'code' }); }
  function avatarHtml(a, cls) { const i = agentInfo(a); return `<div class="avatar ${esc(i.key)} ${cls || ''}">${svg(i.icon, '')}</div>`; }
  function groupFor(agent, t) {
    agent = String(agent || 'orchestrator').toLowerCase();
    if (R.lastGroup && R.lastGroup.agent === agent) return R.lastGroup.body;
    const i = agentInfo(agent);
    const model = R.currentModel[agent] || '';
    const g = el(`<div class="group"><div>${avatarHtml(agent)}</div><div class="gbody"><div class="ghead"><span class="gname">${esc(i.name)}</span><span class="grole">${esc(i.role)}</span><span class="gmodel">${esc(shortModel(model))}${model ? ' · ' : ''}<span class="ts">${fmtT(num(t))}</span></span></div></div></div>`);
    feedAppend(g);
    R.lastGroup = { agent, body: g.querySelector('.gbody') };
    return R.lastGroup.body;
  }
  function addToGroup(agent, t, node) {
    const body = groupFor(agent, t); body.appendChild(node);
    const wrap = $('feedWrap'); if (!S.userScrolled) wrap.scrollTop = wrap.scrollHeight;
  }
  function argsText(args) {
    if (args == null) return '';
    if (typeof args !== 'object') return String(args);
    const keys = Object.keys(args);
    if (args.path) return args.path + (args.start ? `:${args.start}${args.end ? '-' + args.end : ''}` : '') + (args.new != null ? '  ' + JSON.stringify(args.old || '') + ' → ' + JSON.stringify(args.new) : '');
    if (args.query) return JSON.stringify(args.query);
    if (args.cmd) return args.cmd;
    if (args.code) return args.code;
    return keys.map((k) => k + '=' + (typeof args[k] === 'string' ? args[k] : JSON.stringify(args[k]))).join('  ');
  }

  // ------------------------------------------------------------------ evidence: diff
  function renderDiff(d, animate) {
    if (!d) return;
    R.diffView = d.attempt;
    const lines = String(d.unified || '').replace(/\n$/, '').split('\n');
    let add = 0, del = 0;
    const html = lines.map((l, i) => {
      let cls = 'ctx', g = ' ', body = l;
      if (l.startsWith('+++') || l.startsWith('---')) { cls = 'file'; g = ''; }
      else if (l.startsWith('@@')) { cls = 'hunk'; g = ''; }
      else if (l.startsWith('+')) { cls = 'add'; g = '+'; body = l.slice(1); add++; }
      else if (l.startsWith('-')) { cls = 'del'; g = '−'; body = l.slice(1); del++; }
      else if (l.startsWith(' ')) body = l.slice(1);
      return `<div class="dl ${cls}" style="animation-delay:${animate ? i * 55 : 0}ms"><span class="g">${g}</span>${esc(body)}</div>`;
    }).join('');
    const attempts = R.diffs.length > 1 ? `<div class="attempts">${R.diffs.map((x) => `<button data-attempt="${esc(x.attempt)}" class="${x.attempt === d.attempt ? 'on' : ''} ${R.failedAttempts.has(x.attempt) ? 'bad' : ''}">attempt ${esc(x.attempt)}</button>`).join('')}</div>` : '';
    $('diff').innerHTML = html || '<div class="placeholder">(empty diff)</div>';
    const old = $('diffCard').querySelector('.attempts'); if (old) old.remove();
    if (attempts) $('diffCard').appendChild(el(attempts));
    $('diffMeta').innerHTML = `${esc(d.file || '')} · <b>attempt ${esc(d.attempt != null ? d.attempt : '?')}</b> · +${add} −${del}`;
  }

  // ------------------------------------------------------------------ evidence: tests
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
    let html = failing.map((f, i) => `<li title="${esc(f)}" style="animation-delay:${i * 60}ms">✕ ${esc(String(f).split('.').slice(-2).join('.'))}</li>`).join('');
    if (!green && t.tail) { const last = String(t.tail).trim().split('\n').filter((x) => /Error|assert|FAIL/i.test(x))[0]; if (last) html += `<li class="tail">${esc(last)}</li>`; }
    $('failing').innerHTML = html;
  }
  function countTo(node, target) {
    const from = parseInt(node.textContent, 10); const start = isNaN(from) ? 0 : from;
    if (start === target) { node.textContent = target; return; }
    const t0 = performance.now(), dur = 600;
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); node.textContent = Math.round(start + (target - start) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------ evidence: guards & usage
  function renderGuards() {
    const extra = Object.keys(R.guards).filter((n) => !GUARDS.some((g) => g.name === n)).map((n) => ({ name: n, label: n.replace(/_/g, ' '), icon: 'verifier' }));
    $('guards').innerHTML = GUARDS.concat(extra).map((g) => {
      const st = R.guards[g.name];
      const cls = st ? (st.ok ? 'ok' : 'bad') : '';
      return `<li class="guard ${cls}" data-guard="${esc(g.name)}"><span class="gi">${svg(st && !st.ok ? 'x' : 'check', '')}</span><span class="gn">${svg(g.icon, '')}${esc(g.label)}</span><span class="gd">${st ? esc(st.detail || '') : 'pending'}</span></li>`;
    }).join('');
  }
  function renderUsage(flashModel) {
    const rows = Object.values(R.usage);
    if (!rows.length) { $('usageBody').innerHTML = '<tr class="muted-row"><td colspan="4">no model calls yet</td></tr>'; $('usageTotal').textContent = '$0.0000'; return; }
    $('usageBody').innerHTML = rows.map((u) => `<tr class="${u.model === flashModel ? 'flash' : ''}"><td title="${esc(u.model)}">${esc(shortModel(u.model))}</td><td>${num(u.calls)}</td><td>${fmtK(num(u.tokens_in))} / ${fmtK(num(u.tokens_out))}</td><td>$${num(u.cost_usd).toFixed(4)}</td></tr>`).join('');
    $('usageTotal').textContent = '$' + totalCost().toFixed(4);
  }
  const totalCost = () => Object.values(R.usage).reduce((a, u) => a + num(u.cost_usd), 0);

  // ------------------------------------------------------------------ run status / timer
  function setStatus(st) {
    const label = st === 'NOT_FIXED' ? 'NOT FIXED' : st === 'ALREADY_PASSING' ? 'FIXED' : st;
    $('statusPill').dataset.status = label; $('statusText').textContent = st === 'ALREADY_PASSING' ? 'PASSING' : label;
    const running = st === 'RUNNING';
    $('handsoff').hidden = !running;
    $('runBtn').disabled = running; $('runBtn').classList.toggle('running', running);
    $('runBtnText').textContent = running ? 'Running…' : (st === 'IDLE' ? 'Run unattended' : 'Run again');
    if (S.run) S.run.status = st;
    if (!running) { S.focusPath = null; applyFocusClass(); renderTabs(); }
  }
  function tickTimer() {
    if (S.run && S.run.startedAt) {
      const end = S.run.endedAt || performance.now();
      $('timerText').textContent = fmtT((end - S.run.startedAt) / 1000 * (S.run.speed || 1));
    }
    requestAnimationFrame(tickTimer);
  }

  // ------------------------------------------------------------------ event handlers
  const H = {
    run_start(e) {
      R.runStart = e;
      if (e.test_command) $('testsCmd').textContent = e.test_command;
      const n = el(`<div class="item msg"><b>${esc(e.bug_id || '')}</b> ${esc(e.title || '')}${e.budget_s ? ` <span class="ts">· budget ${esc(e.budget_s)} s</span>` : ''}</div>`);
      addToGroup('orchestrator', e.t, n);
    },
    phase(e) {
      const name = String(e.name || '').toUpperCase(); if (!name) return;
      if (e.status === 'start' && name === 'FIX') { R.phases.VERIFY = undefined; }
      if (e.status === 'start' && name === 'VERIFY' && R.phases.VERIFY === 'fail') R.phases.VERIFY = undefined;
      R.phases[name] = e.status || 'start';
      if (e.status === 'start' || R.phaseT[name] == null) R.phaseT[name] = num(e.t);
      if (name === 'VERIFY' && e.status === 'fail' && R.diffs.length) { R.failedAttempts.add(R.diffs[R.diffs.length - 1].attempt); if (R.diffView != null) renderDiff(R.diffs.find((d) => d.attempt === R.diffView), false); }
      updateRail();
    },
    delegate(e) {
      const to = String(e.to || 'agent').toLowerCase(); const from = String(e.from || 'orchestrator').toLowerCase();
      if (e.model) R.currentModel[to] = e.model;
      const strong = S.config && S.config.models && e.model && (e.model === S.config.models.escalate || e.model === S.config.models.strong);
      const fi = agentInfo(from), ti = agentInfo(to);
      const n = el(`<div class="handoff ${strong ? 'strong' : ''}"><div class="hrow"><span class="who">${avatarHtml(from, 'mini')}${esc(fi.name)}</span><span class="flow"><i></i></span><span class="label">delegates to</span><span class="flow"><i></i></span><span class="who">${avatarHtml(to, 'mini')}${esc(ti.name)}</span>${e.model ? `<span class="chip ${strong ? 'strong' : ''}"><b>${esc(shortModel(e.model))}</b></span>` : ''}</div>${e.brief ? `<div class="hbrief">${md(e.brief)}</div>` : ''}</div>`);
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
      const n = el(`<details class="item toolrow"><summary>${svg(ICONS[tool] ? tool : 'code', 'tic')}<span class="tname">${esc(tool)}</span><span class="targs">${esc(argsText(e.args))}</span><span class="tstate pending"><span class="spinner"></span>running</span></summary><pre>${esc(typeof e.args === 'object' ? JSON.stringify(e.args, null, 2) : String(e.args || ''))}</pre></details>`);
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
      st.innerHTML = `${esc(e.summary || (ok ? 'ok' : 'failed'))} ${ok ? '✓' : '✕'}`;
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
      const d = { file: e.file ? normPath(e.file) : '', unified: e.unified || '', attempt: e.attempt != null ? e.attempt : R.diffs.length + 1 };
      R.diffs = R.diffs.filter((x) => x.attempt !== d.attempt).concat([d]);
      renderDiff(d, true);
      const lines = String(d.unified).split('\n');
      const add = lines.filter((l) => l.startsWith('+') && !l.startsWith('+++')).length, del = lines.filter((l) => l.startsWith('-') && !l.startsWith('---')).length;
      addToGroup(e.agent || 'fixer', e.t, el(`<div class="item inline-diff">${svg('diff', '')} patch <b>attempt ${esc(d.attempt)}</b> · ${esc(d.file)} · +${add} −${del}</div>`));
      // refresh file content in an open tab (best effort, live mode)
      if (S.mode === 'live' && d.file) { const t = S.tabs.find((x) => x.path === d.file); if (t) api('/api/file?path=' + encodeURIComponent(d.file)).then((r) => { t.content = r.content; if (S.activeTab === d.file) renderCode(); }).catch(() => {}); }
    },
    tests(e) {
      R.tests = e; renderTests();
      const total = num(e.total, num(e.passed) + num(e.failed) + num(e.errors)); const bad = num(e.failed) + num(e.errors);
      const green = total > 0 && bad === 0;
      addToGroup(e.agent || 'verifier', e.t, el(`<div class="item inline-tests ${green ? 'green' : 'red'}">${green ? '✓' : '✕'} ${num(e.passed)}/${total} tests pass${bad ? ` · ${bad} failing` : ''}</div>`));
    },
    guard(e) {
      if (!e.name) return;
      R.guards[e.name] = { ok: e.ok !== false, detail: e.detail };
      renderGuards();
      const n = document.querySelector(`.guard[data-guard="${cssEsc(e.name)}"]`); if (n) n.classList.add('pop');
    },
    escalate(e) {
      R.lastGroup = null;
      const n = el(`<div class="escalate"><div class="etitle">${svg('bolt', '')}Escalating to the strong model</div><div class="models"><s>${esc(shortModel(e.from_model) || 'worker')}</s><span>→</span><b>${esc(shortModel(e.to_model) || 'strong')}</b></div>${e.reason ? `<p>${md(e.reason)}</p>` : ''}</div>`);
      feedAppend(n);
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
      setStatus(st);
      R.phases.DONE = R.phases.DONE || 'ok'; updateRail();
      if (e.diff && !R.diffs.length) H.diff({ file: '', unified: e.diff, attempt: 1, agent: 'fixer', t: e.t });
      R.lastGroup = null;
      feedAppend(el(`<div class="done-card ${good ? '' : 'bad'}"><h3>${good ? '✓' : '✕'} ${esc(st.replace('_', ' '))}</h3><p>${md(e.summary || '')}</p></div>`));
      const card = $('reportCard'); card.hidden = false; card.classList.toggle('bad', !good);
      $('reportStatus').innerHTML = (good ? '✓ ' : '✕ ') + esc(st.replace('_', ' '));
      $('reportRoot').innerHTML = md(e.root_cause || '–');
      $('reportSummary').innerHTML = md(e.summary || '–');
      $('reportElapsed').textContent = e.elapsed_s != null ? num(e.elapsed_s).toFixed(1) + ' s' : '–';
      $('reportCost').textContent = '$' + totalCost().toFixed(4);
      $('reportAttempts').textContent = R.diffs.length || '–';
      $('applyBtn').hidden = !(st === 'FIXED'); $('applyBtn').disabled = false; $('applyMsg').textContent = ''; $('applyMsg').className = 'apply-msg muted';
      setTimeout(() => card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 400);
      if (S.run && S.run.es) { try { S.run.es.close(); } catch (x) {} }
    },
  };
  function handleEvent(e) {
    if (!e || typeof e !== 'object') return;
    if (typeof e.t === 'number') R.tCurrent = e.t;
    const fn = H[e.type];
    if (!fn) return; // unknown types are ignored on purpose
    try { fn(e); } catch (err) { console.warn('event handler failed', e.type, err); }
  }

  // ------------------------------------------------------------------ run
  function resetRunUI() {
    if (S.run) { (S.run.timers || []).forEach(clearTimeout); if (S.run.es) try { S.run.es.close(); } catch (e) {} }
    R = freshRun(); S.focus = {}; S.focusPath = null; S.userScrolled = false;
    $('feed').innerHTML = ''; updateRail(); renderGuards(); renderUsage(); renderTests();
    $('diff').innerHTML = '<div class="placeholder">The Fixer\'s patch appears here, line by line.</div>'; $('diffMeta').textContent = 'no edits yet';
    const a = $('diffCard').querySelector('.attempts'); if (a) a.remove();
    $('reportCard').hidden = true; $('jumpBtn').hidden = true;
    renderTree();
  }
  async function startRun() {
    if (S.run && S.run.status === 'RUNNING') return;
    const bug = currentBug();
    if (S.mode === 'live' && !bug && !S.project) { toast('Open a folder or pick a bug first'); return; }
    resetRunUI(); switchTab('agent');
    S.run = { id: null, status: 'RUNNING', startedAt: performance.now(), endedAt: null, timers: [], processed: 0, rx: 0, speed: 1 };
    setStatus('RUNNING');
    if (S.mode === 'mock') return replayMock();
    try {
      const body = {};
      if (bug && bug.dir) body.bug_dir = bug.dir; else if (bug && bug.report) body.report = bug.report;
      // a bug folder carries its own project/; only pass project_dir for pasted reports
      if (!body.bug_dir && S.project && (S.project.project_root || S.project.root)) body.project_dir = S.project.project_root || S.project.root;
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
    run.es = es;
    es.onopen = () => { run.rx = 0; };          // server replays history on (re)connect: skip what we already have
    es.onmessage = (m) => {
      run.rx++;
      if (run.rx <= run.processed) return;
      run.processed++;
      let e; try { e = JSON.parse(m.data); } catch (err) { return; }
      handleEvent(e);
    };
    es.onerror = () => { if (run.status !== 'RUNNING') { try { es.close(); } catch (x) {} } };
  }
  function replayMock() {
    const evs = (S.mock && Array.isArray(S.mock.events)) ? S.mock.events : [];
    const speed = num(parseFloat(new URLSearchParams(location.search).get('speed')), 1) || 1;
    S.run.speed = speed; S.run.id = 'mock';
    evs.forEach((e) => {
      S.run.timers.push(setTimeout(() => handleEvent(e), (num(e.t) * 1000) / speed + 250));
    });
    if (!evs.length) S.run.timers.push(setTimeout(() => handleEvent({ type: 'done', status: 'ERROR', summary: 'No mock events.' }), 500));
  }
  async function applyFix() {
    const btn = $('applyBtn'); btn.disabled = true; btn.textContent = 'Applying…';
    try {
      let res;
      if (S.mode === 'mock') { await sleep(700); res = { applied: true, files: [...new Set(R.diffs.map((d) => d.file).filter(Boolean))] }; }
      else res = await post('/api/runs/' + encodeURIComponent(S.run.id) + '/apply', {});
      if (res && res.applied) {
        $('applyMsg').className = 'apply-msg ok'; $('applyMsg').textContent = '✓ applied to ' + ((res.files || []).join(', ') || 'project');
        btn.textContent = 'Applied';
      } else { throw new Error('engine did not apply'); }
    } catch (e) { $('applyMsg').className = 'apply-msg'; $('applyMsg').style.color = 'var(--red)'; $('applyMsg').textContent = 'Apply failed: ' + e.message; btn.disabled = false; btn.textContent = 'Apply fix to project'; }
  }

  // ------------------------------------------------------------------ wiring
  function wireUI() {
    $('openForm').addEventListener('submit', (e) => { e.preventDefault(); openFolder($('openPath').value); });
    $('tree').addEventListener('click', (e) => {
      const n = e.target.closest('.node'); if (!n) return;
      if (n.dataset.dir) { const d = n.dataset.dir; S.collapsed.has(d) ? S.collapsed.delete(d) : S.collapsed.add(d); renderTree(); }
      else if (n.dataset.path) showFile(n.dataset.path);
    });
    $('bugs').addEventListener('click', (e) => { const b = e.target.closest('.bug'); if (b) selectBug(b.dataset.bug); });
    $('bugSelect').addEventListener('change', (e) => selectBug(e.target.value));
    $('composer').addEventListener('submit', addBug);
    $('toggleTest').addEventListener('click', () => { const t = $('bugTest'); t.hidden = !t.hidden; $('toggleTest').textContent = t.hidden ? '+ test code' : '− test code'; });
    $('tabs').addEventListener('click', (e) => {
      const x = e.target.closest('[data-close]'); if (x) { e.stopPropagation(); closeTab(x.dataset.close); return; }
      const t = e.target.closest('.tab'); if (t) switchTab(t.dataset.tab);
    });
    $('runBtn').addEventListener('click', startRun);
    $('applyBtn').addEventListener('click', applyFix);
    $('diffCard').addEventListener('click', (e) => { const b = e.target.closest('[data-attempt]'); if (!b) return; const d = R.diffs.find((x) => String(x.attempt) === b.dataset.attempt); if (d) renderDiff(d, true); });
    const wrap = $('feedWrap');
    wrap.addEventListener('scroll', () => { const near = wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight < 140; S.userScrolled = !near; if (near) $('jumpBtn').hidden = true; });
    $('jumpBtn').addEventListener('click', () => { wrap.scrollTop = wrap.scrollHeight; S.userScrolled = false; $('jumpBtn').hidden = true; });
    window.addEventListener('resize', updateRail);
    requestAnimationFrame(tickTimer);
  }

  // debug hook for the console
  window.untouched = { state: S, run: () => R, handleEvent };
  document.addEventListener('DOMContentLoaded', boot);
})();
