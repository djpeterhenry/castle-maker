import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { weld, openEdges } from '../src/solid.js'; import { layout, stairsAt } from '../src/layout.js';
const block = (more = {}) => ({ id: 'a', kind: 'tower', name: 'a', x: 0, y: 0, base: 0, nx: 8, ny: 8, overhang: 0, deck: 24, hatch: null, ...more });
const castle = (parts, features, style = {}) => ({ v: 1, name: 't', style: { finish: 'smooth', slope: false, scale: 100, seed: 3, ...style }, parts, features });
const whole = (d, what) => { let r; for (const stone of [false, true]) { r = build(d, { stone }); assert.equal(r.status, 'NoError', what); assert.equal(r.pieces, 1, `${what}: ${r.pieces} pieces`); assert.equal(openEdges(weld(r.mesh)), 0, what); assert.deepEqual(r.warnings, [], what); } return r; };
/** flat area facing down, above the plate */
const under = ({ mesh: { pos, tri } }, ok = () => true) => { let a = 0; for (let i = 0; i < tri.length; i += 3) { const v = [0, 1, 2].map(k => pos.subarray(tri[i + k] * 3, tri[i + k] * 3 + 3)); if (v.some(q => Math.abs(q[2] - v[0][2]) > .001) || v[0][2] < .1 || !ok(v)) continue; const s = ((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) / 2; if (s < 0) a -= s; } return a; };

test('stairs climb along a wall or straight at it, from the ground or a lower deck, and open the battlements', () => {
  for (const side of ['N', 'E', 'S', 'W']) for (const way of [1, -1, 0]) for (const overhang of [0, 3.6]) {
    const d = castle([block({ overhang })], [{ id: 's', kind: 'stairs', host: 'a', side, u: 0, w: 7, way }]), a = stairsAt(layout(d), d.features[0]), plain = build(castle([block({ overhang })], [])), r = whole(d, `${side} ${way} ${overhang}`);
    assert.equal(a.foot, 0); assert.equal(a.z0, 0); assert.ok(r.volume > plain.volume); assert.ok(r.mesh.tags.some(t => t.feat === 's' && t.mat === 'step'));
    assert.ok(Math.abs(under(build(d)) - under(plain)) < (overhang ? 200 : 1), 'nothing hangs in the air');
  }
  const low = { id: 'b', kind: 'tower', name: 'b', x: 40, y: 0, base: 0, nx: 6, ny: 8, overhang: 0, deck: 12, bare: true, hatch: null }, d = castle([block(), low], [{ id: 's', kind: 'stairs', host: 'a', side: 'E', u: 0, w: 7, way: 0 }]); assert.equal(stairsAt(layout(d), d.features[0]).foot, 12); whole(d, 'from a ledge');
  const t = castle([{ ...block({ nx: 6, ny: 6 }), round: true }], [{ id: 's', kind: 'stairs', host: 'a', side: 'S', u: 0, w: 6, way: 1 }]); assert.equal(stairsAt(layout(t), t.features[0]).way, 0); whole(t, 'round');
});
test('stairs down from a deck, with a way out at the foot', () => {
  for (const side of ['N', 'E', 'S', 'W']) for (const way of [1, -1]) for (const bottom of [false, true]) { const d = castle([block()], [{ id: 's', kind: 'stairs', down: true, host: 'a', side, u: 0, w: 7, way }], { bottom }); whole(d, `${side} ${way} ${bottom}`); }
  const d = castle([block({ nx: 3, ny: 3, overhang: 3 })], [{ id: 's', kind: 'stairs', down: true, host: 'a', side: 'N', u: 0, w: 7, way: 1 }]); assert.equal(build(d).warnings.length, 1, 'too small');
});
test('a closed bottom is flat, and no ceiling is wider than prints well', () => {
  for (const n of [4, 7, 10, 14]) for (const scale of [75, 100, 150]) {
    const f = ['N', 'E', 'S', 'W'].map((side, k) => ({ id: 'd' + k, kind: 'opening', host: 'a', side, u: 0, z: 0, w: 6, h: 9, arch: false })), d = castle([block({ nx: n, ny: n })], f, { bottom: true, scale }), r = whole(d, `${n} ${scale}`), { pos, tri } = r.mesh, w = (n - 1) * 6 + 3.2;
    let a = 0; for (let i = 0; i < tri.length; i += 3) { const v = [0, 1, 2].map(k => pos.subarray(tri[i + k] * 3, tri[i + k] * 3 + 3)); if (v.every(q => Math.abs(q[2]) < .001)) a -= ((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) / 2; } assert.ok(Math.abs(a / w / w - 1) < .06, `${n} ${scale}: ${a} of ${w * w}`);
  }
});
test('cannons stand in windows without floating, on straight and round walls', () => {
  for (const round of [undefined, true]) for (const side of ['N', 'E', 'S', 'W']) for (const r of [1.4, 1.9, 2.6]) { const d = castle([block({ round })], [{ id: 'c', kind: 'cannon', host: 'a', side, u: round ? 4 : 5, z: 9, r }]), q = whole(d, `${round} ${side} ${r}`); assert.ok(q.mesh.tags.some(t => t.mat === 'iron' && t.feat === 'c')); }
});
test('stairs and cannons added anywhere on generated castles build cleanly', async () => {
  const { generate, addHere } = await import('../src/generate.js'), { SIDES } = await import('../src/layout.js'); let n = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const d = generate({ seed, type: ['compact', 'rambling', 'courtyard', 'grand'][seed % 4], size: 3, height: 1 + seed % 5, variety: 5 }, { slope: seed % 2 === 0 }); if (seed % 3 === 0) d.style.bottom = true;
    for (const p of d.parts.filter(p => p.kind === 'tower' || p.kind === 'house')) addHere(d, [p], ['stairs', 'cannon', 'down'][n++ % 3], { side: SIDES[seed % 4], u: 0, z: 12 });
    const r = build(d, { stone: seed % 4 === 0 }); assert.equal(r.pieces, 1, `seed ${seed}: ${r.pieces} pieces`); assert.equal(openEdges(weld(r.mesh)), 0); assert.deepEqual(r.warnings, []); assert.ok(d.features.some(f => f.kind === 'stairs' || f.kind === 'cannon'));
  }
});
test('mirroring turns stairs around', async () => {
  const { symmetrize } = await import('../src/align.js'), d = castle([block({ nx: 14 })], [{ id: 's', kind: 'stairs', host: 'a', side: 'S', u: -15, w: 7, way: 1 }]), m = symmetrize(d, 'x', layout(d).parts.get('a').body.x1 / 2); assert.deepEqual(m.features.map(f => [f.u, f.way]), [[-15, 1], [15, -1]]);
});
