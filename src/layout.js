// The castle as a list of parts, and the numbers worked out from it. No 3D engine needed here.
// Units are mm when style.scale is 100, which the app shows as 91% (see FULL). x = east, y = north, z = up. A part's x,y is the low corner of its walls.
//
// base is 0 for the ground, or the id of the part it stands on: a tower's deck, or a house's walls (its roof then becomes a skirt around the upper part).
//
// parts:    tower  {x,y,base,nx,ny,overhang,deck,hatch}          battlements on top; nx,ny = blocks per side; round = a round one, nx blocks across
//           house  {x,y,base,w,d,height,ridge,floor,hatch}       ridge 'x'|'y' = gabled roof, 'peak' = sloped on all four sides, 'cone' = round, w across; height = its top;
//                                                                eaves = how far the roof sticks out (2); solid = no room inside; posts: false = no corner posts inside; pitch = rise of the roof per mm (1)
//           hang = true on a tower or house: base is a height, and it grows out of a wall there on a pointed foot
//           yard   {x,y,w,d,h}                                   thin courtyard floor that joins separate parts; faced = stone sides, for terraces and low walls
//           leanto {host,side,u,w,d,h}                           low sloped roof against another part
// features: opening {host,side,u,z,w,h,arch}                     z above the host's base, or 'deck'; door = 'swing'|'flip': a working door in it, hinge = 1|-1: at the +u or -u side, smooth = no wood grain
//           ladder  {host,side,u}                                from the deck (or ground) below up to a tower's deck
//           stairs  {host,side,u,w,way,steep,down}               solid steps to a tower's deck. way = 1|-1: climbing along the wall toward +u or -u, 0: straight at it.
//                                                                u = middle of the gap in the battlements; down = inside instead, from the deck to the room below (u = middle of the flight)
//           cannon  {host,side,u,z,r}                            a window with a cannon in it; r = barrel radius
// a tower with bare = true has no battlements, for terraces and ledges. style.bottom closes the castle underneath.
// u is the distance from the middle of that side, along +x or +y.

export const FULL = 110;                      // the style.scale that people see as 100%: the size Carl's castles were printed at
export const percent = scale => Math.round(scale / FULL * 100);
export const W = 3.2, P = 6;                  // battlement block, spacing (so every gap is 2.8)
export const PH = 8.2, MH = 3, FL = 2.4;      // parapet height, block height, deck slab thickness
export const WT = 2.6, PT = 3, F = 2.6;       // wall, corner post, thickness from ceiling to floor above
export const RO = 2, RE = .8, RT = 2;         // roof: eave overhang, gable overhang, thickness
export const LS = .64, LO = 3.2;              // lean-to: slope, eave overhang
export const LW = 5.2, LRUN = .322;           // ladder: width, run per mm of rise
export const BOT = 3, SPAN = 19;              // thickness of a closed bottom; widest ceiling (real mm) that prints well without support
export const STEP = 2.7, LAND = 6, FOOT = 5, SIDEW = 1.6;     // stairs: height of a step, landing at the top, room at the foot of inside ones, wall beside them
/** working doors, in real mm: sizes that fit the hinge, what a new one gets, depth of the hinge's axis in the wall, and how much wall they need around them */
export const DOORS = { swing: { w: [13, 18], h: [11.5, 22], size: [13.2, 12.4] }, flip: { w: [16, 30], h: [14, 26], size: [24, 17] } }, AO = 2.1, JAMB = 3;
/** is this feature a hole in a wall? */
export const isHole = o => o.kind === 'opening' || o.kind === 'cannon';
/** the window a cannon stands in */
export const portOf = o => o.kind === 'cannon' ? { ...o, w: 2 * o.r + 2.6, h: 2 * o.r + 2.6, arch: false } : o;
export const SIDES = ['N', 'E', 'S', 'W'];
export const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
export const topLen = n => (n - 1) * P + W;
export const clone = o => JSON.parse(JSON.stringify(o));

