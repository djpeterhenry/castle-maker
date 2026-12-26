import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { FAMOUS } from '../src/famous.js';
/** the undersides of the stones, by how flat they are. A slicer props up anything within 20 degrees of flat */
function undersides(doc) {
  const { pos, tri, face, tags } = build(doc, { stone: true }).mesh, a = { flat: 0, low: 0, steep: 0 };
  for (let t = 0; t < tri.length; t += 3) {
    if (!['stone', 'joint'].includes(tags[face[t / 3]].mat)) continue; const v = [0, 1, 2].map(k => pos.subarray(tri[t + k] * 3, tri[t + k] * 3 + 3)); if (v.some(q => q[2] < .1)) continue;
    const u = [0, 1, 2].map(k => v[1][k] - v[0][k]), w = [0, 1, 2].map(k => v[2][k] - v[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-9) continue;
    const g = Math.acos(Math.min(1, -n[2] / l)) * 180 / Math.PI; if (g < 60) a[g < 5 ? 'flat' : g < 24 ? 'low' : 'steep'] += l / 2;
  }
  return a;
}
for (const name of ['Harlech Castle', 'Bodiam Castle']) test(`${name}: the stones print without support`, () => {
  const a = undersides(FAMOUS.find(f => f.name === name).make()); console.log(name, 'mm2 flat', a.flat.toFixed(0), 'low', a.low.toFixed(0), 'steep', a.steep.toFixed(0));
  assert.ok(a.steep > 1000); assert.ok(a.low < a.steep * .03, 'lips the slicer would prop up'); assert.ok(a.flat < a.steep * .3, 'ledges');
});
