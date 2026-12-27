# Flow Sketch

A lightweight canvas for sketching AI agent hierarchies and workflows. No install, no build, no dependencies: open `index.html` in a browser.

## Sketching

- **Add blocks** by dragging from the left panel, clicking one, or double-clicking the canvas.
- **Build a hierarchy** by selecting an agent and clicking blocks. Models, memory, tools and other agents hang underneath it.
- **Connect** by dragging from any port. Drop on a block to link it, or on empty space to add the next block.
- **Insert or delete** by hovering a connection. Click it to add a label.
- **Tidy up** arranges everything. **Preview flow** animates how work moves through the sketch, following every branch once.
- **Notes** double as frames: resize one around some blocks and dragging it moves them too (hold Alt to move only the note).

The `?` button lists the keyboard shortcuts.

## Saving

One sketch at a time is kept in the browser's local storage. Use **File** to save or open `.json` files, and to export PNG or SVG in the current theme.

## Code

| File | What it holds |
| --- | --- |
| `js/catalog.js` | Icons, block types, templates |
| `js/graph.js` | Ports, connection rules, curve routing, auto-layout, file validation (no DOM) |
| `js/export.js` | SVG and PNG export |
| `js/app.js` | Canvas, editing, panels, flow preview |

To add a block type, add an entry to `FS.types` in `js/catalog.js`. Colors are CSS variables at the top of `styles.css`.

Run the logic tests with `node --test` (Node 20 or newer).
