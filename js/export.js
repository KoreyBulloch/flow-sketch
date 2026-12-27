// Draws a document as a standalone SVG, so exports do not depend on page CSS.
(function (root) {
  const FS = root.FlowSketch, G = FS.graph;
  const FONT = "'Segoe UI Variable Text','Segoe UI',system-ui,-apple-system,sans-serif";
  const esc = s => String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const ctx = document.createElement('canvas').getContext('2d');
  const width = (s, px, weight) => { ctx.font = `${weight} ${px}px ${FONT}`; return ctx.measureText(s).width; };

  function clip(s, max, px, weight) {
    if (width(s, px, weight) <= max) return s;
    while (s && width(s + '…', px, weight) > max) s = s.slice(0, -1);
    return s.trimEnd() + '…';
  }

  function lines(text, max, px, weight, limit) {
    const all = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        const next = line ? line + ' ' + word : word;
        if (line && width(next, px, weight) > max) { all.push(line); line = word; } else line = next;
      }
      all.push(line);
    }
    const kept = all.slice(0, limit);
    if (kept.length && all.length > limit) kept[kept.length - 1] += '…';
    return kept.map(l => clip(l, max, px, weight));
  }

  FS.toSVG = function (doc) {
    const css = getComputedStyle(document.documentElement);
    const c = name => css.getPropertyValue('--' + name).trim();
    const byId = new Map(doc.nodes.map(n => [n.id, n]));
    const shapes = doc.edges.map(e => ({ e, ...G.edgeShape(e, byId.get(e.from), byId.get(e.to)) }));
    const b = G.bounds(doc.nodes), pad = 48;
    const top = Math.min(b.y, ...shapes.map(s => s.mid.y - 12)) - pad;
    const box = { x: b.x - pad, y: top, w: b.w + pad * 2, h: b.y + b.h + pad - top };

    const text = (s, x, y, px, weight, fill, anchor = 'start') =>
      `<text x="${x}" y="${y}" font-size="${px}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`;
    const icon = (name, x, y, s, color) =>
      `<g transform="translate(${x} ${y}) scale(${s / 24})" fill="none" stroke="${color}" color="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${FS.icons[name]}</g>`;

    const notes = [], nodes = [];
    for (const n of doc.nodes) {
      const t = FS.types[n.type], { w, h } = G.size(n), hue = c(t.hue), cx = n.x + w / 2;
      if (t.shape === 'note') {
        const col = c(n.color);
        notes.push(`<rect x="${n.x}" y="${n.y}" width="${w}" height="${h}" rx="16" fill="${col}" fill-opacity=".1" stroke="${col}" stroke-opacity=".4"/>`);
        const ls = lines(n.label, w - 32, 14, 400, Math.max(1, Math.floor((h - 20) / 20)));
        const y = n.foot ? n.y + h - 18 - (ls.length - 1) * 20 : n.y + 28;
        ls.forEach((l, i) => notes.push(text(l, n.x + 16, y + i * 20, 14, i ? 400 : 600, c('ink'))));
        continue;
      }
      const stroke = `fill="${c('surface')}" stroke="${c('line-strong')}" stroke-width="1.5"`;
      if (t.shape === 'sub') nodes.push(`<circle cx="${cx}" cy="${n.y + h / 2}" r="${w / 2}" ${stroke}/>`);
      else if (t.shape === 'trigger') nodes.push(`<path d="M${n.x + 40} ${n.y}h38a18 18 0 0 1 18 18v60a18 18 0 0 1-18 18h-38a40 40 0 0 1-40-40v-16a40 40 0 0 1 40-40z" ${stroke}/>`);
      else nodes.push(`<rect x="${n.x}" y="${n.y}" width="${w}" height="${h}" rx="18" ${stroke}/>`);

      if (t.shape === 'agent') {
        nodes.push(`<rect x="${n.x + 16}" y="${n.y + 16}" width="48" height="48" rx="14" fill="${hue}" fill-opacity=".15"/>`);
        nodes.push(icon(t.icon, n.x + 27, n.y + 27, 26, hue));
        nodes.push(text(clip(n.label, 164, 15, 600), n.x + 76, n.y + (n.detail ? 37 : 45), 15, 600, c('ink')));
        if (n.detail) nodes.push(text(clip(n.detail, 164, 12, 400), n.x + 76, n.y + 55, 12, 400, c('muted')));
      } else {
        const s = t.shape === 'sub' ? 32 : 40;
        nodes.push(icon(t.icon, cx - s / 2, n.y + h / 2 - s / 2, s, hue));
        const ls = lines(n.label, 136, 13, 600, 2);
        ls.forEach((l, i) => nodes.push(text(l, cx, n.y + h + 22 + i * 17, 13, 600, c('ink'), 'middle')));
        if (n.detail) nodes.push(text(clip(n.detail, 136, 12, 400), cx, n.y + h + 22 + ls.length * 17, 12, 400, c('muted'), 'middle'));
      }
      for (const p of G.ports(n)) {
        const x = n.x + p.x, y = n.y + p.y;
        if (p.kind !== 'main') {
          nodes.push(`<rect x="${x - 5}" y="${y - 5}" width="10" height="10" rx="2" transform="rotate(45 ${x} ${y})" fill="${c(p.kind)}"/>`);
          if (p.label) nodes.push(text(p.label, x, y - 13, 11, 500, c('muted'), 'middle'));
        } else {
          if (p.dir === 'out') nodes.push(`<circle cx="${x}" cy="${y}" r="5.5" fill="${c('port')}"/>`);
          if (p.label) {
            const l = clip(p.label, 58, 11, 500);
            nodes.push(`<rect x="${x + 11}" y="${y - 8}" width="${width(l, 11, 500) + 8}" height="16" rx="5" fill="${c('canvas')}"/>` + text(l, x + 15, y + 4, 11, 500, c('muted')));
          }
        }
      }
    }

    const edges = shapes.map(({ e, d, mid, kind }) => {
      const main = kind === 'main';
      let s = `<path d="${d}" fill="none" stroke="${main ? c('edge') : c(kind)}" stroke-width="2" stroke-linecap="round" ${main ? 'marker-end="url(#a)"' : 'stroke-dasharray="6 6"'}/>`;
      if (e.label) {
        const l = clip(e.label, 160, 12, 500), w = width(l, 12, 500) + 18;
        s += `<rect x="${mid.x - w / 2}" y="${mid.y - 12}" width="${w}" height="24" rx="12" fill="${c('canvas')}" stroke="${c('line-strong')}"/>` + text(l, mid.x, mid.y + 4, 12, 500, c('ink'), 'middle');
      }
      return s;
    });

    return {
      w: Math.ceil(box.w), h: Math.ceil(box.h),
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(box.w)}" height="${Math.ceil(box.h)}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" font-family="${FONT}">` +
        `<defs><marker id="a" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M1 1 9 5 1 9z" fill="${c('edge')}" stroke="${c('edge')}" stroke-linejoin="round"/></marker></defs>` +
        `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${c('canvas')}"/>${notes.join('')}${edges.join('')}${nodes.join('')}</svg>`
    };
  };

  FS.toPNG = async function (doc) {
    const { svg, w, h } = FS.toSVG(doc);
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const k = Math.min(2, 8192 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * k);
    canvas.height = Math.round(h * k);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return new Promise((ok, fail) => canvas.toBlob(blob => (blob ? ok(blob) : fail(new Error('Could not render the image'))), 'image/png'));
  };
})(globalThis);
