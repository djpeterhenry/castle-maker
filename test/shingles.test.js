import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { original } from '../src/original.js';
test('shingles change the roofs and nothing else, and keep the size', () => {
  const a = original(), b = original(); a.style.shingles = false;
  const plain = build(a, { stone: true, keep: true }), sh = build(b, { stone: true, keep: true });
  const cut = plain.manifold.subtract(sh.manifold), n = cut.volume(), low = cut.trimByPlane([0, 0, 1], 24);
  assert.ok(n > 80 && n < 700, `carved ${n} mm3`); assert.ok(cut.volume() - low.volume() < .5, 'nothing below the lean-to');
  assert.ok(sh.manifold.subtract(plain.manifold).volume() < 1, 'nothing added');
  assert.ok(Math.abs(sh.max[2] - 74) < .1);
});
