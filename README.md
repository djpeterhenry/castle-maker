# Castle Maker

Generate toy castles, change them by hand, and print them. The style comes from a small wooden castle: square towers with overhanging battlements, gabled houses, lean-tos, arched gates and ladders, all hollow and open underneath.

## Run it

    npm install
    npm run dev

`npm run build` makes a single file, `dist/index.html`, that works offline by double-clicking it.

## How it works

A castle is a short list of parts (towers, houses, lean-tos, a courtyard floor) and features (doors, windows, ladders) attached to them. The generator writes that list, the editor changes it, and the solid is rebuilt from it every time with [Manifold](https://github.com/elalish/manifold).

| File | What it does |
|---|---|
| `src/layout.js` | The parts list and its dimensions: where decks, walls and openings end up |
| `src/solid.js` | Turns the list into one watertight solid |
| `src/stone.js` | Carves the walls into stones and the roofs into shingles |
| `src/generate.js` | Random castles from a seed, in four layouts: compact, rambling, courtyard and grand |
| `src/align.js` | Symmetry, matching, lining up, linked parts and drag guides |
| `src/original.js` | The wooden castle as a parts list |
| `src/export.js` | STL, 3MF, and a Bambu Studio project for the P2S with supports, brim and support blockers |
| `src/main.js` | The editor |

`npm test` checks the original's size, hundreds of random castles, and castles after rough random edits: each must be watertight, and the generated ones must be a single piece that fits the plate.
