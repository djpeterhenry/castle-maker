import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { generate, addAt, WINDOW, SLIT, DOOR, DECKDOOR } from '../src/generate.js'; import { SIDES, layout, openingAt } from '../src/layout.js'; import { weld, openEdges } from '../src/solid.js';
test('a window goes where the wall was clicked, and the next one beside or above it', () => {
  const doc = { v: 1, name: 't', style: { finish: 'smooth' }, features: [], parts: [{ id: 'a', kind: 'tower', name: 'a', x: 0, y: 0, base: 0, nx: 8, ny: 8, overhang: 3, deck: 50, hatch: null }] }, h = doc.parts[0];
  const a = addAt(doc, h, 'E', { ...WINDOW }, { u: 6, z: 30 }); assert.equal(a.u, 6); assert.ok(Math.abs(a.z + a.h / 2 - 30) < .11);
  const b = addAt(doc, h, 'E', { ...WINDOW }, { u: 6, z: 30 }); assert.equal(b.z, a.z); assert.ok(Math.abs(b.u - a.u) >= 8);
  for (let k = 0; k < 40; k++) addAt(doc, h, 'E', { ...SLIT }, { u: 0, z: 20 }); assert.equal(addAt(doc, h, 'E', { ...WINDOW }, { u: 0, z: 20 }), null, 'a full wall says no');
  const r = build(doc); assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0);
});
test('openings added anywhere on generated castles stay clear of each other and build cleanly', () => {
  let n = 0;
  for (let seed = 1; seed <= 16; seed++) {
    const doc = generate({ seed, type: ['compact', 'rambling', 'courtyard', 'grand'][seed % 4], size: 3, height: 1 + seed % 6, variety: 5 }, { slope: seed % 2 === 0 });
    for (const p of [...doc.parts]) if (p.kind !== 'yard') for (const s of SIDES) for (const K of [WINDOW, SLIT, DOOR, DECKDOOR]) if (addAt(doc, p, s, { ...K }, { u: seed % 7 - 3, z: 8 + seed })) n++;
    const r = build(doc), L = layout(doc); assert.equal(r.pieces, 1, `seed ${seed}: ${r.pieces} pieces`); assert.equal(openEdges(weld(r.mesh)), 0); assert.equal(r.warnings.length, 0); for (const f of doc.features) if (f.kind === 'opening') assert.ok(openingAt(L, f));
  }
  assert.ok(n > 300, `${n} added`);
});
test('the preview on a copy lands exactly where the real thing does, one answer per wall', async () => {
  const { addHere, wallsOf } = await import('../src/generate.js'), { FAMOUS } = await import('../src/famous.js'); let put = 0, none = 0;
  for (const name of ['Bodiam Castle', 'Eltz Castle', 'Dover Castle']) for (const what of ['window', 'slit', 'door', 'gate', 'deckdoor', 'ladder']) for (const at of [{ side: 'S', u: 3, z: 20 }, { side: 'all', u: 0, z: null }]) {
    const doc = FAMOUS.find(c => c.name === name).make(), parts = doc.parts.filter(p => p.kind === 'tower' || p.kind === 'house').slice(0, 4), copy = JSON.parse(JSON.stringify(doc)), n = doc.features.length, seen = addHere(copy, parts, what, at); assert.equal(doc.features.length, n);
    const real = addHere(doc, parts, what, at); const place = t => [t.p.id, t.side, t.o && { ...t.o, id: 0 }]; assert.deepEqual(seen.map(place), real.map(place)); assert.equal(doc.features.length - n, real.filter(t => t.o).length);
    if (what !== 'ladder') assert.equal(real.length, parts.reduce((k, p) => k + wallsOf(p, at.side).length, 0)); put += real.filter(t => t.o).length; none += real.filter(t => !t.o).length;
  }
  console.log({ put, none }); assert.ok(put > 50 && none > 5);
});