/** rect + side -> wall frame: ax = axis of the normal, s = its sign, c = plane, mid/len along the wall */
export function sideOf(r, side) {
  const ax = side === 'E' || side === 'W' ? 0 : 1, s = side === 'E' || side === 'N' ? 1 : -1;
  const lo = ax ? r.x0 : r.y0, hi = ax ? r.x1 : r.y1;
  return { ax, s, c: ax ? (s > 0 ? r.y1 : r.y0) : (s > 0 ? r.x1 : r.x0), mid: (lo + hi) / 2, len: hi - lo, R: r.round ? (hi - lo) / 2 : 0 };
}
/** rect covering u0..u1 along a side and n0..n1 outward from it */
export function sideRect(f, u0, u1, n0, n1) {
  const a = f.c + f.s * n0, b = f.c + f.s * n1, lo = Math.min(a, b), hi = Math.max(a, b);
  return f.ax ? { x0: f.mid + u0, x1: f.mid + u1, y0: lo, y1: hi } : { x0: lo, x1: hi, y0: f.mid + u0, y1: f.mid + u1 };
}
const SEG = d => Math.min(96, Math.max(32, 8 * Math.round(Math.PI * d / 10.4)));         // sides of a round part; always a multiple of 8
/** a round part's footprint is its bounding square plus round = number of sides */
export const circle = r => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, R: (r.x1 - r.x0) / 2 });
/** how far a round wall has curved away from its side's plane at u */
export const sag = (f, u) => f.R ? f.R - Math.sqrt(Math.max(0, f.R * f.R - u * u)) : 0;
export const grow = (r, d) => ({ ...r.round && { round: r.round }, x0: r.x0 - d, x1: r.x1 + d, y0: r.y0 - d, y1: r.y1 + d });
export const overlap = (a, b) => ({ x: Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), y: Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) });
export const hits = (a, b, e = .05) => {
  const o = overlap(a, b); if (!(o.x > e && o.y > e)) return false; if (!a.round && !b.round) return true;
  if (a.round && b.round) { const p = circle(a), q = circle(b); return Math.hypot(p.x - q.x, p.y - q.y) < p.R + q.R - e; }
  const [c, r] = a.round ? [circle(a), b] : [circle(b), a]; return Math.hypot(c.x - Math.min(r.x1, Math.max(r.x0, c.x)), c.y - Math.min(r.y1, Math.max(r.y0, c.y))) < c.R - e;
};
export const inside = (a, b, e = .01) => (!b.round || inCircle(a, circle(b), e)) && a.x0 >= b.x0 - e && a.x1 <= b.x1 + e && a.y0 >= b.y0 - e && a.y1 <= b.y1 + e;

const inCircle = (a, c, e) => { if (a.round) { const p = circle(a); return Math.hypot(p.x - c.x, p.y - c.y) + p.R <= c.R + e; } return [a.x0, a.x1].every(x => [a.y0, a.y1].every(y => Math.hypot(x - c.x, y - c.y) <= c.R + e)); };

