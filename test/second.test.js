import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { second } from '../src/second.js'; import { weld, openEdges } from '../src/solid.js';
// sizes from castle2-stone-100.stl: 69.6 x 69.4 x 89.0 mm; the west cannon sticks out 2.4 mm here
for (const stone of [false, true]) test(`second castle, ${stone ? 'stone' : 'smooth'}`, () => {
  const r = build(second(), { stone }), size = r.max.map((v, k) => (v - r.min[k]) * 1.1); console.log(size.map(v => v.toFixed(1)).join(' x '), (r.volume / 1000 * 1.331).toFixed(1), 'cm3');
  assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0); assert.deepEqual(r.warnings, []); assert.equal(r.doors.length, 3);
  [69.6 + 2.4, 69.4, 89].forEach((v, k) => assert.ok(Math.abs(size[k] - v) < 1, `size ${k}: ${size[k]}`));
});
