import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { original } from '../src/original.js'; import { layout } from '../src/layout.js'; import { generate } from '../src/generate.js';
/** flat, downward-facing area under the gate block's battlements */
const flat = slope => { const d = original(); d.style.slope = slope; const { pos, tri } = build(d).mesh; let a = 0;
  for (let i = 0; i < tri.length; i += 3) { const v = [0, 1, 2].map(k => pos.subarray(tri[i + k] * 3, tri[i + k] * 3 + 3)); if (v.some(q => Math.abs(q[2] - 34.4) > .02)) continue; a -= ((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) / 2; } return a; };
test('sloped overhangs remove the flat underside', () => { const a = flat(false), b = flat(true); console.log('flat underside mm2', a.toFixed(0), '->', b.toFixed(0)); assert.ok(a > 200 && b < a * .1); });
test('stones carved into the slopes leave no hanging lips', () => {
  const d = original(); d.style.slope = true; const { pos, tri } = build(d, { stone: true }).mesh, i = layout(d).infos.find(q => q.p.id === 'gate'), b = i.body; let all = 0, lip = 0;
  for (let t = 0; t < tri.length; t += 3) {
    const v = [0, 1, 2].map(k => pos.subarray(tri[t + k] * 3, tri[t + k] * 3 + 3)), c = [0, 1, 2].map(k => (v[0][k] + v[1][k] + v[2][k]) / 3); if (c[2] < i.zb - 3.5 || c[2] > i.zb - .1 || !(c[1] < b.y0 - .1 && c[0] > b.x0 && c[0] < b.x1)) continue;   // the south slope
    const u = [0, 1, 2].map(k => v[1][k] - v[0][k]), w = [0, 1, 2].map(k => v[2][k] - v[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (n[2] < 0) all += l / 2; if (n[2] / l < -.88) lip += l / 2;
  }
  console.log('south slope', all.toFixed(1), 'mm2, nearly flat', lip.toFixed(2)); assert.ok(all > 60); assert.ok(lip < all * .03);
});
test('the whole slope is carved, with no hairline ridges of the old surface left between its triangles', () => {
  const left = d => { d.style.slope = true; const { pos, tri, face, tags } = build(d, { stone: true }).mesh; let n = 0;
    for (let t = 0; t < tri.length; t += 3) if (tags[face[t / 3]].mat === 'slope') { const v = [0, 1, 2].map(k => pos.subarray(tri[t + k] * 3, tri[t + k] * 3 + 3)), l = Math.max(...[0, 1, 2].map(k => Math.hypot(...[0, 1, 2].map(m => v[k][m] - v[(k + 1) % 3][m])))), slant = [0, 1, 2].some(k => { const e = [0, 1, 2].map(m => v[k][m] - v[(k + 1) % 3][m]); return Math.abs(e[2]) > .3; }); if (l > .5 && slant) n++; } return n; };
  const got = [left(original()), ...[1, 2, 3, 4].map(seed => left(generate({ seed, type: 'compact', size: 4 }, {})))]; console.log('ridges', got.join(' ')); assert.ok(got.every(n => !n));
});

test('the setting is offered exactly when it would change the castle', async () => {
  const { FAMOUS } = await import('../src/famous.js'), { sticksOut } = await import('../src/layout.js');
  for (const make of [original, ...FAMOUS.map(c => c.make)]) { const v = [false, true].map(s => { const d = make(); d.style.slope = s; return build(d).volume; }), d = make(); assert.equal(sticksOut(layout(d)), v[1] - v[0] > 1, d.name); }
});