/** does anything stick out far enough to be sloped underneath: battlements, or eaves wider than the usual ones */
export const sticksOut = L => L.infos.some(i => i.p.kind === 'tower' ? i.p.overhang > 0 : i.p.kind === 'house' && i.ro > RO);
/** Work out every part's footprint and levels. Returns {parts: Map id -> info, warnings: [{id,text}]} */
export function layout(doc) {
  const parts = new Map(), warnings = [], byId = new Map(doc.parts.map(p => [p.id, p]));
  const halfOf = p => (p.ridge === 'cone' ? p.w : p.ridge === 'peak' ? Math.min(p.w, p.d) : p.ridge === 'x' ? p.d : p.w) / 2;
  const baseOf = p => { const on = typeof p.base === 'string' ? byId.get(p.base) : null; return on ? on.kind === 'house' ? on.height - halfOf(on) * (on.pitch || 1) : on.deck || 0 : +p.base || 0; };
  for (const p of doc.parts) {
    if (p.kind === 'tower') {
      const tw = topLen(p.nx), td = p.round ? tw : topLen(p.ny), o = p.overhang;
      const body = { x0: p.x, x1: p.x + tw - 2 * o, y0: p.y, y1: p.y + td - 2 * o }; if (p.round) body.round = SEG(tw);
      parts.set(p.id, { p, body, top: grow(body, o), base: baseOf(p), deck: p.deck, zb: p.deck - FL, z1: p.deck, crown: p.bare ? p.deck : p.deck - FL + PH + MH });
    } else if (p.kind === 'house') {
      const body = { x0: p.x, x1: p.x + p.w, y0: p.y, y1: p.y + (p.ridge === 'cone' ? p.w : p.d) }; if (p.ridge === 'cone') body.round = SEG(p.w + 4);
      const half = halfOf(p), ro = p.eaves ?? RO, pitch = p.pitch || 1, rise = half * pitch, eave = p.height - rise - ro * pitch;
      parts.set(p.id, { p, body, top: grow(body, ro), base: baseOf(p), eave, half, rise, ro, pitch, z1: p.height - rise, crown: p.height });
    }
  }
  for (const p of doc.parts) if (p.kind === 'yard') { const body = { x0: p.x, x1: p.x + p.w, y0: p.y, y1: p.y + p.d }; parts.set(p.id, { p, body, top: body, base: 0, z1: p.h, crown: p.h }); }
  for (const p of doc.parts) if (p.kind === 'leanto') {
    const h = parts.get(p.host); if (!h) continue;
    const f = sideOf(h.body, p.side);
    const body = sideRect(f, p.u - p.w / 2, p.u + p.w / 2, 0, p.d);
    parts.set(p.id, { p, body, top: body, base: h.base, f, host: h, z1: h.base + p.h - LS * p.d, crown: h.base + p.h });
  }
  const infos = [...parts.values()];
  for (const i of infos) if (i.p.kind === 'house') {
    i.floor = null;
    if (i.p.floor === 'deck') {                                   // upper room level with the deck next door
      const d = infos.filter(j => j.p.kind === 'tower' && j !== i && hits(grow(i.body, .5), j.top) && j.deck > i.base + 8 && j.deck < i.z1 - 9);
      if (d.length) i.floor = Math.max(...d.map(j => j.deck));
    } else if (typeof i.p.floor === 'number') i.floor = i.base + i.p.floor;
    i.ceil = Math.max((i.floor ?? i.base) + 8, i.z1 - 10.4);
  }
  return { parts, infos, warnings, slope: !!doc.style?.slope, bottom: doc.style?.bottom ? BOT : 0, k: 100 / (doc.style?.scale || 100), span: SPAN / ((doc.style?.scale || 100) / 100) };
}

/** Highest open deck under a point, or null */
export function deckAt(L, x, y, below = 1e9, skip = null) {
  const q = { x0: x - .1, x1: x + .1, y0: y - .1, y1: y + .1 }; let best = null;
  for (const j of L.infos) if (j !== skip && j.p.kind === 'tower' && j.deck < below && inside(q, j.top) && (best === null || j.deck > best)) best = j.deck;
  return best;
}

/** Where an opening is: wall frame, z0..z1, u range. null when it wants a deck and there is none. */
export function openingAt(L, o) {
  const h = L.parts.get(o.host); if (!h) return null; o = portOf(o);
  const f = sideOf(h.body, o.side); let z0;
  if (o.z === 'deck') {
    const r = sideRect(f, o.u - .1, o.u + .1, W + .3, W + .5);
    z0 = deckAt(L, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, h.crown, h);
    if (z0 === null || z0 < h.base) return null;
  } else z0 = h.base ? h.base + o.z : Math.max(o.z, L.bottom || 0, o.door ? JAMB * L.k : 0);      // a working door needs a sill for its hinge
  return { h, f, z0, z1: z0 + o.h, u0: o.u - o.w / 2, u1: o.u + o.w / 2 };
}

/** Where a ladder stands: top at the tower's deck, foot on whatever deck (or ground) is below */
export function ladderAt(L, o) {
  const h = L.parts.get(o.host); if (!h || h.p.kind !== 'tower') return null;
  const f = sideOf(h.top, o.side), run = z => (h.deck - z + .3) * LRUN;   // the foot moves out as the climb gets longer
  const levels = [...new Set(L.infos.filter(j => j !== h && j.p.kind === 'tower' && j.deck < h.deck - 1).map(j => j.deck))].sort((a, b) => b - a);
  const foot = levels.find(z => { const r = sideRect(f, o.u - .1, o.u + .1, run(z) - .7, run(z) - .5); return deckAt(L, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, h.deck - 1, h) === z; }) ?? 0;
  return { h, f, foot, run: run(foot), top: h.deck };
}

