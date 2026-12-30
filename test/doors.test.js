import test from 'node:test'; import assert from 'node:assert/strict';
import { build, start, finish, sweep, M3 } from './engine.js'; import { weld, openEdges } from '../src/solid.js'; import { layDoors } from '../src/export.js';
const K = { swing: [13.2, 12.4], flip: [24, 17] };
const make = (door, { scale = 100, side = 'S', hinge = 1, bottom, u = 0, stone = false, z = 0, more = [] } = {}) => { const k = 100 / scale, [w, h] = K[door].map(v => v * k); return { v: 1, name: 't', style: { finish: stone ? 'stone' : 'smooth', scale, seed: 5, bottom }, features: [{ id: 'd', kind: 'opening', name: 'Door', host: 'a', side, u, z, w, h, arch: false, door, hinge }, ...more], parts: [{ id: 'a', kind: 'tower', name: 'a', x: 0, y: 0, base: 0, nx: 10, ny: 10, overhang: 0, deck: 48, hatch: null }] }; };
test('doors hang free, open, and stay the same real size at every scale', () => {
  for (const door of ['swing', 'flip']) { let flat = null; for (const scale of [75, 100, 110, 160]) for (const side of ['N', 'E', 'S', 'W']) for (const hinge of door === 'swing' ? [1, -1] : [1]) {
    const what = `${door} ${scale} ${side} ${hinge}`, s = start(make(door, { scale, side, hinge, bottom: scale !== 100 }), false), v = sweep(s.hung[0], s.m, m => m, [0, 15, 45, 75]), r = finish(s); assert.deepEqual(r.warnings, [], what); assert.ok(Math.max(...v) < .01, `${what}: overlap ${v.map(x => x.toFixed(3))}`);
    const inward = sweep(s.hung[0], build(make(door, { scale, side, hinge }), { keep: true }).manifold, m => m, [-8]); assert.ok(inward[0] > .3, `${what}: stopped from swinging inward`);
    assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0); const d = r.doors[0]; for (const q of [d.shut, d.open, d.flat]) assert.equal(openEdges(weld(q)), 0);
    const size = [0, 1, 2].map(k => { const c = [...d.flat.pos].filter((_, i) => i % 3 === k); return Math.max(...c) - Math.min(...c); }); flat ??= size; size.forEach((x, k) => assert.ok(Math.abs(x - flat[k]) < .01, `${what} ${size}`)); let z = Infinity; for (let i = 2; i < d.flat.pos.length; i += 3) z = Math.min(z, d.flat.pos[i]); assert.ok(Math.abs(z) < 1e-4);
    const m = weld(d.flat); let vol = 0; for (let i = 0; i < m.tri.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => m.pos.subarray(m.tri[i + k] * 3, m.tri[i + k] * 3 + 3)); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } assert.ok(vol > 100, `${what}: right side out, ${vol}`);
  } }
});
test('hinge holes are closed all around, in stone too', () => {
  for (const door of ['swing', 'flip']) for (const stone of [false, true]) for (const hinge of [1, -1]) {
    const d = make(door, { stone, hinge, bottom: true }), s = start(d, stone), q = s.hung[0], castle = build(d, { stone, keep: true }).manifold, put = m => m.transform(q.M);
    for (const [r, z0, z1] of [[1.25, -1.1, -.6], [1.4, q.H + .3, q.H + 1.7]]) { const ring = put(M3.Manifold.cylinder(z1 - z0, r + .3, r + .3, 48).subtract(M3.Manifold.cylinder(z1 - z0, r + .02, r + .02, 48)).translate([0, 0, z0])), full = ring.volume(), got = ring.intersect(castle).volume(); assert.ok(got > full * .985, `${door} ${stone} ${hinge} at ${z0}: ${(got / full).toFixed(3)}`); }
  }
});
test('a door says why it does not fit, or cannot open', () => {
  const small = make('swing'); small.features[0].w = 9; assert.match(build(small).warnings[0].text, /at least 13/); assert.equal(build(small).doors.length, 0);
  const side = make('swing', { u: 21 }); assert.match(build(side).warnings[0].text, /more wall/);
  const shut = make('swing'); shut.parts.push({ id: 'b', kind: 'yard', x: 10, y: -6, w: 40, d: 7, h: 12 }); assert.match(build(shut).warnings[0].text, /in the way/);
});
test('doors are laid out side by side without touching', () => { const r = build(make('swing', { more: ['N', 'E', 'W'].map((side, k) => ({ id: 'e' + k, kind: 'opening', name: 'x', host: 'a', side, u: 0, z: 0, w: 13.2, h: 14 + k, arch: false, door: 'swing' })) })), m = layDoors(r.doors); assert.equal(openEdges(m.castle), 0); const p = new M3.Manifold(new M3.Mesh({ numProp: 3, vertProperties: m.castle.pos, triVerts: m.castle.tri })); assert.equal(p.decompose().length, 4); });
test('working doors added on generated castles fit and open', async () => {
  const { generate, addHere } = await import('../src/generate.js'), { SIDES } = await import('../src/layout.js'); let n = 0;
  for (let seed = 1; seed <= 14; seed++) { const scale = [100, 75, 140][seed % 3], d = generate({ seed, type: ['compact', 'rambling', 'courtyard', 'grand'][seed % 4], size: 4, height: 4, variety: 4 }, { scale }); d.style.bottom = seed % 2 === 0 || undefined;
    for (const p of [...d.parts]) for (const what of ['swing', 'flip']) for (const z of [null, 45]) n += addHere(d, [p], what, { side: SIDES[seed % 4], u: 0, z }).filter(t => t.o).length;
    const r = build(d); assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0); assert.deepEqual(r.warnings.map(w => w.text), [], `seed ${seed}`); }
  console.log(n, 'doors'); assert.ok(n > 30);
});
