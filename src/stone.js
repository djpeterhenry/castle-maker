// Carves the walls into rows of slightly uneven stones. Joints are cut inward, so sizes don't change.
// Roofs get overlapping shingles the same way. Ladders, floors and rooms stay smooth.
import { W, PH, MH, FL, LW, sideOf, openingAt, ladderAt } from './layout.js';
const D = .5, GT = .72, GB = .34;             // joint depth, width at the face, width at the bottom
const JIT = .13, LEN = 4.3, ROW = 2.87;       // corner wobble, typical stone length, row height
const LAP = .35;                              // how far each course under an overhang steps in; the step itself is upright

export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

/** shrink a convex counterclockwise polygon by d; null if nothing is left */
function inset(p, d) {
  const n = p.length, L = p.map((a, i) => { const b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = -(b[1] - a[1]) / l, y = (b[0] - a[0]) / l; return [x, y, x * a[0] + y * a[1] + d]; });
  const q = L.map((b, i) => { const a = L[(i + n - 1) % n], k = a[0] * b[1] - a[1] * b[0]; return [(a[2] * b[1] - b[2] * a[1]) / k, (a[0] * b[2] - b[0] * a[2]) / k]; });
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n], c = q[i], e = q[(i + 1) % n]; if ((b[0] - a[0]) * (e[0] - c[0]) + (b[1] - a[1]) * (e[1] - c[1]) <= .02) return null; }
  return q;
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => a.map((v, k) => v - b[k]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ccw = p => (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1]) > 0 ? p : [p[0], p[2], p[1]];
const rect = (a, b, c, d) => [[a, c], [b, c], [b, d], [a, d]];

/** one outline from a face's triangles. On a slant they can miss each other by a hair, which would leave a thin ridge, so those seams are closed */
const joined = (M3, T, tris) => T(T(T(T(new M3.CrossSection(tris)).offset(.01, 'Miter')).offset(-.01, 'Miter')).simplify(.002));

