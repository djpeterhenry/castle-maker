// Carves the walls into rows of slightly uneven stones. Joints are cut inward, so sizes don't change.
// Roofs get overlapping shingles the same way. Ladders, floors and rooms stay smooth.
//
// It happens in two steps, so walls can be carved side by side and kept when they have not changed:
//   plan()     looks at the plain castle and lists the surfaces to carve, each as plain data with a key that says what it looks like
//   carveJob() turns one of those into the grooves to cut away, using nothing but that data
import { W, PH, MH, FL, LW, circle, sideOf, openingAt, ladderAt, portOf, isHole, stairsAt } from './layout.js';
const D = .5, GT = .72, GB = .34;             // joint depth, width at the face, width at the bottom
const JIT = .13, LEN = 4.3, ROW = 2.87;       // corner wobble, typical stone length, row height
// The underside of a stone hangs over the joint below it. Slicers prop up anything flatter than about 20 degrees, so it has to rise
// steeply to the face: joints sit DROP lower at the bottom than at the face, and lower corners hardly wobble downward.
const DROP = .17, IN = D + .03, low = j => j < 0 ? j * .3 : j;   // IN: how deep the stones reach, just past the joints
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

export function plan(M3, T, solid, tags, doc, L) {
  const seed = doc.style.seed || 1, jobs = [];
  // every flat, upright wall face of the finished castle, grouped by plane and part
  const g = solid.getMesh(), V = g.vertProperties, np = g.numProp, planes = new Map(), bent = curved(g, tags, L);
  const edges = [];                                               // where the joints of floors reach the edge of a wall: { z, meet(ax, s, c) -> { lo, hi, at } or null }
  if (doc.style.floors !== false) jobs.push(...planFloors(M3, T, g, tags, L, seed, edges));
  for (let r = 0; r < g.runOriginalID.length; r++) {
    const t = tags.get(g.runOriginalID[r]); if (!t || !['wall', 'slope', 'step'].includes(t.mat)) continue;
    for (let i = g.runIndex[r]; i < g.runIndex[r + 1]; i += 3) {
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; });
      if (bent.has(i)) continue;
      if (t.mat === 'slope') {                                     // the slope under an overhang: v runs up along it
        const c = cross(sub(q[1], q[0]), sub(q[2], q[0])), l = Math.hypot(...c); if (l < 1e-5) continue; const n = c.map(v => v / l), ax = Math.abs(n[0]) > .1 ? 0 : 1; if (n[2] > -.1 || n[2] < -.98) continue;
        const s = Math.sign(n[ax]), up = [0, 0, 0]; up[ax] = s * -n[2]; up[2] = Math.abs(n[ax]);
        const key = [t.part, 'slope', ax, s, ...L.parts.get(t.part).p.hang ? [Math.round(dot(n, q[0]))] : []].join('|'); if (!planes.has(key)) planes.set(key, { part: t.part, ax, s, l: 0, raw: [], tris: [] });
        const pl = planes.get(key); pl.raw.push(q); if (l > pl.l) Object.assign(pl, { l, n, up, d: dot(n, q[0]) }); continue;      // the biggest triangle knows the direction best
      }
      for (const ax of [0, 1]) if (Math.abs(q[0][ax] - q[1][ax]) < 1e-3 && Math.abs(q[0][ax] - q[2][ax]) < 1e-3) {
        const [a, b, c] = q.map(v => [v[1 - ax], v[2]]), cr = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(cr) < 1e-6) break;
        const s = (cr > 0) === (ax === 0) ? 1 : -1, key = [t.part, ax, s, q[0][ax].toFixed(2), ...t.feat ? [t.feat] : []].join('|'); if (t.riser?.[0] === ax && t.riser[1] === s) break;      // the sides of stairs are stone, the steps stay smooth
        if (!planes.has(key)) planes.set(key, { part: t.part, feat: t.feat, ax, s, c: q[0][ax], tris: [] });
        planes.get(key).tris.push(cr > 0 ? [a, b, c] : [a, c, b]); break;
      }
    }
  }
  if (doc.style.steps !== false) jobs.push(...planSteps(M3, T, g, tags, doc, L, seed, edges));
  // rows line up all around the castle
  const R0 = rng(hash('rows' + seed)), top = Math.max(...L.infos.map(i => i.crown)) + 9, lines = [0];
  while (lines.at(-1) < top) lines.push(lines.at(-1) + ROW * (.82 + .36 * R0()));
  const joint = new Map();                                         // rows for parts that share a wall with another part
  const rowsOf = i => {
    const fit = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + (b - a) * k / n);
    const upto = z => { const r = lines.filter(v => v > i.base + 1.4 && v < z - 1.4); return [i.base, ...r, z]; };
    if (joint.has(i.p.id)) return joint.get(i.p.id)([]); return i.p.bare ? upto(i.deck) : i.p.kind === 'tower' ? [...upto(L.slope && i.p.overhang ? i.zb - Math.min(i.p.overhang, i.zb - i.base - 1) : i.zb), ...L.slope && i.p.overhang ? [i.zb] : [], ...fit(i.zb, i.zb + PH, 3).slice(1), i.zb + PH + MH] : upto(i.crown + 2);
  };
  // frames around doors and windows
  const special = [], put = (ax, s, c, poly) => special.push({ ax, s, c, poly });
  for (let o of doc.features) {
    if (o.kind === 'stairs') continue; if (isHole(o)) { o = portOf(o);
      const a = openingAt(L, o); if (!a) continue; const { f, z0, z1 } = a, m = f.mid + o.u, r = o.w / 2, add = p => put(f.ax, f.s, f.c, p);
      if (o.door && !a.h.body.round) {                              // whole stones around the hinge holes
        const k = L.k; add(rect(m - r - 1.6 * k, m + r + 1.6 * k, z1, z1 + 2.7 * k)); if (o.door === 'swing') add(rect(m - r - 1.2 * k, m + r + 1.2 * k, z0 - 3 * k, z0)); else for (const s of [m - r - 3 * k, m + r]) add(rect(s, s + 3 * k, z1 - 5 * k, z1));
      } else if (o.arch) {
        const n = Math.max(5, Math.round(r * 2.1)), sp = Math.max(z0 + .5, z1 - r), k = (z1 - sp) / r, ro = r + Math.min(2.6, 1.2 + r * .35), at = (R, q) => [m + R * Math.cos(q), sp + R * k * Math.sin(q)];
        for (let j = 0; j < n; j++) { const p = Math.PI * j / n, q = Math.PI * (j + 1) / n; add([at(r - .5, q), at(r - .5, p), at(ro, p), at(ro, (p + q) / 2), at(ro, q)]); }
      } else { add(rect(m - r - 1.5, m + r + 1.5, z1, z1 + 1.9)); if (z0 > a.h.base + 2 && o.z !== 'deck') add(rect(m - r - 1.1, m + r + 1.1, z0 - 1.5, z0)); }
    } else {
      const a = ladderAt(L, o); if (!a) continue; const f = a.f, m = f.mid + o.u, q = rect(m - LW / 2 - 1.5, m + LW / 2 + 1.5, a.top + 3.6, a.h.zb + PH);
      put(f.ax, f.s, f.c, q); put(f.ax, -f.s, f.c - f.s * W, q);
    }
  }
  const flats = []; for (const [key, pl] of planes) {
    if (pl.up) pl.tris = pl.raw.map(q => ccw(q.map(v => [v[1 - pl.ax], dot(v, pl.up)])));
    const reg = joined(M3, T, pl.tris); if (reg.area() < .5) continue; flats.push(Object.assign(pl, { key, reg, group: null }));
  }
  const flights = doc.style.steps !== false ? doc.features.flatMap(o => o.kind === 'stairs' && !o.down ? flightOf(L, o) || [] : []) : [], walls = sharedWalls(M3, T, flats, L, lines, joint, flights);
  for (const pl of flats) {
    const { part, feat, ax, s, c, n, up, d, reg } = pl, wall = walls.get(pl), here = up ? [] : flights.filter(q => (wall?.members || [pl]).some(m => meets(q, m))), tops = up ? [] : edges.flatMap(e => e.z > (wall?.reg || reg).bounds().min[1] + 1 ? e.meet(ax, s, c).filter(q => q.hi - q.lo > 1.5).map(q => ({ z: e.z, ...q })) : []), side = here.filter(q => q.c !== ax && (wall?.members || [pl]).some(m => m.feat === q.id)), bb = (wall?.reg || reg).bounds(), lo = bb.min[1], hi = bb.max[1];
    const sp = up ? [] : special.filter(q => q.ax === ax && q.s === s && Math.abs(q.c - c) < .02 && q.poly.some(v => v[1] > lo && v[1] < hi)).map(q => q.poly), all = up ? null : joint.has(part) ? joint.get(part)(here) : rowsOf(L.parts.get(part)), used = up ? null : all.filter((z, k, a) => (a[k + 1] ?? z) > lo - .1 && (a[k - 1] ?? z) < hi + .1 && !(joint.has(part) && (z > lo + .01 && z < lo + 1.4 || z < hi - .01 && z > hi - 1.4)));
    jobs.push({ type: 'flat', part, ...feat && { feat }, seed: hash((wall?.key || pl.key) + seed), ax, s, c, n, up, d, polys: reg.toPolygons(), ...wall && { wall: wall.reg.toPolygons() }, rows: used, ...!up && joint.has(part) && { odd: used.map(z => all.indexOf(z) % 2) }, ...side.length && { steps: side.flatMap(q => q.treads.slice(1).map(t => ({ ...t, s: q.s }))) }, ...tops.length && { tops }, frames: sp });
  }
  if (doc.style.shingles !== false) jobs.push(...planRoofs(M3, T, g, tags, L, seed, bent));
  jobs.push(...planRound(M3, T, bent, doc, L, rowsOf, special, seed));
  for (const j of jobs) j.key = keyOf(j);
  return jobs;
}
/**
 * Where walls of several parts, or the slopes under their battlements, run on in one plane, the stones have to run on too. Finds those walls: each surface -> { key, reg: the whole wall },
 * and gives the parts joined that way the same rows (into joint), with a joint at each of their tops, so rows also line up around their corners.
 */
