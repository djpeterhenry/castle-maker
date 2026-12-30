// Parts list -> one watertight solid, using Manifold (the engine the original Python scripts use)
import { W, P, PH, MH, FL, WT, PT, F, RO, RE, RT, LS, LO, LW, layout, circle, sag, sideOf, sideRect, grow, overlap, hits, openingAt, ladderAt, stairsAt, portOf, isHole } from './layout.js';
import { plan, carveJob, grooves } from './stone.js';
import { makeDoors } from './doors.js';

export function makeBuilder(M3) {
  const { Manifold, CrossSection } = M3, D = makeDoors(M3);
  let bin = [], tags = new Map();
  const T = m => (bin.push(m), m);                                 // everything made here is freed after the build
  const tag = (m, part, mat, more) => { const o = T(m.asOriginal()); tags.set(o.originalID(), { part, mat, ...more }); return o; };      // more: feat = the stairs or cannon it belongs to
  const drum = (r, z0, z1, r0, r1) => { const c = circle(r); return T(T(Manifold.cylinder(z1 - z0, r0, r1, r.round)).translate([c.x, c.y, z0])); };      // r0, r1 = radius at the bottom and top
  const box = (r, z0, z1) => r.round ? drum(r, z0, z1, circle(r).R, circle(r).R) : T(T(Manifold.cube([r.x1 - r.x0, r.y1 - r.y0, z1 - z0])).translate([r.x0, r.y0, z0]));
  const sum = a => a.length === 1 ? a[0] : T(Manifold.union(a));
  const less = (a, b) => b.length ? T(Manifold.difference([a, ...b])) : a;
  /** polygon in (a,b) extruded along c; axes given as unit columns, so any wall direction works */
  function prism(poly, len, A, B, C, O) {
    const e = T(T(new CrossSection([poly])).extrude(len));
    return T(e.transform([...A, 0, ...B, 0, ...C, 0, ...O, 1]));
  }
  /** (n,z) polygon swept from u0 to u1 along a side; n = distance outward from the wall */
  function sweep(f, poly, u0, u1) {
    const N = [0, 0, 0], U = [0, 0, 0], O = [0, 0, 0];
    N[f.ax] = f.s; U[1 - f.ax] = 1; O[f.ax] = f.c; O[1 - f.ax] = f.mid + u0;
    return prism(ccw(poly), u1 - u0, N, [0, 0, 1], U, O);
  }
  /** (u,z) polygon pushed from n0 to n1 outward through a side */
  function punch(f, poly, n0, n1) {
    const N = [0, 0, 0], U = [0, 0, 0], O = [0, 0, 0];
    N[f.ax] = f.s; U[1 - f.ax] = 1; O[1 - f.ax] = f.mid; O[f.ax] = f.c + f.s * n0;
    return prism(ccw(poly), n1 - n0, U, [0, 0, 1], N, O);
  }

  function shell(i, L) {                                           // solid outside, before anything is hollowed out
    const id = i.p.id, out = [], b = i.body, z0 = !i.base ? 0 : i.p.hang ? i.base : i.base - (i.p.solid ? 2.2 : .3);      // solid gables reach down into the roof they sit on; a hanging part ends where its foot begins
    if (i.p.kind === 'yard') return i.p.faced ? [tag(box(b, 0, i.z1 - .4), id, 'wall'), tag(box(b, i.z1 - .4, i.z1), id, 'ground')] : [tag(box(b, 0, i.z1), id, 'ground')];   // a faced one is a terrace with stone sides
    if (i.p.hang && i.base) {                                      // a pointed foot under its middle, which should be on a wall
      const h = Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2, x = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, H = Math.min(h, i.base - .1);
      out.push(tag(b.round ? drum(b, i.base - H, i.base, h - H, h) : T(Manifold.hull([[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]].map(([p, q]) => [p, q, i.base]).concat([[x, y, i.base - H]]))), id, 'slope'));
    }
    if (i.p.kind === 'tower') {
      out.push(tag(box(b, z0, i.deck), id, 'wall'), tag(box(i.top, i.zb, i.deck), id, 'wall'));
      if (L.slope && i.p.overhang > 0) {
        const o = Math.min(i.p.overhang, i.zb - i.base - 1);
        out.push(tag(T(Manifold.hull([box(b, i.zb - o, i.zb), box(i.top, i.zb - .01, i.zb)])), id, 'slope'));
      }
    } else if (i.p.kind === 'house' && i.p.ridge === 'cone') {
      const e = i.eave, R = circle(i.top).R;
      out.push(tag(box(b, z0, i.z1 - 1), id, 'wall'), tag(T(drum(i.top, e - 1, e, R, R).add(drum(i.top, e - .001, i.crown, R, 0))), id, 'roof'));
      if (L.slope && i.ro > RO) out.push(tag(drum(i.top, e - 1 - i.ro, e - 1, R - i.ro, R), id, 'slope'));
    } else if (i.p.kind === 'house' && i.p.ridge === 'peak') {
      const h = i.half, e = i.eave, t = i.top, a = { x0: b.x0 + h, x1: b.x1 - h, y0: b.y0 + h, y1: b.y1 - h };
      out.push(tag(box(b, z0, i.z1 - 1), id, 'wall'));
      out.push(tag(T(Manifold.hull([...[e - 1, e].flatMap(z => [[t.x0, t.y0, z], [t.x1, t.y0, z], [t.x0, t.y1, z], [t.x1, t.y1, z]]), [a.x0, a.y0, i.crown], [a.x1, a.y1, i.crown]])), id, 'roof'));
      if (L.slope && i.ro > RO) out.push(tag(T(Manifold.hull([box(b, e - 1 - i.ro, e - 1), box(t, e - 1.01, e - 1)])), id, 'slope'));
    } else if (i.p.kind === 'house') {
      const f = sideOf(b, i.p.ridge === 'x' ? 'E' : 'N'), h = i.half, w = h + i.ro, e = i.eave, r = i.p.height, l = f.len;
      const g = sideOf(b, i.p.ridge === 'x' ? 'N' : 'E');           // sweep along the ridge; n runs across it
      const c = -h;                                                // n of the ridge, measured from that wall
      out.push(tag(sweep(g, [[c - h, z0], [c + h, z0], [c + h, i.z1 - 1], [c, r - 1], [c - h, i.z1 - 1]], -g.len / 2, g.len / 2), id, 'wall'));
      const q = 1;                                                 // vertical edge of the eaves
      const top = [[c - w, e], [c, r], [c + w, e], [c + w, e - q]], under = [[c + w - RT + 1, e - q], [c, r - RT], [c - w + RT - 1, e - q], [c - w, e - q]];
      out.push(tag(sweep(g, [...top, ...under], -g.len / 2 - RE, g.len / 2 + RE), id, 'roof'));
      if (L.slope && i.ro > RO) for (const s of [-1, 1]) out.push(tag(sweep(g, [[c + s * (h - 1), e - q - i.ro - 1], [c + s * h, e - q - i.ro], [c + s * w, e - q], [c + s * (h - 1), e - q]], -g.len / 2, g.len / 2), id, 'slope'));
    } else {
      const f = i.f, d = i.p.d, t = i.crown, u0 = i.p.u - i.p.w / 2, u1 = i.p.u + i.p.w / 2, lz = n => t - LS * n;
      out.push(tag(sweep(f, [[-1, z0], [d, z0], [d, lz(d) - .6], [-1, lz(-1) - .6]], u0, u1), id, 'wall'));
      out.push(tag(sweep(f, [[-1, lz(-1)], [-1, lz(-1) - 1.5], [d + LO, lz(d + LO) - 1.5], [d + LO, lz(d + LO)]], u0 - RE, u1 + RE), id, 'roof'));
    }
    for (const j of L.infos) {                                     // close the slot under a neighbor's overhang
      if (j === i || j.p.kind !== 'tower' || !hits(b, grow(j.top, .05), -.01)) continue;
      const o = overlap(b, j.body), ax = o.x <= 0 && o.y > 1 ? 0 : o.y <= 0 && o.x > 1 ? 1 : -1;
      if (ax < 0 || j.base > i.base || j.zb <= i.base) continue;
      const r = { ...b }, lo = ax ? 'y0' : 'x0', hi = ax ? 'y1' : 'x1'; delete r.round;
      if (b.round || j.body.round) {                               // round ones only touch in the middle, so reach in further, and only as wide as both
        const p = ax ? 'x0' : 'y0', q = ax ? 'x1' : 'y1', jb = j.body, up = b[lo] >= jb[hi], wide = Math.min(b.round ? (b[q] - b[p]) * .7 : 1e9, jb.round ? (jb[q] - jb[p]) * .7 : 1e9), m = b.round ? (b[p] + b[q]) / 2 : (jb[p] + jb[q]) / 2;
        r[p] = Math.max(b[p], jb[p], m - wide / 2); r[q] = Math.min(b[q], jb[q], m + wide / 2); if (r[q] - r[p] < 1) continue;
        const deep = (s, t) => s.round ? (s[hi] - s[lo]) * .16 + 1 : 1; if (up) { r[hi] = b[lo] + deep(b); r[lo] = jb[hi] - deep(jb); } else { r[lo] = b[hi] - deep(b); r[hi] = jb[lo] + deep(jb); }
        out.push(tag(box(r, z0, Math.min(j.zb + 1, i.z1 - 1)), id, 'wall')); continue;
      }
      if (b[lo] >= j.body[hi]) { r[hi] = b[lo] + 1; r[lo] = j.body[hi] - 1; } else { r[lo] = b[hi] - 1; r[hi] = j.body[lo] + 1; }
      out.push(tag(box(r, z0, Math.min(j.zb + 1, i.p.kind === 'leanto' ? i.z1 - 1 : i.z1 - 1)), id, 'wall'));
    }
    return out;
  }

  function parapet(i, L, gaps = []) {
    const id = i.p.id, t = i.top, zt = i.zb + PH, cuts = [], block = gaps.map(g => grow(g, .8));      // no slivers of a block beside the gap where stairs arrive
    for (const g of gaps) cuts.push(box(g, i.deck, zt + MH + 1));
    for (const j of L.infos) {
      if (j === i) continue;
      if (j.z1 > i.deck + 1 && j.base < zt) { cuts.push(box(j.body, i.deck - .5, 1 + Math.max(j.z1, i.crown))); block.push(j.body); }
      if (j.p.kind === 'tower' && i.deck <= j.deck + 2 && i.crown > j.deck + .1) {      // walkways run into each other
        const a = grow(j.top, -W); if (a.x1 - a.x0 < .5 || a.y1 - a.y0 < .5) continue;
        const m = grow(t, -W);                                      // no paper-thin fin where the two walkways nearly meet
        if (!a.round && !m.round) for (const [lo, hi, p, q] of [['x0', 'x1', 'y0', 'y1'], ['y0', 'y1', 'x0', 'x1']]) if (Math.min(a[q], m[q]) > Math.max(a[p], m[p])) { if (a[lo] > m[hi] && a[lo] - m[hi] < .8) a[lo] = m[hi]; else if (m[lo] > a[hi] && m[lo] - a[hi] < .8) a[hi] = m[lo]; }
        cuts.push(box(a, j.deck, j.crown + 3)); block.push(a);
      }
    }
    const ring = [T(tag(box(t, i.deck - .5, zt), id, 'wall').subtract(tag(box(grow(t, -W), i.deck, zt + 1), id, 'wall')))];
    if (t.round) {                                                 // blocks shaped like slices of the ring
      const c = circle(t), n = Math.max(6, Math.round(2 * Math.PI * (c.R - W / 2) / P)), da = 2 * Math.PI / t.round, half = W / 2 / (c.R - W / 2);
      for (let k = 0; k < n; k++) {
        const m = Math.PI / 4 + 2 * Math.PI * k / n, at = [m - half]; for (let q = Math.ceil((m - half) / da + .01); q * da < m + half - .001; q++) at.push(q * da); at.push(m + half);
        const chord = q => { const s = ((q % da) + da) % da - da / 2; return Math.cos(da / 2) / Math.cos(s); }, ring2 = R => at.map(q => [c.x + R * chord(q) * Math.cos(q), c.y + R * chord(q) * Math.sin(q)]), poly = [...ring2(c.R), ...ring2(c.R - W).reverse()];
        const xs = poly.map(v => v[0]), ys = poly.map(v => v[1]), r = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
        if (!block.some(q => hits(r, q))) ring.push(tag(T(T(T(new CrossSection([ccw(poly)])).extrude(MH + .5)).translate([0, 0, zt - .5])), id, 'wall'));
      }
    } else for (let a = 0; a < i.p.nx; a++) for (let b = 0; b < i.p.ny; b++) {
      if (a && b && a < i.p.nx - 1 && b < i.p.ny - 1) continue;
      const r = { x0: t.x0 + a * P, y0: t.y0 + b * P }; r.x1 = r.x0 + W; r.y1 = r.y0 + W;
      if (!block.some(q => hits(r, q))) ring.push(tag(box(r, zt - .5, zt + MH), id, 'wall'));
    }
    return less(sum(ring), cuts.map(c => tag(c, id, 'wall')));
  }

  /** hollow rooms, the hatches between them, and the ladders built onto their walls */
  function rooms(i, L, doors) {
    const id = i.p.id, air = [], wood = [], block = [], b = i.body, closed = !i.base && L.bottom, z0 = i.base ? i.base : L.bottom || -1;
    if (i.p.kind === 'yard' || i.p.solid) return { air, wood, block };
    const room = (inset, lo, hi, posts) => {
      const r = grow(b, -inset), w = r.x1 - r.x0, d = r.y1 - r.y0; if (w < 3 || d < 3 || hi - lo < 3) return null;
      let m = box(r, lo, hi);
      if (posts && !b.round && i.p.posts !== false && w > 2 * PT + 2 && d > 2 * PT + 2) {
        const c = []; for (const x of [r.x0 - 1, r.x1 - PT]) for (const y of [r.y0 - 1, r.y1 - PT]) c.push(box({ x0: x, x1: x + PT + 1, y0: y, y1: y + PT + 1 }, -9, hi + 1));
        m = less(m, c);
      }
      if (closed && lo === z0) { const c = inner(r, lo, hi, L, doors); if (c.length) m = less(m, c); }
      air.push(m); return r;
    };
    const climb = (r, side, to, deep) => {
      if (r.round) return;                                          // hatch through the floor at 'to' + a ladder up that wall
      const f = sideOf(r, side), depth = sideOf(r, side === 'N' || side === 'S' ? 'E' : 'N').len;
      const w = Math.min(6, f.len - 2 * PT); if (w < 3 || depth < 5) return;
      air.push(box(sideRect(f, -w / 2, w / 2, -Math.min(deep, depth - 1), 0), to - F - 1, to + .5));
      const h = w / 2 + (w < 6 || f.len < 2 * PT + 6.5 ? .2 : 0), z = i.base || L.bottom, H = to + 1 - z, n = Math.max(2, Math.round(H / 3.3)), s = H / n;
      wood.push(box(sideRect(f, -h, h, -.8, .3), z, to + 1));
      for (let k = 0; k < n; k++) wood.push(box(sideRect(f, -h, h, -2.2, .3), z + (k + .5) * s - .55, z + (k + .5) * s + .55));
    };
    if (i.p.kind === 'tower') {
      const r = room(WT, z0, i.deck - F, true);
      if (r) { if (i.p.hatch) climb(r, i.p.hatch, i.deck, 6); if (i.base || closed || Math.min(r.x1 - r.x0, r.y1 - r.y0) < 15) block.push([grow(b, -1.5), z0, i.deck - 1]); }
    } else if (i.p.kind === 'house') {
      if (i.floor !== null) {
        const r = room(WT, z0, i.floor - F, true), up = room(2.5, i.floor, i.ceil, false);
        if (r && i.p.hatch) climb(r, i.p.hatch, i.floor, 4.4);
        if (r && (i.base || closed)) block.push([grow(b, -1.5), z0, i.floor - 1]);
        if (up) block.push([grow(b, -1.5), i.floor + .3, i.ceil + 1]);
      } else { const r = room(WT, z0, i.ceil, true); if (r && (i.base || closed)) block.push([grow(b, -1.5), z0, i.ceil + 1]); }
    } else {
      const f = i.f, d = i.p.d - WT, w = i.p.w / 2 - WT, h = i.host, cap = h.p.kind === 'house' ? (h.floor ?? h.ceil + F) - F : h.deck - F;
      const lz = n => Math.min(cap, i.crown - LS * n - 2.2);
      if (d > 1 && w > 1.5 && lz(d) > i.base + 3) air.push(sweep(f, [[-WT - .5, z0], [d, z0], [d, lz(d)], [0, lz(0)], [-WT - .5, lz(0)]], i.p.u - w, i.p.u + w));
    }
    return { air: air.map(a => tag(a, id, 'inner')), wood: wood.map(a => tag(a, id, 'wood')), block };
  }

  /** with a closed bottom nobody can pull supports out of a room, so wide ones get inside walls, each with a doorway, that carry the ceiling */
  function inner(r, lo, hi, L, doors) {
    const across = r.x1 - r.x0 < r.y1 - r.y0 ? 'x' : 'y', along = across === 'x' ? 'y' : 'x', a = r[across + '1'] - r[across + '0'], t = 1.6, n = Math.ceil((a + t) / (L.span + t)) - 1; if (n < 1 || hi - lo < 12) return [];
    const each = (a - n * t) / (n + 1), spare = L.span - each, m = (r[along + '0'] + r[along + '1']) / 2, wall = (k, d) => { const c = r[across + '0'] + (k + 1) * each + k * t + d; return { [across + '0']: c, [across + '1']: c + t, [along + '0']: r[along + '0'] - 1, [along + '1']: r[along + '1'] + 1 }; };
    const at = k => { for (let d = 0; d <= spare; d += .5) for (const s of [d, -d]) if (!doors.some(q => q.z0 < hi && hits(q.r, wall(k, s)))) return wall(k, s); return wall(k, 0); };      // beside the doors, not in front of them
    const out = []; for (let k = 0; k < n; k++) { const w = at(k); out.push(less(box(w, lo - 1, hi + 1), [box({ ...w, [across + '0']: w[across + '0'] - 1, [across + '1']: w[across + '1'] + 1, [along + '0']: m - 3.5, [along + '1']: m + 3.5 }, lo - 1, lo + 9), ...doors.filter(q => q.z0 < hi && hits(q.r, w)).map(q => box(q.r, q.z0 - .1, q.z1))])); }
    return out;
  }

  function opening(o, L) {
    const a = openingAt(L, o); if (!a) return null; o = portOf(o);
    const { f, z0, z1, u0, u1 } = a; let reach = 1.5;
    const r = sideRect(f, u0, u1, 0, 5.4), len = q => f.ax ? (f.s > 0 ? q.y0 - f.c : f.c - q.y1) : (f.s > 0 ? q.x0 - f.c : f.c - q.x1);
    for (const j of L.infos) if (j !== a.h && j !== a.h.host && hits(r, j.body) && j.z1 > z0 + 1 && j.base < z1 - 1) reach = Math.max(reach, len(j.body) + WT + .5);
    const lo = z0 < .01 ? -1 : z0, R = o.w / 2, sp = Math.max(z0 + .5, z1 - R), poly = [[u0, lo], [u1, lo]];
    if (o.arch && !o.door) for (let k = 0; k <= 24; k++) { const q = Math.PI * k / 24; poly.push([o.u + R * Math.cos(q), sp + (z1 - sp) * Math.sin(q)]); } else poly.push([u1, z1], [u0, z1]);
    return tag(punch(f, poly, -Math.max(WT + .5, o.door ? Math.min(5.4 * L.k, sideOf(a.h.body, o.side === 'N' || o.side === 'S' ? 'E' : 'N').len / 2) : 0) - sag(f, Math.abs(o.u) + o.w / 2), reach), a.h.p.id, 'inner');
  }

  function ladder(o, L) {                                           // treads on a solid back, so it prints
    const a = ladderAt(L, o); if (!a) return null;
    const { h, f, foot, run, top } = a, id = h.p.id, u0 = o.u - LW / 2, u1 = o.u + LW / 2, th = 1.3, sg = sag(f, Math.abs(o.u) + LW / 2);
    const pa = [run - .6, foot - (foot ? .3 : 0)], pb = [-.6 - sg, top], l = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    const un = (pb[0] - pa[0]) / l, uz = (pb[1] - pa[1]) / l, nn = -uz * th, nz = un * th;      // backing sits on the wall side
    const wood = [sweep(f, [pa, [pa[0] + nn, pa[1] + nz], [pb[0] + nn, pb[1] + nz], pb], u0, u1)], n = Math.max(2, Math.round((top - foot) / 3.15));
    for (let k = 0; k < n; k++) { const s = l * (k + .5) / n, cn = pa[0] + un * s, cz = pa[1] + uz * s; wood.push(box(sideRect(f, u0, u1, cn - .7, cn + 1.2), cz - .55, cz + .55)); }
    return {
      wood: wood.map(m => tag(m, id, 'wood')),
      cut: tag(box(sideRect(f, u0, u1, -W - 1 - sg, 1), top, top + 3.6), id, 'inner'),
      clear: box(sideRect(f, u0 - .3, u1 + .3, -.5, run + 2.2), foot + .01, top + 3.6),
    };
  }

  /** outside: solid steps, and the gap in the battlements where they arrive. inside: steps, the wall that carries the deck beside them, and the opening above */
  function stairs(o, a) {
    const { f, poly, way, w, top } = a, id = a.h.p.id, more = { feat: o.id };
    if (!a.down) return { solid: tag(way ? punch(f, poly, -a.h.p.overhang - 1, w) : sweep(f, poly, o.u - w / 2, o.u + w / 2), id, 'step', { ...more, riser: a.riser }) };
    const zc = top - F;
    return { solid: tag(punch(f, poly, -a.n0 - w - .2, -a.n0 + .3), id, 'stair', more), wall: tag(box(a.wall, a.foot - .3, zc + .5), id, 'stair', more), room: tag(box(a.room, a.foot, zc), id, 'inner'), hole: tag(box(a.hole, zc - .1, top + .5), id, 'inner') };
  }
  /** a barrel resting on the sill, on a bracket that grows out of the wall at 45 degrees inside, with a small foot under its muzzle */
  function cannon(o, L) {
    const a = openingAt(L, o); if (!a) return null; const { f, z0 } = a, r = o.r, s = sag(f, Math.abs(o.u)), z = z0 + r - .05, id = a.h.p.id, more = { feat: o.id }, room = sideOf(a.h.body, o.side === 'N' || o.side === 'S' ? 'E' : 'N').len / 2;
    const out = 2.2, len = Math.min(room - 1, WT + 5 + r), along = (R, n0, n1) => { const m = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, z, 1], sg = f.s; m[f.ax ? 0 : 1] = 1; m[6] = 1; m[8 + f.ax] = sg; m[12 + f.ax] = f.c + sg * (n0 - s); m[12 + 1 - f.ax] = f.mid + o.u; return T(T(Manifold.cylinder(n1 - n0, R, R, 40)).transform(m)); };
    const bore = Math.max(.8, r * .5), h = r * .7, deep = len - .8, wedge = (poly, w) => sweep(f, poly.map(([n, q]) => [n - s, q]), o.u - w, o.u + w);
    const parts = [along(r, -len, out), wedge([[-WT + .3, z], [-WT + .3, z - r * .5 - deep + WT - .3], [-deep, z - r * .5], [-deep, z]], h), wedge([[-.7, z - r * .5], [-.7, z - r - out - .5], [out - .2, z - r * .8 ], [out - .2, z - r * .5]], h * .8)];
    return tag(less(sum(parts), [along(bore, out - 2.4, out + 1)]), id, 'iron', more);
  }

  /** Build the castle. Returns plain data (no engine objects), safe to post between threads. */
  function build(doc, { stone = false, keep = false } = {}) { const s = start(doc, stone); return s && finish(s, s.jobs.map(j => carveJob(M3, j)), keep); }
  /** The same in steps: start() makes the plain castle and lists the surfaces to carve, each of which can go to another thread as carveJob(); finish() puts their grooves in. */
  function start(doc, stone = false) {
    bin = []; tags = new Map();
    const t0 = Date.now(), L = layout(doc), warnings = []; L.slope = !!doc.style.slope;
    if (!L.infos.length) return null;
    const solids = [], airs = [], wood = [], cuts = [], blockers = [], props = [], hung = [], voids = [];
    const flights = doc.features.filter(o => o.kind === 'stairs').map(o => ({ o, a: stairsAt(L, o) })), doors = L.bottom ? doc.features.filter(isHole).map(o => openingAt(L, o)).filter(Boolean).map(a => ({ r: sideRect(a.f, a.u0 - .8, a.u1 + .8, -WT - 4, WT + 4), z0: a.z0, z1: a.z1 })) : [];
    L.infos.forEach((i, n) => {
      solids.push(...shell(i, L)); if (i.p.kind === 'tower' && !i.p.bare) solids.push(parapet(i, L, flights.filter(q => q.a && !q.a.down && q.a.h === i).map(({ a }) => sideRect(a.f, ...a.gate, -W - 1 - sag(a.f, Math.max(...a.gate.map(Math.abs))), 1))));
      const r = rooms(i, L, doors);
      const over = L.infos.filter((j, m) => j !== i && j.p.kind !== 'leanto' && j !== i.host && hits(i.body, j.body) && (j.z1 > i.z1 + .01 || (Math.abs(j.z1 - i.z1) <= .01 && m < n)))
        .map(j => box(j.body, j.base ? j.base - .3 : -5, j.z1));    // a taller part keeps its own walls
      for (const a of r.air) airs.push(less(a, over));
      wood.push(...r.wood); for (const [q, lo, hi] of r.block) blockers.push(box(q, lo, hi));
    });
    for (const { o, a } of flights) {
      if (!a) { warnings.push({ id: o.id, text: `${o.name || 'Stairs'}: no room for them there, so they are left out` }); continue; }
      const c = stairs(o, a); if (!a.down) { solids.push(c.solid); continue; } airs.push(c.room); cuts.push(c.hole); wood.push(c.solid, c.wall);
    }
    for (const o of doc.features) {
      if (o.kind === 'stairs') continue;
      if (o.kind === 'cannon') { const c = cannon(o, L); if (c) { wood.push(c); cuts.push(opening(o, L)); } continue; }
      if (o.kind === 'opening') { const c = opening(o, L), q = c && o.door ? D.fit(o, L, T, tag, -1) : null; if (q?.why) warnings.push({ id: o.id, text: `${o.name || 'Door'}: ${q.why}, so it is just an opening` }); else if (q) { cuts.push(...q.cuts); blockers.push(...q.bars); props.push(...q.props); hung.push(q); }
        if (c) { cuts.push(c); voids.push({ id: o.id, c }); } else warnings.push({ id: o.id, text: `${o.name || 'Door'}: there is no deck on that side, so it is left out` }); }
      else { const c = ladder(o, L); if (c) { wood.push(...c.wood); cuts.push(c.cut); } }
    }
    for (const q of hung) wood.push(tag(less(q.frame, [...voids.filter(v => v.id !== q.id).map(v => v.c), ...hung.filter(p => p !== q).flatMap(p => p.cuts)]), q.a.h.p.id, 'inner'));      // a frame never fills the doorway or the hinge holes next to it
    let out = less(sum(solids), [...airs, ...cuts]);
    const w = wood.length ? T(sum(wood).trimByPlane([0, 0, 1], 0)) : null;
    let m = T((w ? T(out.add(w)) : out).trimByPlane([0, 0, 1], 0));      // before the carving, which only ever takes away
    for (const q of hung) if (D.sweep(q, m, T).some(v => v > .05)) warnings.push({ id: q.id, text: `${q.name}: something is in the way, so it can't open` });
    return { doc, t0, L, warnings, blockers, props, hung, stone, out, w, m, bin, tags, jobs: stone ? plan(M3, T, m, tags, doc, L) : [] };
  }
  function finish(s, carved = [], keep = false) {
    bin = s.bin; tags = s.tags; const { t0, warnings, blockers, props, hung, stone, w } = s, data = b => { const q = b.getMesh(); return { pos: strip(q), tri: q.triVerts }; }; let { m } = s; const cut = steps => carved.filter(d => d && !!d.steps === steps).map(d => grooves(M3, T, tags, d)), cuts = cut(false), joints = cut(true);
    if (cuts.length) { const j = T(Manifold.union(cuts)); m = less(m, [w ? T(j.subtract(w)) : j]); } if (joints.length) m = less(m, joints);      // ladders and door frames are never carved, but steps inside are
    if (stone) m = T(m.simplify(.004));
    let pieces = 1;
    const ps = m.decompose().map(T);
    if (ps.length > 1) { const big = ps.filter(p => p.volume() > .5); pieces = big.length; if (big.length < ps.length) m = sum(big); }
    const g = m.getMesh(), bb = m.boundingBox(), nt = g.triVerts.length / 3, face = new Uint16Array(nt), list = [], seen = new Map();
    for (let r = 0; r < g.runOriginalID.length; r++) {
      const t = tags.get(g.runOriginalID[r]) || { part: null, mat: 'wall' }, k = t.part + '|' + t.mat + '|' + (t.feat || '');
      if (!seen.has(k)) { seen.set(k, list.length); list.push(t); }
      face.fill(seen.get(k), g.runIndex[r] / 3, g.runIndex[r + 1] / 3);
    }
    const res = {
      mesh: { pos: strip(g), tri: g.triVerts, face, tags: list }, pieces, warnings, volume: m.volume(), status: String(m.status()),
      min: [...bb.min], max: [...bb.max], blockers: blockers.map(data), props: props.map(data), doors: hung.map(D.hang),
    };
    if (keep) res.manifold = m.translate([0, 0, 0]);
    for (const b of bin) b.delete(); bin = [];
    res.ms = Date.now() - t0; return res;
  }
  return { build, start, finish, sweep: D.sweep, carveJob: j => carveJob(M3, j) };
}
const strip = g => { if (g.numProp === 3) return g.vertProperties; const n = g.vertProperties.length / g.numProp, o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o[i * 3 + k] = g.vertProperties[i * g.numProp + k]; return o; };
export function ccw(p) { let a = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; }); return a < 0 ? [...p].reverse() : p; }
/** join vertices at the same spot, as a slicer reading the file would */
export function weld(mesh) {
  const at = new Map(), pos = [], map = new Uint32Array(mesh.pos.length / 3), tri = [];
  for (let i = 0; i < map.length; i++) { const v = [0, 1, 2].map(k => Math.fround(mesh.pos[i * 3 + k])), key = v.join(); if (!at.has(key)) { at.set(key, pos.length / 3); pos.push(...v); } map[i] = at.get(key); }
  for (let i = 0; i < mesh.tri.length; i += 3) { const a = map[mesh.tri[i]], b = map[mesh.tri[i + 1]], c = map[mesh.tri[i + 2]]; if (a !== b && b !== c && a !== c) tri.push(a, b, c); }
  return { pos: Float32Array.from(pos), tri: Uint32Array.from(tri) };
}
/** edges not shared by exactly one triangle each way; 0 = watertight */
export function openEdges({ tri }) {
  const e = new Map(); let bad = 0;
  for (let i = 0; i < tri.length; i += 3) for (let k = 0; k < 3; k++) { const a = tri[i + k], b = tri[i + (k + 1) % 3], key = a < b ? a * 4294967 + b : b * 4294967 + a; e.set(key, (e.get(key) || 0) + (a < b ? 1 : -1)); }
  for (const v of e.values()) if (v) bad++; return bad;
}
