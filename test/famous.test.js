import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { FAMOUS } from '../src/famous.js'; import { weld, openEdges } from '../src/solid.js'; import { layout } from '../src/layout.js'; import { setTop } from '../src/align.js';
for (const c of FAMOUS) for (const stone of [false, true]) test(`${c.name}, ${stone ? 'stone' : 'smooth'}`, () => {
  const d = c.make(), r = build(d, { stone }), size = [0, 1, 2].map(k => r.max[k] - r.min[k]);
  console.log(c.name, size.map(v => v.toFixed(1)).join(' x '), (r.volume / 1000).toFixed(0) + ' cm3', r.ms + ' ms');
  assert.equal(d.name, c.name); assert.equal(r.pieces, 1); assert.equal(openEdges(weld(r.mesh)), 0); assert.deepEqual(r.warnings, []);
  assert.ok(size[0] < 232 && size[1] < 232 && size[2] < 246); assert.ok(Math.abs(r.min[2]) < .01);
  const ids = [...d.parts, ...d.features].map(o => o.id); assert.equal(new Set(ids).size, ids.length);
});
test('raising a house carries everything stacked on it', () => {
  const d = FAMOUS[2].make(), a = layout(d); setTop(d, d.parts.find(p => p.id === 'm2'), d.parts.find(p => p.id === 'm2').height + 10); const b = layout(d), up = id => b.parts.get(id).crown - a.parts.get(id).crown;
  assert.deepEqual(['m1', 'm2', 'm3', 'm5', 'gb3', 'w2'].map(id => Math.round(up(id))), [0, 10, 10, 10, 10, 0]);
});
