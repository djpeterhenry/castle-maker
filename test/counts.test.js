import test from 'node:test'; import assert from 'node:assert/strict';
import { generate, counts } from '../src/generate.js';
test('towers and houses are totals the generator aims for', () => {
  let hit = 0, all = 0;
  for (const [type, size, towers, houses] of [['compact', 5, 3, 2], ['rambling', 6, 4, 2], ['courtyard', 6, 6, 3], ['grand', 6, 10, 5]]) for (let seed = 1; seed <= 10; seed++) { const n = counts(generate({ type, size, towers, houses, seed, variety: 3 })); all++; if (n.towers === towers && n.houses === houses) hit++; assert.ok(Math.abs(n.towers - towers) <= 1 && Math.abs(n.houses - houses) <= 1, `${type} ${seed}: ${JSON.stringify(n)}`); }
  assert.ok(hit > all * .85, `${hit} of ${all} exact`);
  for (const type of ['compact', 'rambling']) assert.deepEqual(counts(generate({ type, size: 5, towers: 0, houses: 0, variety: 5 })), { towers: 0, houses: 0 });
});
