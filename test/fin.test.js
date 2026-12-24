import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { emptyDoc } from '../src/generate.js';
const T = (id, x, y, nx, ny, deck) => ({ id, kind: 'tower', name: id, x, y, base: 0, nx, ny, overhang: 3, deck, hatch: null });
test('no thin fin is left where two level walkways meet', () => {
  for (const flip of [0, 1]) for (const deck of [22, 23.5]) {
    const doc = emptyDoc(); doc.parts = [T('a', 0, 0, 6, 6, 22), flip ? T('b', 3, 27, 4, 4, deck) : T('b', 27, 3, 4, 4, deck)];
    const r = build(doc, { keep: true }), at = flip ? { min: [9, 26.5, deck + 1], max: [12, 27.9, deck + 5] } : { min: [26.5, 9, deck + 1], max: [27.9, 12, deck + 5] };
    const slab = r.manifold.trimByPlane([0, 0, 1], at.min[2]).trimByPlane([0, 0, -1], -at.max[2]).trimByPlane(flip ? [0, 1, 0] : [1, 0, 0], 26.5).trimByPlane(flip ? [0, -1, 0] : [-1, 0, 0], -27.9).trimByPlane(flip ? [1, 0, 0] : [0, 1, 0], 9).trimByPlane(flip ? [-1, 0, 0] : [0, -1, 0], -12);
    assert.ok(slab.volume() < 1e-6, `flip ${flip}, deck ${deck}: ${slab.volume().toFixed(2)} mm3 left`); assert.equal(r.pieces, 1);
  }
});
