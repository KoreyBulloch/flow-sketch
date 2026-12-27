// Writes a sketch as Mermaid text. Keeps the logic (blocks, links, branches, groups), not the positions.
(function (root) {
  const FS = root.FlowSketch, G = FS.graph;

  const SHAPES = {
    trigger: ['([', '])'], card: ['[', ']'], sub: ['(', ')'], step: ['[', ']'], note: ['[', ']'],
    memory: ['[(', ')]'], router: ['{', '}'], decision: ['{', '}'], document: ['[/', '/]'], approval: ['{', '}'], output: ['([', '])']
  };
  // Outlines only, so the diagram reads on both light and dark pages.
  const COLORS = {
    trigger: '#e0632f', agent: '#4d84ea', model: '#c25fa3', memory: '#b9831f',
    tool: '#2a9b74', logic: '#7b8894', output: '#2496ab',
    idea: '#b9831f', question: '#c25fa3', person: '#2a9b74', resource: '#2496ab', note: '#b9831f'
  };
  const RESERVED = new Set(['end', 'graph', 'flowchart', 'subgraph', 'direction', 'style', 'linkstyle', 'classdef', 'class', 'click', 'default', 'href', 'call', 'interpolate']);

  const escape = s => s.trim()
    .replace(/[#&<>"`*_~|\\]/g, c => `#${c.charCodeAt(0)};`)
    .replace(/^(\d+)([.)])/gm, (_, n, p) => `${n}#${p.charCodeAt(0)};`)
    .replace(/^[-+]/gm, c => `#${c.charCodeAt(0)};`)
    .replace(/\s*\n\s*/g, '<br>');
  const comment = s => `%% ${s.replace(/[{}\s]+/g, ' ').trim()}`;

  FS.toMermaid = function (doc) {
    const isNote = n => n.type === 'note';
    const byId = new Map(doc.nodes.map(n => [n.id, n]));
    const area = n => { const s = G.size(n); return s.w * s.h; };
    const nameOf = n => n.label.trim() || FS.types[n.type].name;

    // Each block belongs to the smallest note around it.
    const notes = doc.nodes.filter(isNote).sort((a, b) => area(a) - area(b));
    const inside = new Map(doc.nodes.map(n => [n.id, []])), loose = [];
    for (const n of doc.nodes) {
      const frame = notes.find(m => m !== n && G.holds(m, n) && (!isNote(n) || area(m) > area(n)));
      (frame ? inside.get(frame.id) : loose).push(n);
    }

    const ids = new Map(), used = new Set();
    for (const n of doc.nodes) {
      let slug = nameOf(n).split('\n')[0].toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
      if (slug.length < 2 || /^\d/.test(slug) || RESERVED.has(slug)) slug = slug ? `${n.type}_${slug}` : n.type;
      let id = slug;
      for (let i = 2; used.has(id); i++) id = `${slug}_${i}`;
      used.add(id);
      ids.set(n.id, id);
    }

    const out = [], classes = new Map();
    const emit = (n, pad) => {
      const id = ids.get(n.id), kids = inside.get(n.id);
      if (kids.length) {
        out.push(`${pad}subgraph ${id}["${escape(nameOf(n))}"]`);
        kids.forEach(k => emit(k, pad + '  '));
        out.push(`${pad}end`);
        return;
      }
      const t = FS.types[n.type], [open, close] = SHAPES[n.type] || SHAPES[t.shape];
      out.push(`${pad}${id}${open}"${escape(nameOf(n) + (n.detail ? '\n' + n.detail : ''))}"${close}`);
      const cls = isNote(n) ? 'note' : t.hue;
      classes.set(cls, [...(classes.get(cls) || []), id]);
    };
    loose.forEach(n => emit(n, '  '));

    out.push('');
    for (const e of doc.edges) {
      const a = byId.get(e.from), b = byId.get(e.to), port = G.port(a, e.fromPort);
      const slot = port.kind !== 'main', kind = FS.types[b.type].name;
      const lead = slot ? (nameOf(b) === kind ? '' : kind) : port.label;
      const text = [lead, e.label].map(s => (s || '').trim()).filter(Boolean).join(': ');
      out.push(`  ${ids.get(a.id)} ${slot ? '-.->' : '-->'}${text ? `|"${escape(text)}"|` : ''} ${ids.get(b.id)}`);
    }
    for (const n of doc.nodes) {
      for (const o of n.outputs || []) {
        if (!doc.edges.some(e => e.from === n.id && e.fromPort === o.id)) out.push('  ' + comment(`Not connected yet: ${ids.get(n.id)} / ${o.label}`));
      }
    }

    out.push('');
    for (const [cls, members] of classes) {
      out.push(`  classDef ${cls} stroke:${COLORS[cls]},stroke-width:2px${cls === 'note' ? ',stroke-dasharray:4 4' : ''}`);
      out.push(`  class ${members.join(',')} ${cls}`);
    }

    // `graph` rather than `flowchart`: they mean the same, and Azure DevOps wikis only accept `graph`.
    const direction = doc.edges.some(e => e.toPort === 'up') ? 'TB' : 'LR';
    return [comment(doc.title || 'Untitled sketch'), `graph ${direction}`, ...out].join('\n').replace(/\n{3,}/g, '\n\n').trimEnd();
  };
})(globalThis);
