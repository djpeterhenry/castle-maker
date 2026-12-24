import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { generate } from '../src/generate.js'; import { weld, openEdges } from '../src/solid.js'; import { rng } from '../src/stone.js';
/** rough handling: move, stretch and re-side things at random, then check the solid is still closed */
export const rough = shard => test(`castles stay watertight after random edits ${shard + 1}/3`, () => {
  const bad = [];
  for (let s = 1 + shard; s <= 150; s += 3) {
    const doc = generate({ seed: s, type: s % 3 ? 'compact' : 'courtyard', size: 1 + s % 3, towers: s % 4, houses: s % 3 }), R = rng(s), pick = a => a[Math.floor(R() * a.length)], half = v => Math.round(v * 2) / 2;
    for (let k = 0; k < 6; k++) {
      const p = pick(doc.parts), f = pick(doc.features);
      if ('x' in p) { p.x = half(p.x + (R() - .5) * 24); p.y = half(p.y + (R() - .5) * 24); }
      if (p.kind === 'tower') { p.nx = Math.max(3, p.nx + pick([-1, 0, 1])); p.deck = Math.max(24, p.deck + Math.round((R() - .5) * 20)); p.hatch = pick([null, 'N', 'E', 'S', 'W']); }
      if (p.kind === 'house') { p.w = half(10 + R() * 25); p.ridge = pick(['x', 'y']); p.height = Math.round(45 + R() * 50); p.floor = pick(['deck', null]); }
      if (f) { f.side = pick(['N', 'E', 'S', 'W']); f.u = half((R() - .5) * 10); if (f.kind === 'opening') f.z = pick(['deck', 0, 15]); }
    }
    if (R() < .3) doc.style.slope = true;
    const r = build(doc, { stone: s % 4 === 0 }), e = openEdges(weld(r.mesh)); if (e || r.status !== 'NoError') bad.push({ s, open: e, stone: s % 4 === 0, status: r.status });
  }
  assert.deepEqual(bad, []);
});