function sharedWalls(M3, T, flats, L, lines, joint, flights) {
  const lead = new Map(), top = (m, a) => { while (m.has(a)) a = m.get(a); return a; }, link = (m, a, b) => { a = top(m, a); b = top(m, b); if (a !== b) m.set(b, a); }, kin = new Map(), out = new Map(), sets = new Map();
  const planes = Map.groupBy(flats, p => (p.up ? [p.ax, p.s, ...p.n.map(v => r4(v).toFixed(3)), p.d.toFixed(2)] : [p.ax, p.s, p.c.toFixed(2)]).join('|')), grown = p => p.grown ??= T(p.reg.offset(.02, 'Miter'));
  for (const ps of planes.values()) for (let i = 0; i < ps.length; i++) for (let j = 0; j < i; j++) {
    const a = ps[i].reg.bounds(), b = ps[j].reg.bounds(); if ([0, 1].some(k => a.min[k] > b.max[k] + .03 || b.min[k] > a.max[k] + .03)) continue;
    if (T(grown(ps[i]).intersect(grown(ps[j]))).area() > .04) link(lead, ps[i], ps[j]);      // they touch along 1 mm or more
  }
  for (const p of flats) { const a = top(lead, p); if (!sets.has(a)) sets.set(a, []); sets.get(a).push(p); }
  for (const ps of sets.values()) if (ps.length > 1) {
    const w = { members: ps, key: ps.map(p => p.key).sort().join('+'), reg: joined(M3, T, ps.flatMap(p => p.tris)) }; for (const p of ps) { out.set(p, w); if (!p.up) link(kin, ps[0].part, p.part); }
  }
  const groups = Map.groupBy(new Set([...[...out.keys()].filter(p => !p.up).map(p => p.part), ...flights.map(q => q.host)]), id => top(kin, id));
  for (const ids of groups.values()) {
    const infos = ids.map(id => L.parts.get(id)).filter(i => i.p.kind === 'tower'), mine = flights.filter(q => ids.includes(q.host)), known = new Map();
    const tops = infos.flatMap(i => i.p.bare ? [i.deck] : [...i.p.overhang ? [...L.slope ? [i.zb - Math.min(i.p.overhang, i.zb - i.base - 1)] : [], i.zb] : [], i.zb + PH, i.zb + PH + MH]).sort((a, b) => a - b);
    const blocks = infos.filter(i => !i.p.bare).map(i => i.zb + PH), whole = v => !blocks.some(z => v > z && v < z + MH), levels = q => q.treads.map(t => t.z);      // battlement blocks stay whole
    /** the rows of a wall, given the stairs that meet it. Their steps are courses of that wall; elsewhere the tops come first and steps only where they fit in between */
    const make = here => {
      const rows = [0], take = zs => { for (const z of zs) if (rows.every(v => Math.abs(z - v) > 1.4)) rows.push(z); }; for (const q of here) take(levels(q)); take(tops); for (const q of mine) take(levels(q).filter(whole));
      const fixed = new Set(rows), all = [...rows, ...lines.filter(v => rows.every(z => Math.abs(z - v) > 1.4) && whole(v))].sort((a, b) => a - b);
      for (let k = 1; k + 1 < all.length; k++) if (!fixed.has(all[k]) && (fixed.has(all[k - 1]) || fixed.has(all[k + 1])) && Math.max(all[k] - all[k - 1], all[k + 1] - all[k]) > 3.7) all[k] = (all[k - 1] + all[k + 1]) / 2;      // no tall row next to a top
      return all;
    };
    const rows = here => { const k = here.map(q => q.id).join('|'); if (!known.has(k)) known.set(k, make(here)); return known.get(k); }; for (const id of ids) joint.set(id, rows);
  }
  return out;
}
/** outside stairs: which way the fronts of their steps face (axis c, sign s), and each step's height, front edge and where the next one starts, from the top down */
function flightOf(L, o) {
  const a = stairsAt(L, o); if (!a) return null; const { f, way, poly } = a, c = way ? 1 - f.ax : f.ax, s = way ? -way : f.s, at = v => way ? f.mid + v : f.c + f.s * v, P = poly.slice(1, -1), treads = [];
  for (let k = 0; k + 1 < P.length; k++) if (Math.abs(P[k][1] - P[k + 1][1]) < 1e-6) { const e = [at(P[k][0]), at(P[k + 1][0])].sort((p, q) => s * (q - p)); treads.push({ z: P[k][1], front: e[0], back: e[1] }); }
  return { id: o.id, host: o.host, f, over: a.h.p.overhang, c, s, treads };
}
/** do these stairs run into this wall: their own sides, or the wall they stand against */
const meets = (q, m) => m.feat ? m.feat === q.id : m.part === q.host && m.ax === q.f.ax && m.s === q.f.s && m.s * (q.f.c - m.c) > -.1 && m.s * (q.f.c - m.c) < q.over + .1;
const r4 = v => Math.round(v * 1e4) / 1e4 + 0;
/** the same surface always gets the same key, whichever way the engine happened to cut it into triangles */
function keyOf(job) {
  const outline = ps => ps.map(p => { const q = p.map(v => [r4(v[0]), r4(v[1])]); let k = 0; q.forEach((v, i) => { if (v[0] < q[k][0] || v[0] === q[k][0] && v[1] < q[k][1]) k = i; }); return [...q.slice(k), ...q.slice(0, k)].join(' '); }).sort().join(';');
  const text = JSON.stringify(job, (k, v) => k === 'polys' || k === 'wall' ? outline(v) : typeof v === 'number' ? r4(v) : v);
  let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return `${job.type}|${job.part}|${text.length}|${(a >>> 0).toString(36)}|${(b >>> 0).toString(36)}`;
}