/** steps of equal height from z up to top: n risers of s, each tread t deep */
const flight = (z, top, steep) => { const n = Math.max(2, Math.round((top - z) / STEP)), s = (top - z) / n; return { n, s, t: s / steep }; };
/** Where stairs go. rect = their footprint, poly = the outline of their steps: (u,z) along a wall, (n,z) straight at it. null when there is no room for them */
export function stairsAt(L, o) {
  const h = L.parts.get(o.host); if (!h || h.p.kind !== 'tower') return null; if (o.down) return wellAt(L, h, o);
  const f = sideOf(h.top, o.side), w = o.w ?? 7, steep = o.steep ?? 1, way = h.top.round ? 0 : o.way ?? 1, top = h.deck;
  const shape = z => { const q = flight(z, top, steep), run = (q.n - 1) * q.t, a = o.u - way * LAND / 2, b = a - way * run; return { ...q, run, a, b, rect: way ? sideRect(f, Math.min(b, o.u + way * LAND / 2), Math.max(b, o.u + way * LAND / 2), 0, w) : sideRect(f, o.u - w / 2, o.u + w / 2, 0, run) }; };
  const mid = r => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2], levels = [...new Set(L.infos.filter(j => j !== h && j.p.kind === 'tower' && j.deck < top - 1).map(j => j.deck))].sort((a, b) => b - a);
  const foot = levels.find(z => { const q = shape(z), r = way ? sideRect(f, q.b - way * .6, q.b - way * .6, w / 2, w / 2) : sideRect(f, o.u, o.u, q.run + .6, q.run + .6); return deckAt(L, ...mid(r), top - 1, h) === z; }) ?? 0;
  const q = shape(foot), on = foot && L.infos.some(j => j !== h && j.p.kind === 'tower' && Math.abs(j.deck - foot) < .01 && inside(q.rect, j.top)), z0 = on ? foot - .3 : 0, poly = [];      // where the deck below ends, they go down to the ground
  if (way) { const e = o.u + way * LAND / 2; poly.push([e, z0], [e, top]); for (let k = 0; k < q.n; k++) { const x = q.a - way * k * q.t, z = top - k * q.s; if (k) poly.push([x + way * q.t, z]); poly.push([x, z]); } poly.push([q.b, z0]); }
  else { const back = -h.p.overhang - 1 - sag(f, Math.min(f.R || 1e9, Math.abs(o.u) + w / 2)); poly.push([back, z0], [back, top - q.s]); for (let k = 1; k < q.n; k++) poly.push([k * q.t, top - k * q.s], [k * q.t, k + 1 < q.n ? top - (k + 1) * q.s : z0]); }
  return { h, f, foot, z0, top, way, w, rect: q.rect, poly, gate: way ? [o.u - LAND / 2, o.u + LAND / 2] : [o.u - w / 2, o.u + w / 2], riser: way ? [1 - f.ax, -way] : [f.ax, f.s] };
}
/** stairs inside a tower: a flight along the wall with a wall beside it, an opening in the deck above, and a way out at its foot */
function wellAt(L, h, o) {
  if (h.body.round) return null; const f = sideOf(h.body, o.side), w = o.w ?? 7, way = o.way ?? 1, top = h.deck, floor = h.base || L.bottom || 0, across = sideOf(h.body, o.side === 'N' || o.side === 'S' ? 'E' : 'N').len;
  let n0 = Math.max(WT, W - h.p.overhang), lo = -f.len / 2 + n0, hi = f.len / 2 - n0; const strip = sideRect(f, o.u - 1, o.u + 1, -n0 - w, -n0);
  for (const j of L.infos) if (j !== h && j.z1 > top + .5 && j.base < top - .5 && j.p.kind !== 'leanto' && hits(strip, j.body)) { const d = f.s > 0 ? f.c - (f.ax ? j.body.y0 : j.body.x0) : (f.ax ? j.body.y1 : j.body.x1) - f.c; n0 = Math.max(n0, d); }      // a taller neighbor's wall is in the way, so go along that
  if (n0 + w > across - WT) return null; const q = flight(floor, top, o.steep ?? 1); q.t = Math.min(q.t, (hi - lo - FOOT) / (q.n - 1)); if (q.t < q.s / 1.6 || top - floor < 12) return null;
  const run = (q.n - 1) * q.t, len = run + FOOT, u = Math.max(lo + len / 2, Math.min(hi - len / 2, o.u)), end = u + way * len / 2, start = end - way * run, rect = (a, b, n = w) => sideRect(f, Math.min(a, b), Math.max(a, b), -n0 - n, -n0);      // end = top of the flight, start = its first step
  const all = rect(end, end - way * len, w + SIDEW); if (L.infos.some(j => j !== h && j.z1 > top + .5 && j.base < top && j.p.kind !== 'leanto' && hits(all, j.body))) return null;
  const poly = [[end + way * .3, floor - .3], [end + way * .3, top - q.s]]; for (let k = 1; k < q.n; k++) poly.push([end - way * k * q.t, top - k * q.s], [end - way * k * q.t, k + 1 < q.n ? top - (k + 1) * q.s : floor - .3]);
  const low = Math.min(q.n - 1, Math.max(3, Math.ceil((F + 10) / q.s)));      // the deck stays where there is headroom under it
  return { h, f, foot: floor, z0: floor, top, way, w, down: true, n0, rect: all, poly, solid: rect(end, start), room: rect(end, end - way * len), hole: rect(end, end - way * low * q.t), wall: sideRect(f, Math.min(start, end + way * .3), Math.max(start, end + way * .3), -n0 - w - SIDEW, -n0 - w) };
}

