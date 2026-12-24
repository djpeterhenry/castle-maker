import test from 'node:test'; import assert from 'node:assert/strict';
import { generate } from '../src/generate.js'; import { layout } from '../src/layout.js';
test('courtyards get houses, and corner towers are wider than the walls that meet them', () => {
  let houses = 0;
  for (let s = 1; s <= 100; s++) {
    const d = generate({ seed: s, type: 'courtyard', size: 1 + s % 5, houses: 2 }), L = layout(d); houses += d.parts.filter(p => p.kind === 'house').length;
    for (const i of L.infos) if (i.p.name === 'Tower' && !i.base && Math.min(i.p.nx, i.p.ny) >= 5) assert.ok(i.body.x1 - i.body.x0 > 15.2);
  }
  assert.ok(houses > 120, `${houses} houses in 100 courtyards`);
});
