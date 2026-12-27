const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/catalog.js');
require('../js/graph.js');
const { graph: G, templates, types, toolsets, toolsetOf } = globalThis.FlowSketch;

const from = (a, portId, b) => G.link(a, G.port(a, portId), b);

for (const t of templates) {
  test(`layout of "${t.name}" never overlaps blocks`, () => {
    const nodes = G.fromTemplate(t).nodes.filter(n => n.type !== 'note');
    nodes.forEach((a, i) => nodes.slice(i + 1).forEach(b =>
      assert.ok(!G.overlaps(G.footprint(a), G.footprint(b)), `${a.label} overlaps ${b.label}`)));
  });
}

test('layout survives loops and models shared between agents', () => {
  const [a, b, m] = [G.make('agent'), G.make('agent'), G.make('model')];
  const edges = [from(a, 'out', b), from(b, 'out', a), from(a, 'model', m), from(b, 'model', m)];
  const pos = G.layout({ nodes: [a, b, m], edges });
  assert.equal(pos.size, 3);
  assert.ok(pos.get(b.id).x > pos.get(a.id).x);
});

test('link uses the agent slot when the starting port does not fit', () => {
  const [a, m, chat] = [G.make('agent'), G.make('model'), G.make('chat')];
  const expected = { from: a.id, fromPort: 'model', to: m.id, toPort: 'up' };
  assert.deepEqual(from(a, 'out', m), expected);
  assert.deepEqual(from(m, 'up', a), expected);
  assert.equal(from(chat, 'out', m), null);
});

test('an agent cannot become its own ancestor, but the main flow may loop', () => {
  const [a, b, c] = [G.make('agent'), G.make('agent'), G.make('agent')];
  const edges = [from(a, 'agent', b), from(b, 'agent', c)];
  assert.equal(G.canAdd(edges, from(c, 'agent', a)), false);
  assert.equal(G.canAdd(edges, from(a, 'agent', b)), false);
  assert.equal(G.canAdd([from(a, 'out', b)], from(b, 'out', a)), true);
});

test('normalize round-trips a sketch and drops invalid content', () => {
  const doc = G.fromTemplate(templates[0]);
  const back = G.normalize(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(back.nodes, doc.nodes);
  assert.equal(back.edges.length, doc.edges.length);

  const dirty = G.normalize({
    nodes: [{ id: 'a', type: 'agent', x: 'oops' }, { id: 'b', type: 'constructor' }, { id: 'm', type: 'model' }],
    edges: [
      { from: 'a', fromPort: 'out', to: 'm', toPort: 'up' },
      { from: 'a', fromPort: 'model', to: 'm', toPort: 'up' },
      { from: 'a', fromPort: 'out', to: 'gone', toPort: 'in' },
      null
    ]
  });
  assert.deepEqual(dirty.nodes.map(n => [n.id, n.x]), [['a', 0], ['m', 0]]);
  assert.equal(dirty.edges.length, 1);
  assert.throws(() => G.normalize({ hello: 1 }));
});

test('a sketch keeps its identity in files, and a copy gets its own', () => {
  const doc = G.fromTemplate(templates[0]), file = JSON.parse(JSON.stringify(doc));
  assert.equal(G.normalize(file).id, doc.id);

  const { id, ...older } = file;
  assert.equal(G.normalize(older).id, G.normalize({ ...older, title: 'Renamed' }).id);
  assert.notEqual(G.normalize(older).id, G.normalize({ ...G.fromTemplate(templates[0]), id: undefined }).id);
  assert.notEqual(G.normalize({ nodes: [], edges: [] }).id, G.normalize({ nodes: [], edges: [] }).id);

  const copy = G.copyOf(doc);
  assert.notEqual(copy.id, doc.id);
  assert.equal(copy.title, 'Supervisor team (copy)');
  assert.equal(G.copyOf(G.copyOf(copy)).title, 'Supervisor team (copy 3)');
});

test('topics nest and hold ideas the way agents hold tools', () => {
  const [a, b, idea, model] = [G.make('topic'), G.make('topic'), G.make('idea'), G.make('model')];
  assert.deepEqual(from(a, 'idea', b), { from: a.id, fromPort: 'idea', to: b.id, toPort: 'up' });
  assert.deepEqual(from(idea, 'up', a), { from: a.id, fromPort: 'idea', to: idea.id, toPort: 'up' });
  assert.equal(from(a, 'out', model), null);
  assert.equal(G.canAdd([from(a, 'idea', b)], from(b, 'idea', a)), false);
});

test('every block can be reached from a toolset, and sketches pick the matching one', () => {
  assert.deepEqual(Object.keys(types).filter(t => !toolsets.some(s => s.types.includes(t))), []);
  for (const t of templates) assert.equal(toolsetOf(G.fromTemplate(t).nodes), t.toolset, t.name);
  assert.equal(toolsetOf([]), null);
  assert.equal(toolsetOf([G.make('note'), G.make('merge')]), null);
  assert.equal(toolsetOf([G.make('agent'), G.make('topic')]), null);
});