export function carve(M3, T, tag, solid, tags, doc, L) {
  const { Manifold, CrossSection } = M3, seed = doc.style.seed || 1;
  // every flat, upright wall face of the finished castle, grouped by plane and part
  const g = solid.getMesh(), V = g.vertProperties, np = g.numProp, planes = new Map();
  for (let r = 0; r < g.runOriginalID.length; r++) {
    const t = tags.get(g.runOriginalID[r]); if (!t || t.mat !== 'wall' && t.mat !== 'slope') continue;
    for (let i = g.runIndex[r]; i < g.runIndex[r + 1]; i += 3) {
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; });
      if (t.mat === 'slope') {                                     // the slope under an overhang: v runs up along it
        const c = cross(sub(q[1], q[0]), sub(q[2], q[0])), l = Math.hypot(...c); if (l < 1e-5) continue; const n = c.map(v => v / l), ax = Math.abs(n[0]) > .1 ? 0 : 1; if (n[2] > -.1 || n[2] < -.98) continue;
        const s = Math.sign(n[ax]), up = [0, 0, 0]; up[ax] = s * -n[2]; up[2] = Math.abs(n[ax]);
        const key = [t.part, 'slope', ax, s].join('|'); if (!planes.has(key)) planes.set(key, { part: t.part, ax, s, n, up, d: dot(n, q[0]), tris: [] });
        planes.get(key).tris.push(ccw(q.map(v => [v[1 - ax], dot(v, up)]))); continue;
      }
      for (const ax of [0, 1]) if (Math.abs(q[0][ax] - q[1][ax]) < 1e-3 && Math.abs(q[0][ax] - q[2][ax]) < 1e-3) {
        const [a, b, c] = q.map(v => [v[1 - ax], v[2]]), cr = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(cr) < 1e-6) break;
        const s = (cr > 0) === (ax === 0) ? 1 : -1, key = [t.part, ax, s, q[0][ax].toFixed(2)].join('|');
        if (!planes.has(key)) planes.set(key, { part: t.part, ax, s, c: q[0][ax], tris: [] });
        planes.get(key).tris.push(cr > 0 ? [a, b, c] : [a, c, b]); break;
      }
    }
  }
  // rows line up all around the castle
  const R0 = rng(hash('rows' + seed)), top = Math.max(...L.infos.map(i => i.crown)) + 9, lines = [0];
  while (lines.at(-1) < top) lines.push(lines.at(-1) + ROW * (.82 + .36 * R0()));
  const rowsOf = i => {
    const fit = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);
    const upto = z => { const r = lines.filter(v => v > i.base + 1.4 && v < z - 1.4); return [i.base, ...r, z]; };
    return i.p.kind === 'tower' ? [...upto(L.slope && i.p.overhang ? i.zb - Math.min(i.p.overhang, i.zb - i.base - 1) : i.zb), ...L.slope && i.p.overhang ? [i.zb] : [], ...fit(i.zb, i.zb + PH, 3).slice(1), i.zb + PH + MH] : upto(i.crown + 2);
  };
  // frames around doors and windows
  const special = [], put = (ax, s, c, poly) => special.push({ ax, s, c, poly });
  for (const o of doc.features) {
    if (o.kind === 'opening') {
      const a = openingAt(L, o); if (!a) continue; const { f, z0, z1 } = a, m = f.mid + o.u, r = o.w / 2, add = p => put(f.ax, f.s, f.c, p);
      if (o.arch) {
        const n = Math.max(5, Math.round(r * 2.1)), sp = Math.max(z0 + .5, z1 - r), k = (z1 - sp) / r, ro = r + Math.min(2.6, 1.2 + r * .35), at = (R, q) => [m + R * Math.cos(q), sp + R * k * Math.sin(q)];
        for (let j = 0; j < n; j++) { const p = Math.PI * j / n, q = Math.PI * (j + 1) / n; add([at(r - .5, q), at(r - .5, p), at(ro, p), at(ro, (p + q) / 2), at(ro, q)]); }
      } else { add(rect(m - r - 1.5, m + r + 1.5, z1, z1 + 1.9)); if (z0 > a.h.base + 2 && o.z !== 'deck') add(rect(m - r - 1.1, m + r + 1.1, z0 - 1.5, z0)); }
    } else {
      const a = ladderAt(L, o); if (!a) continue; const f = a.f, m = f.mid + o.u, q = rect(m - LW / 2 - 1.5, m + LW / 2 + 1.5, a.top + 3.6, a.h.zb + PH);
      put(f.ax, f.s, f.c, q); put(f.ax, -f.s, f.c - f.s * W, q);
    }
  }
  const joints = []; let count = 0;
  for (const [key, pl] of planes) {
    const info = L.parts.get(pl.part), R = rng(hash(key + seed)), rnd = (a, b) => a + (b - a) * R();
    const reg = joined(M3, T, pl.tris); if (reg.area() < .5) continue;
    const bb = reg.bounds(), lo = bb.min[1], hi = bb.max[1], polys = reg.toPolygons();
    const m2 = Math.max(1, Math.round((hi - lo) / 2.3)), Z = pl.up ? Array.from({ length: m2 + 1 }, (_, k) => lo + (hi - lo) * k / m2) : rowsOf(info);
    const spans = z => {                                            // where a row crosses the wall
      const x = []; for (const p of polys) for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((a[1] > z) !== (b[1] > z)) x.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); }
      x.sort((a, b) => a - b); const s = []; for (let i = 0; i + 1 < x.length; i += 2) if (x[i + 1] - x[i] > .3) s.push([x[i], x[i + 1]]); return s;
    };
    const stone = poly => {
      const b = inset(poly, GB / 2), t = inset(poly, GT / 2); if (!b || !t) return null; const w0 = rnd(.02, .2); count++;
      return T(Manifold.hull([...b.map(q => [q[0], q[1], -D - .2]), ...t.map(q => [q[0] + rnd(-JIT, JIT), q[1] + rnd(-JIT, JIT), -Math.min(.3, Math.max(.02, w0 + rnd(-.07, .07)))])]));
    };
    /** under an overhang: each course starts a little further in and leans out over the one below. No groove runs along the slope, as its upper lip would hang in the air */
    const corbel = (a, c, z0, z1, first, last) => {
      const e = D + .2, d = first ? 0 : LAP, w = last ? 0 : rnd(0, .06), v = first ? z0 - 2 : z0 + LAP, x0 = a + GT / 2 + rnd(-JIT, JIT) / 2, x1 = c - GT / 2 + rnd(-JIT, JIT) / 2; if (x1 - x0 < .3) return null; count++;
      const side = (x, o) => [[x, v, -d - w], [x, z1, -w], [x, z1 + (last ? 2 : 0), -w], [o, z1 + (last ? 2 : e), -e], [o, first ? z0 - 2 : z0, -e]];
      return T(Manifold.hull([...side(x0, a + GB / 2), ...side(x1, c - GB / 2)]));
    };
    let S = [];
    for (let i = 0; i + 1 < Z.length; i++) {
      let z0 = Z[i], z1 = Z[i + 1]; if (z1 <= lo + .01 || z0 >= hi - .01) continue;
      const sp = spans((Math.max(z0, lo) + Math.min(z1, hi)) / 2);
      if (z0 <= lo + .01) z0 = lo - 2; if (z1 >= hi - .01) z1 = hi + 2;      // no joint along the wall's own edges
      sp.forEach(([a, b], j) => {
        const n = Math.max(1, Math.round((b - a) / LEN)), f = Array.from({ length: n }, () => rnd(.65, 1.35));
        if (n > 1) { const k = (i + pl.ax) % 2; f[0] = k ? 1.3 : .72; f[n - 1] = k ? 1.3 : .72; }     // long and short corner stones take turns
        const tot = f.reduce((x, y) => x + y), u = [a]; for (const v of f) u.push(u.at(-1) + v / tot * (b - a));
        u[0] -= j ? Math.min(3, (a - sp[j - 1][1]) / 2) : 3; u[n] += j < sp.length - 1 ? Math.min(3, (sp[j + 1][0] - b) / 2) : 3;
        for (let k = 0; k < n; k++) { const m = pl.up ? corbel(u[k], u[k + 1], Z[i], Z[i + 1], !i, i + 2 === Z.length) : stone(rect(u[k], u[k + 1], z0, z1)); if (m) S.push(m); }
      });
    }
    if (!S.length) continue;
    const sp = pl.up ? [] : special.filter(q => q.ax === pl.ax && q.s === pl.s && Math.abs(q.c - pl.c) < .02 && q.poly.some(v => v[1] > lo && v[1] < hi)).map(q => q.poly);
    let set = T(Manifold.union(S));
    if (sp.length) {
      const hole = T(T(T(CrossSection.union(sp.map(p => T(new CrossSection([p]))))).offset(GB / 2, 'Miter')).extrude(9));
      set = T(T(set.subtract(T(hole.translate([0, 0, -5])))).add(T(Manifold.union(sp.map(stone).filter(Boolean)))));
    }
    const cut = T(tag(T(T(reg.extrude(D + .2)).translate([0, 0, -D])), pl.part, 'joint').subtract(tag(set, pl.part, 'stone'))), m = new Array(16).fill(0);
    m[1 - pl.ax] = 1; m[15] = 1;
    if (pl.up) for (let k = 0; k < 3; k++) { m[4 + k] = pl.up[k]; m[8 + k] = pl.n[k]; m[12 + k] = pl.n[k] * pl.d; } else { m[6] = 1; m[8 + pl.ax] = pl.s; m[12 + pl.ax] = pl.c; }
    joints.push(T(cut.transform(m)));
  }
  if (doc.style.shingles !== false) joints.push(...shingles(M3, T, tag, g, tags, L, seed));
  return joints.length ? T(Manifold.union(joints)) : null;
}

