# Castle Maker

Generate toy castles, change them by hand, and print them. The style comes from a small wooden castle: square or round towers with overhanging battlements, gabled houses, lean-tos, arched gates and ladders, all hollow and open underneath.

**[Open Castle Maker](https://djpeterhenry.com/castle-maker/)** in your browser. There is nothing to install, and your castle stays on your computer.

## Run it yourself

    npm install
    npm run dev

`npm run build` makes a single file, `dist/index.html`, that works offline by double-clicking it. Every push to `main` publishes that file to the link above.

## Controls worth knowing

- **Shortcuts**: press `?` or the Help button for every key and mouse action.
- **Towers and houses**: Auto picks numbers that suit the size. Choose sets the totals to aim for, and the panel says so when they don't all fit.
- **Famous castles**: the White Tower (Tower of London), Bodiam, Himeji, Dover, Bunratty, Neuschwanstein, Carcassonne, Eltz and Harlech, simplified and ready to edit.
- **Tower shape**: Square, Mixed or Round for generated castles. Any tower can also be switched in its own panel, and any house can have a steeper roof or a cone.
- **Turret**: grows out of a wall or corner on a pointed foot, so it prints without support.
- **Variety**: how often unusual features turn up. 0 is plain and regular; above 5, walls differ in height and tower styles mix.
- **Selecting**: the piece under the pointer lights up with its name. Where pieces overlap, click the same place again for the next one behind.
- **Add** (top bar): new towers, walls, houses, turrets, lean-tos and floors. For a round tower or a wide, low block, add a tower and change its settings. **Castle**: symmetry, style and print scale.
- **Add to wall**: click the wall where you want something, then add an **Opening**, **Stairs** or a **Ladder**. A green outline shows where it will land; red means there is no room. Shift-click several parts to add to all of them.
- **Openings**: near the ground or a deck you get a doorway, higher up a window. Then set what it's **Filled with** (nothing, a swinging door, a flip-up panel or a cannon) and its **Shape** (window, arrow slit, doorway or arched gate). Any opening can change later, several at once too, and the next one you add is like the last.
- **Famous castles** get improved now and then. If the one you have open is an older version, the app offers to update it.
- **Stairs**: solid steps along a wall or straight at it, up to a deck. The battlements open where they arrive. Set **Where** to Inside and they go through the deck into the room below, with a way out at the foot.
- **Working doors**: a door that swings or a panel that flips up, under Filled with. They print flat in a second file and snap into the finished castle: the fixed pin goes in first, then the springy one clicks. Sizes come from a tested print and never scale. The castle file gets supports in those doorways, but none in the hinge holes.
- **Closed bottom** (Castle menu, Style): a flat floor under everything. Wide rooms get inside walls with doorways, so their ceilings print without support.
- **Scale** (Castle menu, Print): 100% is the size Carl's castles were printed at, with battlement blocks 3.5 mm wide.
- **Stone floors** (Castle menu, Style, with the Stone finish): paving slabs on decks, ledges and courtyards. **Stone stairs**: steps are made of the same stones as the walls. Both are off unless you turn them on.
- **Battlements** can be switched off for a tower or block, which makes a plain terrace or ledge.
- **Test print**: `prints/test-piece-P2S.3mf`, about an hour and a half, has one of each detail worth trying before a big castle. `node prints/test-piece.mjs` rebuilds it.
- **Door test**: `prints/door-test-P2S.3mf` (about an hour) and `prints/door-test-doors-P2S.3mf` (about 15 minutes) try a working door and a flip-up panel. `node prints/door-test.mjs` rebuilds them.
- **Under overhangs**: flat, or sloped at 45° so battlements and wide eaves need less support. Each castle keeps its own choice, under Style; generated castles use the one under Generate.

## How it works

A castle is a short list of parts (towers, houses, lean-tos, a courtyard floor) and features (doors, windows, ladders, stairs, cannons) attached to them. The generator writes that list, the editor changes it, and the solid is rebuilt from it every time with [Manifold](https://github.com/elalish/manifold).

| File | What it does |
|---|---|
| `src/layout.js` | The parts list and its dimensions: where decks, walls and openings end up |
| `src/solid.js` | Turns the list into one watertight solid |
| `src/stone.js` | Carves the walls into stones that run on from part to part, sloped overhangs into corbel courses, floors into paving slabs, steps into blocks, and roofs into shingles |
| `src/carvers.js` | Carves several surfaces at once and remembers the ones that have not changed |
| `src/doors.js` | Working doors: the doors, their frames and hinges |
| `src/openings.js` | What an opening is, and turning it into another kind |
| `src/generate.js` | Random castles from a seed, in four layouts: compact, rambling, courtyard and grand |
| `src/align.js` | Symmetry, matching, lining up, linked parts and drag guides |
| `src/original.js`, `src/second.js` | The two wooden castles as parts lists |
| `src/famous.js` | Famous castles as parts lists |
| `src/export.js` | STL, 3MF, and a Bambu Studio project for the P2S with supports, brim and support blockers |
| `src/main.js` | The editor |

`npm test` checks the original's size, hundreds of random castles, and castles after rough random edits: each must be watertight, and the generated ones must be a single piece that fits the plate.

## License

Castle Maker is licensed under the [GNU General Public License v3.0](LICENSE) or (at your option) any later version. The libraries it includes have [their own licenses](public/third-party-licenses.txt).
