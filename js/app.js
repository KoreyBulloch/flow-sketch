(function () {
  const FS = globalThis.FlowSketch, G = FS.graph, { types } = FS;
  const $ = s => document.querySelector(s);
  const stage = $('#stage'), world = $('#world'), popup = $('#popup'), inspector = $('#inspector');
  const ghost = $('#ghost'), fx = $('#fx'), edgeTool = $('#edge-tool'), marquee = $('#marquee');
  const SVG = 'http://www.w3.org/2000/svg';
  const CURRENT_KEY = 'flow-sketch:current', THEME_KEY = 'flow-sketch:theme', TOOLSET_KEY = 'flow-sketch:toolset';
  const lib = FS.library(() => localStorage);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const narrow = matchMedia('(max-width: 720px)'), stacked = matchMedia('(max-width: 1040px)');

  const icon = name => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${FS.icons[name]}</svg>`;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isNote = n => types[n.type].shape === 'note';

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'icon') e.insertAdjacentHTML('afterbegin', icon(v));
      else if (k === 'hue') e.style.setProperty('--hue', `var(--${v})`);
      else if (k === 'value') e.value = v;
      else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...kids.filter(k => k != null));
    return e;
  }

  // ---------------------------------------------------------------- state

  let doc = { title: '', nodes: [], edges: [] };
  let byId = new Map();
  const sel = new Set();
  const view = { x: 0, y: 0, k: 1 };
  const nodeViews = new Map(), edgeViews = new Map();

  // Each tab works on one sketch, stored under its own id. `safe` is the last state that also exists
  // elsewhere, in a file or a template; anything else would be lost if it were replaced.
  let sketchId = '', safe = '';
  const history = [];
  let cursor = -1, commitTimer = 0;

  function store(key, value) {
    try { localStorage.setItem(key, value); return true; } catch { return false; }
  }

  function commit() {
    clearTimeout(commitTimer);
    const s = JSON.stringify(doc);
    if (s !== history[cursor]) {
      history.length = cursor + 1;
      history.push(s);
      if (history.length > 100) history.shift();
      cursor = history.length - 1;
      save();
    }
    updateButtons();
  }
  function commitSoon() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, 400);
  }
  let warned = false;
  function save() {
    if (!sketchId) return;
    const ok = lib.write(sketchId, doc, JSON.stringify(doc) !== safe);
    store(CURRENT_KEY, sketchId);
    if (!ok && !warned) toast('This browser is not saving your sketch. Use File > Save as file to keep it.');
    warned = !ok;
  }
  function travel(step) {
    commit();
    if (!history[cursor + step]) return;
    settleMotion();
    stopRun();
    cursor += step;
    const before = byId, id = doc.id;
    doc = JSON.parse(history[cursor]);
    save();
    $('#title').value = doc.title;
    sync();
    renderInspector(true);
    updateButtons();
    if (doc.nodes.length && !doc.nodes.some(n => before.has(n.id))) fit(false);
    if (doc.id !== id) own();
  }

  /** Puts a stored sketch on the canvas when the page opens. */
  function show(id, raw) {
    sketchId = id;
    doc = G.normalize(raw);
    history.length = 0;
    history.push(JSON.stringify(doc));
    cursor = 0;
    safe = raw.unsaved === false || raw.fresh ? history[0] : '';
    $('#title').value = doc.title;
    try { sessionStorage.setItem(CURRENT_KEY, id); } catch { /* storage is blocked */ }
    store(CURRENT_KEY, id);
    sync();
    updateButtons();
    matchToolset();
    fit(false);
    warnSkipped(raw.nodes.length - doc.nodes.length);
    return own();
  }

  /** Swaps in another sketch. The old one stays in the undo history until the tab closes or reloads. */
  function replace(next) {
    cancelAct();
    commit();
    settleMotion();
    stopRun();
    sel.clear();
    doc = next;
    safe = JSON.stringify(doc);
    $('#title').value = doc.title;
    sync();
    commit();
    save();
    matchToolset();
    fit(false);
    own();
  }

  /** Carries on as a copy, unsaved work included. Whatever was last saved to a file stays as it is there. */
  function becomeCopy() {
    commit();
    const wasSafe = JSON.stringify(doc) === safe;
    doc = G.copyOf(doc);
    if (wasSafe) safe = JSON.stringify(doc);
    $('#title').value = doc.title;
    commit();
    own();
  }
  function makeCopy() {
    const original = nameOf(doc);
    becomeCopy();
    toast(`This is now a separate copy. ${original} is not affected.`);
  }

  const nameOf = d => `\u201c${d.title || 'Untitled sketch'}\u201d`;
  const ask = $('#ask');
  /** Shows a question and resolves to the value of the chosen button, or '' when dismissed. */
  function choose(title, text, buttons) {
    $('#ask-title').textContent = title;
    $('#ask-text').textContent = text;
    $('#ask-buttons').replaceChildren(...buttons.map(([value, label], i) => el('button', { value, class: i ? null : 'main' }, label)));
    ask.returnValue = '';
    ask.showModal();
    return new Promise(done => ask.addEventListener('close', () => done(ask.returnValue), { once: true }));
  }

  /** Asks before work that exists nowhere else is replaced. */
  async function mayReplace() {
    if (ask.open) return false;
    commit();
    if (lib.disposable({ ...doc, unsaved: JSON.stringify(doc) !== safe })) return true;
    const choice = await choose(`Save ${nameOf(doc)} first?`,
      'It will be replaced on the canvas. Undo can bring it back until you close or reload this tab.',
      [['save', 'Save and continue'], ['discard', "Don't save"], ['', 'Cancel']]);
    if (choice === 'save') saveFile();
    return !!choice;
  }
  async function startOver(make) {
    if (await mayReplace()) replace(make());
  }
  const blank = () => ({ id: G.sketchId(), title: 'Untitled sketch', nodes: [], edges: [] });
  function warnSkipped(n) {
    if (n > 0) toast(`${n} ${n === 1 ? 'block was' : 'blocks were'} left out because this version does not recognize ${n === 1 ? 'it' : 'them'}.`);
  }

  // ---------------------------------------------------------------- tabs

  /** Holds one named lock for as long as the tab lives, or until it claims another. */
  function holder() {
    let held = '', wanted = '', release = () => {};
    return function claim(name, signal) {
      wanted = name;
      if (!navigator.locks || held === name) return Promise.resolve(true);
      return new Promise(done => {
        navigator.locks.request(name, signal ? { signal } : { ifAvailable: true }, lock => {
          if (!lock) return done(false);
          if (wanted !== name) return done(true);
          release();
          held = name;
          done(true);
          return new Promise(free => { release = free; });
        }).catch(err => done(err.name !== 'TimeoutError' && err.name !== 'AbortError'));
      });
    };
  }
  // One lock for this tab's place in storage, one for the sketch itself, which may also arrive from a file.
  const claimSlot = holder(), claimSketch = holder();
  const sketchLock = id => 'flow-sketch:open:' + id;

  /** Marks the sketch on the canvas as open here. If another tab already has it, this one becomes a copy. */
  async function own() {
    const id = doc.id;
    if (await claimSketch(sketchLock(id)) || doc.id !== id) return;
    const original = nameOf(doc);
    becomeCopy();
    toast(`${original} is open in another tab, so this is now a separate copy.`);
  }
  async function openElsewhere() {
    try { return (await navigator.locks.query()).held.map(l => l.name); } catch { return null; }
  }
  /**
   * Points out unsaved sketches that no tab has open, since nothing else would show they exist.
   * Each is mentioned once, unless it is edited again; new tabs keep picking them up either way.
   */
  async function mentionLeftovers(lead = '') {
    const held = await openElsewhere();
    const left = !held ? [] : lib.list().filter(s => !s.disposable && s.id !== sketchId && !held.includes(lib.key(s.id)))
      .map(s => ({ id: s.id, record: lib.read(s.id) })).filter(s => lead || !s.record.mentioned);
    left.forEach(s => lib.put(s.id, { ...s.record, mentioned: true }));
    const n = left.length;
    if (n) {
      toast(`${lead}You have ${n} unsaved ${n === 1 ? "sketch that isn't" : "sketches that aren't"} open in any tab.`, {
        label: n === 1 ? 'Open it in a new tab' : 'Open one in a new tab',
        run: () => window.open(location.href, '_blank', 'noopener')
      });
    } else if (lead) toast(lead.trim());
  }

  async function start() {
    const recall = from => { try { return from().getItem(CURRENT_KEY); } catch { return null; } };
    const mine = recall(() => sessionStorage), last = recall(() => localStorage);
    lib.migrate();
    let raw = mine && lib.read(mine), id = mine, found = false;
    if (raw) {
      // After a reload the old page may need a moment to let go; otherwise the tab was duplicated.
      found = await claimSlot(lib.key(mine), AbortSignal.timeout(400));
      if (!found) {
        const waiting = new AbortController();
        claimSlot(lib.key(mine), waiting.signal).then(free => { if (free && ask.open) ask.close('here'); });
        const choice = await choose(`${nameOf(raw)} is already open in another tab`,
          'Switch to that tab to keep working on it, or start something separate here.',
          [['copy', 'Make a copy'], ['new', 'New sketch']]);
        waiting.abort();
        found = choice === 'here';
        raw = lib.read(mine) || raw;
        if (choice === 'copy') raw = { ...G.copyOf(G.normalize(raw)), unsaved: false };
        else if (!found) raw = { ...blank(), unsaved: false };
      }
    } else {
      for (id of [last, ...lib.list().filter(s => !s.disposable).map(s => s.id)]) {
        raw = id && lib.read(id);
        found = !!raw && (raw.nodes.length > 0 || !lib.disposable(raw)) && await claimSlot(lib.key(id));
        if (found) break;
        raw = null;
      }
    }
    if (!found) {
      id = G.uid('s');
      await claimSlot(lib.key(id));
      raw = raw || { ...G.fromTemplate(FS.templates.find(t => t.toolset === toolset)), unsaved: false };
    }
    await show(id, raw);
    if (!found) save();
    const held = await openElsewhere() || [];
    lib.sweep([id, ...lib.list().map(s => s.id).filter(other => held.includes(lib.key(other)))]);
    mentionLeftovers();
  }

  // Only without Web Locks can two tabs share a sketch: follow the other tab rather than overwrite it later.
  window.addEventListener('storage', e => {
    if (!sketchId || e.key !== lib.key(sketchId) || !e.newValue || editing) return;
    const raw = lib.read(sketchId);
    if (!raw) return;
    cancelAct();
    settleMotion();
    stopRun();
    clearTimeout(commitTimer);
    doc = G.normalize(raw);
    safe = raw.unsaved === false ? JSON.stringify(doc) : '';
    history.length = cursor + 1;
    history.push(JSON.stringify(doc));
    cursor = history.length - 1;
    if (document.activeElement !== $('#title')) $('#title').value = doc.title;
    sync();
    renderInspector(true);
    updateButtons();
  });

  function updateButtons() {
    $('#undo').disabled = cursor <= 0;
    $('#redo').disabled = cursor >= history.length - 1;
    $('#run').disabled = $('#tidy').disabled = !doc.nodes.some(n => !isNote(n));
    document.title = (doc.title || 'Untitled sketch') + ' · Flow Sketch';
  }

  // ---------------------------------------------------------------- motion

  let viewAnim = null, moveAnim = null;
  const moving = new Map();

  function tween(ms, step, done) {
    let raf = 0;
    const t0 = performance.now();
    const tick = now => {
      const t = clamp((now - t0) / ms, 0, 1);
      step(1 - Math.pow(1 - t, 3));
      if (t < 1) raf = requestAnimationFrame(tick); else if (done) done();
    };
    raf = requestAnimationFrame(tick);
    return { cancel: () => cancelAnimationFrame(raf) };
  }
  const shown = n => (moving.has(n.id) ? { ...n, ...moving.get(n.id) } : n);

  function settleMotion() {
    if (viewAnim) { viewAnim.cancel(); viewAnim = null; }
    if (moveAnim) { moveAnim.cancel(); moveAnim = null; moving.clear(); sync(); }
  }

  // ---------------------------------------------------------------- view

  function applyView() {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
    // Zoomed out, the marks thin out instead of crowding. The grain keeps its size but travels along.
    let g = 32 * view.k;
    while (g < 22) g *= 2;
    stage.style.backgroundSize = `${g}px ${g}px, 256px 256px`;
    stage.style.backgroundPosition = `${view.x - g / 2}px ${view.y - g / 2}px, ${Math.round(view.x)}px ${Math.round(view.y)}px`;
    $('#zoom-reset').textContent = Math.round(view.k * 100) + '%';
  }
  const toWorld = (x, y) => ({ x: (x - view.x) / view.k, y: (y - view.y) / view.k });

  function moveView(to, animate = true) {
    if (viewAnim) viewAnim.cancel();
    viewAnim = null;
    if (!animate || calm.matches) { Object.assign(view, to); applyView(); return; }
    const from = { ...view };
    viewAnim = tween(280, t => {
      for (const k in to) view[k] = from[k] + (to[k] - from[k]) * t;
      applyView();
    }, () => { viewAnim = null; });
  }
  const MIN_ZOOM = 0.25, MAX_ZOOM = 2;
  function zoomAt(cx, cy, factor, animate) {
    // Fitting a huge sketch may go below the usual minimum; zooming must not snap back from there.
    const k = clamp(view.k * factor, Math.min(MIN_ZOOM, view.k), MAX_ZOOM), r = k / view.k;
    moveView({ x: cx - (cx - view.x) * r, y: cy - (cy - view.y) * r, k }, animate);
  }
  function openArea() {
    const m = narrow.matches ? { l: 20, t: 118, r: 20, b: inspector.hidden ? 128 : 136 + innerHeight * 0.3 } : { l: 222, t: stacked.matches ? 140 : 84, r: inspector.hidden ? 32 : 350, b: 40 };
    return { x: m.l, y: m.t, w: Math.max(80, innerWidth - m.l - m.r), h: Math.max(80, innerHeight - m.t - m.b) };
  }
  function fit(animate = true) {
    const a = openArea();
    if (!doc.nodes.length) return moveView({ x: a.x + a.w / 2, y: a.y + a.h / 2, k: 1 }, animate);
    const b = G.bounds(doc.nodes);
    for (const e of doc.edges) {
      const y = G.edgeShape(e, byId.get(e.from), byId.get(e.to)).mid.y - 16;
      if (y < b.y) { b.h += b.y - y; b.y = y; }
    }
    const k = clamp(Math.min(a.w / b.w, a.h / b.h), 0.15, 1.1);
    moveView({ x: a.x + (a.w - b.w * k) / 2 - b.x * k, y: a.y + (a.h - b.h * k) / 2 - b.y * k, k }, animate);
  }
  function reveal(n) {
    const a = openArea(), f = G.footprint(n);
    const x = f.x * view.k + view.x, y = f.y * view.k + view.y, w = f.w * view.k, h = f.h * view.k;
    const dx = x < a.x ? a.x - x : Math.min(0, a.x + a.w - x - w);
    const dy = y < a.y ? a.y - y : Math.min(0, a.y + a.h - y - h);
    if (dx || dy) moveView({ x: view.x + dx, y: view.y + dy, k: view.k });
  }

  // ---------------------------------------------------------------- rendering

  function createNodeView(n) {
    const e = el('div', { class: 'node ' + types[n.type].shape, tabindex: 0, role: 'group', 'data-id': n.id });
    (isNote(n) ? $('#notes') : $('#nodes')).append(e);
    return { el: e, sig: '' };
  }

  function paintNode(n, v, wired) {
    const t = types[n.type], e = v.el, { w, h } = G.size(n);
    e.style.width = w + 'px';
    e.style.height = h + 'px';
    e.style.setProperty('--hue', `var(--${n.color || t.hue})`);
    e.setAttribute('aria-label', `${t.name}: ${n.label}`);
    e.title = n.notes || '';
    if (t.shape === 'note') {
      e.classList.toggle('foot', !!n.foot);
      e.replaceChildren(el('div', { class: 'content', 'data-edit': true }, n.label), el('div', { class: 'resize' }));
      return;
    }
    const name = el('div', { class: 'name', 'data-edit': true }, n.label);
    const detail = n.detail ? el('div', { class: 'detail' }, n.detail) : null;
    const parts = t.shape === 'card'
      ? [el('div', { class: 'body' }, el('div', { class: 'tile', icon: t.icon }), el('div', { class: 'text' }, name, detail))]
      : [el('div', { class: 'body', icon: t.icon }), el('div', { class: 'caption' }, name, detail)];

    for (const p of G.ports(n)) {
      const b = el('button', {
        type: 'button', tabindex: -1, 'data-port': p.id,
        class: `port ${p.side} ${p.kind === 'main' ? 'main' : 'slot'}${p.dir === 'out' ? ' out' : ''}${wired.has(n.id + ':' + p.id) ? ' wired' : ''}`,
        style: `left:${p.x}px;top:${p.y}px${p.kind === 'main' ? '' : `;--tint:var(--${p.kind})`}`,
        'aria-label': `Connect ${n.label}` + (p.label ? `: ${p.label}` : p.id === 'up' ? ' to a parent' : p.dir === 'in' ? ' to a previous block' : ' to a next block')
      }, el('i', { class: 'dot' }));
      if (p.label) b.append(el('span', { class: 'port-label' }, p.label));
      if (p.dir === 'out') {
        b.insertAdjacentHTML('beforeend', icon('plus'));
        b.lastChild.classList.add('plus');
      }
      parts.push(b);
    }
    e.replaceChildren(...parts);
  }

  function placeNode(n) {
    const p = shown(n), v = nodeViews.get(n.id);
    v.el.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  function createEdgeView(e) {
    const g = document.createElementNS(SVG, 'g');
    const hit = document.createElementNS(SVG, 'path'), line = document.createElementNS(SVG, 'path');
    hit.setAttribute('class', 'hit');
    line.setAttribute('class', 'line');
    g.dataset.id = e.id;
    g.append(line, hit);
    $('#edge-list').append(g);
    const label = el('div', { class: 'edge-label' });
    $('#labels').append(label);
    return { g, hit, line, label, mid: { x: 0, y: 0 } };
  }

  function drawEdge(e) {
    const v = edgeViews.get(e.id);
    const s = G.edgeShape(e, shown(byId.get(e.from)), shown(byId.get(e.to)));
    v.hit.setAttribute('d', s.d);
    v.line.setAttribute('d', s.d);
    v.mid = s.mid;
    v.main = s.kind === 'main';
    v.g.classList.add('edge', v.main ? 'main' : 'slot');
    v.g.style.setProperty('--tint', v.main ? '' : `var(--${s.kind})`);
    v.label.hidden = !e.label;
    v.label.textContent = e.label;
    v.label.style.transform = `translate(${s.mid.x}px, ${s.mid.y}px) translate(-50%, -50%)`;
    if (toolEdge === e.id) placeTool();
  }

  function sync() {
    byId = new Map(doc.nodes.map(n => [n.id, n]));
    doc.edges = doc.edges.filter(e => byId.has(e.from) && byId.has(e.to) && G.port(byId.get(e.from), e.fromPort) && G.port(byId.get(e.to), e.toPort));
    const edgeIds = new Set(doc.edges.map(e => e.id));
    const wired = new Set(doc.edges.flatMap(e => [e.from + ':' + e.fromPort, e.to + ':' + e.toPort]));

    for (const [id, v] of nodeViews) if (!byId.has(id)) { v.el.remove(); nodeViews.delete(id); }
    for (const [id, v] of edgeViews) if (!edgeIds.has(id)) { v.g.remove(); v.label.remove(); edgeViews.delete(id); }
    for (const id of sel) if (!byId.has(id) && !edgeIds.has(id)) sel.delete(id);
    if (toolEdge && !edgeIds.has(toolEdge)) hideTool();

    for (const n of doc.nodes) {
      let v = nodeViews.get(n.id);
      if (!v) nodeViews.set(n.id, (v = createNodeView(n)));
      const { x, y, ...rest } = n;
      const sig = JSON.stringify([rest, G.ports(n).map(p => wired.has(n.id + ':' + p.id))]);
      if (sig !== v.sig) { paintNode(n, v, wired); v.sig = sig; }
      placeNode(n);
    }
    for (const e of doc.edges) {
      if (!edgeViews.has(e.id)) edgeViews.set(e.id, createEdgeView(e));
      drawEdge(e);
    }
    $('#empty').hidden = doc.nodes.length > 0;
    markSelection();
  }

  function markSelection() {
    for (const [id, v] of nodeViews) {
      const on = sel.has(id);
      v.el.classList.toggle('selected', on);
      v.el.querySelectorAll('.port').forEach(p => { p.tabIndex = on && sel.size === 1 ? 0 : -1; });
    }
    for (const [id, v] of edgeViews) v.g.classList.toggle('selected', sel.has(id));
    renderInspector();
  }

  function select(ids, add = false) {
    if (!add) sel.clear();
    for (const id of ids) sel.add(id);
    markSelection();
    const only = sel.size === 1 && doc.edges.find(e => sel.has(e.id));
    if (only) showTool(only.id); else if (toolEdge) hideTool();
  }

  // ---------------------------------------------------------------- connection toolbar

  let toolEdge = null, toolTimer = 0;
  function placeTool() {
    const v = edgeViews.get(toolEdge), e = doc.edges.find(x => x.id === toolEdge);
    if (!v || !e) return;
    edgeTool.style.transform = `translate(${v.mid.x}px, ${v.mid.y + (e.label ? 32 : 26)}px) translate(-50%, -50%)`;
    $('#edge-insert').hidden = !v.main;
  }
  function showTool(id) {
    clearTimeout(toolTimer);
    toolEdge = id;
    edgeTool.hidden = false;
    placeTool();
  }
  function hideTool() {
    clearTimeout(toolTimer);
    toolEdge = null;
    edgeTool.hidden = true;
  }
  function hideToolSoon() {
    clearTimeout(toolTimer);
    if (!sel.has(toolEdge)) toolTimer = setTimeout(hideTool, 250);
  }

  // ---------------------------------------------------------------- editing the graph

  const blocked = n => doc.nodes.some(o => o.id !== n.id && !isNote(o) && G.overlaps(G.footprint(n), G.footprint(o), 12));

  /** Slides a new block sideways or vertically until it has room. */
  function findRoom(n, axis) {
    if (isNote(n)) return;
    const start = n[axis];
    for (let i = 0; i < 160 && blocked(n); i++) {
      n[axis] = G.snap(start + 24 * Math.ceil((i + 1) / 2) * (i % 2 ? -1 : 1));
    }
  }

  function addLoose(type, at) {
    const n = G.make(type), s = G.size(n);
    n.x = G.snap(at.x - s.w / 2);
    n.y = G.snap(at.y - s.h / 2);
    findRoom(n, 'x');
    doc.nodes.push(n);
    sync();
    select([n.id]);
    commit();
    reveal(n);
    return n;
  }

  /** Adds a block already wired to `source`. With `at`, the joined port lands on that point. */
  function addLinked(type, source, at) {
    const s = byId.get(source.node), n = G.make(type);
    const l = G.link(s, G.port(s, source.port), n);
    if (!l) return addLoose(type, at || { x: s.x, y: s.y });
    const outgoing = l.from === s.id;
    const mine = G.port(s, outgoing ? l.fromPort : l.toPort), theirs = G.port(n, outgoing ? l.toPort : l.fromPort);
    if (at) {
      n.x = G.snap(at.x - theirs.x);
      n.y = G.snap(at.y - theirs.y);
    } else {
      let x = s.x + mine.x, y = s.y + mine.y;
      if (mine.side === 'right') x += 112;
      if (mine.side === 'left') x -= 112;
      if (mine.side === 'top') y -= 96;
      if (mine.side === 'bottom') {
        const i = types[s.type].slots.findIndex(k => k.id === mine.id);
        x = s.x + G.size(s).w / 2 + (i - 1.5) * 152 + (types[type].shape === 'card' ? 64 : 0);
        y += 96;
      }
      n.x = G.snap(x - theirs.x);
      n.y = G.snap(y - theirs.y);
      findRoom(n, mine.side === 'left' || mine.side === 'right' ? 'y' : 'x');
    }
    doc.nodes.push(n);
    doc.edges.push({ id: G.uid('e'), label: '', ...l });
    sync();
    // Staying on the parent makes it quick to hang several things off one card.
    select([mine.side === 'bottom' ? s.id : n.id]);
    commit();
    reveal(n);
    return n;
  }

  function insertOnEdge(type, edge) {
    const a = byId.get(edge.from), b = byId.get(edge.to), n = G.make(type), s = G.size(n);
    const pa = G.port(a, edge.fromPort), start = a.x + pa.x, need = s.w + 192;
    const gap = b.x - start;
    if (gap > 0 && gap < need) {
      const reach = new Set(), stack = [b.id];
      while (stack.length) {
        const id = stack.pop();
        if (id === a.id || reach.has(id)) continue;
        reach.add(id);
        doc.edges.forEach(e => {
          const back = e.toPort !== 'up' && byId.get(e.to).x < byId.get(e.from).x;
          if (e.from === id && !back) stack.push(e.to);
        });
      }
      reach.forEach(id => { byId.get(id).x += G.snap(need - gap); });
    }
    const mid = G.edgeShape(edge, a, b).mid;
    n.x = G.snap(mid.x - s.w / 2);
    n.y = G.snap(mid.y - s.h / 2);
    findRoom(n, 'y');
    const out = G.ports(n).find(p => p.kind === 'main' && p.dir === 'out');
    doc.nodes.push(n);
    doc.edges = doc.edges.filter(e => e.id !== edge.id);
    doc.edges.push(
      { id: G.uid('e'), label: edge.label, from: a.id, fromPort: edge.fromPort, to: n.id, toPort: 'in' },
      { id: G.uid('e'), label: '', from: n.id, fromPort: out.id, to: b.id, toPort: edge.toPort }
    );
    hideTool();
    sync();
    select([n.id]);
    commit();
    reveal(n);
  }

  function addEdge(l) {
    if (!G.canAdd(doc.edges, l)) return;
    doc.edges.push({ id: G.uid('e'), label: '', ...l });
    sync();
    commit();
  }

  function removeSelected(ids = [...sel]) {
    const gone = new Set(ids);
    if (!gone.size) return;
    doc.nodes = doc.nodes.filter(n => !gone.has(n.id));
    doc.edges = doc.edges.filter(e => !gone.has(e.id));
    sync();
    commit();
  }

  function copySelection() {
    const nodes = doc.nodes.filter(n => sel.has(n.id));
    const edges = doc.edges.filter(e => sel.has(e.from) && sel.has(e.to));
    return nodes.length ? JSON.stringify({ title: 'copy', nodes, edges }) : '';
  }
  function insertCopy(json) {
    const part = G.normalize(JSON.parse(json)), map = new Map();
    const b = G.bounds(part.nodes), a = openArea(), p = toWorld(a.x, a.y);
    const inView = G.overlaps(b, { ...p, w: a.w / view.k, h: a.h / view.k }, -40);
    // Pasting next to the original keeps the offset small; from another tab it may be far out of view.
    let dx = 32, dy = 32;
    if (!inView) {
      dx = G.snap(p.x + (a.w / view.k - b.w) / 2 - b.x);
      dy = G.snap(p.y + (a.h / view.k - b.h) / 2 - b.y);
    }
    while (part.nodes.some(n => doc.nodes.some(o => o.x === n.x + dx && o.y === n.y + dy))) { dx += 32; dy += 32; }
    part.nodes.forEach(n => {
      const id = G.uid('n');
      map.set(n.id, id);
      Object.assign(n, { id, x: n.x + dx, y: n.y + dy });
    });
    part.edges.forEach(e => Object.assign(e, { from: map.get(e.from), to: map.get(e.to) }));
    doc.nodes.push(...part.nodes);
    doc.edges.push(...part.edges);
    sync();
    select(part.nodes.map(n => n.id));
    commit();
  }
  function duplicate() {
    const json = copySelection();
    if (json) insertCopy(json);
  }

  function tidy() {
    settleMotion();
    const pos = G.layout(doc);
    if (!pos.size) return;
    const from = new Map(doc.nodes.map(n => [n.id, { x: n.x, y: n.y }]));
    doc.nodes.forEach(n => Object.assign(n, pos.get(n.id)));
    commit();
    if (calm.matches) { sync(); fit(); return; }
    from.forEach((p, id) => moving.set(id, p));
    sync();
    moveAnim = tween(450, t => {
      for (const n of doc.nodes) {
        const a = from.get(n.id);
        if (a) moving.set(n.id, { x: a.x + (n.x - a.x) * t, y: a.y + (n.y - a.y) * t });
      }
      doc.nodes.forEach(placeNode);
      doc.edges.forEach(drawEdge);
    }, () => { moveAnim = null; moving.clear(); sync(); });
    fit();
  }

  // ---------------------------------------------------------------- inline text editing

  let editing = null;
  function startEdit(id) {
    const n = byId.get(id), v = nodeViews.get(id);
    if (!n || !v) return;
    const box = v.el.querySelector('[data-edit]'), before = n.label;
    box.setAttribute('contenteditable', 'plaintext-only');
    if (!box.isContentEditable) box.setAttribute('contenteditable', 'true');
    editing = box;
    box.focus({ preventScroll: true });
    getSelection().selectAllChildren(box);

    const finish = keep => {
      if (editing !== box) return;
      editing = null;
      box.removeEventListener('blur', onBlur);
      box.removeAttribute('contenteditable');
      getSelection().removeAllRanges();
      const text = box.innerText.replace(/\r/g, '').trim();
      n.label = !keep ? before : isNote(n) ? text : text.replace(/\s+/g, ' ') || types[n.type].name;
      v.sig = '';
      if (byId.get(id) !== n) return;
      sync();
      renderInspector(true);
      commit();
    };
    const onBlur = () => finish(true);
    box.addEventListener('blur', onBlur);
    box.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !isNote(n))) {
        e.preventDefault();
        finish(e.key !== 'Escape' || isNote(n));
        v.el.focus({ preventScroll: true });
      }
    };
  }

  // ---------------------------------------------------------------- pointer input

  const pointers = new Map();
  let act = null, spaceDown = false, lastTap = { id: '', time: 0 };

  function endAct() {
    if (!act) return;
    stage.classList.remove('panning', 'linking');
    nodeViews.forEach(v => v.el.classList.remove('dragging', 'no', 'target'));
    marquee.hidden = true;
    if (act.type === 'link') hideGhost();
    act = null;
  }
  function cancelAct() {
    if (!act) return;
    if (act.type === 'drag') act.items.forEach(i => { i.n.x = i.x; i.n.y = i.y; });
    if (act.type === 'resize') { act.n.w = act.w; act.n.h = act.h; }
    endAct();
    sync();
  }
  function hideGhost() {
    ghost.setAttribute('hidden', '');
  }

  stage.addEventListener('pointerdown', e => {
    if (editing && editing.contains(e.target)) return;
    if (e.target.closest('#edge-tool')) return;
    settleMotion();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      cancelAct();
      const [p, q] = [...pointers.values()];
      act = { type: 'pinch', d: Math.hypot(p.x - q.x, p.y - q.y) || 1, w: toWorld((p.x + q.x) / 2, (p.y + q.y) / 2), k: view.k };
      return;
    }
    if (pointers.size > 2) return;
    const pan = e.button === 1 || (e.button === 0 && spaceDown);
    if (e.button !== 0 && !pan) return;
    stage.setPointerCapture(e.pointerId);
    const base = { x0: e.clientX, y0: e.clientY, moved: false, multi: e.shiftKey || e.ctrlKey || e.metaKey };
    const nodeEl = e.target.closest('.node'), n = nodeEl && byId.get(nodeEl.dataset.id);
    const portEl = e.target.closest('.port'), edgeEl = e.target.closest('.edge');

    if (pan) {
      e.preventDefault();
      act = { ...base, type: 'pan', vx: view.x, vy: view.y, tap: false };
    } else if (portEl && n) {
      act = { ...base, type: 'link', node: n, port: G.port(n, portEl.dataset.port), found: null };
    } else if (e.target.closest('.resize')) {
      select([n.id]);
      act = { ...base, type: 'resize', n, w: n.w, h: n.h };
    } else if (n) {
      const was = sel.has(n.id);
      if (!was) select([n.id], base.multi);
      const ids = new Set(sel);
      // A note acts as a frame: dragging it carries what sits inside, unless Alt is held.
      if (!e.altKey) {
        for (const note of doc.nodes.filter(m => isNote(m) && sel.has(m.id))) {
          doc.nodes.forEach(m => { if (G.holds(note, m)) ids.add(m.id); });
        }
      }
      const items = doc.nodes.filter(m => ids.has(m.id)).map(m => ({ n: m, x: m.x, y: m.y }));
      act = {
        ...base, type: 'drag', n, was, ids, items, x: n.x, y: n.y,
        edges: doc.edges.filter(x => ids.has(x.from) || ids.has(x.to))
      };
    } else if (edgeEl) {
      act = { ...base, type: 'edge', id: edgeEl.dataset.id };
      select([edgeEl.dataset.id], base.multi);
    } else if (base.multi) {
      act = { ...base, type: 'marquee', keep: [...sel] };
    } else {
      act = { ...base, type: 'pan', vx: view.x, vy: view.y, tap: true };
    }
  });

  stage.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!act) return;
    if (act.type === 'pinch') {
      if (pointers.size < 2) return;
      const [p, q] = [...pointers.values()];
      const k = clamp(act.k * Math.hypot(p.x - q.x, p.y - q.y) / act.d, Math.min(MIN_ZOOM, act.k), MAX_ZOOM);
      Object.assign(view, { k, x: (p.x + q.x) / 2 - act.w.x * k, y: (p.y + q.y) / 2 - act.w.y * k });
      applyView();
      return;
    }
    const dx = e.clientX - act.x0, dy = e.clientY - act.y0;
    if (!act.moved && Math.hypot(dx, dy) < 4) return;
    const first = !act.moved;
    act.moved = true;

    if (act.type === 'pan') {
      stage.classList.add('panning');
      view.x = act.vx + dx;
      view.y = act.vy + dy;
      applyView();
    } else if (act.type === 'drag') {
      if (first) act.ids.forEach(id => nodeViews.get(id).el.classList.add('dragging'));
      const mx = G.snap(act.x + dx / view.k) - act.x, my = G.snap(act.y + dy / view.k) - act.y;
      act.items.forEach(i => { i.n.x = i.x + mx; i.n.y = i.y + my; placeNode(i.n); });
      act.edges.forEach(drawEdge);
    } else if (act.type === 'resize') {
      act.n.w = Math.max(120, G.snap(act.w + dx / view.k));
      act.n.h = Math.max(72, G.snap(act.h + dy / view.k));
      const s = nodeViews.get(act.n.id).el.style;
      s.width = act.n.w + 'px';
      s.height = act.n.h + 'px';
    } else if (act.type === 'marquee') {
      const x = Math.min(act.x0, e.clientX), y = Math.min(act.y0, e.clientY), w = Math.abs(dx), h = Math.abs(dy);
      marquee.hidden = false;
      Object.assign(marquee.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      const p = toWorld(x, y), area = { ...p, w: w / view.k, h: h / view.k };
      const inside = doc.nodes.filter(n => {
        const s = { x: n.x, y: n.y, ...G.size(n) };
        return isNote(n)
          ? s.x >= area.x && s.y >= area.y && s.x + s.w <= area.x + area.w && s.y + s.h <= area.y + area.h
          : G.overlaps(area, s);
      });
      select([...act.keep, ...inside.map(n => n.id)]);
    } else if (act.type === 'link') {
      if (first) {
        stage.classList.add('linking');
        doc.nodes.forEach(n => {
          const ok = n === act.node || G.canAdd(doc.edges, G.link(act.node, act.port, n));
          nodeViews.get(n.id).el.classList.toggle('no', !ok && !isNote(n));
        });
      }
      dragLink(e);
    }
  });

  function nodeAt(e) {
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const v = hit && hit.closest('.node');
    return v ? byId.get(v.dataset.id) : null;
  }

  function dragLink(e) {
    const p = toWorld(e.clientX, e.clientY), over = nodeAt(e);
    let found = over && !isNote(over) ? G.link(act.node, act.port, over, p) : null;
    if (!G.canAdd(doc.edges, found)) found = null;
    nodeViews.forEach((v, id) => v.el.classList.toggle('target', !!found && id === over.id));
    act.found = found;
    act.over = over && !isNote(over) && over !== act.node ? over : null;
    act.p = p;

    if (found) {
      const s = G.edgeShape(found, byId.get(found.from), byId.get(found.to));
      paintGhost(s.d, s.kind);
    } else {
      const mine = { x: act.node.x + act.port.x, y: act.node.y + act.port.y, top: act.node.y }, free = { ...p, top: p.y };
      const ends = act.port.dir === 'out' ? [mine, free] : [free, mine];
      paintGhost(G.route(ends[0], ends[1], act.port.kind !== 'main').d, act.port.kind);
    }
  }
  function paintGhost(d, kind) {
    ghost.setAttribute('d', d);
    ghost.setAttribute('class', kind === 'main' ? '' : 'slot');
    ghost.style.setProperty('--tint', kind === 'main' ? '' : `var(--${kind})`);
    ghost.removeAttribute('hidden');
  }

  function onRelease(e) {
    if (!pointers.delete(e.pointerId) || !act) return;
    if (e.type === 'pointercancel') return cancelAct();
    const a = act;
    if (a.type === 'pinch') { if (!pointers.size) endAct(); return; }
    endAct();

    if (a.moved) {
      if (a.type === 'drag' || a.type === 'resize') { sync(); commit(); }
      if (a.type === 'link') {
        if (a.found) addEdge(a.found);
        else if (!a.over) {
          ghost.removeAttribute('hidden');
          openAdd({ x: e.clientX, y: e.clientY, source: { node: a.node.id, port: a.port.id }, at: a.p });
        }
      }
      return;
    }

    if (a.type === 'link') {
      select([a.node.id]);
      openAddFromPort(a.node, a.port);
      return;
    }
    const id = a.type === 'drag' ? a.n.id : a.type === 'edge' ? a.id : a.type === 'pan' && a.tap ? 'canvas' : '';
    const twice = id && lastTap.id === id && performance.now() - lastTap.time < 380;
    lastTap = twice ? { id: '', time: 0 } : { id, time: performance.now() };
    if (a.type === 'drag') {
      if (a.multi && a.was) { sel.delete(a.n.id); markSelection(); }
      else if (!a.multi) select([a.n.id]);
      if (twice) startEdit(a.n.id);
    } else if (a.type === 'edge' && twice) {
      const f = inspector.querySelector('input');
      if (f) f.focus();
    } else if (id === 'canvas') {
      select([]);
      if (twice) openAdd({ x: e.clientX, y: e.clientY, at: toWorld(e.clientX, e.clientY) });
    }
  }
  stage.addEventListener('pointerup', onRelease);
  stage.addEventListener('pointercancel', onRelease);

  // Keyboard activation of a port arrives as a click with no pointer detail.
  stage.addEventListener('click', e => {
    const p = e.detail === 0 && e.target.closest('.port');
    if (!p) return;
    const n = byId.get(p.closest('.node').dataset.id);
    openAddFromPort(n, G.port(n, p.dataset.port));
  });
  stage.addEventListener('focusin', e => {
    const v = e.target.closest('.node');
    if (!v || pointers.size || editing || sel.has(v.dataset.id)) return;
    select([v.dataset.id]);
    reveal(byId.get(v.dataset.id));
  });
  stage.addEventListener('pointerover', e => {
    const g = e.target.closest('.edge');
    if (g && !act) showTool(g.dataset.id);
    else if (e.target.closest('#edge-tool')) clearTimeout(toolTimer);
  });
  stage.addEventListener('pointerout', e => { if (e.target.closest('.edge, #edge-tool')) hideToolSoon(); });
  stage.addEventListener('wheel', e => {
    e.preventDefault();
    if (act) return;
    if (viewAnim) settleMotion();
    const unit = e.deltaMode === 1 ? 32 : 1, dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.shiftKey || Math.abs(dx) > Math.abs(dy)) {
      view.x -= dx || dy;
      applyView();
      return;
    }
    // Trackpad pinches arrive as Ctrl + many tiny steps, so they need a stronger response than a wheel notch.
    const rate = e.ctrlKey && Math.abs(dy) < 50 ? 0.01 : 0.0015;
    zoomAt(e.clientX, e.clientY, Math.exp(-clamp(dy, -100, 100) * rate), false);
  }, { passive: false });

  // ---------------------------------------------------------------- popups

  let popupClose = null, popupAnchor = null;

  function openPopup(content, cls, place, anchor) {
    closePopup();
    popup.className = 'bar ' + cls;
    popup.replaceChildren(...content);
    popup.hidden = false;
    popupAnchor = anchor || null;
    const r = popup.getBoundingClientRect();
    const p = place(r);
    popup.style.left = clamp(p.x, 8, Math.max(8, innerWidth - r.width - 8)) + 'px';
    popup.style.top = clamp(p.y, 8, Math.max(8, innerHeight - r.height - 8)) + 'px';
  }
  function closePopup() {
    if (popup.hidden) return;
    popup.hidden = true;
    popup.replaceChildren();
    popupAnchor = null;
    if (popupClose) popupClose();
    popupClose = null;
  }
  window.addEventListener('pointerdown', e => {
    if (popup.hidden || popup.contains(e.target)) return;
    if (popupAnchor && popupAnchor.contains(e.target)) return;
    closePopup();
  }, true);

  function toggleMenu(button, build) {
    if (popupAnchor === button) return closePopup();
    const r = button.getBoundingClientRect(), below = r.top < innerHeight / 2;
    openPopup(build(), 'menu', p => ({ x: below ? r.right - p.width : r.left, y: below ? r.bottom + 10 : r.top - p.height - 10 }), button);
    const first = popup.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }
  popup.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      const back = popupAnchor || (sel.size === 1 && nodeViews.has([...sel][0]) ? nodeViews.get([...sel][0]).el : null);
      closePopup();
      if (back) back.focus({ preventScroll: true });
    }
    if (popup.classList.contains('menu') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const all = [...popup.querySelectorAll('button')], i = all.indexOf(document.activeElement);
      if (all.length) all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
    }
  });
  const menuItem = (label, ico, run) => el('button', { type: 'button', icon: ico, onclick: () => { closePopup(); run(); } }, el('span', {}, label));

  function openAddFromPort(n, p) {
    const x = (n.x + p.x) * view.k + view.x, y = (n.y + p.y) * view.k + view.y;
    const off = { right: [28, -20], left: [-280, -20], bottom: [-126, 28], top: [-126, 28] }[p.side];
    openAdd({ x: x + off[0], y: y + off[1], source: { node: n.id, port: p.id } });
  }

  /** Searchable block picker. `source` limits it to what fits that port; `edge` to what fits in between. */
  function openAdd({ x, y, source, edge, at }) {
    const s = source && byId.get(source.node), sp = s && G.port(s, source.port);
    const accepts = type => {
      const ps = G.ports(G.make(type));
      if (sp) return ps.some(p => G.fits(sp, p));
      if (edge) return ['in', 'out'].every(d => ps.some(p => p.kind === 'main' && p.dir === d));
      return true;
    };
    const offer = (set, other) => set.groups.flatMap(([group, list]) => list.filter(accepts).map(k => ({
      label: types[k].name, group: other ? `${set.name}: ${group}` : group, icon: types[k].icon, hue: types[k].hue, other,
      run: () => {
        if (source) addLinked(k, source, at);
        else if (edge) insertOnEdge(k, edge);
        else addLoose(k, at);
      }
    })));
    const current = FS.toolsets.find(t => t.id === toolset), options = offer(current, false);
    // Blocks from other toolsets turn up when searching, or when nothing in this one fits the port.
    const alone = !options.length;
    const others = FS.toolsets.filter(t => t !== current).flatMap(t =>
      offer({ ...t, groups: t.groups.map(([g, l]) => [g, l.filter(k => !current.types.includes(k))]) }, true));
    if (alone) options.push(...others);
    if (s) {
      for (const n of doc.nodes) {
        if (!G.ports(n).some(p => G.fits(sp, p))) continue;
        const l = G.link(s, sp, n);
        if (G.canAdd(doc.edges, l)) {
          options.push({ label: n.label, group: 'Already on the canvas', icon: types[n.type].icon, hue: types[n.type].hue, run: () => { addEdge(l); select([s.id]); } });
        }
      }
    }

    if (!alone) options.push(...others);

    let shownItems = [], active = 0;
    const list = el('div', { class: 'scroll', role: 'listbox', id: 'add-list', 'aria-label': 'Blocks' });
    const input = el('input', {
      type: 'text', placeholder: 'Find a block', 'aria-label': 'Find a block', autocomplete: 'off', spellcheck: 'false',
      role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'add-list',
      oninput: () => { active = 0; draw(); },
      onkeydown: e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (shownItems.length) mark((active + (e.key === 'ArrowDown' ? 1 : -1) + shownItems.length) % shownItems.length, true);
        } else if (e.key === 'Enter' && shownItems[active]) {
          e.preventDefault();
          choose(shownItems[active]);
        }
      }
    });
    const choose = o => {
      closePopup();
      o.run();
      const id = sel.size === 1 && [...sel][0];
      if (nodeViews.has(id)) nodeViews.get(id).el.focus({ preventScroll: true });
    };
    const mark = (i, scroll) => {
      active = i;
      list.querySelectorAll('button').forEach((b, j) => {
        b.classList.toggle('on', j === i);
        b.setAttribute('aria-selected', j === i);
        if (j === i) {
          input.setAttribute('aria-activedescendant', b.id);
          if (scroll) b.scrollIntoView({ block: 'nearest' });
        }
      });
    };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shownItems = options.filter(o => (!o.other || q || alone) && (o.label + ' ' + o.group).toLowerCase().includes(q));
      const kids = [];
      let group = '';
      shownItems.forEach((o, i) => {
        if (o.group !== group) kids.push(el('h2', {}, (group = o.group)));
        kids.push(el('button', {
          type: 'button', role: 'option', tabindex: -1, id: 'add-' + i, hue: o.hue, icon: o.icon,
          onclick: () => choose(o), onpointermove: () => { if (active !== i) mark(i); }
        }, el('span', {}, o.label)));
      });
      if (!kids.length) kids.push(el('p', { class: 'none' }, 'No blocks match that.'));
      list.replaceChildren(...kids);
      mark(0);
    };
    draw();
    openPopup([input, list], 'add', () => ({ x, y }));
    popupClose = hideGhost;
    input.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- inspector

  let inspected = '';
  function renderInspector(force) {
    const key = [...sel].sort().join();
    if (!force && key === inspected) return;
    inspected = key;
    inspector.hidden = !sel.size;
    if (!sel.size) return inspector.replaceChildren();

    const bin = el('button', { type: 'button', class: 'text-btn', icon: 'trash', onclick: () => removeSelected() }, 'Delete');
    const dup = el('button', { type: 'button', class: 'text-btn', icon: 'copy', onclick: duplicate }, 'Duplicate');
    if (sel.size > 1) {
      return inspector.replaceChildren(el('header', {}, `${sel.size} selected`), el('div', { class: 'actions' }, dup, bin));
    }
    const id = [...sel][0], n = byId.get(id);
    const place = n && isNote(n) && el('select', { onchange: e => { n.foot = e.target.value === 'foot'; sync(); commit(); } },
      el('option', { value: 'top' }, 'Top'), el('option', { value: 'foot' }, 'Bottom'));
    if (place) place.value = n.foot ? 'foot' : 'top';
    const bind = (target, prop) => e => { target[prop] = e.target.value; sync(); commitSoon(); };

    if (!n) {
      const e = doc.edges.find(x => x.id === id);
      return inspector.replaceChildren(
        el('header', {}, 'Connection'),
        el('p', { class: 'path' }, `${byId.get(e.from).label} → ${byId.get(e.to).label}`),
        el('label', {}, 'Label', el('input', { value: e.label, maxlength: 80, placeholder: 'What passes through here?', oninput: bind(e, 'label') })),
        el('div', { class: 'actions' }, bin)
      );
    }

    const t = types[n.type], parts = [el('header', { hue: n.color || t.hue, icon: t.icon }, t.name)];
    if (isNote(n)) {
      parts.push(
        el('label', {}, 'Text', el('textarea', { value: n.label, maxlength: 2000, oninput: bind(n, 'label') })),
        el('label', {}, 'Text position', place),
        el('div', { class: 'field' }, 'Color', el('div', { class: 'swatches' }, ...FS.noteColors.map((c, i) => el('button', {
          type: 'button', hue: c, 'aria-label': ['Amber', 'Blue', 'Green', 'Pink', 'Gray'][i], 'aria-pressed': String(n.color === c),
          onclick: () => { n.color = c; sync(); renderInspector(true); commit(); }
        }))))
      );
    } else {
      const isAgent = t.provides === 'agent';
      const set = FS.toolsets.find(s => s.id === toolset && s.types.includes(n.type)) || FS.toolsets.find(s => s.types.includes(n.type));
      const same = set.types.map(k => [k, types[k]]).filter(([, o]) => o.shape === t.shape && o.slots === t.slots && !!o.outputs === !!t.outputs &&
        !!o.terminal === !!t.terminal && (t.shape !== 'sub' || o.provides === t.provides));
      parts.push(el('label', {}, 'Name', el('input', { value: n.label, maxlength: 120, oninput: bind(n, 'label') })));
      parts.push(el('label', {}, isAgent ? 'Role' : 'Detail', el('input', {
        value: n.detail, maxlength: 200, placeholder: isAgent ? 'What is it responsible for?' : 'Optional', oninput: bind(n, 'detail')
      })));
      if (same.length > 1) {
        const pick = el('select', {
          onchange: e => {
            if (n.label === types[n.type].name) n.label = types[e.target.value].name;
            n.type = e.target.value;
            sync();
            renderInspector(true);
            commit();
          }
        }, ...same.map(([k, o]) => el('option', { value: k }, o.name)));
        pick.value = n.type;
        parts.push(el('label', {}, 'Block type', pick));
      }
      if (n.outputs) {
        parts.push(el('div', { class: 'field' }, 'Outputs',
          ...n.outputs.map((o, i) => el('div', { class: 'row' },
            el('input', { value: o.label, maxlength: 60, 'aria-label': `Output ${i + 1}`, oninput: bind(o, 'label') }),
            el('button', {
              type: 'button', icon: 'close', 'aria-label': `Remove output ${o.label}`, disabled: n.outputs.length < 2,
              onclick: () => { n.outputs = n.outputs.filter(x => x !== o); sync(); renderInspector(true); commit(); }
            }))),
          n.outputs.length < 8 ? el('div', { class: 'actions', style: 'margin:0' }, el('button', {
            type: 'button', class: 'text-btn', icon: 'plus',
            onclick: () => {
              const next = Math.max(...n.outputs.map(o => +o.id.slice(1))) + 1;
              n.outputs.push({ id: 'o' + next, label: 'Option ' + (n.outputs.length + 1) });
              sync(); renderInspector(true); commit();
              [...inspector.querySelectorAll('.row input')].pop().select();
            }
          }, 'Add output')) : null));
      }
      parts.push(el('label', {}, isAgent ? 'Instructions' : 'Notes', el('textarea', {
        value: n.notes || '', maxlength: 5000, placeholder: isAgent ? 'Prompt ideas, rules, handoff notes' : 'Anything worth remembering',
        oninput: bind(n, 'notes')
      })));
    }
    parts.push(el('div', { class: 'actions' }, dup, bin));
    inspector.replaceChildren(...parts);
  }

  // ---------------------------------------------------------------- palette

  function quickAdd(type) {
    const only = sel.size === 1 && byId.get([...sel][0]);
    if (only && !isNote(only)) {
      const ps = G.ports(only), outs = ps.filter(p => p.kind === 'main' && p.dir === 'out');
      const free = outs.find(p => !doc.edges.some(e => e.from === only.id && e.fromPort === p.id));
      // A card added while another is selected hangs below it.
      const slot = ps.find(q => q.side === 'bottom' && q.kind === types[type].provides);
      const p = slot || free || outs[0] || ps[0];
      if (G.link(only, p, G.make(type))) return addLinked(type, { node: only.id, port: p.id });
    }
    const a = openArea();
    addLoose(type, toWorld(a.x + a.w / 2, a.y + a.h / 2));
  }

  let toolset = FS.toolsets[0].id;
  try { toolset = (FS.toolsets.find(t => t.id === localStorage.getItem(TOOLSET_KEY)) || FS.toolsets[0]).id; } catch { /* storage is blocked */ }

  /** Changes what the panel offers. Blocks already on the canvas are not affected. */
  function useToolset(id) {
    toolset = id;
    store(TOOLSET_KEY, id);
    $('#toolset').replaceChildren(...FS.toolsets.map(t => el('button', {
      type: 'button', 'aria-pressed': String(t.id === id), 'data-toolset': t.id,
      onclick: () => { useToolset(t.id); $(`#toolset [data-toolset="${t.id}"]`).focus(); }
    }, t.name)));
    buildPalette();
  }
  function matchToolset() {
    const id = FS.toolsetOf(doc.nodes);
    if (id && id !== toolset) useToolset(id);
  }

  function buildPalette() {
    const blocks = $('#blocks');
    blocks.replaceChildren();
    blocks.scrollTop = 0;
    for (const [group, list] of FS.toolsets.find(t => t.id === toolset).groups) {
      blocks.append(el('h2', {}, group));
      list.forEach(type => blocks.append(paletteButton(type)));
    }
  }

  function paletteButton(type) {
    const t = types[type];
    const b = el('button', { type: 'button', hue: t.hue, icon: t.icon, title: t.name, 'aria-label': t.name }, el('span', {}, t.name));
    let drag = null;
    const drop = () => {
      if (drag && drag.chip) drag.chip.remove();
      nodeViews.forEach(v => v.el.classList.remove('target'));
      stage.classList.remove('linking');
      drag = null;
    };
    b.addEventListener('pointerdown', e => {
      if (e.button) return;
      settleMotion();
      b.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, chip: null, target: null };
    });
    b.addEventListener('pointermove', e => {
      if (!drag) return;
      if (!drag.chip) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        drag.chip = el('div', { class: 'drag-chip', hue: t.hue, icon: t.icon });
        document.body.append(drag.chip);
        stage.classList.add('linking');
      }
      drag.chip.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      // Dropping something onto a card that has a slot for it plugs it straight in.
      const over = nodeAt(e), slot = over && G.ports(over).find(p => p.side === 'bottom' && p.kind === t.provides);
      drag.target = slot ? { node: over.id, port: slot.id } : null;
      nodeViews.forEach((v, id) => v.el.classList.toggle('target', !!slot && id === over.id));
    });
    b.addEventListener('pointerup', e => {
      if (!drag) return;
      const { chip, target } = drag;
      drop();
      if (!chip) return quickAdd(type);
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      if (target) addLinked(type, target);
      else if (hit && stage.contains(hit)) addLoose(type, toWorld(e.clientX, e.clientY));
    });
    b.addEventListener('pointercancel', drop);
    b.addEventListener('click', e => { if (e.detail === 0) quickAdd(type); });
    return b;
  }

  // ---------------------------------------------------------------- flow preview

  let run = null;
  const PACE = 1.5; // Higher is slower. Stretches every step of the preview.
  const TURN = 1000; // One trip of the glow around a block, which is also how long a block holds on to its work.
  document.documentElement.style.setProperty('--turn', TURN * PACE + 'ms');
  const wait = (ms, r) => new Promise((ok, stop) => setTimeout(() => (r.alive ? ok() : stop(r)), ms * PACE));

  function setRunButton() {
    $('#run').classList.toggle('on', !!run);
    $('#run').setAttribute('aria-label', run ? 'Stop' : 'Preview flow');
  }
  function clearRun() {
    fx.replaceChildren();
    nodeViews.forEach(v => v.el.classList.remove('running', 'done'));
    edgeViews.forEach(v => v.g.classList.remove('live'));
  }
  function stopRun() {
    if (!run) return;
    run.alive = false;
    run = null;
    clearRun();
    setRunButton();
  }

  /** Sends a glowing packet along a connection. */
  async function send(e, r, back) {
    const v = edgeViews.get(e.id);
    if (!v) return;
    const from = byId.get(back ? e.to : e.from), hue = types[from.type].hue;
    v.g.classList.add('live');
    v.g.style.setProperty('--glow', `var(--${hue})`);
    const len = v.line.getTotalLength(), ms = clamp(len * 1.9, 380, 1100);
    if (calm.matches) await wait(ms, r);
    else {
      const g = document.createElementNS(SVG, 'g');
      g.setAttribute('class', 'packet');
      g.style.setProperty('--glow', `var(--${hue})`);
      const dots = [[13, 0.18, 0], [6, 1, 0], [4.5, 0.55, 14], [3, 0.3, 26]].map(([radius, o, lag]) => {
        const c = document.createElementNS(SVG, 'circle');
        c.setAttribute('r', radius);
        c.setAttribute('opacity', o);
        g.append(c);
        return { c, lag };
      });
      fx.append(g);
      await new Promise((ok, stop) => {
        const t0 = performance.now();
        const tick = now => {
          if (!r.alive) { g.remove(); return stop(r); }
          const t = clamp((now - t0) / (ms * PACE), 0, 1), ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const total = v.line.getTotalLength();
          for (const { c, lag } of dots) {
            const d = Math.max(0, ease * total - lag), p = v.line.getPointAtLength(back ? total - d : d);
            c.setAttribute('cx', p.x);
            c.setAttribute('cy', p.y);
          }
          if (t < 1) requestAnimationFrame(tick); else { g.remove(); ok(); }
        };
        tick(t0);
      });
    }
    v.g.classList.remove('live');
  }

  async function work(id, r) {
    const cls = () => nodeViews.get(id) && nodeViews.get(id).el.classList;
    if (!cls()) return;
    cls().remove('done');
    cls().add('running');
    await wait(TURN, r);
    const parts = doc.edges.filter(e => e.from === id && e.toPort === 'up');
    await Promise.all(parts.map(async (e, i) => {
      await wait(i * 110, r);
      await send(e, r);
      await work(e.to, r);
      await send(e, r, true);
    }));
    if (cls()) { cls().remove('running'); cls().add('done'); }
  }

  async function visit(id, r) {
    if (r.seen.has(id) || !byId.has(id)) return;
    r.seen.add(id);
    await work(id, r);
    const outs = doc.edges.filter(e => e.from === id && e.toPort !== 'up');
    await Promise.all(outs.map(async e => { await send(e, r); await visit(e.to, r); }));
  }

  async function play() {
    if (run) return stopRun();
    const flow = doc.nodes.filter(n => !isNote(n));
    const free = flow.filter(n => !doc.edges.some(e => e.to === n.id));
    const linked = free.filter(n => doc.edges.some(e => e.from === n.id));
    const starts = linked.length ? linked : free.length ? free : flow.slice(0, 1);
    if (!starts.length) return;
    const r = (run = { alive: true, seen: new Set() });
    clearRun();
    setRunButton();
    try {
      await Promise.all(starts.map(n => visit(n.id, r)));
      await wait(900, r);
      stopRun();
    } catch (err) {
      if (err !== r) { stopRun(); throw err; }
    }
  }

  // ---------------------------------------------------------------- files

  function download(blob, ext) {
    const name = (doc.title || 'sketch').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'sketch';
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: `${name}.${ext}` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  function saveFile() {
    commit();
    download(new Blob([JSON.stringify({ app: 'flow-sketch', version: 1, ...doc }, null, 2)], { type: 'application/json' }), 'json');
    safe = JSON.stringify(doc);
    save();
  }
  async function openFile(file) {
    if (!file || ask.open) return;
    let raw, next;
    try {
      raw = JSON.parse(await file.text());
      if (!Array.isArray(raw.sketches)) next = G.normalize(raw);
    } catch {
      return toast(`Could not open ${file.name}. It is not a Flow Sketch file.`);
    }
    if (next) {
      if (next.id !== doc.id && (await openElsewhere() || []).includes(sketchLock(next.id))) {
        const choice = await choose(`${nameOf(next)} is already open in another tab`,
          'Switch to that tab to keep working on it, or open a separate copy here.',
          [['copy', 'Make a copy'], ['', 'Cancel']]);
        if (!choice) return;
        next = G.copyOf(next);
      }
      if (!await mayReplace()) return;
      replace(next);
      return warnSkipped(raw.nodes.length - next.nodes.length);
    }
    const r = lib.restore(raw.sketches);
    mentionLeftovers(r.added ? 'Backup restored. ' : 'Everything in that backup is already here. ');
  }
  async function copyMermaid() {
    if (!doc.nodes.length) return toast('Add a block before copying.');
    const text = '```mermaid\n' + FS.toMermaid(doc) + '\n```\n';
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      const box = el('textarea', { value: text, style: 'position:fixed;opacity:0' });
      document.body.append(box);
      box.select();
      ok = document.execCommand('copy');
      box.remove();
    }
    if (ok) return toast('Copied. Paste it into Markdown or an AI chat.');
    download(new Blob([text], { type: 'text/markdown' }), 'md');
    toast('Copying was blocked, so it was downloaded instead.');
  }
  async function exportImage(kind) {
    if (!doc.nodes.length) return toast('Add a block before exporting an image.');
    try {
      const blob = kind === 'svg' ? new Blob([FS.toSVG(doc).svg], { type: 'image/svg+xml' }) : await FS.toPNG(doc);
      download(blob, kind);
    } catch {
      toast('The image could not be created. Try exporting as SVG instead.');
    }
  }

  let toastTimer = 0;
  function toast(text, action) {
    const t = $('#toast');
    t.replaceChildren(text);
    if (action) t.append(el('button', { type: 'button', onclick: () => { t.classList.remove('show'); action.run(); } }, action.label));
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), action ? 9000 : 4500);
  }

  // ---------------------------------------------------------------- canvas texture

  /**
   * Draws a tile of fine sand: faint specks darker and lighter than the canvas, so its color stays the same overall.
   * Drawn once as an image, because a live SVG noise filter would be recomputed while panning.
   */
  function makeGrain(name, dark, light) {
    const size = devicePixelRatio > 1 ? 512 : 256;
    const tile = el('canvas', { width: size, height: size }), ctx = tile.getContext('2d'), image = ctx.createImageData(size, size);
    for (let i = 0; i < image.data.length; i += 4) {
      const v = Math.random() - Math.random(), [r, g, b, strength] = v < 0 ? dark : light;
      image.data.set([r, g, b, 255 * strength * v * v], i);
    }
    ctx.putImageData(image, 0, 0);
    tile.toBlob(blob => { if (blob) document.documentElement.style.setProperty(name, `url("${URL.createObjectURL(blob)}")`); });
  }

  // ---------------------------------------------------------------- toolbar and keyboard

  const centre = () => { const a = openArea(); return [a.x + a.w / 2, a.y + a.h / 2]; };
  const actions = {
    new: () => startOver(blank),
    undo: () => travel(-1),
    redo: () => travel(1),
    theme: () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      store(THEME_KEY, next);
      setThemeIcon();
    },
    run: play,
    'zoom-in': () => zoomAt(...centre(), 1.25, true),
    'zoom-out': () => zoomAt(...centre(), 0.8, true),
    'zoom-reset': () => zoomAt(...centre(), 1 / view.k, true),
    fit: () => fit(),
    tidy,
    'edge-delete': () => removeSelected([toolEdge]),
    'edge-insert': () => {
      const edge = doc.edges.find(e => e.id === toolEdge), r = $('#edge-insert').getBoundingClientRect();
      if (edge) openAdd({ x: r.left, y: r.bottom + 8, edge });
    },
    templates: () => toggleMenu($('#templates'), () => [
      el('div', { class: 'scroll' }, ...FS.toolsets.map(set => el('section', { class: 'template-set', 'aria-label': `${set.name} templates` },
        el('h2', { icon: set.icon }, set.name),
        ...FS.templates.filter(t => t.toolset === set.id).map(t => el('button', { type: 'button', class: 'two', onclick: () => { closePopup(); startOver(() => G.fromTemplate(t)); } }, t.name, el('small', {}, t.blurb)))
      )))
    ]),
    export: () => toggleMenu($('#export'), () => [
      menuItem('Save as file', 'download', saveFile),
      menuItem('Open file', 'folder', () => $('#file').click()),
      menuItem('Make a copy', 'copy', makeCopy),
      el('hr'),
      menuItem('Copy as Mermaid', 'code', copyMermaid),
      menuItem('Export PNG image', 'download', () => exportImage('png')),
      menuItem('Export SVG image', 'download', () => exportImage('svg'))
    ]),
    help: () => toggleMenu($('#help'), () => [el('dl', {}, ...[
      ['Double-click', 'Add a block, or rename one'],
      ['Drag from a port', 'Connect, or drop on empty space to add'],
      ['Scroll', 'Zoom in and out'],
      ['Drag the canvas', 'Move around'],
      ['Shift + scroll', 'Move sideways'],
      ['Shift + drag', 'Select several blocks'],
      ['N', 'Start a new sketch'],
      ['/', 'Find and add a block'],
      ['Enter', 'Rename the selected block'],
      ['Arrow keys', 'Nudge the selection'],
      ['Ctrl + C, V', 'Copy and paste, also between tabs'],
      ['Ctrl + D', 'Duplicate the selection'],
      ['Ctrl + Z', 'Undo (add Shift to redo)'],
      ['F, T, P', 'Fit, tidy up, preview flow']
    ].flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]))])
  };
  function setThemeIcon() {
    $('#theme').innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon');
  }

  document.querySelectorAll('[data-icon]').forEach(b => b.insertAdjacentHTML('afterbegin', icon(b.dataset.icon)));
  for (const [id, fn] of Object.entries(actions)) $('#' + id).addEventListener('click', fn);

  $('#title').addEventListener('input', e => { doc.title = e.target.value; commitSoon(); });
  $('#title').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.blur(); });
  $('#file').addEventListener('change', e => { openFile(e.target.files[0]); e.target.value = ''; });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', e => { e.preventDefault(); openFile(e.dataTransfer.files[0]); });
  window.addEventListener('pagehide', commit);
  document.addEventListener('visibilitychange', () => { if (document.hidden) commit(); });

  const typing = t => ask.open || t instanceof Element && (t.matches('input, textarea, select') || t.isContentEditable);
  document.addEventListener('copy', e => {
    const json = !typing(e.target) && copySelection();
    if (json) { e.clipboardData.setData('text/plain', json); e.preventDefault(); }
  });
  document.addEventListener('cut', e => {
    const json = !typing(e.target) && copySelection();
    if (json) { e.clipboardData.setData('text/plain', json); e.preventDefault(); removeSelected(); }
  });
  document.addEventListener('paste', e => {
    if (typing(e.target)) return;
    try { insertCopy(e.clipboardData.getData('text/plain')); } catch { /* clipboard holds something else */ }
  });

  window.addEventListener('keydown', e => {
    if (typing(e.target) || popup.contains(e.target)) return;
    const mod = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
    const stop = fn => { e.preventDefault(); fn(); };
    if (mod) {
      if (key === 'z') stop(() => travel(e.shiftKey ? 1 : -1));
      else if (key === 'y') stop(() => travel(1));
      else if (key === 'd') stop(duplicate);
      else if (key === 'a') stop(() => select(doc.nodes.map(n => n.id)));
      else if (key === 's') stop(saveFile);
      return;
    }
    if (e.altKey) return;
    if (key === ' ' && !e.target.closest('button')) {
      return stop(() => { spaceDown = true; stage.classList.add('pan-ready'); });
    }
    const step = { arrowleft: [-8, 0], arrowright: [8, 0], arrowup: [0, -8], arrowdown: [0, 8] }[key];
    if (step && [...sel].some(id => byId.has(id))) {
      return stop(() => {
        settleMotion();
        const m = e.shiftKey ? 5 : 1;
        doc.nodes.filter(n => sel.has(n.id)).forEach(n => { n.x += step[0] * m; n.y += step[1] * m; });
        sync();
        commitSoon();
      });
    }
    if (key === 'escape') { if (act) cancelAct(); else if (!popup.hidden) closePopup(); else select([]); }
    else if (key === 'delete' || key === 'backspace') stop(() => removeSelected());
    else if ((key === 'enter' || key === 'f2') && !e.target.closest('button') && sel.size === 1 && byId.has([...sel][0])) stop(() => startEdit([...sel][0]));
    else if (key === '/') stop(() => { const [x, y] = centre(); openAdd({ x: x - 126, y: y - 160, at: toWorld(x, y) }); });
    else if (key === 'n') actions.new();
    else if (key === 'f') fit();
    else if (key === 't') tidy();
    else if (key === 'p') play();
    else if (key === '+' || key === '=') actions['zoom-in']();
    else if (key === '-') actions['zoom-out']();
  });
  window.addEventListener('keyup', e => {
    if (e.key === ' ') { spaceDown = false; stage.classList.remove('pan-ready'); }
  });
  window.addEventListener('blur', () => { spaceDown = false; stage.classList.remove('pan-ready'); });

  // ---------------------------------------------------------------- start

  useToolset(toolset);
  makeGrain('--grain-light', [84, 76, 48, 0.16], [255, 255, 255, 0.5]);
  makeGrain('--grain-dark', [0, 0, 0, 0.4], [214, 224, 236, 0.13]);
  setThemeIcon();
  setRunButton();
  start();
})();