/**
 * Where a working door hangs. M turns the door's own axes (real mm, see doors.js) into castle units; J, Lo = the opening's edges before and after the hinge along the door, H = its size along the hinge.
 * { why } instead when it can't be built there.
 */
export function doorAt(L, o) {
  const a = openingAt(L, o), D = DOORS[o.door], k = L.k; if (!a) return { why: 'there is no deck on that side' }; const { h, f, z0, z1, u0, u1 } = a, top = h.p.kind === 'tower' ? h.deck : h.p.kind === 'house' ? h.z1 - 1 : h.z1 - .6, e = .01;
  if (h.body.round) return { why: 'a working door needs a straight wall' }; const w = (u1 - u0) / k, t = (z1 - z0) / k;
  if (w < D.w[0] - e || t < D.h[0] - e) return { why: `a working door needs an opening of at least ${D.w[0]} by ${D.h[0]} mm` }; if (w > D.w[1] + e || t > D.h[1] + e) return { why: `a working door can be at most ${D.w[1]} by ${D.h[1]} mm` };
  if (Math.max(-u0, u1) + (JAMB + .3) * k > f.len / 2 + e || z1 + JAMB * k > top + e) return { why: 'a working door needs more wall around it' };
  const thick = sideOf(h.body, o.side === 'N' || o.side === 'S' ? 'E' : 'N').len; if (thick < 7.9 * k) return { why: 'the wall is too thin for its hinge' }; if (h.p.hatch === o.side && Math.abs(o.u) < (u1 - u0) / 2 + 3.4) return { why: 'the ladder inside is right behind it' };
  const over = h.p.kind === 'tower' && h.p.overhang > 0 ? h.zb - (L.slope ? h.p.overhang : 0) : h.p.kind === 'house' ? h.eave - 1 - (L.slope && h.ro > RO ? h.ro : 0) : 1e9; if (z1 > over - .2 * k) return { why: 'a working door has to stay below what sticks out above it' };
  const flip = o.door === 'flip', s = flip ? 1 : o.hinge || 1, J = flip ? 2.2 : 2, H = flip ? w : t, Lo = (flip ? t : w) - J, U = [0, 0, 0], N = [0, 0, 0], Z = [0, 0, 1], O = [0, 0, 0]; U[1 - f.ax] = 1; N[f.ax] = f.s;
  O[f.ax] = f.c - f.s * AO * k; O[1 - f.ax] = f.mid + (flip ? u0 : s > 0 ? u1 - J * k : u0 + J * k); O[2] = flip ? z1 - J * k : z0; const m = (v, q) => [...v.map(x => x * q * k), 0];
  return { id: o.id, name: o.name || 'Door', type: o.door, thick, a, k, J, Lo, H, Ld: Lo - .4, top, deck: o.z === 'deck', M: flip ? [...m(Z, -1), ...m(N, 1), ...m(U, 1), ...O, 1] : [...m(U, -s), ...m(N, 1), ...m(Z, 1), ...O, 1], peg: flip ? [Lo - 4.8, H / 2, 2.8] : [Lo - 2.8, H / 2, o.z === 'deck' ? 1.2 : 2.8], grain: !o.smooth, seed: o.id };
}