/** Carve one surface. Returns its grooves as plain mesh data, safe to post between threads and to keep. */
export function carveJob(M3, job) {
  const bin = [], T = m => (bin.push(m), m), mats = new Map(), tag = (m, mat) => { const o = T(m.asOriginal()); mats.set(o.originalID(), mat); return o; };
  try {
    const m = { flat: carveFlat, floor: carveFloor, steps: carveSteps, roof: carveRoof, round: carveRound }[job.type](M3, T, tag, job); if (!m || m.isEmpty()) return null; const g = m.getMesh(), copy = a => a.slice();
    return { pos: copy(g.vertProperties), tri: copy(g.triVerts), from: copy(g.mergeFromVert), to: copy(g.mergeToVert), runs: copy(g.runIndex), mats: [...g.runOriginalID].map(id => mats.get(id)), part: job.part, feat: job.feat, steps: job.type === 'steps' };
  } finally { for (const b of bin) b.delete(); }
}
/** the grooves of one surface, back in the engine */
export function grooves(M3, T, tags, d) {
  const first = M3.Manifold.reserveIDs(d.mats.length); d.mats.forEach((mat, k) => tags.set(first + k, { part: d.part, mat, ...d.feat && { feat: d.feat } }));
  return T(new M3.Manifold(new M3.Mesh({ numProp: 3, vertProperties: d.pos, triVerts: d.tri, mergeFromVert: d.from, mergeToVert: d.to, runIndex: d.runs, runOriginalID: Uint32Array.from(d.mats, (_, k) => first + k) })));
}

function carveFlat(M3, T, tag, pl) {
  const { Manifold, CrossSection } = M3, R = rng(pl.seed), rnd = (a, b) => a + (b - a) * R(), own = T(new CrossSection(pl.polys)), polys = pl.wall || pl.polys, whole = pl.wall ? T(new CrossSection(pl.wall)) : own, bb = whole.bounds(), lo = bb.min[1], hi = bb.max[1];
    // on a wall shared with other parts every stone is worked out, so all of them get the same ones, but only the ones here are made; the hair of overlap leaves no fin between two parts
    const reg = pl.wall ? T(T(own.offset(.01, 'Miter')).intersect(whole)) : own, mine = reg.bounds(), near = v => v.some(q => q[0] > mine.min[0] - .1) && v.some(q => q[0] < mine.max[0] + .1) && v.some(q => q[1] > mine.min[1] - .3) && v.some(q => q[1] < mine.max[1] + .3);
    const m2 = Math.max(1, Math.round((hi - lo) / 2.3)), Z = pl.up ? Array.from({ length: m2 + 1 }, (_, k) => lo + (hi - lo) * k / m2) : pl.rows;
    const spans = z => {                                            // where a row crosses the wall
      const x = []; for (const p of polys) for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((a[1] > z) !== (b[1] > z)) x.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); }
      x.sort((a, b) => a - b); const s = []; for (let i = 0; i + 1 < x.length; i += 2) if (x[i + 1] - x[i] > .3) s.push([x[i], x[i + 1]]); return s;
    };
    const stone = (poly, end = false, even = 0) => {                // end: nothing above it on this wall, so its top edge stays flush with whatever leans out there. even: 1 a level face, 2 straight edges too
      const b = inset(poly, GB / 2), t = inset(poly, GT / 2); if (!b || !t) return null; const w0 = rnd(.02, .2);
      const wob = even > 1 ? 0 : JIT, mid = t.reduce((v, q) => v + q[1], 0) / t.length;
      const v = [...b.map(q => [q[0], q[1] - DROP, -IN]), ...t.map(q => [q[0] + rnd(-wob, wob), q[1] + (q[1] < mid ? low : v => v)(rnd(-wob, wob)), -(w => even || end && q[1] > mid ? .02 : w)(Math.min(.3, Math.max(.02, w0 + rnd(-.07, .07))))])]; return pl.wall && !near(v) ? null : T(Manifold.hull(v));
    };
    /** under an overhang: each course starts a little further in and leans out over the one below. No groove runs along the slope, as its upper lip would hang in the air */
    const corbel = (a, c, z0, z1, first, last) => {
      const e = D + .2, d = first ? 0 : LAP, w = last ? 0 : rnd(0, .06), v = first ? z0 - 2 : z0 + LAP, x0 = a + GT / 2 + rnd(-JIT, JIT) / 2, x1 = c - GT / 2 + rnd(-JIT, JIT) / 2; if (x1 - x0 < .3) return null;
      const side = (x, o) => [[x, v, -d - w], [x, z1, -w], [x, z1 + (last ? 2 : 0), -w], [o, z1 + (last ? 2 : e), -e], [o, first ? z0 - 2 : z0, -e]];
      return T(Manifold.hull([...side(x0, a + GB / 2), ...side(x1, c - GB / 2)]));
    };
    let S = [];
    for (let i = 0; i + 1 < Z.length; i++) {
      let z0 = Z[i], z1 = Z[i + 1]; if (z1 <= lo + .01 || z0 >= hi - .01) continue;
      const sp = spans((Math.max(z0, lo) + Math.min(z1, hi)) / 2);
      if (z0 <= lo + .01) z0 = lo - 2; if (z1 >= hi - .01) z1 = hi + 2;      // no joint along the wall's own edges
      const above = !pl.up && z1 < hi ? spans(z1 + .04) : null, ends = (a, b) => above && !above.some(q => q[0] < b && q[1] > a);   // part of a face can stop lower than the rest
      sp.forEach(([a, b], j) => {
        // a step's end stone is one block: it shows on top, in front and here, and reaches in under the next step, so it has no joint before that
        const st = pl.steps?.find(q => Math.abs(q.z - Z[i + 1]) < .05 && Math.abs((q.s > 0 ? b : a) - q.front) < .15);
        if (st) {
          const deep = Math.abs(st.front - st.back), L = deep + rnd(.9, 2.2), rest = b - a - L, n = rest < 1.8 ? 0 : Math.max(1, Math.round(rest / LEN)), f = Array.from({ length: n }, () => rnd(.75, 1.25)), tot = f.reduce((x, y) => x + y, 0), u = [0, n ? L : b - a]; for (const v of f) u.push(u.at(-1) + v / tot * rest);
          const x = u.map(v => st.s > 0 ? b - v : a + v); x[0] += st.s * 3; x[x.length - 1] -= st.s * Math.min(3, j && st.s > 0 ? (a - sp[j - 1][1]) / 2 : j < sp.length - 1 && st.s < 0 ? (sp[j + 1][0] - b) / 2 : 3);
          for (let k = 0; k + 1 < x.length; k++) { const p = Math.min(x[k], x[k + 1]), q = Math.max(x[k], x[k + 1]), m = stone(rect(p, q, z0, ends(p, q) ? z1 + .6 : z1), z1 > hi || ends(p, q), k ? 0 : 1); if (m) S.push(m); }
          const e = st.back - st.s * GT / 2, m = stone(rect(Math.min(e, x[0]), Math.max(e, x[0]), (Z[i] + z1) / 2, z1 + .6), true, 2); if (m) S.push(m); return;      // up to its top where that is a step
        }
        const n = Math.max(1, Math.round((b - a) / LEN)), f = Array.from({ length: n }, () => rnd(.65, 1.35));
        if (n > 1) { const k = ((pl.odd ? pl.odd[i] : i) + pl.ax) % 2; f[0] = k ? 1.3 : .72; f[n - 1] = k ? 1.3 : .72; }     // long and short corner stones take turns
        const tot = f.reduce((x, y) => x + y); let u = [a]; for (const v of f) u.push(u.at(-1) + v / tot * (b - a));
        for (const t of pl.tops || []) if (Math.abs(Math.min(Z[i + 1], hi) - t.z) < .05 && t.lo < b - .5 && t.hi > a + .5) {      // the edge of a floor: its slabs are the stones of this course
          const at = t.at.filter(v => v > a + .6 && v < b - .6), ends = [...at, ...t.lo > a + 1 ? [t.lo] : [], ...t.hi < b - 1 ? [t.hi] : []], near = v => v > t.lo - .5 && v < t.hi + .5 || ends.some(q => Math.abs(q - v) < 1.6); u = [a, ...[...u.slice(1, -1).filter(v => !near(v)), ...at].sort((x, y) => x - y), b];
        }
        const n1 = u.length - 1; u[0] -= j ? Math.min(3, (a - sp[j - 1][1]) / 2) : 3; u[n1] += j < sp.length - 1 ? Math.min(3, (sp[j + 1][0] - b) / 2) : 3;
        for (let k = 0; k < n1; k++) { const m = pl.up ? corbel(u[k], u[k + 1], Z[i], Z[i + 1], !i, i + 2 === Z.length) : stone(rect(u[k], u[k + 1], z0, ends(u[k], u[k + 1]) ? z1 + .6 : z1), z1 > hi || ends(u[k], u[k + 1])); if (m) S.push(m); }
      });
    }
    if (!S.length) return null;
    const sp = pl.frames;
    let set = T(Manifold.union(S));
    if (sp.length) {
      const hole = T(T(T(CrossSection.union(sp.map(p => T(new CrossSection([p]))))).offset(GB / 2, 'Miter')).extrude(9));
      set = T(T(set.subtract(T(hole.translate([0, 0, -5])))).add(T(Manifold.union(sp.map(p => stone(p)).filter(Boolean)))));
    }
    const cut = T(tag(T(T(reg.extrude(D + .2)).translate([0, 0, -D])), 'joint').subtract(tag(set, 'stone'))), m = new Array(16).fill(0);
    m[1 - pl.ax] = 1; m[15] = 1;
    if (pl.up) for (let k = 0; k < 3; k++) { m[4 + k] = pl.up[k]; m[8 + k] = pl.n[k]; m[12 + k] = pl.n[k] * pl.d; } else { m[6] = 1; m[8 + pl.ax] = pl.s; m[12 + pl.ax] = pl.c; }
    return T(cut.transform(m));
}

