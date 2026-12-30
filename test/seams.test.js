import test from 'node:test'; import assert from 'node:assert/strict';
import { build, M3 } from './engine.js'; import { weld, openEdges } from '../src/solid.js';
import { layout, sideRect, stairsAt } from '../src/layout.js';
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
    const parts = [block('a', { nx: 9, ny: 9, deck: 24 }), ...low ? [block('b', { x: 0, y: -24, nx: 9, ny: 5, deck: low, bare: true })] : []], o = { id: 's', kind: 'stairs', host: 'a', side: low ? 'S' : 'N', u: way ? 0 : 5, w: 8, way }, d = { v: 1, name: 't', style: { finish: 'stone', seed, steps: true }, features: [o], parts };
    const r = build(d, { stone: true, keep: true }), a = stairsAt(layout(d), o), what = JSON.stringify({ way, low, seed }), f = a.f, P = a.poly.slice(1, -1); assert.equal(r.pieces, 1, what); assert.equal(openEdges(weld(r.mesh)), 0, what); assert.deepEqual(r.warnings, [], what);
    // just inside the outer side of each step, just under its top, from its front edge to the next step: no joint there, so the block is whole
    for (let k = 2; k + 1 < P.length; k++) if (Math.abs(P[k][1] - P[k + 1][1]) < 1e-6) {
      const [p, q] = [P[k][0], P[k + 1][0]].sort((x, y) => x - y), z = P[k][1], box = way ? sideRect(f, p + .1, q - .1, 7.85, 7.95) : sideRect(f, o.u + 3.85, o.u + 3.95, p + .1, q - .1), b = new M3.Manifold.cube([box.x1 - box.x0, box.y1 - box.y0, .3]).translate([box.x0, box.y0, z - .35]);
      const kept = r.manifold.intersect(b).volume() / b.volume(); assert.ok(kept > .97, `${what}, step at ${z.toFixed(1)}: ${kept.toFixed(2)}`);
    }
  }
});
