// A small print to try the working doors on Castle Maker's walls: one door, one flip-up panel. Run: node prints/door-test.mjs
import fs from 'node:fs';
import { build } from '../test/engine.js'; import { place, p2s, layDoors } from '../src/export.js';
const here = new URL('.', import.meta.url), read = f => fs.readFileSync(new URL('../src/p2s/' + f, here), 'utf8'), T = { settings: read('project_settings.json'), model: read('3dmodel.model.txt') };
const doc = { v: 1, name: 'Door test', style: { finish: 'stone', slope: false, scale: 100, seed: 7, bottom: true }, parts: [{ id: 'a', kind: 'tower', name: 'Block', x: 0, y: 0, base: 0, nx: 7, ny: 4, overhang: 0, deck: 23.5, bare: true, hatch: null }],
  features: [{ id: 'd1', kind: 'opening', name: 'Door', host: 'a', side: 'E', u: 0, z: 0, w: 13.2, h: 12.4, arch: false, door: 'swing', hinge: -1 }, { id: 'd2', kind: 'opening', name: 'Flip-up panel', host: 'a', side: 'N', u: 0, z: 0, w: 24, h: 17, arch: false, door: 'flip' }, { id: 'o', kind: 'opening', name: 'Window', host: 'a', side: 'S', u: 0, z: 6, w: 20, h: 11, arch: false }] };
const r = build(doc, { stone: true }), save = (f, d) => fs.writeFileSync(new URL(f, here), d);
save('door-test.castle.json', JSON.stringify(doc, null, 1)); save('door-test-P2S.3mf', p2s(place(r, 100), doc.name, T)); save('door-test-doors-P2S.3mf', p2s(layDoors(r.doors), 'Door test doors', T, true));
console.log(r.max.map((v, k) => (v - r.min[k]).toFixed(1)).join(' x '), 'mm', r.pieces, 'piece', r.doors.length, 'doors', r.warnings.map(w => w.text));