// ---------- paved floors ----------
const PD = .3, PG = .5, SLAB = 6, PAVE = 4.4;                      // groove depth and width, typical slab length, row height

/** the decks and courtyard floors, one job for each stretch of floor at one height, whichever parts it belongs to */
function planFloors(M3, T, g, tags, L, seed, edges) {
  const V = g.vertProperties, np = g.numProp, open = L.infos.filter(i => i.p.kind === 'tower' || i.p.kind === 'yard'), levels = new Map(), out = [];
  for (let r = 0; r < g.runOriginalID.length; r++) {
    if (!['wall', 'ground'].includes(tags.get(g.runOriginalID[r])?.mat)) continue;
    for (let i = g.runIndex[r]; i < g.runIndex[r + 1]; i += 3) {
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; }), z = q[0][2]; if (Math.abs(q[1][2] - z) > 1e-3 || Math.abs(q[2][2] - z) > 1e-3) continue;
      if ((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]) < 1e-6) continue;      // facing up
      const x = (q[0][0] + q[1][0] + q[2][0]) / 3, y = (q[0][1] + q[1][1] + q[2][1]) / 3, on = open.find(j => Math.abs(j.z1 - z) < .02 && x > j.top.x0 && x < j.top.x1 && y > j.top.y0 && y < j.top.y1); if (!on) continue;      // not the top of a battlement
      const key = on.z1.toFixed(2); if (!levels.has(key)) levels.set(key, { z, part: on.p.id, tris: [] }); levels.get(key).tris.push(q.map(v => [v[0], v[1]]));
    }
  }
  for (const [key, f] of levels) for (const reg of joined(M3, T, f.tris).decompose().map(T)) {
    if (reg.area() < 6) continue; const b = reg.bounds(), polys = reg.toPolygons(), slabs = pave(M3, T, polys, hash(['floor', key, r4(b.min[0]), r4(b.min[1]), seed].join('|'))).toPolygons(); out.push({ type: 'floor', part: f.part, z: f.z, polys, slabs });
    edges.push({ z: f.z, meet: (ax, s, c) => {                     // along a line just inside the edge, every gap between two slabs is a joint
      const x = [], w = c - s * .05; for (const p of slabs) for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; if ((a[ax] > w) !== (b[ax] > w)) x.push(a[1 - ax] + (b[1 - ax] - a[1 - ax]) * (w - a[ax]) / (b[ax] - a[ax])); }
      x.sort((a, b) => a - b); const runs = []; for (let i = 0; i + 1 < x.length; i += 2) { const q = runs.at(-1); if (q && x[i] - q.hi < 1.2) { if (x[i] - q.hi > .1) q.at.push((x[i] + q.hi) / 2); q.hi = x[i + 1]; } else runs.push({ lo: x[i], hi: x[i + 1], at: [] }); } return runs;
    } });
  }
  return out;
}
/** slabs in uneven rows. Their tops all stay level, so things stand well on them: only the joints are cut */
function pave(M3, T, polys, seed) {
  const { CrossSection } = M3, R = rng(seed), rnd = (a, b) => a + (b - a) * R(), reg = T(new CrossSection(polys)), bb = reg.bounds(), size = [0, 1].map(k => bb.max[k] - bb.min[k]);
  const ax = size[0] >= size[1] ? 0 : 1, at = (u, v) => ax ? [v, u] : [u, v], lo = bb.min[1 - ax], hi = bb.max[1 - ax], poly = p => T(new CrossSection([ax ? [...p].reverse() : p]));      // rows run the long way
  const edges = polys.flatMap(p => p.flatMap((a, i) => { const b = p[(i + 1) % p.length]; return Math.abs(a[1 - ax] - b[1 - ax]) < .01 && Math.abs(a[ax] - b[ax]) > 2 ? [a[1 - ax]] : []; })).sort((a, b) => a - b);
  const hard = [lo]; for (const e of edges) if (e - hard.at(-1) > 2.2 && hi - e > 2.2) hard.push(e); hard.push(hi);      // rows end where the floor does, at stairwells and steps in its outline too
  const rows = [lo]; for (let k = 0; k + 1 < hard.length; k++) { const n = Math.max(1, Math.round((hard[k + 1] - hard[k]) / PAVE)), f = Array.from({ length: n }, () => rnd(.85, 1.15)), sum = f.reduce((a, b) => a + b); let v = hard[k]; for (const q of f) rows.push(v += q / sum * (hard[k + 1] - hard[k])); }
  /** what a slab needs to reach the edge where the floor ends beside its row, as along an opening: a joint there would be a thin ledge */
  const out = (piece, own, v0, v1) => {
    if (own.isEmpty()) return []; const b = own.bounds(), u0 = b.min[ax], u1 = b.max[ax];
    return [[v0, b.min[1 - ax] + .3, .5], [v1, b.max[1 - ax] - .3, -.5]].map(([v, w, d]) => T(T(piece.intersect(poly([at(u0, Math.min(v, w)), at(u1, Math.min(v, w)), at(u1, Math.max(v, w)), at(u0, Math.max(v, w))]))).subtract(T(reg.translate(at(0, d + Math.sign(d) * Math.abs(w - v))))))).filter(q => !q.isEmpty());
  };
  const slabs = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    const v0 = rows[i] - (i ? 0 : 2), v1 = rows[i + 1] + (i + 2 < rows.length ? 0 : 2), row = T(reg.intersect(poly([at(-1e3, v0), at(1e3, v0), at(1e3, v1), at(-1e3, v1)])));
    for (const piece of row.decompose().map(T)) {
      const b = piece.bounds(), a = b.min[ax], c = b.max[ax], n = Math.max(1, Math.round((c - a) / SLAB)), f = Array.from({ length: n }, () => rnd(.75, 1.25)); if (n > 1) { f[0] = i % 2 ? 1.2 : .65; f[n - 1] = i % 2 ? .65 : 1.2; }
      const sum = f.reduce((x, y) => x + y), u = [a]; for (const v of f) u.push(u.at(-1) + v / sum * (c - a)); u[0] -= 2; u[n] += 2;
      for (let k = 0; k < n; k++) { const j = () => rnd(-.12, .12), g = PG / 2, own = T(piece.intersect(poly([at(u[k] + g + j(), v0 + g + j()), at(u[k + 1] - g + j(), v0 + g + j()), at(u[k + 1] - g + j(), v1 - g + j()), at(u[k] + g + j(), v1 - g + j())]))), whole = T(CrossSection.union([own, ...out(piece, own, v0, v1)])); slabs.push(T(T(whole.offset(-.4, 'Miter')).offset(.4, 'Miter'))); }      // no slivers along walls
    }
  }
  return T(CrossSection.union(slabs));
}
function carveFloor(M3, T, tag, job) {
  const joints = T(T(new M3.CrossSection(job.polys)).subtract(T(new M3.CrossSection(job.slabs)))); if (joints.area() < .5) return null;
  return T(tag(T(joints.extrude(PD + .2)), 'joint').translate([0, 0, job.z - PD]));
}

