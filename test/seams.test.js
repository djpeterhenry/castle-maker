import test from 'node:test'; import assert from 'node:assert/strict';
import { build, M3 } from './engine.js'; import { weld, openEdges } from '../src/solid.js';
import { layout, sideOf, sideRect, stairsAt } from '../src/layout.js';
const block = (id, more) => ({ id, kind: 'tower', name: id, x: 0, y: 0, base: 0, nx: 6, ny: 6, overhang: 0, deck: 30, hatch: null, ...more });
/** how much is carved away from a thin slab of wall just behind the face y = 0 */
const carved = (castle, x0, x1, z0, z1) => { const b = new M3.Manifold.cube([x1 - x0, .3, z1 - z0]).translate([x0, .02, z0]); return 1 - castle.intersect(b).volume() / b.volume(); };
test('stones run on where walls of two parts lie in one plane', () => {
  for (const seed of [1, 2, 3, 4, 5]) for (const low of [30, 24, 19.5]) {
    const d = { v: 1, name: 't', style: { finish: 'stone', seed }, features: [], parts: [block('a'), block('b', { x: 30, deck: low, bare: low === 19.5 })] }, r = build(d, { stone: true, keep: true });
    assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0);
    for (const seam of [30, 33.2]) for (let z = 1; z < low - 5; z += .5) { const a = carved(r.manifold, seam - .012, seam - .002, z, z + .5), b = carved(r.manifold, seam + .002, seam + .012, z, z + .5); assert.ok(Math.abs(a - b) < .25, `seed ${seed}, deck ${low}, x ${seam}, z ${z}: ${a.toFixed(2)} and ${b.toFixed(2)}`); }
  }
});
test('the slopes under two overhangs side by side are laid as one, with no stone longer than the rest', () => {
  for (const nx of [6, 7]) for (const side of ['x', 'y']) for (const seed of [1, 2, 3, 4]) {
    const o = { overhang: 3.6 }, far = side === 'x' ? { x: (nx - 1) * 6 } : { y: (nx - 1) * 6 }, make = parts => ({ v: 1, name: 't', style: { finish: 'stone', slope: true, seed }, features: [], parts });
    const two = build(make([block('a', { nx, ny: nx, ...o }), block('b', { nx, ny: nx, ...o, ...far })]), { stone: true, keep: true }); assert.equal(two.pieces, 1); assert.equal(openEdges(weld(two.mesh)), 0); assert.deepEqual(two.warnings, []);
    // a thin bar along the upper course, just inside its face: the joints cut it into one piece per stone
    const total = (2 * nx - 2) * 6 + 3.2 - 7.2, z = 30 - 2.4 - .5, size = side === 'x' ? [total, .06, .06] : [.06, total, .06], at = side === 'x' ? [0, -2.91, z - .03] : [-2.91, 0, z - .03];
    const lens = c => c.intersect(new M3.Manifold.cube(size).translate(at)).decompose().map(m => { const b = m.boundingBox(), k = side === 'x' ? 0 : 1; return b.max[k] - b.min[k]; });
    const got = lens(two.manifold); assert.ok(got.length > 5, `joints: ${got.length}`); assert.ok(Math.max(...got) < 7, `${nx} ${side} ${seed}: a stone of ${Math.max(...got).toFixed(1)} mm`);
  }
});
test('with stone stairs, every step is a course of the walls it meets and its end is one block', () => {
  for (const way of [1, -1, 0]) for (const low of [undefined, 12]) for (const seed of [1, 2, 3]) {
    const parts = [block('a', { nx: 9, ny: 9, deck: 24 }), ...low ? [block('b', { x: 0, y: -24, nx: 9, ny: 5, deck: low, bare: true })] : []], o = { id: 's', kind: 'stairs', host: 'a', side: low ? 'S' : 'N', u: way ? 0 : 5, w: 8, way }, d = { v: 1, name: 't', style: { finish: 'stone', seed, steps: true, floors: false }, features: [o], parts };
    const r = build(d, { stone: true, keep: true }), a = stairsAt(layout(d), o), what = JSON.stringify({ way, low, seed }), f = a.f, P = a.poly.slice(1, -1); assert.equal(r.pieces, 1, what); assert.equal(openEdges(weld(r.mesh)), 0, what); assert.deepEqual(r.warnings, [], what);
    // just inside the outer side of each step, just under its top, from its front edge to the next step: no joint there, so the block is whole
    for (let k = 2; k + 1 < P.length; k++) if (Math.abs(P[k][1] - P[k + 1][1]) < 1e-6) {
      const [p, q] = [P[k][0], P[k + 1][0]].sort((x, y) => x - y), z = P[k][1], box = way ? sideRect(f, p + .1, q - .1, 7.85, 7.95) : sideRect(f, o.u + 3.85, o.u + 3.95, p + .1, q - .1), b = new M3.Manifold.cube([box.x1 - box.x0, box.y1 - box.y0, .3]).translate([box.x0, box.y0, z - .35]);
      const kept = r.manifold.intersect(b).volume() / b.volume(); assert.ok(kept > .97, `${what}, step at ${z.toFixed(1)}: ${kept.toFixed(2)}`);
    }
  }
});
test('along the edge of a paved ledge or a landing, the joints on top carry on down the side', () => {
  /** middles of the gaps along a thin bar */
  const gaps = (m, size, at, k) => { const p = m.intersect(new M3.Manifold.cube(size).translate(at)).decompose().map(q => { const b = q.boundingBox(); return [b.min[k], b.max[k]]; }).sort((a, b) => a[0] - b[0]); return p.slice(1).map((q, i) => (q[0] + p[i][1]) / 2); };
  const same = (top, side, what) => { assert.ok(top.length, what); assert.equal(side.length, top.length, `${what}: ${top.map(v => v.toFixed(1))} and ${side.map(v => v.toFixed(1))}`); top.forEach((v, i) => assert.ok(Math.abs(v - side[i]) < .3, `${what}: ${v.toFixed(2)} and ${side[i].toFixed(2)}`)); };
  for (const seed of [1, 2, 3, 4]) for (const [nx, ny] of [[9, 4], [5, 8]]) {
    const r = build({ v: 1, name: 't', style: { finish: 'stone', seed, floors: true }, features: [], parts: [block('a', { nx, ny, deck: 20, bare: true })] }, { stone: true, keep: true }), m = r.manifold, X = (nx - 1) * 6 + 3.2, Y = (ny - 1) * 6 + 3.2;
    for (const [what, k, off] of [['south', 0, 0], ['north', 0, Y], ['west', 1, 0], ['east', 1, X]]) {
      const bar = (d, z) => { const n = off ? off - d - .02 : d; return k ? gaps(m, [.02, Y, .02], [n, 0, z], 1) : gaps(m, [X, .02, .02], [0, n, z], 0); }; same(bar(.7, 19.85), bar(.3, 18.7), `seed ${seed}, ${nx} by ${ny}, ${what}`);
    }
  }
  for (const seed of [1, 2, 3, 4]) { const q = { id: 's', kind: 'stairs', host: 'a', side: 'S', u: 0, w: 12, way: 1 }, d = { v: 1, name: 't', style: { finish: 'stone', seed, steps: true, floors: false }, features: [q], parts: [block('a', { nx: 11, deck: 24 })] }, m = build(d, { stone: true, keep: true }).manifold, a = stairsAt(layout(d), q), end = sideOf(a.h.top, 'S').mid + a.gate[1]; same(gaps(m, [.02, 11.9, .02], [end - .8, -11.95, 23.85], 1), gaps(m, [.02, 11.9, .02], [end - .3, -11.95, 22.7], 1), `landing, seed ${seed}`); }
});
test('stairs down start with a course too: the edge of the deck above the first step, with the joints of its floor', () => {
  let n = 0;
  for (const floors of [true, false]) for (const seed of [1, 2, 3]) for (const side of ['N', 'E', 'S', 'W']) for (const way of [1, -1]) {
    const q = { id: 's', kind: 'stairs', host: 'a', side, u: 0, w: 9, way, down: true }, d = { v: 1, name: 't', style: { finish: 'stone', seed, steps: true, floors }, features: [q], parts: [block('a', { nx: 10, ny: 10, deck: 24 })] }, what = JSON.stringify({ floors, seed, side, way });
    const r = build(d, { stone: true, keep: true }), a = stairsAt(layout(d), q), end = a.poly[0][0] - way * .3; assert.equal(r.pieces, 1, what); assert.equal(openEdges(weld(r.mesh)), 0, what);
    /** middles of the gaps along the edge, `back` behind it and `down` below the deck */
    const gaps = (back, down) => { const b = sideRect(a.f, ...[end + way * back, end + way * (back + .02)].sort((x, y) => x - y), -a.n0 - 8.95, -a.n0 - .05), k = b.x1 - b.x0 > 1 ? 0 : 1, p = r.manifold.intersect(new M3.Manifold.cube([b.x1 - b.x0, b.y1 - b.y0, .02]).translate([b.x0, b.y0, 24 - down])).decompose().map(m => { const q = m.boundingBox(); return [q.min[k], q.max[k]]; }).sort((x, y) => x[0] - y[0]); return p.slice(1).map((q, i) => (q[0] + p[i][1]) / 2); };
    const e = sideRect(a.f, 0, 1, -a.n0 - 9, -a.n0), [lo, hi] = a.f.ax ? [e.y0, e.y1] : [e.x0, e.x1], face = gaps(.2, 1.2); if (!floors) { assert.ok(face.length, what); continue; }
    const top = gaps(.35, .1).filter(v => Math.min(Math.abs(v - lo), Math.abs(v - hi)) > .8 || face.some(w => Math.abs(v - w) < .3)); n += face.length;      // a joint right at a corner stays on top assert.equal(face.length, top.length, `${what}: ${top.map(v => v.toFixed(1))} and ${face.map(v => v.toFixed(1))}`); face.forEach((v, i) => assert.ok(Math.abs(v - top[i]) < .3, what));
  }
  assert.ok(n > 12, `${n} joints`);
});
