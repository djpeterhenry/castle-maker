// A small print with one of each feature that is hard to print. Run: node prints/test-piece.mjs
import fs from 'node:fs';
import { build } from '../test/engine.js'; import { place, p2s } from '../src/export.js';
const parts = [], features = [], add = (o, list = parts) => list.push(o), here = new URL('.', import.meta.url), read = f => fs.readFileSync(new URL('../src/p2s/' + f, here), 'utf8');
const open = (host, side, u, z, w, h, arch, name) => add({ id: 'f' + (features.length + 1), kind: 'opening', name, host, side, u, z, w, h, arch }, features);
const low = (id, name, x, y, w, d, h) => add({ id, kind: 'yard', name, x, y, w, d, h, faced: true });
// round tower: battlements on a slope, small openings in a curved wall
add({ id: 'tower', kind: 'tower', name: 'Round tower', x: 2.6, y: 13, base: 0, nx: 4, ny: 4, round: true, overhang: 2.6, deck: 30, hatch: null });
open('tower', 'S', 0, 4, 5, 9, true, 'Door'); open('tower', 'W', 0, 13, 1.8, 7, false, 'Arrow slit'); open('tower', 'E', 0, 32 - 14, 3, 5, true, 'Window');
// house: shingled roof with wide eaves, and a hanging turret with a shingled cone on its outer corner
add({ id: 'house', kind: 'house', name: 'House', x: 17, y: 16, base: 0, w: 24, d: 14, height: 31.5, ridge: 'x', pitch: 1.5, eaves: 3, floor: null, hatch: null });
open('house', 'S', -4, 8, 4, 7, true, 'Window'); open('house', 'N', 0, 8, 4, 7, true, 'Window'); open('house', 'E', 1, 5, 4.6, 9, true, 'Door');
add({ id: 'turret', kind: 'house', name: 'Hanging turret', x: 37, y: 12, base: 13, hang: true, solid: true, w: 8, d: 8, height: 32.8, ridge: 'cone', pitch: 2.2, eaves: 1.2, floor: null, hatch: null });
// terrace, parapet and steps
low('terrace', 'Terrace', 4, 3, 36, 20, 4); low('parapet', 'Parapet', 4, 3, 26, 2.4, 6.6); for (const k of [1, 2]) low('step' + k, 'Step', 39, 4, 1 + 2.6 * (3 - k), 7, 4 * k / 3);
const doc = { v: 1, name: 'Test piece', style: { finish: 'stone', slope: true, scale: 100, seed: 7 }, parts, features }, r = build(doc, { stone: true });
fs.writeFileSync(new URL('test-piece.castle.json', here), JSON.stringify(doc, null, 1)); fs.writeFileSync(new URL('test-piece-P2S.3mf', here), p2s(place(r, 100), doc.name, { settings: read('project_settings.json'), model: read('3dmodel.model.txt') }));
console.log(r.max.map((v, k) => (v - r.min[k]).toFixed(1)).join(' x '), 'mm', r.pieces, 'piece', (r.volume / 1000).toFixed(1), 'cm3', r.warnings.map(w => w.text));
