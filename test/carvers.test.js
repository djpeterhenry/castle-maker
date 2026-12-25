import test from 'node:test'; import assert from 'node:assert/strict';
import { build, start, finish, carveJob } from './engine.js'; import { carvers } from '../src/carvers.js'; import { FAMOUS } from '../src/famous.js'; import { weld, openEdges } from '../src/solid.js';
const copy = o => structuredClone(o), pool = (log = [], wait = () => 0) => carvers(() => ({ run: async j => { await new Promise(r => setTimeout(r, wait(j))); log.push(j.key); return copy(carveJob(copy(j))); } }), { limit: 3 });
test('carving in pieces, out of order and from memory, gives the same castle; one change recarves little', async () => {
  const log = [], p = pool(log, () => Math.random() * 4), d = FAMOUS[4].make(), go = async d => { const s = start(d, true); return finish(s, copy(await p.all(copy(s.jobs), 'a'))); };
  const whole = build(d, { stone: true }), a = await go(d), first = log.length, b = await go(d);
  for (const r of [a, b]) { assert.deepEqual(r.mesh.pos, whole.mesh.pos); assert.deepEqual(r.mesh.tri, whole.mesh.tri); }
  assert.equal(log.length, first, 'nothing carved twice');
  const e = copy(d); e.features.find(f => f.host === 'main' && f.side === 'E').u += 1; const c = await go(e), fresh = build(e, { stone: true }); console.log(`carved ${first}, then ${log.length - first} after moving a window`);
  assert.ok(log.length - first <= 3); assert.equal(c.pieces, 1); assert.equal(openEdges(weld(c.mesh)), 0); assert.ok(Math.abs(c.volume - fresh.volume) < .5);
});
test('dropped jobs stop waiting, the ones others want go on, and memory stays within its limit', async () => {
  let ran = 0; const job = k => ({ key: 'k' + k, type: 'flat', polys: [] }), p = carvers(() => ({ run: async () => { ran++; await new Promise(r => setTimeout(r, 5)); return { pos: new Float32Array(100), tri: new Uint32Array(100) }; } }), { limit: 2, room: 5000 });
  const a = p.all([0, 1, 2, 3, 4, 5].map(job), 'view'), b = p.all([job(5)], 'export'); p.drop('view'); assert.equal(await a, null); assert.ok((await b)[0]); assert.ok(ran <= 3, 'waiting jobs were dropped: ' + ran);
  await p.all(Array.from({ length: 12 }, (_, k) => job(k + 10)), 'view'); assert.ok(p.remembered.bytes <= 5000); assert.equal((await p.all([job(21)], 'view')).length, 1);
  const bad = carvers(() => ({ run: async () => { throw new Error('no'); } })); await assert.rejects(bad.all([job(1)], 'view'), /no/);
});
