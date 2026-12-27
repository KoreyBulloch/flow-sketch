# Flow Sketch

A lightweight canvas for sketching AI agent hierarchies, workflows and ideas. No install, no build, no dependencies.

**[Open Flow Sketch](https://koreybulloch.github.io/flow-sketch/)**, or download the code and open `index.html` in a browser. Sketches stay in your browser either way; nothing is uploaded.

## Sketching

The switch at the top of the block panel picks a toolset: **AI agents**, or **General** for processes, plans and brainstorms. It only changes which blocks are offered. Both kinds can be mixed in one sketch, and opening a sketch selects the toolset it mostly uses.

- **Add blocks** by dragging from the left panel, clicking one, or double-clicking the canvas.
- **Build a hierarchy** by selecting an agent or topic and clicking blocks. Models, tools and other agents hang under an agent; ideas, questions, people, resources and other topics hang under a topic.
- **Connect** by dragging from any port. Drop on a block to link it, or on empty space to add the next block.
- **Insert or delete** by hovering a connection. Click it to add a label.
- **Tidy up** arranges everything. **Preview flow** animates how work moves through the sketch, following every branch once.
- **Notes** double as frames: resize one around some blocks and dragging it moves them too (hold Alt to move only the note).

The `?` button lists the keyboard shortcuts.

## Saving

Each browser tab holds one sketch. It is kept in the browser's local storage as you work, so it is still there after a reload or restart. **New sketch**, templates and **Open file** replace it, and ask first if it has changes that are not in a file.

A sketch can only be open in one tab at a time, so two tabs cannot end up with different versions of it. Trying to, by duplicating a tab or opening the same file twice, offers a copy instead. To move blocks between sketches, copy and paste them from one tab to the other. A new tab picks up an unsaved sketch whose tab was closed, if there is one.

Browser storage belongs to one browser on one machine, and clearing site data erases it. Use the **File** menu for anything worth keeping:

- **Save as file / Open file**: the sketch as `.json`, exactly as it is on the canvas.
- **Make a copy**: carry on in a separate sketch and leave the original as it was last saved.
- **Copy as Mermaid**: the logic as Mermaid text in a Markdown code block. Positions, icons and notes on blocks are not included.
- **Export PNG / SVG**: a picture in the current theme.

## Code

| File | What it holds |
| --- | --- |
| `js/catalog.js` | Icons, block types, toolsets, templates |
| `js/graph.js` | Ports, connection rules, curve routing, auto-layout, file validation (no DOM) |
| `js/library.js` | Browser storage, one record per sketch (no DOM) |
| `js/mermaid.js` | Mermaid text export (no DOM) |
| `js/export.js` | SVG and PNG export |
| `js/app.js` | Canvas, editing, panels, flow preview |

To add a block type, add an entry to `FS.types` in `js/catalog.js` and list it in `FS.toolsets`. Colors are CSS variables at the top of `styles.css`.

Run the logic tests with `node --test` (Node 20 or newer).

## About

Made with Claude Opus 5.6.

Please use it for good.

## License

[MIT](LICENSE)
