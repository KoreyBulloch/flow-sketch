// Pure graph logic: ports, connections, curve routing, layout, file format. No DOM.
(function (root) {
  const FS = (root.FlowSketch = root.FlowSketch || {});
  const { types, slots } = FS;
  const GRID = 8;

  const snap = v => Math.round(v / GRID) * GRID;
  const uid = p => p + Math.random().toString(36).slice(2, 9);
  /** Identifies a sketch wherever it is opened. Files from before ids existed get one derived from their blocks. */
  function sketchId(nodes = []) {
    if (!nodes.length) return uid('f') + uid('');
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (const c of nodes.map(n => n.id).sort().join()) {
      a = Math.imul(a ^ c.charCodeAt(0), 2654435761);
      b = Math.imul(b ^ c.charCodeAt(0), 1597334677);
    }
    return 'f' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  /** The same sketch as a new one, so that the two can go separate ways. */
  function copyOf(doc) {
    const m = /^(.*) \(copy(?: (\d+))?\)$/.exec(doc.title);
    const title = m ? `${m[1]} (copy ${(+m[2] || 1) + 1})` : `${doc.title || 'Untitled sketch'} (copy)`;
    return { ...doc, id: sketchId(), title };
  }
  const shapeOf = n => types[n.type].shape;

  function size(n) {
    const shape = shapeOf(n);
    if (shape === 'note') return { w: n.w, h: n.h };
    if (shape === 'agent') return { w: 256, h: 112 };
    if (shape === 'sub') return { w: 80, h: 80 };
    // Multiples of 16 keep the centre on the grid, so straight connections stay straight.
    return { w: 96, h: Math.max(96, Math.ceil(((n.outputs ? n.outputs.length : 1) * 40 + 16) / 16) * 16) };
  }

  /** The area a node really occupies, including the caption underneath it. */
  function footprint(n) {
    const { w, h } = size(n);
    if (shapeOf(n) === 'note' || shapeOf(n) === 'agent') return { x: n.x, y: n.y, w, h };
    const fw = 136;
    return { x: n.x + w / 2 - fw / 2, y: n.y, w: fw, h: h + (n.detail ? 60 : 44) };
  }

  function bounds(nodes) {
    if (!nodes.length) return { x: 0, y: 0, w: 0, h: 0 };
    const f = nodes.map(footprint);
    const x = Math.min(...f.map(b => b.x)), y = Math.min(...f.map(b => b.y));
    return {
      x, y,
      w: Math.max(...f.map(b => b.x + b.w)) - x,
      h: Math.max(...f.map(b => b.y + b.h)) - y
    };
  }

  const overlaps = (a, b, pad = 0) =>
    a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

  /** True when a block sits completely inside a note. */
  function holds(note, n) {
    const s = size(n);
    return n.x >= note.x && n.y >= note.y && n.x + s.w <= note.x + note.w && n.y + s.h <= note.y + note.h;
  }

  /** dir "out" always connects to dir "in" of the same kind. x and y are relative to the node. */
  function ports(n) {
    const t = types[n.type], { w, h } = size(n);
    if (t.shape === 'note') return [];
    if (t.shape === 'sub') return [{ id: 'up', dir: 'in', kind: t.provides, side: 'top', x: w / 2, y: 0 }];
    const list = [];
    if (t.shape !== 'trigger') list.push({ id: 'in', dir: 'in', kind: 'main', side: 'left', x: 0, y: h / 2 });
    if (t.shape === 'agent') {
      list.push({ id: 'up', dir: 'in', kind: 'agent', side: 'top', x: w / 2, y: 0 });
      slots.forEach((s, i) => list.push({ id: s.id, dir: 'out', kind: s.id, side: 'bottom', label: s.label, x: 32 + i * 64, y: h }));
    }
    if (n.outputs) {
      const top = h / 2 - (n.outputs.length - 1) * 20;
      n.outputs.forEach((o, i) => list.push({ id: o.id, dir: 'out', kind: 'main', side: 'right', label: o.label, x: w, y: top + i * 40 }));
    } else if (!t.terminal) {
      list.push({ id: 'out', dir: 'out', kind: 'main', side: 'right', x: w, y: h / 2 });
    }
    return list;
  }

  const port = (n, id) => ports(n).find(p => p.id === id);

  function make(type, props = {}) {
    const t = types[type];
    const n = { id: uid('n'), type, label: t.name, detail: t.detail || '', x: 0, y: 0, ...props };
    if (t.outputs && !n.outputs) n.outputs = t.outputs.map((label, i) => ({ id: 'o' + (i + 1), label }));
    if (t.shape === 'note') {
      n.w = n.w || 240; n.h = n.h || 144; n.color = n.color || 'memory';
      if (!props.label) n.label = 'Note\nDouble-click to write';
    }
    return n;
  }

  const fits = (a, b) => a.kind === b.kind && a.dir !== b.dir;

  /**
   * Works out how to join node `a` (starting at port `pa`) to node `b`.
   * If that exact port has no match it falls back to any pair that does, preferring
   * agent slots, so dropping a model anywhere on an agent still does the sensible thing.
   */
  function link(a, pa, b, near) {
    if (a.id === b.id || !pa) return null;
    const theirs = ports(b);
    const dist = p => near ? Math.hypot(b.x + p.x - near.x, b.y + p.y - near.y) : 0;
    let match = theirs.filter(p => fits(pa, p)).sort((p, q) => dist(p) - dist(q))[0], mine = pa;
    if (!match) {
      const pairs = ports(a).flatMap(p => theirs.filter(q => fits(p, q)).map(q => [p, q]));
      const best = pairs.find(([p]) => p.kind !== 'main') || pairs.find(([p]) => p.dir === pa.dir);
      if (!best) return null;
      [mine, match] = best;
    }
    const ends = [{ n: a, p: mine }, { n: b, p: match }];
    if (mine.dir === 'in') ends.reverse();
    return { from: ends[0].n.id, fromPort: ends[0].p.id, to: ends[1].n.id, toPort: ends[1].p.id };
  }

  /** Rejects duplicates and an agent ending up as its own ancestor. */
  function canAdd(edges, e) {
    if (!e || e.from === e.to) return false;
    if (edges.some(x => x.from === e.from && x.fromPort === e.fromPort && x.to === e.to && x.toPort === e.toPort)) return false;
    if (e.toPort !== 'up') return true;
    const stack = [e.to], seen = new Set();
    while (stack.length) {
      const id = stack.pop();
      if (id === e.from) return false;
      if (seen.has(id)) continue;
      seen.add(id);
      edges.forEach(x => { if (x.toPort === 'up' && x.from === id) stack.push(x.to); });
    }
    return true;
  }

  /** a and b are absolute points; `top` is the upper edge of the node each belongs to. */
  function route(a, b, vertical) {
    const curve = (c1x, c1y, c2x, c2y) => ({
      d: `M${a.x} ${a.y}C${c1x} ${c1y} ${c2x} ${c2y} ${b.x} ${b.y}`,
      mid: { x: (a.x + 3 * c1x + 3 * c2x + b.x) / 8, y: (a.y + 3 * c1y + 3 * c2y + b.y) / 8 }
    });
    if (vertical) {
      const c = Math.max(36, Math.abs(b.y - a.y) * 0.5);
      return curve(a.x, a.y + c, b.x, b.y - c);
    }
    if (b.x >= a.x + 24) {
      const c = Math.max(36, (b.x - a.x) * 0.5);
      return curve(a.x + c, a.y, b.x - c, b.y);
    }
    // Going backwards: loop over the top, where no captions or attachments hang.
    const r = 18, x1 = a.x + (a.lead || 28), x2 = b.x - 32;
    const y = Math.min(a.top, b.top) - 44;
    return {
      d: `M${a.x} ${a.y}H${x1 - r}Q${x1} ${a.y} ${x1} ${a.y - r}V${y + r}Q${x1} ${y} ${x1 - r} ${y}` +
        `H${x2 + r}Q${x2} ${y} ${x2} ${y + r}V${b.y - r}Q${x2} ${b.y} ${x2 + r} ${b.y}H${b.x}`,
      mid: { x: (x1 + x2) / 2, y }
    };
  }

  function edgeShape(e, a, b) {
    const pa = port(a, e.fromPort), pb = port(b, e.toPort);
    const vertical = pa.side === 'bottom';
    return {
      kind: pa.kind,
      ...route(
        { x: a.x + pa.x, y: a.y + pa.y, top: a.y, lead: pa.label ? 76 : 28 },
        { x: b.x + pb.x - (vertical ? 0 : 7), y: b.y + pb.y, top: b.y },
        vertical
      )
    };
  }

  /** Note rectangle that encloses the given nodes, with room for its text above or below them. */
  function wrap(nodes, foot) {
    const b = bounds(nodes);
    return { x: snap(b.x - 24), y: snap(b.y - (foot ? 32 : 72)), w: snap(b.w + 48), h: snap(b.h + (foot ? 96 : 88)) };
  }

  /**
   * Main flow runs left to right in columns; everything plugged into an agent hangs
   * below it as a tree. Returns a Map of id -> {x, y} (plus w, h for resized notes).
   */
  function layout(doc) {
    const nodes = doc.nodes.filter(n => shapeOf(n) !== 'note');
    const notes = doc.nodes.filter(n => shapeOf(n) === 'note');
    const byId = new Map(nodes.map(n => [n.id, n]));
    const out = new Map();
    if (!nodes.length) return out;

    const kids = new Map(nodes.map(n => [n.id, []])), parent = new Map();
    const isAbove = (id, of) => { for (let p = of; p; p = parent.get(p)) if (p === id) return true; return false; };
    for (const n of nodes) {
      for (const p of ports(n).filter(q => q.side === 'bottom')) {
        for (const e of doc.edges) {
          if (e.from !== n.id || e.fromPort !== p.id || parent.has(e.to) || isAbove(e.to, n.id)) continue;
          parent.set(e.to, n.id);
          kids.get(n.id).push(e.to);
        }
      }
    }
    const roots = nodes.filter(n => !parent.has(n.id));

    const GAP = 24, DROP = 96, box = new Map();
    const measure = id => {
      const n = byId.get(id), f = footprint(n), ks = kids.get(id);
      ks.forEach(measure);
      const row = ks.length ? ks.reduce((s, k) => s + box.get(k).w + GAP, -GAP) : 0;
      const below = ks.length ? size(n).h + DROP + Math.max(...ks.map(k => box.get(k).h)) : 0;
      box.set(id, { w: Math.max(f.w, row), h: Math.max(f.h, below), own: f.w, row });
    };
    roots.forEach(n => measure(n.id));

    const put = (id, cx, y) => {
      const s = size(byId.get(id));
      out.set(id, { x: snap(cx - s.w / 2), y: snap(y) });
      let x = cx - box.get(id).row / 2;
      for (const k of kids.get(id)) {
        put(k, x + box.get(k).w / 2, y + s.h + DROP);
        x += box.get(k).w + GAP;
      }
    };

    const rootOf = id => { while (parent.has(id)) id = parent.get(id); return id; };
    const next = new Map(roots.map(n => [n.id, []])), prev = new Map(roots.map(n => [n.id, []]));
    for (const e of doc.edges) {
      if (e.toPort === 'up') continue;
      const a = rootOf(e.from), b = rootOf(e.to);
      if (a === b) continue;
      const order = ports(byId.get(e.from)).findIndex(p => p.id === e.fromPort);
      next.get(a).push({ id: b, order });
      prev.get(b).push({ id: a, order });
    }

    // Depth-first topological order; an edge back to a node still on the stack is a loop.
    const state = new Map(), order = [], loops = new Set();
    const visit = id => {
      state.set(id, 1);
      for (const e of next.get(id)) {
        if (state.get(e.id) === 1) loops.add(id + '>' + e.id);
        else if (!state.has(e.id)) visit(e.id);
      }
      state.set(id, 2);
      order.unshift(id);
    };
    [...roots.filter(n => !prev.get(n.id).length), ...roots].forEach(n => { if (!state.has(n.id)) visit(n.id); });

    const layer = new Map(roots.map(n => [n.id, 0]));
    for (const id of order) {
      for (const e of next.get(id)) {
        if (!loops.has(id + '>' + e.id)) layer.set(e.id, Math.max(layer.get(e.id), layer.get(id) + 1));
      }
    }
    const columns = [];
    roots.forEach(n => (columns[layer.get(n.id)] = columns[layer.get(n.id)] || []).push(n.id));

    // Two frontiers let a lone step tuck in above the previous agent's wide tree.
    let topRight = 0, treeRight = -Infinity;
    const centre = new Map();
    const avg = list => list.reduce((s, v) => s + v, 0) / list.length;
    for (const col of columns) {
      const want = new Map(col.map(id => {
        const ps = prev.get(id).filter(p => centre.has(p.id) && !loops.has(p.id + '>' + id));
        return [id, {
          y: ps.length ? avg(ps.map(p => centre.get(p.id))) : 0,
          order: ps.length ? Math.min(...ps.map(p => p.order)) : 0
        }];
      }));
      col.sort((a, b) => want.get(a).y - want.get(b).y || want.get(a).order - want.get(b).order);

      let y = 0;
      const tops = col.map(id => { const t = y; y += box.get(id).h + 64; return t; });
      const mids = col.map((id, i) => tops[i] + size(byId.get(id)).h / 2);
      const shift = avg(col.map(id => want.get(id).y)) - avg(mids);

      const many = col.length > 1;
      if (many) topRight = treeRight = Math.max(topRight, treeRight);
      const cx = Math.max(...col.map(id => {
        const b = box.get(id);
        return Math.max(topRight + 88 + (many ? b.w : b.own) / 2, b.row ? treeRight + 48 + b.row / 2 : -Infinity);
      }));
      col.forEach((id, i) => {
        put(id, cx, tops[i] + shift);
        centre.set(id, mids[i] + shift);
      });
      for (const id of col) {
        const b = box.get(id);
        topRight = Math.max(topRight, cx + (many ? b.w : b.own) / 2);
        if (b.row) treeRight = Math.max(treeRight, cx + b.row / 2);
      }
    }

    // Notes stay wrapped around what they enclosed, or keep their offset to the nearest node.
    for (const note of notes) {
      const inside = nodes.filter(n => {
        const s = size(n), x = n.x + s.w / 2, y = n.y + s.h / 2;
        return x > note.x && x < note.x + note.w && y > note.y && y < note.y + note.h;
      });
      if (inside.length) {
        out.set(note.id, wrap(inside.map(n => ({ ...n, ...out.get(n.id) })), note.foot));
      } else {
        const dist = n => Math.hypot(n.x - note.x, n.y - note.y);
        const near = nodes.reduce((a, b) => (dist(b) < dist(a) ? b : a));
        const p = out.get(near.id);
        out.set(note.id, { x: snap(note.x + p.x - near.x), y: snap(note.y + p.y - near.y) });
      }
    }
    return out;
  }

  function fromTemplate(t) {
    const doc = { id: sketchId(), title: t.name, nodes: [], edges: [] }, map = {};
    for (const [key, type, label, detail, outs] of t.nodes) {
      const n = make(type, { label, detail: detail || '' });
      if (outs) n.outputs = outs.map((l, i) => ({ id: 'o' + (i + 1), label: l }));
      doc.nodes.push((map[key] = n));
    }
    for (const s of t.edges) {
      const [left, right] = s.split('>'), [from, p] = left.split('.');
      const a = map[from];
      doc.edges.push({ id: uid('e'), label: '', ...link(a, port(a, p || 'out'), map[right]) });
    }
    const pos = layout(doc);
    doc.nodes.forEach(n => Object.assign(n, pos.get(n.id)));
    if (t.note) {
      doc.nodes.unshift(make('note', { label: t.note.text, color: t.note.color, foot: true, ...wrap(t.note.around.map(k => map[k]), true) }));
    }
    return doc;
  }

  /** Turns untrusted JSON into a valid document, dropping whatever does not make sense. */
  function normalize(raw) {
    if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) throw new Error('Not a Flow Sketch file');
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
    const num = (v, d) => (Number.isFinite(v) ? Math.max(-1e6, Math.min(1e6, v)) : d);
    const nodes = [], ids = new Set();
    for (const r of raw.nodes) {
      if (!r || typeof r.id !== 'string' || ids.has(r.id) || !Object.hasOwn(types, r.type)) continue;
      const t = types[r.type];
      const n = { id: r.id, type: r.type, label: str(r.label, 2000), detail: str(r.detail, 500), x: num(r.x, 0), y: num(r.y, 0) };
      if (typeof r.notes === 'string' && r.notes) n.notes = str(r.notes, 5000);
      if (t.outputs) {
        const seen = new Set();
        n.outputs = (Array.isArray(r.outputs) ? r.outputs : [])
          .filter(o => o && /^o\d+$/.test(o.id) && !seen.has(o.id) && seen.add(o.id))
          .slice(0, 8).map(o => ({ id: o.id, label: str(o.label, 60) }));
        if (!n.outputs.length) n.outputs = make(r.type).outputs;
      }
      if (t.shape === 'note') {
        n.w = Math.max(120, num(r.w, 240));
        n.h = Math.max(72, num(r.h, 144));
        n.color = FS.noteColors.includes(r.color) ? r.color : 'memory';
        if (r.foot === true) n.foot = true;
      }
      ids.add(n.id);
      nodes.push(n);
    }
    const byId = new Map(nodes.map(n => [n.id, n])), edges = [];
    for (const r of raw.edges) {
      const a = r && byId.get(r.from), b = r && byId.get(r.to);
      if (!a || !b) continue;
      const pa = port(a, r.fromPort), pb = port(b, r.toPort);
      if (!pa || !pb || pa.dir !== 'out' || !fits(pa, pb)) continue;
      const e = { id: uid('e'), label: str(r.label, 80), from: a.id, fromPort: pa.id, to: b.id, toPort: pb.id };
      if (canAdd(edges, e)) edges.push(e);
    }
    const id = /^f[a-z0-9]{6,40}$/.test(raw.id) ? raw.id : sketchId(nodes);
    return { id, title: str(raw.title, 120) || 'Untitled sketch', nodes, edges };
  }

  FS.graph = { snap, uid, sketchId, copyOf, size, footprint, bounds, overlaps, holds, ports, port, make, fits, link, canAdd, route, edgeShape, layout, fromTemplate, normalize };
})(globalThis);
