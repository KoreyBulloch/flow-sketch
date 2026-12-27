const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/catalog.js');
require('../js/graph.js');
require('../js/mermaid.js');
const { graph: G, templates, toMermaid } = globalThis.FlowSketch;

const join = (a, port, b, label = '') => ({ id: G.uid('e'), label, ...G.link(a, G.port(a, port), b) });

test('every block and connection of the templates is exported', () => {
  for (const t of templates) {
    const doc = G.fromTemplate(t), text = toMermaid(doc);
    assert.equal(text.match(/ (-->|-\.->)/g).length, doc.edges.length);
    doc.nodes.forEach(n => assert.ok(text.includes(`"${n.label.split('\n')[0]}`), n.label));
  }
});

test('branches, attachments, link labels and open branches keep their meaning', () => {
  const [r, a, m] = [G.make('router', { label: 'Triage' }), G.make('agent', { label: 'Billing' }), G.make('model', { label: 'Fast' })];
  const text = toMermaid({ title: 'T', nodes: [r, a, m], edges: [join(r, 'o1', a, 'urgent'), join(a, 'model', m)] });
  assert.match(text, /^ {2}triage -->\|"Option A: urgent"\| billing$/m);
  assert.match(text, /^ {2}billing -\.->\|"Model"\| fast$/m);
  assert.match(text, /%% Not connected yet: triage \/ Option B/);
});

test('notes become nested groups when they surround blocks', () => {
  const outer = G.make('note', { label: 'Outer', x: 0, y: 0, w: 900, h: 900 });
  const inner = G.make('note', { label: 'Inner', x: 50, y: 50, w: 400, h: 400 });
  const step = G.make('step', { label: 'Work', x: 100, y: 100 });
  const alone = G.make('note', { label: 'Alone', x: 2000, y: 0 });
  const text = toMermaid({ title: 'T', nodes: [outer, inner, step, alone], edges: [] });
  assert.match(text, /subgraph outer\["Outer"\]\n {4}subgraph inner\["Inner"\]\n {6}work\["Work"\]\n {4}end\n {2}end/);
  assert.match(text, /^ {2}alone\["Alone"\]$/m);
});

test('awkward labels stay unique, unreserved and escaped', () => {
  const labels = ['end', 'End', '', '日本', 'say "hi" | <b>`x`</b> #1'];
  const text = toMermaid({ title: 'a\n{b}', nodes: labels.map(label => G.make('step', { label })), edges: [] });
  const ids = [...text.matchAll(/^ {2}(\w+)\["/gm)].map(m => m[1]);
  assert.equal(new Set(ids).size, labels.length);
  assert.ok(!ids.includes('end'));
  assert.match(text, /\["say #34;hi#34; #124; #60;b#62;#96;x#96;#60;\/b#62; #35;1"\]/);
  assert.equal(text.split('\n')[0], '%% a b');
});