/** stairs, one job for each flight: joints across every step that carry on down its front, in other places on the next step */
function planSteps(M3, T, g, tags, doc, L, seed, edges) {
  const V = g.vertProperties, np = g.numProp, flights = new Map(), out = [], add = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const o of doc.features) if (o.kind === 'stairs') { const a = stairsAt(L, o); if (a) flights.set(o.id, { a, c: a.way ? 1 - a.f.ax : a.f.ax, s: a.way ? -a.way : a.f.s, treads: new Map(), fronts: new Map() }); }      // c, s: which way the fronts of the steps face
  for (let r = 0; r < g.runOriginalID.length; r++) {
    const t = tags.get(g.runOriginalID[r]), F = ['step', 'stair'].includes(t?.mat) && flights.get(t.feat); if (!F) continue;
    for (let i = g.runIndex[r]; i < g.runIndex[r + 1]; i += 3) {
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; }), n = cross(sub(q[1], q[0]), sub(q[2], q[0])), l = Math.hypot(...n); if (l < 1e-6) continue;
      if (n[2] > .999 * l) add(F.treads, q[0][2].toFixed(2), q.map(v => [v[0], v[1]])); else if (n[F.c] * F.s > .999 * l) add(F.fronts, q[0][F.c].toFixed(2), ccw(q.map(v => [v[1 - F.c], v[2]])));
    }
  }
  /** stairs down start with the edge of the deck: a course like the steps below it, with the joints of the floor above if that is paved */
  const riser = (a, c, s, first) => {
    const b = first.reg.bounds(), p = a.hole[(c ? 'y' : 'x') + (s > 0 ? 0 : 1)], lo = b.min[1 - c], hi = b.max[1 - c], tris = [];
    for (let i = 0; i < g.triVerts.length; i += 3) {
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; }); if (q.some(v => Math.abs(v[c] - p) > .01 || v[2] < first.z - .05 || v[2] > a.top + .05)) continue;
      if (cross(sub(q[1], q[0]), sub(q[2], q[0]))[c] * s > 1e-6) tris.push(ccw(q.map(v => [v[1 - c], v[2]])));
    }
    if (!tris.length) return null; const reg = T(joined(M3, T, tris).intersect(T(new M3.CrossSection([[[lo, first.z], [hi, first.z], [hi, a.top], [lo, a.top]]])))); if (reg.area() < 1) return null;
    const floor = edges.filter(e => Math.abs(e.z - a.top) < .01).flatMap(e => e.meet(c, s, p)), R = rng(hash('edge' + a.h.p.id + r4(p) + seed)), n = Math.round((hi - lo) / LEN);
    const at = doc.style.floors !== false ? floor.flatMap(q => q.at).filter(v => v > lo + .6 && v < hi - .6) : Array.from({ length: Math.max(0, n - 1) }, (_, k) => lo + (k + 1 + .3 * (R() - .5)) / n * (hi - lo)); if (!at.length) return null;
    return { z: a.top, at: at.map(v => [v, v, v + JIT * (2 * R() - 1)]), polys: [], run: [p, p], fronts: [{ p, z0: reg.bounds().min[1], polys: reg.toPolygons() }] };
  };
  for (const [id, { a, c, s, treads, fronts }] of flights) {
    const levels = [...treads].map(([z, tris]) => ({ z: +z, reg: joined(M3, T, tris) })).filter(v => v.reg.area() > 1).sort((p, q) => q.z - p.z), front = [...fronts].map(([p, tris]) => ({ p: +p, reg: joined(M3, T, tris) })).filter(v => v.reg.area() > 1);
    const lay = odd => { const R = rng(hash('steps' + id + seed)); return levels.flatMap(({ z, reg }, i) => {
      const k = i + odd;
      const b = reg.bounds(), lo = b.min[1 - c], w = b.max[1 - c] - lo, n = Math.round(w / LEN); if (n < 2) return [];
      const j = () => JIT * (2 * R() - 1), f = Array.from({ length: n }, () => .75 + .5 * R()); f[0] = k % 2 ? .72 : 1.3; f[n - 1] = n % 2 ? f[0] : k % 2 ? 1.3 : .72; const sum = f.reduce((x, y) => x + y); let u = lo;
      const at = f.slice(0, -1).map(v => { u += v / sum * w; return [u + j(), u, u + j()]; });      // where a joint is at the back of the step, at its edge, and at the bottom of its front
      return [{ z, at, polys: reg.toPolygons(), run: s > 0 ? [b.min[c], b.max[c]] : [b.max[c], b.min[c]], fronts: front.filter(v => { const q = v.reg.bounds(); return Math.abs(q.max[1] - z) < .05 && q.max[1] - q.min[1] < 5; }).map(v => ({ p: v.p, z0: v.reg.bounds().min[1], polys: v.reg.toPolygons() })) }];
    }); };
    let list = lay(0); const edge = a.down && levels.length && riser(a, c, s, levels[0]);
    if (edge) { const near = q => q[0]?.z === levels[0].z ? Math.min(...q[0].at.flatMap(v => edge.at.map(w => Math.abs(v[1] - w[1])))) : 9; if (near(list) < 1.2) { const other = lay(1); if (near(other) > near(list)) list = other; } list.unshift(edge); }
    const l = list[0], land = levels[0]; if (a.way && l && l.z === land.z) { const b = land.reg.bounds(), back = s > 0 ? b.min[c] : b.max[c]; edges.push({ z: l.z, meet: (ax, f, p) => ax === c && f === -s && Math.abs(p - back) < .1 ? [{ lo: b.min[1 - c], hi: b.max[1 - c], at: l.at.map(v => v[0]) }] : [] }); }
    if (list.length) out.push({ type: 'steps', part: a.h.p.id, feat: id, c, s, polys: [], levels: list });
  }
  return out;
}
/** the same joints as in the walls */
function carveSteps(M3, T, tag, { c, s, levels }) {
  const { Manifold, CrossSection } = M3, out = [], slab = polys => T(T(T(new CrossSection(polys)).extrude(D + .2)).translate([0, 0, -D]));
  /** a joint from (u0, v0) to (u1, v1) on a face, narrower at the bottom */
  const joint = (u0, v0, u1, v1) => T(Manifold.hull([[u0, v0], [u1, v1]].flatMap(([u, v]) => [-1, 1].flatMap(k => [[u + k * GB / 2, v, -D - .1], [u + k * GT / 2, v, 0], [u + k * GT / 2, v, .3]]))));
  for (const { z, at, polys, run, fronts } of levels) {
    const m = c ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] : [0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    if (polys.length) out.push(T(T(T(T(Manifold.union(at.map(([back, edge]) => joint(back, run[0], edge, run[1])))).transform(m)).intersect(slab(polys))).translate([0, 0, z])));
    for (const { p, z0, polys: face } of fronts) { const m = new Array(16).fill(0); m[1 - c] = 1; m[6] = 1; m[8 + c] = s; m[12 + c] = p; m[15] = 1; out.push(T(T(T(Manifold.union(at.map(([, edge, foot]) => joint(edge, z, foot, z0)))).intersect(slab(face))).transform(m))); }
  }
  return T(tag(T(Manifold.union(out)), 'joint').translate([0, 0, 0]));
}

