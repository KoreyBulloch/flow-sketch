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
  assert.deepEqual(lib.list().map(s => [lib.read(s.id).title, s.disposable]), [['Old one', false]]);
  assert.equal(store.getItem('flow-sketch:doc'), null);
});

test('one damaged record does not hide or destroy anything', () => {
  const { store, lib } = setup();
  lib.write('s1', sketch('Good'));
  store.setItem(lib.key('s2'), '{"nodes":[');
  assert.deepEqual(lib.list().map(s => s.id), ['s1']);
  assert.equal(store.getItem(lib.key('s2')), '{"nodes":[');
});

test('only old sketches with nothing to lose are swept', () => {
  const { lib } = setup();
  const old = Date.now() - 2 * 86400000;
  const add = (id, record) => lib.put(id, { ...sketch('Untitled sketch'), updated: old, ...record });
  add('work', { unsaved: true });
  add('workFromOlderVersion', {});
  add('namedButEmpty', { unsaved: true, title: 'Plan', nodes: [], edges: [] });
  add('openInAnotherTab', { unsaved: false });
  add('recent', { unsaved: false, updated: Date.now() });
  add('inAFile', { unsaved: false });
  add('untouched', { fresh: true });
  add('empty', { unsaved: true, nodes: [], edges: [] });
  lib.sweep(['openInAnotherTab']);
  assert.deepEqual(lib.list().map(s => s.id).sort(), ['namedButEmpty', 'openInAnotherTab', 'recent', 'work', 'workFromOlderVersion']);
});

test('failed and blocked storage is reported instead of thrown', () => {
  const { store, lib } = setup();
  store.full = true;
  assert.equal(lib.write('s1', sketch('A')), false);
  const blocked = library(() => { throw new Error('SecurityError'); });
  assert.equal(blocked.write('s1', sketch('A')), false);
  assert.deepEqual(blocked.list(), []);
});

test('a backup from an earlier version restores without overwriting newer work', () => {
  const { lib } = setup();
  const backup = [{ id: 's1', ...sketch('Plan'), updated: 1000 }, { id: 's2', ...sketch('Ideas'), updated: 1000 }];
  assert.equal(lib.restore(backup).added, 2);
  assert.ok(lib.list().every(s => !s.disposable));
  assert.equal(lib.restore(backup).same, 2);

  lib.put('s1', { ...sketch('Plan, continued'), updated: 5000 });
  const again = lib.restore([...backup, { junk: true }]);
  assert.deepEqual([again.added, again.failed], [1, 1]);
  assert.equal(lib.read('s1').title, 'Plan, continued');
  assert.deepEqual(lib.list().map(s => lib.read(s.id).title).sort(), ['Ideas', 'Plan', 'Plan, continued']);
});
