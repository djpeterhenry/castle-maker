import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { generate } from '../src/generate.js'; import { weld, openEdges } from '../src/solid.js';
const N = +(process.env.N || 150), SHARDS = 5;
/** node runs test files side by side, so the seeds are dealt out over several small files */
export const check = (type, shard) => test(`random ${type} castles ${shard + 1}/${SHARDS} are watertight, in one piece, and fit the plate`, () => {
  const bad = []; let big = 0;
  for (let s = 1 + shard; s <= N; s += SHARDS) {
    const o = { seed: s, type, size: 1 + s % 5, height: 1 + (s * 7) % 5, towers: (s * 3) % 5, houses: (s >> 1) % (type === 'compact' ? 5 : 8), variety: s % 6, symmetric: s % 4 === 3 }, doc = generate(o);
    assert.deepEqual(generate(o), doc, 'same seed, same castle');
    const r = build(doc, { stone: s % 10 === 0 }), e = openEdges(weld(r.mesh)), w = Math.max(r.max[0] - r.min[0], r.max[1] - r.min[1]); big = Math.max(big, w);
    if (r.pieces !== 1 || e || r.warnings.length || w > 240 || r.max[2] > 250) bad.push({ ...o, pieces: r.pieces, open: e, w: +w.toFixed(0), warn: r.warnings.length });
  }
  assert.deepEqual(bad, []);
});
