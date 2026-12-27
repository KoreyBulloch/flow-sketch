// Keeps sketches in browser storage, one record each, so tabs stay apart and a bad record cannot take the rest down.
(function (root) {
  const FS = root.FlowSketch, G = FS.graph;
  const PREFIX = 'flow-sketch:sketch:', OLD_KEY = 'flow-sketch:doc', DAY = 86400000;

  /** `getStore` is a function because merely touching localStorage can throw when it is blocked. */
  FS.library = function (getStore) {
    const attempt = (fn, fallback) => { try { return fn(getStore()); } catch { return fallback; } };
    const key = id => PREFIX + id;
    const parse = text => {
      try {
        const r = JSON.parse(text);
        return r && Array.isArray(r.nodes) && Array.isArray(r.edges) ? r : null;
      } catch { return null; }
    };

    const read = id => parse(attempt(s => s.getItem(key(id)), null));
    const put = (id, record) => attempt(s => { s.setItem(key(id), JSON.stringify(record)); return true; }, false);
    const write = (id, doc, unsaved) => put(id, { ...doc, updated: Date.now(), unsaved });
    const remove = id => attempt(s => s.removeItem(key(id)));

    /** Nothing anyone would miss: untouched, already in a file, or empty without a name. `fresh` is from older versions. */
    const disposable = r => r.unsaved === false || r.fresh === true ||
      (!r.nodes.length && /^Untitled sketch( \d+)?$/.test(r.title));

    /** Newest first. Unreadable records are skipped but left in storage. */
    function list() {
      const ids = attempt(s => Array.from({ length: s.length }, (_, i) => s.key(i)), [])
        .filter(k => k.startsWith(PREFIX)).map(k => k.slice(PREFIX.length));
      return ids.map(id => ({ id, r: read(id) })).filter(x => x.r).map(({ id, r }) => ({
        id,
        updated: Number.isFinite(r.updated) ? r.updated : 0,
        disposable: disposable(r)
      })).sort((a, b) => b.updated - a.updated);
    }

    /** Clears out what closed tabs left behind, except the ids in `keep`. */
    function sweep(keep) {
      list().filter(s => s.disposable && !keep.includes(s.id) && Date.now() - s.updated > DAY).forEach(s => remove(s.id));
    }

    /** Moves the single sketch kept by earlier versions into the library. */
    function migrate() {
      const old = parse(attempt(s => s.getItem(OLD_KEY), null));
      if (old && write(G.uid('s'), G.normalize(old), true)) attempt(s => s.removeItem(OLD_KEY));
    }

    /** Adds the sketches from a backup made by an earlier version, without ever overwriting one that is already here. */
    function restore(sketches) {
      const result = { added: 0, same: 0, failed: 0, skippedBlocks: 0 };
      for (const raw of sketches) {
        let doc;
        try { doc = G.normalize(raw); } catch { result.failed++; continue; }
        const goodId = typeof raw.id === 'string' && /^s[a-z0-9]+$/.test(raw.id);
        const here = goodId && read(raw.id);
        if (here && here.updated === raw.updated) { result.same++; continue; }
        const updated = Number.isFinite(raw.updated) ? raw.updated : Date.now();
        if (!put(goodId && !here ? raw.id : G.uid('s'), { ...doc, updated, unsaved: true })) { result.failed++; continue; }
        result.added++;
        result.skippedBlocks += raw.nodes.length - doc.nodes.length;
      }
      return result;
    }

    return { key, read, put, write, remove, list, disposable, sweep, migrate, restore };
  };
})(globalThis);