const SD = .5, STEP = .36, ROWS = 3.1, WIDE = 3.4, SLOT = .5, CAP = 1.7;   // groove depth, drop at each row, row spacing, shingle width, gap, ridge tile

/** what to cut away from every sloped roof face to leave rows of shingles, each row lapping the one below */
function shingles(M3, T, tag, g, tags, L, seed) {
  const { Manifold, CrossSection } = M3, V = g.vertProperties, np = g.numProp, planes = new Map(), out = [];
  for (let r = 0; r < g.runOriginalID.length; r++) {
    const t = tags.get(g.runOriginalID[r]); if (t?.mat !== 'roof') continue;
    for (let i = g.runIndex[r]; i < g.runIndex[r + 1]; i += 3) {
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; }), c = cross([0, 1, 2].map(k => q[1][k] - q[0][k]), [0, 1, 2].map(k => q[2][k] - q[0][k])), l = Math.hypot(...c);
      if (l < 1e-5) continue; const n = c.map(v => v / l); if (n[2] < .3 || n[2] > .98) continue;      // sloped and facing up
      const key = [t.part, ...n.map(v => Math.round(v * 50) + 0)].join('|');       // + 0 so that -0 and 0 are the same face
      if (!planes.has(key)) { const h = Math.hypot(n[0], n[1]), up = [-n[0] * n[2] / h, -n[1] * n[2] / h, h]; planes.set(key, { part: t.part, n, up, u: cross(up, n), d: dot(n, q[0]), tris: [] }); }
      const pl = planes.get(key); pl.tris.push(q.map(v => [dot(v, pl.u), dot(v, pl.up)]));
    }
  }
  for (const [key, pl] of planes) {
    const reg = joined(M3, T, pl.tris); if (reg.area() < 2) continue;
    const R = rng(hash(key + seed)), rnd = (a, b) => a + (b - a) * R(), b = reg.bounds(), [u0, v0] = b.min, [u1, v1] = b.max, S = [];
    const cap = L.parts.get(pl.part).p.kind === 'house' ? CAP : 0, n = Math.max(1, Math.round((v1 - v0 - cap) / ROWS)), h = (v1 - v0 - cap) / n;
    /** one shingle: full height at its lower edge, sinking under the row above */
    const tile = (a, c, lo, hi, top, drop) => { const w = rnd(0, .09), k = rnd(-.09, .09); S.push(T(Manifold.hull([[a, lo - k, -SD - .2], [c, lo + k, -SD - .2], [a, hi, -SD - .2], [c, hi, -SD - .2], [a, lo - k, top - w], [c, lo + k, top - w], [a, hi, top - drop], [c, hi, top - drop]]))); };
    const line = (wide, shift, f) => {                              // cut a row into pieces, none of them slivers
      const m = Math.max(1, Math.round((u1 - u0) / wide)), p = (u1 - u0) / m, x = [u0 - 2]; for (let k = shift ? 0 : 1; k < m; k++) x.push(u0 + (k + (shift ? .5 : 0)) * p + (wide === WIDE ? rnd(-.14, .14) * p : 0));   // ridge tiles stay even, so both slopes match
      x.push(u1 + 2);
      for (let k = 0; k + 1 < x.length; k++) f(x[k] + (k ? SLOT / 2 : 0), x[k + 1] - (k + 2 < x.length ? SLOT / 2 : 0));
    };
    for (let r = 0; r < n; r++) line(WIDE, r % 2, (a, c) => tile(a, c, r ? v0 + r * h : v0 - 2, v0 + (r + 1) * h + (r === n - 1 && !cap ? 2 : .3), 0, STEP));
    if (cap) line(5.2, 0, (a, c) => S.push(T(T(Manifold.cube([c - a, cap + 2, SD + 1])).translate([a, v1 - cap, -SD - .2]))));
    const cut = T(tag(T(T(reg.extrude(SD + .05)).translate([0, 0, -SD])), pl.part, 'gap').subtract(tag(T(Manifold.union(S)), pl.part, 'shingle')));
    out.push(T(cut.transform([...pl.u, 0, ...pl.up, 0, ...pl.n, 0, ...pl.n.map(v => v * pl.d), 1])));
  }
  return out;
}
