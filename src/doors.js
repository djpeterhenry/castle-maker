// Working doors that print flat and snap in, copied from a printed and tested castle (castle-print-2). One end of the hinge is a fixed pin;
// the other sits on a springy strip, between a slit and the door's edge, that clicks into a socket.
// All sizes here are real mm whatever the print scale, because the fit depends on them. Local axes: x along the door from the hinge,
// y outward (0 = the hinge's axis), z along the hinge from the springy end.
import { WT, sideRect, doorAt, AO, JAMB } from './layout.js';
import { rng, hash } from './stone.js';
const R0 = 1.6, G = .4, YI = .75;                                 // half the door's thickness, gap at its free edge, its flat inner face
const SG = .3, FG = .5, FP = 1.5, AT = 1.2, AL = 6.4, SLT = .9, LS = SG + AT + SLT / 2;   // gaps at both ends, fixed pin, strip: thickness, reach, slit, middle of the slit
const KIND = {                                                    // the pin and socket sizes that won the fit tests: 2 dimples for doors, 3 for the panel
  swing: { r: 1, sp: 1.4, sd: 1.25, press: 0, ramp: (deck) => { const e = deck ? 5.2 : 2.2; return [[1.3, .01], [1.3, -.02], [e, -.5], [e, .01]]; } },
  flip: { r: 1.1, sp: 1.55, sd: 1.15, press: .18, ramp: () => [[0, .01], [0, -.1], [2.2, -.55], [2.2, .01]] },
};
const DEEP = 3.1;                                                 // the frame reaches this far in from the hinge's axis, so no hinge hole breaks through

