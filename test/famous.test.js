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
test('an older copy of a famous castle is offered the newer one, and only then', async () => {
  const { fresh, newer, keep } = await import('../src/famous.js'), again = d => JSON.parse(JSON.stringify(d)), c = FAMOUS.find(c => c.name === 'Neuschwanstein');
  for (const f of FAMOUS) { assert.equal(newer(again(fresh(f))), null); assert.equal(newer(f.make()), null, 'saved before versions were kept, but the same'); }
  const mine = again(fresh(c)); mine.features.pop(); assert.equal(newer(mine), null, 'my own change to the newest one is not old');
  const old = again(fresh(c)); old.parts.pop(); old.features = old.features.filter(o => old.parts.some(p => p.id === o.host)); const bare = again(old); delete bare.from; const u = newer(bare); assert.ok(u.changed && !u.sure);
  const stamped = again(old); stamped.from.v = 1; assert.deepEqual([newer(stamped).changed, newer(stamped).sure], [true, true]); stamped.name = 'Renamed'; assert.ok(newer(stamped)); keep(stamped); assert.equal(newer(again(stamped)), null); keep(bare); assert.equal(newer(again(bare)), null);
  assert.equal(newer({ name: 'Badgerfell', style: {}, parts: [], features: [] }), null);
});
test('every built-in castle fits the P2S at 100%', async () => {
  const { original } = await import('../src/original.js'), { second } = await import('../src/second.js'), { FULL, percent } = await import('../src/layout.js');
  for (const d of [original(), second(), ...FAMOUS.map(c => c.make())]) { assert.equal(percent(d.style.scale), 100); const r = build(d), s = [0, 1, 2].map(k => (r.max[k] - r.min[k]) * FULL / 100); assert.ok(Math.max(s[0], s[1]) + 10 <= 256 && s[2] <= 250, `${d.name} ${s.map(v => v.toFixed(0))}`); }
});
