import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { generate } from '../src/generate.js'; import { weld, openEdges } from '../src/solid.js';
const N = +(process.env.N || 150), SHARDS = 5;
/** node runs test files side by side, so the seeds are dealt out over several small files */
export const check = (type, shard) => test(`random ${type} castles ${shard + 1}/${SHARDS} are watertight, in one piece, and fit the plate`, () => {
  const bad = []; let big = 0;
  for (let s = 1 + shard; s <= N; s += SHARDS) {
    const scale = [100, 100, 75, 150][s % 4], k = scale / 100;
    const o = { seed: s, type, size: 1 + (s * 3) % 10, height: 1 + (s * 7) % 10, variety: (s * 5) % 11, symmetric: s % 5 === 3, towers: s % 3 ? null : s % 13, houses: s % 3 ? null : s % 9 }, doc = generate(o, { scale });
    assert.deepEqual(generate(o, { scale }), doc, 'same seed, same castle');
    const r = build(doc, { stone: s % 10 === 0 }), e = openEdges(weld(r.mesh)), w = Math.max(r.max[0] - r.min[0], r.max[1] - r.min[1]) * k; big = Math.max(big, w);
    if (r.pieces !== 1 || e || r.warnings.length || w > 240 || r.max[2] * k > 250) bad.push({ ...o, scale, pieces: r.pieces, open: e, w: +w.toFixed(0), warn: r.warnings.length });
  }
  assert.deepEqual(bad, []);
});
