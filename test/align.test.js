import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { original } from '../src/original.js'; import { layout, ladderAt } from '../src/layout.js'; import { weld, openEdges } from '../src/solid.js';
import { symmetrize, twin, alignTo, spread, match, mirrorCopy, syncLinks, centerLine, mid } from '../src/align.js'; import { newId } from '../src/generate.js';
const tower = (id, x, o = {}) => ({ id, kind: 'tower', name: id, x, y: 0, base: 0, nx: 5, ny: 5, overhang: 4, deck: 40, hatch: null, ...o });
const doc = (...parts) => ({ v: 1, name: '', style: { finish: 'smooth', scale: 100, seed: 1 }, parts, features: [] });
/** true when the solid equals its own mirror image */
const isMirrored = (d, axis, c) => { const r = build(d, { keep: true }), m = r.manifold, q = m.mirror(axis === 'x' ? [1, 0, 0] : [0, 1, 0]).translate(axis === 'x' ? [2 * c, 0, 0] : [0, 2 * c, 0]); return m.subtract(q).volume() / m.volume(); };
test('twin ids come in pairs', () => { assert.equal(twin(twin('p3', 'x'), 'x'), 'p3'); assert.equal(twin(twin('p3', 'x'), 'y'), twin(twin('p3', 'y'), 'x')); });
for (const axis of ['x', 'y']) for (const from of [-1, 1]) test(`the original made symmetric, ${axis} from ${from}`, () => {
  const o = original(); o.parts.forEach(p => { p.hatch = null; }); const c = centerLine(o, axis), s = symmetrize(o, axis, c, from), r = build(s);
  assert.ok(isMirrored(s, axis, c) < .002); assert.equal(openEdges(weld(r.mesh)), 0); assert.equal(r.pieces, 1);
  assert.deepEqual(symmetrize(s, axis, c, from), s, 'doing it again changes nothing'); assert.deepEqual(new Set(symmetrize(s, axis, c, -from).parts.map(p => p.id)), new Set(s.parts.map(p => p.id)));
});
test('align, spread and match', () => {
  const d = doc(tower('a', 0), tower('b', 50, { nx: 7, y: 9 }), tower('c', 70, { deck: 60 })), [a, b, c] = d.parts, I = id => layout(d).parts.get(id);
  spread(d, [a, b, c], 'x'); assert.ok(Math.abs(I('b').body.x0 - I('a').body.x1 - (I('c').body.x0 - I('b').body.x1)) < .02);
  alignTo(d, a, [b, c], 'y', 0); assert.ok(Math.abs(mid(I('b'), 'y') - mid(I('a'), 'y')) < .02);
  const m = mid(I('b'), 'x'); match(d, a, [b, c], 'size'); match(d, a, [b, c], 'height'); assert.equal(b.nx, 5); assert.equal(c.deck, 40); assert.ok(Math.abs(mid(I('b'), 'x') - m) < .02);
  a.link = b.link = 'g'; b.deck = 77; b.nx = 6; syncLinks(d, b); assert.equal(a.deck, 77); assert.equal(a.nx, 6); assert.equal(c.deck, 40);
});
test('mirror copy brings doors and lean-tos along', () => {
  const o = original(), n = o.parts.length, f = o.features.length, ids = mirrorCopy(o, ['house'], 'x', 19.6, newId); assert.equal(ids.length, 1); assert.equal(o.parts.length, n + 2); assert.equal(o.features.length, f + 5);
  const h = layout(o).parts.get(ids[0]).body; assert.ok(Math.abs(h.x1 - 3.2) < .02); assert.equal(build(o).pieces, 1);
});
test('hipped roofs are closed, plain and shingled', () => { for (const [w, d] of [[18, 18], [30, 18]]) for (const stone of [false, true]) { const r = build(doc({ id: 'h', kind: 'house', x: 0, y: 0, base: 0, w, d, height: 50, ridge: 'peak', floor: null, hatch: null }), { stone }); assert.equal(openEdges(weld(r.mesh)), 0); assert.equal(r.pieces, 1); assert.ok(Math.abs(r.max[2] - 50) < .35, String(r.max[2])); } });
test('a ladder stops at the deck below it, even when a longer one would clear it', () => {
  const o = original(); o.parts.find(p => p.id === 'tower').y -= 8; const a = ladderAt(layout(o), o.features.find(f => f.kind === 'ladder')); assert.equal(a.foot, 36.8); });
