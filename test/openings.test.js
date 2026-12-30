import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { generate, addHere } from '../src/generate.js'; import { SIDES, layout, openingAt } from '../src/layout.js'; import { weld, openEdges } from '../src/solid.js';
import { SHAPES, FILLS, shapeOf, fillOf, kindOf, kindFor, remember, setShape, setFill, setInside } from '../src/openings.js';
const tower = (more = {}) => ({ id: 'a', kind: 'tower', name: 'a', x: 0, y: 0, base: 0, nx: 10, ny: 10, overhang: 0, deck: 48, hatch: null, ...more }), castle = (parts, features = []) => ({ v: 1, name: 't', style: { finish: 'smooth', scale: 100 }, parts, features });
const sound = (d, what) => { const r = build(d); assert.equal(r.pieces, 1, what); assert.equal(openEdges(weld(r.mesh)), 0, what); assert.deepEqual(r.warnings, [], what); };
const one = (d, kind, at) => addHere(d, [d.parts[0]], kind, { side: 'S', u: 6, z: 25, ...at })[0].o;
test('an opening turns into any other kind and back, where it is', () => {
  const kinds = [...SHAPES, ...FILLS.slice(1)].map(k => k[0]);
  for (const a of kinds) for (const b of kinds) {
    const d = castle([tower()]), o = one(d, a), id = o.id; assert.equal(kindOf(o), a); const was = JSON.stringify(o), v = FILLS.some(f => f[0] === b) ? setFill(d, o, b) : (setFill(d, o, '') || setShape(d, o, b)); assert.equal(v, '', `${a} to ${b}`);
    assert.equal(kindOf(o), b, `${a} to ${b}`); assert.equal(o.id, id); assert.equal(o.u, 6); assert.equal(d.features.length, 1); sound(d, `${a} to ${b}`); if (a === b) assert.equal(JSON.stringify(o), was);
  }
  for (const a of ['window', 'slit', 'door', 'gate']) for (const f of ['swing', 'flip', 'cannon']) { const d = castle([tower()]), o = one(d, a), was = { ...o }; assert.equal(setFill(d, o, f), ''); assert.equal(setFill(d, o, ''), ''); for (const k of ['w', 'h', 'arch', 'name', 'u']) assert.equal(o[k], was[k], `${a} ${f} ${k}`); assert.ok(Math.abs((o.z || 0) - (was.z || 0)) < .2 || a === 'door' || a === 'gate'); assert.equal(shapeOf(o), a); }
});
test('a filled window stays up in the wall, and a typed name stays', () => { const d = castle([tower()]), o = one(d, 'window'); o.name = 'Mine'; assert.equal(setFill(d, o, 'flip'), ''); assert.ok(o.z > 10); assert.equal(o.name, 'Mine'); });
test('where there is no room nothing changes, and it says why', () => {
  const d = castle([tower({ round: true })]), o = one(d, 'window', { u: 0 }), was = JSON.stringify(d); assert.match(setFill(d, o, 'swing'), /straight wall/); assert.equal(JSON.stringify(d), was);
  const n = castle([tower({ nx: 3, ny: 3 })]), p = one(n, 'slit', { u: 0 }), then = JSON.stringify(n); assert.ok(setFill(n, p, 'flip')); assert.equal(JSON.stringify(n), then);
});
test('near the ground or a deck a new opening is a doorway, higher up a window', () => {
  remember({ kind: 'opening', z: 0, w: 6, h: 9 }); remember({ kind: 'opening', z: 20, w: 5, h: 5.6 });      // as when the app opens
  const d = castle([tower(), { ...tower({ id: 'b', nx: 6, ny: 10, x: 54, deck: 24 }) }]), h = d.parts[0], k = (side, z, picked) => kindFor(d, 'opening', h, { side, u: 0, z }, picked);
  assert.equal(k('S', 3), 'door'); assert.equal(k('S', 20), 'window'); assert.equal(k('S', null), 'window'); assert.equal(k('E', 28), 'door'); assert.equal(k('E', 40), 'window'); assert.equal(k('S', 20, { kind: 'cannon', r: 1.8, z: 9 }), 'cannon');
  const o = addHere(d, [h], 'door', { side: 'E', u: 0, z: 28 })[0].o; assert.equal(o.z, 'deck'); sound(d, 'deck door'); assert.equal(setShape(d, o, 'window'), ''); assert.ok(openingAt(layout(d), o).z0 > 24 + 3); sound(d, 'window over a deck');
});
test('stairs move inside and out again', () => { const d = castle([tower({ deck: 24 })]), o = one(d, 'stairs', { u: 0 }); assert.ok(!o.down); assert.equal(setInside(d, o, true), ''); assert.ok(o.down); assert.equal(o.name, 'Stairs down'); sound(d, 'in'); assert.equal(setInside(d, o, false), ''); assert.ok(!o.down); sound(d, 'out'); });
test('changing openings all over generated castles leaves them sound', () => {
  let yes = 0, no = 0; for (let seed = 1; seed <= 12; seed++) { const d = generate({ seed, type: ['compact', 'rambling', 'courtyard', 'grand'][seed % 4], size: 3, height: 3, variety: 5 }, {});
    d.features.filter(f => f.kind === 'opening').forEach((o, n) => { const k = (n + seed) % 7, was = JSON.stringify(d), why = k < 4 ? setShape(d, o, SHAPES[k][0]) : setFill(d, o, FILLS[k - 3][0]); if (why) { no++; assert.equal(JSON.stringify(d), was); } else yes++; }); sound(d, `seed ${seed}`); }
  console.log({ yes, no }); assert.ok(yes > 60);
});
