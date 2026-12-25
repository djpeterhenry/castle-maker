import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { generate } from '../src/generate.js'; import { weld, openEdges } from '../src/solid.js'; import { layout, hits, inside } from '../src/layout.js';
for (const shard of [0, 1, 2]) test(`castles with round towers are watertight, in one piece, and fit the plate ${shard + 1}/3`, () => {
  const bad = []; let round = 0, cones = 0;
  for (let s = 1 + shard; s <= 90; s += 3) {
    const o = { seed: s, type: ['compact', 'rambling', 'courtyard', 'grand'][s % 4], size: 1 + (s * 3) % 10, height: 1 + (s * 7) % 10, variety: (s * 5) % 11, symmetric: s % 5 === 3, round: s % 2 ? 'round' : 'mixed' }, doc = generate(o, { slope: s % 7 === 0 }); assert.deepEqual(generate(o, { slope: s % 7 === 0 }), doc);
    const r = build(doc, { stone: s % 15 === 0 }), e = openEdges(weld(r.mesh)), w = Math.max(r.max[0] - r.min[0], r.max[1] - r.min[1]); round += doc.parts.filter(p => p.round).length; cones += doc.parts.filter(p => p.ridge === 'cone').length;
    if (r.pieces !== 1 || e || r.warnings.length || w > 240 || r.max[2] > 250) bad.push({ ...o, pieces: r.pieces, open: e, w, warn: r.warnings.length });
  }
  console.log({ round, cones }); assert.deepEqual(bad, []); assert.ok(round > 40 && cones > 5);
});
const one = (part, features = []) => ({ v: 1, name: 't', style: { finish: 'stone', slope: true, scale: 100, seed: 3 }, parts: [part], features });
const drum = { id: 'a', kind: 'tower', name: 'Tower', x: 0, y: 0, base: 0, nx: 6, ny: 6, overhang: 3.6, deck: 50, round: true };
test('stones go all the way around a round tower, also beside a window', () => {
  const plain = build(one(drum), { stone: true }), cut = build(one(drum, [{ id: 'f', kind: 'opening', host: 'a', side: 'S', u: 0, z: 14, w: 5, h: 9, arch: true }]), { stone: true });
  // what is left of the original, uncarved face: the carving should leave next to nothing
  const left = r => { const { pos, tri, face, tags } = r.mesh; let a = 0; for (let t = 0; t < tri.length; t += 3) { if (tags[face[t / 3]].mat !== 'wall') continue; const v = [0, 1, 2].map(k => pos.subarray(tri[t + k] * 3, tri[t + k] * 3 + 3)); if (v.some(p => p[2] < .5 || p[2] > 43 || Math.hypot(p[0] - 13, p[1] - 13) < 12.9)) continue; const u = [0, 1, 2].map(k => v[1][k] - v[0][k]), w = [0, 1, 2].map(k => v[2][k] - v[0][k]); a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return a; };
  console.log('uncarved mm2', left(plain).toFixed(2), left(cut).toFixed(2)); assert.ok(left(plain) < 5 && left(cut) < 5);
});
test('round footprints meet and contain things as circles, not squares', () => {
  const c = { x0: 0, x1: 20, y0: 0, y1: 20, round: 64 }; assert.ok(!hits(c, { x0: 18, x1: 30, y0: 18, y1: 30 })); assert.ok(hits(c, { x0: 18, x1: 30, y0: 8, y1: 12 })); assert.ok(!inside({ x0: 1, x1: 19, y0: 1, y1: 19 }, c)); assert.ok(inside({ x0: 5, x1: 15, y0: 5, y1: 15 }, c));
});
test('a cone keeps its height, and a hanging turret narrows to a point below', () => {
  const r = build(one({ id: 'a', kind: 'house', name: 'T', x: 0, y: 0, base: 30, hang: true, solid: true, w: 10, d: 10, height: 60, ridge: 'cone', pitch: 2 })); assert.ok(Math.abs(r.max[2] - 60) < .05 && Math.abs(r.min[2] - 25) < .05); const i = layout(one({ id: 'a', kind: 'house', x: 0, y: 0, base: 0, w: 10, d: 10, height: 60, ridge: 'cone', pitch: 2 })).parts.get('a'); assert.equal(i.z1, 50);
});

test('the foot of anything hanging tapers from its full width, with no flat ledge', () => {
  const parts = { cone: { kind: 'house', solid: true, w: 10, d: 10, height: 60, ridge: 'cone', pitch: 2 }, square: { kind: 'house', solid: true, w: 10, d: 10, height: 60, ridge: 'peak' }, drum: { kind: 'tower', nx: 4, ny: 4, round: true, overhang: 0, deck: 50 }, block: { kind: 'tower', nx: 4, ny: 4, overhang: 0, deck: 50 } };
  for (const [name, p] of Object.entries(parts)) { const { pos, tri } = build(one({ id: 'a', name, x: 0, y: 0, base: 30, hang: true, ...p })).mesh; let flat = 0;
    for (let i = 0; i < tri.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => pos.slice(tri[i + k] * 3, tri[i + k] * 3 + 3)), u = b.map((v, k) => v - a[k]), v = c.map((w, k) => w - a[k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); if (l > 1e-6 && n[2] / l < -.95 && Math.max(a[2], b[2], c[2]) < 32) flat += l / 2; }
    assert.ok(flat < .5, `${name}: ${flat.toFixed(1)} mm2 of flat underside`); }
});
