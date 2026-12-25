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
test('each side of a roof is shingled as one face, whatever its pitch', async () => {
  const { start } = await import('./engine.js'), bad = [];
  for (let k = 100; k <= 240; k += 5) for (const ridge of ['x', 'peak']) {
    const pitch = k / 100, parts = [{ id: 'a', kind: 'house', name: 'a', x: 0, y: 0, base: 0, w: 44, d: 31, height: 20 + 31 / 2 * pitch, pitch, ridge }, { id: 't', kind: 'tower', name: 't', x: 12, y: -3, base: 0, nx: 4, ny: 4, round: true, overhang: 2, deck: 70 }];
    const n = start({ v: 1, name: 't', style: { finish: 'stone', slope: true, scale: 100, seed: 3 }, parts, features: [] }, true).jobs.filter(j => j.type === 'roof' && j.part === 'a').length; if (n !== (ridge === 'x' ? 2 : 4)) bad.push([ridge, pitch, n]);
  }
  assert.deepEqual(bad, []);
});
