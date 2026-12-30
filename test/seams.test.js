import test from 'node:test'; import assert from 'node:assert/strict';
import { build, M3 } from './engine.js'; import { weld, openEdges } from '../src/solid.js';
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