const SD = .5, STEP = .36, ROWS = 3.1, WIDE = 3.4, SLOT = .5, CAP = 1.7;   // groove depth, drop at each row, row spacing, shingle width, gap, ridge tile

function planRoofs(M3, T, g, tags, L, seed, bent) {
  const V = g.vertProperties, np = g.numProp, tris = [], planes = [], out = [];
  for (let r = 0; r < g.runOriginalID.length; r++) {
    const t = tags.get(g.runOriginalID[r]); if (t?.mat !== 'roof') continue;
    for (let i = g.runIndex[r]; i < g.runIndex[r + 1]; i += 3) {
      if (bent.has(i)) continue;
      const q = [0, 1, 2].map(k => { const v = g.triVerts[i + k] * np; return [V[v], V[v + 1], V[v + 2]]; }), c = cross([0, 1, 2].map(k => q[1][k] - q[0][k]), [0, 1, 2].map(k => q[2][k] - q[0][k])), l = Math.hypot(...c);
      if (l > 1e-5) tris.push({ part: t.part, q, l, n: c.map(v => v / l) });
    }
  }
  // Biggest first, each joins the face it lies on. Sorting by rounded tilt instead would split a roof whose tilt falls between two steps
  for (const { part, q, l, n } of tris.sort((a, b) => b.l - a.l)) {
    const on = planes.find(p => p.part === part && dot(p.n, n) > .9 && q.every(v => Math.abs(dot(p.n, v) - p.d) < .02)); if (on) { on.raw.push(q); continue; }
    if (n[2] < .3 || n[2] > .98) continue;                         // sloped and facing up
    const h = Math.hypot(n[0], n[1]), up = [-n[0] * n[2] / h, -n[1] * n[2] / h, h];
    planes.push({ part, n, up, u: cross(up, n), d: dot(n, q[0]), raw: [q] });
  }
  for (const { part, n, up, u, d, raw } of planes) {
    const key = [part, ...n.map(v => Math.round(r4(v) * 50) + 0)].join('|');       // + 0 so that -0 and 0 are the same face
    const reg = joined(M3, T, raw.map(q => q.map(v => [dot(v, u), dot(v, up)]))); if (reg.area() < 2) continue;
    out.push({ type: 'roof', part, seed: hash(key + seed), n, up, u, d, polys: reg.toPolygons(), cap: L.parts.get(part).p.kind === 'house' ? CAP : 0 });
  }
  return out;
}
/** what to cut away from a sloped roof face to leave rows of shingles, each row lapping the one below */
function carveRoof(M3, T, tag, pl) {
  const { Manifold, CrossSection } = M3, reg = T(new CrossSection(pl.polys));
    const R = rng(pl.seed), rnd = (a, b) => a + (b - a) * R(), b = reg.bounds(), [u0, v0] = b.min, [u1, v1] = b.max, S = [];
    const cap = pl.cap, n = Math.max(1, Math.round((v1 - v0 - cap) / ROWS)), h = (v1 - v0 - cap) / n;
    /** one shingle: full height at its lower edge, sinking under the row above */
    const tile = (a, c, lo, hi, top, drop) => { const w = rnd(0, .09), k = rnd(-.09, .09); S.push(T(Manifold.hull([[a, lo - k, -SD - .2], [c, lo + k, -SD - .2], [a, hi, -SD - .2], [c, hi, -SD - .2], [a, lo - k, top - w], [c, lo + k, top - w], [a, hi, top - drop], [c, hi, top - drop]]))); };
    const line = (wide, shift, f) => {                              // cut a row into pieces, none of them slivers
      const m = Math.max(1, Math.round((u1 - u0) / wide)), p = (u1 - u0) / m, x = [u0 - 2]; for (let k = shift ? 0 : 1; k < m; k++) x.push(u0 + (k + (shift ? .5 : 0)) * p + (wide === WIDE ? rnd(-.14, .14) * p : 0));   // ridge tiles stay even, so both slopes match
      x.push(u1 + 2);
      for (let k = 0; k + 1 < x.length; k++) f(x[k] + (k ? SLOT / 2 : 0), x[k + 1] - (k + 2 < x.length ? SLOT / 2 : 0));
    };
    for (let r = 0; r < n; r++) line(WIDE, r % 2, (a, c) => tile(a, c, r ? v0 + r * h : v0 - 2, v0 + (r + 1) * h + (r === n - 1 && !cap ? 2 : .3), 0, STEP));
    if (cap) line(5.2, 0, (a, c) => S.push(T(T(Manifold.cube([c - a, cap + 2, SD + 1])).translate([a, v1 - cap, -SD - .2]))));
    const cut = T(tag(T(T(reg.extrude(SD + .05)).translate([0, 0, -SD])), 'gap').subtract(tag(T(Manifold.union(S)), 'shingle')));
    return T(cut.transform([...pl.u, 0, ...pl.up, 0, ...pl.n, 0, ...pl.n.map(v => v * pl.d), 1]));
}

