const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/catalog.js');
require('../js/graph.js');
require('../js/library.js');
const { graph: G, templates, library } = globalThis.FlowSketch;

class Store {
  map = new Map();
  full = false;
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i]; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); this.map.set(k, v); }
  removeItem(k) { this.map.delete(k); }
}
const setup = () => { const store = new Store(); return { store, lib: library(() => store) }; };
const sketch = title => ({ ...G.fromTemplate(templates[1]), title });

test('the sketch kept by the previous version moves into the library', () => {
  const { store, lib } = setup();
  store.setItem('flow-sketch:doc', JSON.stringify(sketch('Old one')));
  store.full = true;
  lib.migrate();
  assert.ok(store.getItem('flow-sketch:doc'), 'kept when the move fails');
  store.full = false;
  lib.migrate();
  lib.migrate();
  assert.deepEqual(lib.list().map(s => s.title), ['Old one']);
  assert.equal(store.getItem('flow-sketch:doc'), null);
});

test('one damaged record does not hide or destroy anything', () => {
  const { store, lib } = setup();
  lib.write('s1', sketch('Good'));
  store.setItem(lib.key('s2'), '{"nodes":[');
  assert.deepEqual(lib.list().map(s => s.id), ['s1']);
  assert.equal(store.getItem(lib.key('s2')), '{"nodes":[');
});

test('only sketches worth keeping use up a name, and old leftovers are swept', () => {
  const { lib } = setup();
  const empty = title => ({ title, nodes: [], edges: [] });
  lib.write('s1', empty('Untitled sketch'));
  lib.write('s2', sketch('Router'), true);
  assert.equal(lib.uniqueTitle('Untitled sketch'), 'Untitled sketch');
  assert.equal(lib.uniqueTitle('Router'), 'Router');
  lib.write('s3', sketch('Untitled sketch'));
  assert.equal(lib.uniqueTitle('Untitled sketch'), 'Untitled sketch 2');

  const old = Date.now() - 2 * 86400000;
  lib.put('s4', { ...empty('Untitled sketch 4'), updated: old });
  lib.put('s5', { ...empty('Untitled sketch 5'), updated: old });
  lib.put('s6', { ...empty('Named on purpose'), updated: old });
  lib.put('s7', { ...sketch('Untitled sketch 7'), updated: old });
  lib.sweep('s5');
  assert.deepEqual(lib.list().map(s => s.id).sort(), ['s1', 's2', 's3', 's5', 's6', 's7']);
});

test('failed and blocked storage is reported instead of thrown', () => {
  const { store, lib } = setup();
  store.full = true;
  assert.equal(lib.write('s1', sketch('A')), false);
  const blocked = library(() => { throw new Error('SecurityError'); });
  assert.equal(blocked.write('s1', sketch('A')), false);
  assert.deepEqual(blocked.list(), []);
});

test('a backup restores elsewhere, and never overwrites newer work', () => {
  const a = setup().lib, b = setup().lib;
  a.write('s1', sketch('Plan'));
  a.write('s2', sketch('Ideas'));
  a.write('s3', sketch('Untouched template'), true);
  const file = JSON.parse(JSON.stringify(a.backup()));

  assert.equal(b.restore(file.sketches).added, 2);
  assert.deepEqual(b.list().map(s => s.title).sort(), ['Ideas', 'Plan']);
  assert.deepEqual(b.restore(file.sketches), { added: 0, same: 2, failed: 0, skippedBlocks: 0 });

  b.put('s1', { ...sketch('Plan'), notesFromLater: true, updated: file.sketches[0].updated + 5000 });
  const again = b.restore([...file.sketches, { junk: true }]);
  assert.deepEqual([again.added, again.failed], [1, 1]);
  assert.equal(b.read('s1').notesFromLater, true);
  assert.deepEqual(b.list().map(s => s.title).sort(), ['Ideas', 'Plan', 'Plan 2']);
});
