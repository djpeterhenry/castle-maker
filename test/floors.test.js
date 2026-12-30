import test from 'node:test'; import assert from 'node:assert/strict';
import { build, M3 } from './engine.js'; import { weld, openEdges } from '../src/solid.js'; import { second } from '../src/second.js'; import { FAMOUS } from '../src/famous.js'; import { generate } from '../src/generate.js'; import { layout, sideRect, stairsAt } from '../src/layout.js';
const paved = (d, floors = true) => { d = JSON.parse(JSON.stringify(d)); d.style.finish = 'stone'; d.style.floors = floors; return build(d, { stone: true, keep: true }); };
/** share of a deck, away from its walls, that is still there in a thin layer below the top */
const left = (r, i, down) => { const t = i.body, z = i.z1 - down, b = new M3.Manifold.cube([t.x1 - t.x0 - 9, t.y1 - t.y0 - 9, .02]).translate([t.x0 + 4.5, t.y0 + 4.5, z]); return r.manifold.intersect(b).volume() / b.volume(); };
test('paved floors are joints cut into level decks, and nothing changes below the top course', () => {
  for (const round of [undefined, true]) for (const bare of [undefined, true]) {
    const d = { v: 1, name: 't', style: { seed: 4 }, features: [], parts: [{ id: 'a', kind: 'tower', name: 'a', x: 0, y: 0, base: 0, nx: 8, ny: 8, overhang: 0, deck: 30, hatch: null, round, bare }] }, i = layout(d).parts.get('a'), off = paved(d, false), on = paved(d);
    assert.ok(on.max.every((v, k) => Math.abs(v - off.max[k]) < .01), 'same size'); assert.equal(on.pieces, 1); assert.equal(openEdges(weld(on.mesh)), 0);
    if (!round) { const top = left(on, i, .03), under = left(on, i, .33); assert.ok(top > .7 && top < .93, `slabs cover ${top.toFixed(2)}`); assert.ok(under > .999, 'joints are .3 deep'); assert.ok(left(off, i, .03) > .999); }
    const low = bare && !round ? 25.5 : 29.68, rest = m => m.volume() - m.intersect(new M3.Manifold.cube([200, 200, 30.04 - low]).translate([-50, -50, low])).volume(), gone = off.manifold.subtract(on.manifold), added = on.manifold.subtract(off.manifold);      // without battlements the floor reaches the edge, and the top course of the walls follows its joints
    assert.ok(gone.volume() > 40 && rest(gone) < .1, 'only at the deck'); assert.ok((bare && !round ? rest(added) : added.volume()) < .1, 'nothing added elsewhere');      // the clean-up at the end moves other surfaces by a hair
  }
});
test('every kind of castle can have paved floors', () => {
  const some = [1, 2, 3, 4].map(seed => generate({ seed, type: ['compact', 'rambling', 'courtyard', 'grand'][seed % 4], size: 4, height: 3, variety: 5 }, {}));
  for (const d of [second(), ...FAMOUS.filter(c => /Bodiam/.test(c.name)).map(c => c.make()), ...some]) { const r = paved(d); assert.equal(r.pieces, 1, d.name); assert.equal(openEdges(weld(r.mesh)), 0, d.name); assert.deepEqual(r.warnings, [], d.name); assert.ok(r.mesh.tags.length); }
});
test('stone stairs have joints across every step, outside and inside, any way they run', () => {
  for (const side of ['N', 'E', 'S', 'W']) for (const o of [{ way: 1 }, { way: -1 }, { way: 0 }, { way: 1, down: true }, { way: -1, down: true }]) {
    const what = JSON.stringify({ side, ...o }), q = { id: 's', kind: 'stairs', host: 'a', side, u: 0, w: 8, ...o }, d = (steps = false) => ({ v: 1, name: 't', style: { seed: 4, finish: 'stone', steps, floors: false }, features: [q], parts: [{ id: 'a', kind: 'tower', name: 'a', x: 0, y: 0, base: 0, nx: 9, ny: 9, overhang: 0, deck: 24, hatch: null }] });
    const off = build(d(), { stone: true, keep: true }), on = build(d(true), { stone: true, keep: true }), a = stairsAt(layout(d()), q), P = a.poly.slice(1, -1); assert.equal(on.pieces, 1, what); assert.equal(openEdges(weld(on.mesh)), 0, what); assert.deepEqual(on.warnings, [], what);
    let n = 0; for (let k = 0; k + 1 < P.length; k++) if (Math.abs(P[k][1] - P[k + 1][1]) < 1e-6) {      // a thin layer of each step, away from its sides
      const [p, e] = [P[k][0], P[k + 1][0]].sort((x, y) => x - y), n0 = a.down ? -a.n0 : 0, r = a.way ? sideRect(a.f, p + .7, e - .7, a.down ? n0 - 7 : 1, a.down ? n0 - 1 : 7) : sideRect(a.f, -3, 3, p + .7, e - .7), b = new M3.Manifold.cube([r.x1 - r.x0, r.y1 - r.y0, .1]).translate([r.x0, r.y0, P[k][1] - .15]), left = m => m.manifold.intersect(b).volume() / b.volume();
      if (r.x1 - r.x0 < .1 || r.y1 - r.y0 < .1) continue; if (left(off) < .99) continue; n++; assert.ok(left(on) > .8 && left(on) < .95, `${what}, step at ${P[k][1].toFixed(1)}: ${left(on).toFixed(2)}`);
    }
    assert.ok(n >= 6, `${what}: ${n} steps`);
  }
});
test('stone floors and stone stairs are on unless a castle says no', () => {
  const jobs = style => { const d = second(); d.style = { ...d.style, finish: 'stone', ...style }; const r = build(d, { stone: true, keep: true }); return r.manifold.volume(); }, on = jobs({});
  assert.equal(on, jobs({ floors: true, steps: true })); for (const s of [{ floors: false }, { steps: false }]) assert.ok(jobs(s) > on + 20, JSON.stringify(s));
});