// ---------- round towers and cones ----------
/** the triangles of round walls, cones and the slopes under round overhangs, grouped by surface; keyed by where they start in the mesh */
function curved(g, tags, L) {
  const V = g.vertProperties, np = g.numProp, at = new Map(), all = []; at.groups = new Map();
  for (let r = 0; r < g.runOriginalID.length; r++) {
    const t = tags.get(g.runOriginalID[r]), i = t && L.parts.get(t.part), N = i?.body.round; if (!N || !['wall', 'slope', 'roof'].includes(t.mat)) continue;
    const c = circle(i.body), da = 2 * Math.PI / N;
    for (let k = g.runIndex[r]; k < g.runIndex[r + 1]; k += 3) {
      const q = [0, 1, 2].map(m => { const v = g.triVerts[k + m] * np; return [V[v] - c.x, V[v + 1] - c.y, V[v + 2]]; }), x = cross(sub(q[1], q[0]), sub(q[2], q[0])), l = Math.hypot(...x); if (l < 1e-9) continue;
      const mx = (q[0][0] + q[1][0] + q[2][0]) / 3, my = (q[0][1] + q[1][1] + q[2][1]) / 3, f = Math.floor(Math.atan2(my, mx) / da), a = (f + .5) * da, n = x.map(v => v / l), out = n[0] * Math.cos(a) + n[1] * Math.sin(a);
      if (Math.abs(n[2]) > .99 && l > 1e-3) continue; all.push({ k, t, c, N, da, q, l, n, f, a, out, reach: q.map(v => (v[0] * Math.cos(a) + v[1] * Math.sin(a)) / Math.cos(da / 2)) });      // reach = the round radius each corner belongs to
    }
  }
  // the biggest triangles define the surfaces; slivers have shaky directions, so they go wherever their corners lie
  for (const { k, t, c, N, da, q, l, n, f, a, out, reach } of all.sort((p, r) => r.l - p.l)) {
    const s = Math.sign(out) || 1, h = Math.hypot(n[0], n[1]); if (t.mat === 'roof') at.set(k, null);
    let gr = [...at.groups.values()].find(o => o.part === t.part && o.mat === t.mat && (o.s === s || l < .02) && q.every((v, m) => Math.abs(o.R(v[2]) - reach[m]) < .02));
    if (!gr) {
      if (l < .05 || Math.abs(out) < .9995 * h || (t.mat === 'wall') !== Math.abs(n[2]) < .01 || t.mat === 'roof' && n[2] < .2 || t.mat === 'slope' && n[2] > -.1) continue;
      const slope = t.mat === 'wall' ? 0 : -n[2] / out / Math.cos(da / 2), R0 = reach[0] - slope * q[0][2], key = [t.part, t.mat, s, slope.toFixed(2), R0.toFixed(1), [...at.groups.values()].filter(o => o.part === t.part).length].join('|');
      at.groups.set(key, gr = { key, part: t.part, mat: t.mat, s, c, N, da, R0, slope, R: z => R0 + slope * z, nz: t.mat === 'wall' ? 0 : n[2], nh: t.mat === 'wall' ? 1 : h, lo: Infinity, hi: -Infinity, facets: new Map() });
    }
    const S = gr.s, m = [Math.cos(a) * S * gr.nh, Math.sin(a) * S * gr.nh, gr.nz], up = [-Math.cos(a) * S * gr.nz, -Math.sin(a) * S * gr.nz, gr.nh]; if (!gr.facets.has(f)) gr.facets.set(f, { n: m, up, u: cross(up, m), d: dot(m, q[0]), tris: [] });
    const fc = gr.facets.get(f); fc.tris.push(ccw(q.map(v => [dot(v, fc.u), dot(v, fc.up)]))); for (const v of q) { gr.lo = Math.min(gr.lo, v[2]); gr.hi = Math.max(gr.hi, v[2]); }
    at.set(k, gr.key);
  }
  return at;
}
function planRound(M3, T, bent, doc, L, rowsOf, special, seed) {
  const out = [];
  for (const gr of bent.groups.values()) {
    if (gr.mat === 'roof' && doc.style.shingles === false || gr.hi - gr.lo < .5) continue; const { part, mat, s, c, N, R0, slope, nz, nh, lo, hi } = gr, info = L.parts.get(part), frames = [];
    if (mat === 'wall' && s > 0) for (let o of doc.features) {   // a frame around each opening
      if (!isHole(o) || o.host !== part) continue; o = portOf(o); const a = openingAt(L, o); if (!a || a.z1 < lo || a.z0 > hi) continue; const f = a.f, R = gr.R(a.z0); if (Math.abs(f.R - R) > .1) continue;
      const mine = special.filter(q => q.ax === f.ax && q.s === f.s && q.c === f.c && q.poly.every(v => Math.abs(v[0] - f.mid - o.u) < o.w / 2 + 3.5 && v[1] > a.z0 - 3 && v[1] < a.z1 + 4)); if (mine.length) frames.push({ side: o.side, R, mid: f.mid, list: mine.map(q => q.poly) });
    }
    const facets = [...gr.facets].sort((a, b) => a[0] - b[0]).map(([, f]) => ({ n: f.n, up: f.up, u: f.u, d: f.d, polys: joined(M3, T, f.tris).toPolygons() }));
    out.push({ type: 'round', part, seed: hash(gr.key + seed), mat, s, c, N, R0, slope, nz, nh, lo, hi, rows: mat === 'wall' ? rowsOf(info).filter((z, k, a) => (a[k + 1] ?? z) > lo - .1 && (a[k - 1] ?? z) < hi + .1) : null, crest: info.p.kind === 'tower' ? info.zb + PH : null, frames, facets });
  }
  return out;
}
function carveRound(M3, T, tag, job) {
  const { Manifold, CrossSection } = M3, gr = { ...job, R: z => job.R0 + job.slope * z }, da = 2 * Math.PI / job.N;
    const { c, s, nz, nh, lo, hi } = gr, rnd0 = rng(gr.seed), rnd = (a, b) => a + (b - a) * rnd0(), deep = gr.mat === 'roof' ? SD : D, S = [], e = deep + .2;
    const chord = a => Math.cos(da / 2) / Math.cos(((a % da) + da) % da - da / 2);
    /** a point on the surface at angle a and height z, moved w outward from the face */
    const pt = (a, z, w) => { const r = Math.max(.01, gr.R(z)) * chord(a) + w * s * nh; return [c.x + r * Math.cos(a), c.y + r * Math.sin(a), z + w * nz]; };
    const arc = (a, b) => { const r = [a]; for (let k = Math.ceil(a / da + .02); k * da < b - .02 * da; k++) r.push(k * da); r.push(b); return r; };
    const line = (a, b, z, w) => arc(a, b).map(q => pt(q, z, w));
    /** one course: fn(a, b) for each piece, spread evenly or unevenly around the whole ring */
    const around = (z, wide, shift, uneven, fn) => {
      const n = Math.max(5, Math.round(2 * Math.PI * Math.max(.1, gr.R(z)) / wide)), f = Array.from({ length: n }, () => 1 + (uneven ? rnd(-uneven, uneven) : 0)), sum = f.reduce((x, y) => x + y); let a = shift; for (const v of f) { const b = a + v / sum * 2 * Math.PI; fn(a, b); a = b; }
    };
    const up = v => v * nh, len = (hi - lo) / nh;                   // along the slant -> height
    if (gr.mat === 'wall') {
      const Z = gr.rows, crest = gr.crest;                         // no upright joints across the battlement blocks
      for (let i = 0; i + 1 < Z.length; i++) {
        let z0 = Z[i], z1 = Z[i + 1]; if (z1 <= lo + .01 || z0 >= hi - .01) continue; if (z0 <= lo + .01) z0 = lo - 2; if (z1 >= hi - .01) z1 = hi + 2; const R = gr.R(z0);
        around(z0, LEN, rnd(0, 6), .33, (a, b) => {
          const whole = crest !== null && z0 > crest - .1, w = whole ? .05 : rnd(.02, .2), j = () => whole ? 0 : rnd(-JIT, JIT), rim = v => z1 > hi ? .02 : v, g = whole ? 0 : GB / 2 / R, t = whole ? 0 : GT / 2 / R; if (b - a < 2.5 * t) return;
          S.push(T(Manifold.hull([...line(a + g, b - g, z0 + GB / 2 - DROP, -IN), ...line(a + g, b - g, z1 - GB / 2 - DROP, -IN), ...line(a + t + j() / R, b - t + j() / R, z0 + GT / 2 + low(j()), -w), ...line(a + t + j() / R, b - t + j() / R, z1 - GT / 2 + j(), -rim(Math.max(.02, w + rnd(-.07, .07))))])));
        });
      }
    } else if (gr.mat === 'slope') {                               // corbel courses: each leans out over the one below
      const m = Math.max(1, Math.round(len / 2.3)), h = len / m;
      for (let i = 0; i < m; i++) {
        const z0 = lo + up(i * h), z1 = lo + up((i + 1) * h), first = !i, last = i === m - 1, Rm = gr.R((z0 + z1) / 2), d = first ? 0 : LAP, zl = first ? z0 - up(gr.R(lo) > 2.5 ? 2 : 0) : z0; if (Rm < 1.6) { S.push(T(Manifold.hull([...line(0, 2 * Math.PI, z0, 0), ...line(0, 2 * Math.PI, z1, 0), ...line(0, 2 * Math.PI, z1, -e)]))); continue; }
        around((z0 + z1) / 2, LEN, rnd(0, 6), .3, (a, b) => {
          const w = last ? 0 : rnd(0, .06), g = GB / 2 / Rm, t = GT / 2 / Rm, v = first ? zl : z0 + up(LAP);
          S.push(T(Manifold.hull([...line(a + t, b - t, v, -d - w), ...line(a + t, b - t, z1, -w), ...line(a + t, b - t, z1 + up(last ? 2 : 0), -w), ...line(a + g, b - g, z1 + up(last ? 2 : e), -e), ...line(a + g, b - g, zl, -e)])));
        });
      }
    } else {                                                       // shingles up to a plain tip
      const slope = gr.R(1) - gr.R(0), tip = Math.min(hi, hi - (2.1 - Math.min(2.1, gr.R(hi))) / -slope), L2 = (tip - lo) / nh, m = Math.max(1, Math.round(L2 / ROWS)), h = L2 / m;
      for (let i = 0; i < m; i++) {
        const z0 = lo + up(i * h), z1 = lo + up((i + 1) * h), Rm = gr.R((z0 + z1) / 2);
        around((z0 + z1) / 2, WIDE, i * .9 + rnd(0, .3), .12, (a, b) => { const w = rnd(0, .09), g = SLOT / 2 / Rm; S.push(T(Manifold.hull([...line(a + g, b - g, i ? z0 : z0 - up(1), -e), ...line(a + g, b - g, z1 + up(.3), -e), ...line(a + g, b - g, i ? z0 : z0 - up(1), -w), ...line(a + g, b - g, z1 + up(.3), -w - STEP)]))); });
      }
      if (tip < hi) S.push(T(Manifold.hull([...line(0, 2 * Math.PI, tip, 0), pt(0, hi, 0), ...line(0, 2 * Math.PI, tip, -e)])));
    }
    let set = T(Manifold.union(S));
    for (const { side, R, mid: fmid, list } of gr.frames) {        // a frame around each opening
      const mid = { E: 0, N: Math.PI / 2, W: Math.PI, S: -Math.PI / 2 }[side], turn = side === 'N' || side === 'W' ? -1 : 1, ang = u => mid + turn * Math.asin(Math.max(-.98, Math.min(.98, u / R)));
      for (const poly of list) {
        const flat = d => { const p = d ? inset(poly, d) : poly; return p && p.map(v => [ang(v[0] - fmid), v[1]]); }, b = flat(GB / 2), t = flat(GT / 2); if (!b || !t) continue; const dense = p => p.flatMap((v, k) => { const n = p[(k + 1) % p.length]; return [0, 1, 2, 3].map(j => [v[0] + (n[0] - v[0]) * j / 4, v[1] + (n[1] - v[1]) * j / 4]); });
        const O = poly.map(v => [ang(v[0] - fmid), v[1]]), hole = T(Manifold.hull([...dense(O).map(v => pt(v[0], v[1], -e - .3)), ...dense(O).map(v => pt(v[0], v[1], .6))])), w = rnd(.02, .14);
        set = T(T(set.subtract(hole)).add(T(Manifold.hull([...dense(b).map(v => pt(v[0], v[1] - DROP, -IN)), ...dense(t).map(v => pt(v[0], v[1], -w))]))));
      }
    }
    const faces = []; for (const f of gr.facets) {
      if (!f.polys.length) continue; const reg = T(T(new CrossSection(f.polys)).offset(.008, 'Miter')); if (reg.area() < .02) continue; const m = [...f.u, 0, ...f.up, 0, ...f.n, 0, c.x + f.n[0] * f.d, c.y + f.n[1] * f.d, f.n[2] * f.d, 1];
      faces.push(T(T(T(reg.extrude(deep + .05)).translate([0, 0, -deep])).transform(m)));
    }
    if (!faces.length) return null; const [cut, kept] = gr.mat === 'roof' ? ['gap', 'shingle'] : ['joint', 'stone'];
    return T(tag(T(Manifold.union(faces)), cut).subtract(tag(set, kept)));
}
