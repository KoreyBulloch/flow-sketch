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

Every sketch is saved automatically in the browser's local storage. **New sketch** starts an empty one and keeps the current one. The folder button next to the title lists them all, and is where you switch, duplicate and delete sketches. A template or blank canvas you never edit is not kept, and neither is an empty sketch you have not named.

Browser storage belongs to one browser on one machine, and clearing site data erases it. The **File** menu covers the rest:

- **Save as file / Open file**: one sketch as `.json`, for moving it to another copy. Opening adds a sketch and never replaces one.
- **Back up all sketches**: everything in one `.json`. Open it to restore; sketches already there are left alone.
- **Copy as Mermaid**: the logic as Mermaid text in a Markdown code block. Positions, icons and notes on blocks are not included.
- **Export PNG / SVG**: a picture in the current theme.

## Code

| File | What it holds |
| --- | --- |
| `js/catalog.js` | Icons, block types, templates |
| `js/graph.js` | Ports, connection rules, curve routing, auto-layout, file validation (no DOM) |
| `js/library.js` | Saved sketches, backup and restore (no DOM) |
| `js/mermaid.js` | Mermaid text export (no DOM) |
| `js/export.js` | SVG and PNG export |
| `js/app.js` | Canvas, editing, panels, flow preview |

To add a block type, add an entry to `FS.types` in `js/catalog.js`. Colors are CSS variables at the top of `styles.css`.

Run the logic tests with `node --test` (Node 20 or newer).
