import test from 'node:test'; import assert from 'node:assert/strict';
import { build } from './engine.js'; import { original } from '../src/original.js';
/** flat, downward-facing area under the gate block's battlements */
const flat = slope => { const d = original(); d.style.slope = slope; const { pos, tri } = build(d).mesh; let a = 0;
  for (let i = 0; i < tri.length; i += 3) { const v = [0, 1, 2].map(k => pos.subarray(tri[i + k] * 3, tri[i + k] * 3 + 3)); if (v.some(q => Math.abs(q[2] - 34.4) > .02)) continue; a -= ((v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[2][0] - v[0][0]) * (v[1][1] - v[0][1])) / 2; } return a; };
test('sloped overhangs remove the flat underside', () => { const a = flat(false), b = flat(true); console.log('flat underside mm2', a.toFixed(0), '->', b.toFixed(0)); assert.ok(a > 200 && b < a * .1); });
