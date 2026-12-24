import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { original } from '../src/original.js'; import { weld, openEdges } from '../src/solid.js';
// sizes from castle-ideal-100.stl: 70.2 x 49.4 x 74.0 mm
for (const stone of [false, true]) test(`original castle, ${stone ? 'stone' : 'smooth'}`, () => {
  const r = build(original(), { stone });
  assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0); assert.deepEqual(r.warnings, []);
  [70.2, 49.4, 74].forEach((v, k) => assert.ok(Math.abs(r.max[k] - r.min[k] - v) < .1, `size ${k}`));
});