export function makeDoors(M3) {
  // press: the overlap (mm3) where the panel's springy pin presses 0.1 mm into its socket, which is what holds it firmly
  const { Manifold, CrossSection } = M3, known = new Map();
  /** everything made with t is freed by the caller */
  const kit = t => {
    const box = (x0, x1, y0, y1, z0, z1) => t(t(Manifold.cube([x1 - x0, y1 - y0, z1 - z0])).translate([x0, y0, z0]));
    const cz = (r0, r1, z, l, n = 48) => t(t(Manifold.cylinder(l, r0, r1, n)).translate([0, 0, z])), cy = (r, x, y, z, l, n = 32) => t(t(t(Manifold.cylinder(l, r, r, n)).rotate([-90, 0, 0])).translate([x, y, z]));
    const ext = (poly, l, X, Y, Z, O) => t(t(t(new CrossSection([poly])).extrude(l)).transform([...X, 0, ...Y, 0, ...Z, 0, ...O, 1]));
    return { box, cz, cy, ext, sum: a => t(Manifold.union(a)), less: (a, b) => t(Manifold.difference([a, ...b])) };
  };
  /** the door itself, in local axes */
  function solid(d, t) {
    const { box, cz, cy, sum, less } = kit(t), { r, sp } = KIND[d.type], e = .4, { Ld, H } = d, zs = SG + AT;
    const slab = less(sum([box(0, Ld, -YI, R0, SG, H - FG), cz(R0, R0, SG, H - FG - SG, 64)]), [box(-9, AL, -9, 9, zs, zs + SLT), cy(SLT / 2, AL, -9, zs + SLT / 2, 18, 18)]);
    const whole = sum([slab, cz(r, r, H - FG - .1, FP + .1 - e), cz(r, r - e, H - FG + FP - e, e), cz(r, r, SG - sp + e, sp - e + .1), cz(r - e, r, SG - sp, e), cy(1.1, d.peg[0], R0 - .1, d.peg[1], d.peg[2] + .1)]);
    const half = t(whole.intersect(box(-9, 99, -YI, 9, -9, 99))), cut = d.grain ? grain(d, t) : []; return cut.length ? less(half, cut) : half;
  }
  /** planks with wood grain on the outside face. The strip is never cut, and every ridge left between lines is wider than a 0.42 mm nozzle line */
  function grain(d, t) {
    const { ext, box, cy, less, sum } = kit(t), R = rng(hash('door' + d.seed)), rnd = (a, b) => a + (b - a) * R(), { Ld, H, peg } = d, flip = d.type === 'flip', top = H - FG, wide = [], fine = [];
    const strip = (P, w) => { const L = [], M = []; P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), x = -(b[1] - a[1]) / l * w / 2, z = (b[0] - a[0]) / l * w / 2; L.push([p[0] + x, p[1] + z]); M.unshift([p[0] - x, p[1] - z]); }); return [...M.reverse(), ...L.reverse()]; };
    const n = flip ? Math.max(3, Math.round((top - LS) / 3.96)) : Math.max(3, Math.round((Ld + R0) / 3.15)), E = Array.from({ length: n + 1 }, (_, k) => flip ? LS + (top - LS) * k / n : -R0 + (Ld + R0) * k / n);
    wide.push(strip([[AL, LS], [Ld + 1, LS]], .6)); for (const v of E.slice(1, -1)) wide.push(strip(flip ? [[-2, v], [Ld + 1, v]] : [[v, LS + SLT / 2], [v, top + 1]], .6));
    const L0 = flip ? .4 : LS + SLT / 2 + .4, L1 = flip ? Ld - .3 : top - .3, P = (a, c) => flip ? [a, c] : [c, a], at = flip ? [peg[1], peg[0]] : [peg[0], peg[1]], knots = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(E[i] + .3, flip ? -9 : -.35), b = E[i + 1] - .3, w = b - a, land = (w - .84) / 3, knot = i % 2 === 0 && w > 2, big = land > .7, c0 = (a + b) / 2, ph = rnd(0, 6), f = rnd(.8, 1.2), amp = knot && big ? .12 : Math.max(.05, Math.min(.2, land - .48));
      let tk = rnd(L0 + 2.4, L1 - 2.4); if (Math.abs(c0 - at[0]) < 2.5 && Math.abs(tk - at[1]) < 2.6) tk = at[1] + (flip ? -4.2 : 3.6); tk = Math.max(L0 + 1.4, Math.min(L1 - 1.4, tk));
      const wave = v => amp * Math.sin(v * f + ph), draw = (from, to, c) => { const gap = to - from > 6 ? rnd(from + 2, to - 2) : null, q = []; for (let v = from; v <= to; v += .4) q.push([v, c(v)]); for (const run of gap === null ? [q] : [q.filter(p => p[0] < gap - .5), q.filter(p => p[0] > gap + .5)]) if (run.length > 2) fine.push(strip(run.map(p => P(...p)), .44)); }, from = () => L0 + rnd(0, 1.3), to = () => L1 - rnd(0, 1.3);
      if (knot && !big) { draw(from(), tk - 1, v => c0 + 1.6 * wave(v)); draw(tk + 1, to(), v => c0 + 1.6 * wave(v)); }
      else if (w < 2) draw(from(), to(), v => c0 + .08 + 2 * wave(v));
      else for (const s of [-1, 1]) draw(from(), to(), v => c0 + s * (land / 2 + .21) + wave(v) + (knot ? s * .24 * Math.exp(-(((v - tk) / 1) ** 2)) : 0));
      if (knot) knots.push(cy(.42, P(tk, c0)[0], R0 - .36, P(tk, c0)[1], .6, 20));
    }
    const carve = (polys, deep) => polys.map(p => ext(ccw(p), deep + .1, [1, 0, 0], [0, 0, 1], [0, 1, 0], [0, R0 - deep, 0])), keep = [box(-9, AL + SLT / 2 + .15, -9, 9, -9, LS + SLT / 2), cy(1.5, peg[0], R0 - 1, peg[1], 9)];
    return [less(sum([...carve(wide, .42), ...carve(fine, .26), ...knots]), keep)];
  }
  /** plain mesh data in local axes; made once for each size and look */
  function shape(d) {
    const key = JSON.stringify([d.type, d.Ld, d.H, d.peg, d.grain && d.seed]); if (known.has(key)) return known.get(key);
    const bin = [], t = m => (bin.push(m), m); let r; try { const g = solid(d, t).getMesh(); r = { pos: g.vertProperties.slice(), tri: g.triVerts.slice() }; } finally { for (const b of bin) b.delete(); }
    if (known.size > 60) known.clear(); known.set(key, r); return r;
  }

  /** everything one working door needs: what to add to the wall, what to cut out of it, and where the slicer should and shouldn't put supports. Null when there is no room, with the reason in why */
  function fit(o, L, T, tag, floor) {
    const d = doorAt(L, o); if (d.why) return d; const t = T, { box, cz, ext, sum, less } = kit(t), { M, k, Lo, H, J, a } = d, put = m => t(m.transform(M)), K = KIND[d.type], id = a.h.p.id, b = a.h.body, { f, z0, z1, u0, u1 } = a, flip = d.type === 'flip';
    const world = (r, lo, hi) => t(t(Manifold.cube([r.x1 - r.x0, r.y1 - r.y0, hi - lo])).translate([r.x0, r.y0, lo])), far = Math.min((AO + DEEP) * k, d.thick / 2), e = JAMB * k, low = z0 - e, lean = Math.max(0, far - WT);
    // a thicker frame inside the wall, on a slope so it prints without support
    const back = sideRect(f, u0 - e, u1 + e, -far, -Math.max(k, .8)), ring = [world(back, low, z1 + e)];
    if (lean > .1 && low > .1) ring.push(t(Manifold.hull([world(back, low, low + .1), world(sideRect(f, u0 - e, u1 + e, -WT + .3, -Math.max(k, .8)), low - lean, low)])));
    const pins = [cz(1.25, 1.25, -K.sd, K.sd + .01), cz(1.4, 1.4, H - .01, 1.76), ext(ccw(K.ramp(d.deck)), 2.6, [0, 1, 0], [0, 0, 1], [1, 0, 0], [-1.3, 0, 0])].map(put);
    const extra = [box(Lo - 1.4, Lo + .01, -2.2, -YI - .25, -.01, H + .01)];                                                          // a stop, so it can't swing inward
    if (!flip) extra.push(ext(ccw([[-J - 1.1, H - J - 3.5], [2.4, H], [2.4, H + 2.6], [-J - 1.1, H + 2.6]]), 1.3, [1, 0, 0], [0, 0, 1], [0, 1, 0], [0, -DEEP, 0]));      // carries the block behind the top hinge hole
    const hole = put(box(-J, Lo, -9, 9, 0, H)), inside = world({ x0: b.x0 + .3, x1: b.x1 - .3, y0: b.y0 + .3, y1: b.y1 - .3 }, floor, d.top);
    const frame = t(less(sum([less(sum(ring), [hole]), ...extra.map(put)]), pins).intersect(inside));
    const Y = [-DEEP - 1.2, AO + .3], prop = flip ? [box(-J - .3, -J + 1, ...Y, 1.7, H - 1.7)] : [box(3.4, Lo - .05, ...Y, H - 1, H + .3)], bar = flip ? [box(-J - .5, 1.9, ...Y, -K.sd - .2, 1.7), box(-J - .5, 1.9, ...Y, H - 1.7, H + 2)] : [box(-J, 3.4, ...Y, -K.sd - .2, H + 2)];
    return { ...d, frame: tag(frame, id, 'inner'), cuts: pins.map(m => tag(m, id, 'inner')), props: prop.map(put), bars: bar.map(put), door: shape({ ...d, grain: false }) };
  }
  const turn = (g, M) => { const pos = new Float32Array(g.pos.length), n = det(M) < 0; for (let i = 0; i < pos.length; i += 3) for (let c = 0; c < 3; c++) pos[i + c] = M[c] * g.pos[i] + M[4 + c] * g.pos[i + 1] + M[8 + c] * g.pos[i + 2] + M[12 + c]; const tri = g.tri.slice(); if (n) for (let i = 0; i < tri.length; i += 3) { const v = tri[i + 1]; tri[i + 1] = tri[i + 2]; tri[i + 2] = v; } return { pos, tri }; };
  /** the finished door: shut and open where it hangs, in castle units, and flat for printing, in real mm */
  function hang(d) {
    const g = shape(d), s = det(d.M) < 0 ? -1 : 1; return { id: d.id, name: d.name, type: d.type, shut: turn(g, d.M), open: turn(g, times(d.M, spin(d.type === 'flip' ? 78 : 100))), flat: turn(g, [1, 0, 0, 0, 0, 0, 1, 0, 0, -s, 0, 0, 0, 0, YI, 1]) };
  }
  /** can it swing? castle = the plain castle. Returns the overlap at a few angles; at 0 it hangs shut */
  function sweep(d, castle, T, angles = [0, 30, 60, 90]) { const g = d.door, m = T(new Manifold(new M3.Mesh({ numProp: 3, vertProperties: g.pos, triVerts: g.tri }))); return angles.map(a => T(T(m.transform(times(d.M, spin(d.type === 'flip' ? Math.min(a, 78) : a)))).intersect(castle)).volume() / d.k ** 3 - KIND[d.type].press); }
  return { fit, hang, sweep };
}
const det = m => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
const spin = a => { const q = a * Math.PI / 180, c = Math.cos(q), s = Math.sin(q); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const times = (A, B) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += A[k * 4 + r] * B[c * 4 + k]; return o; };
const ccw = p => { let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); return a < 0 ? [...p].reverse() : p; };
