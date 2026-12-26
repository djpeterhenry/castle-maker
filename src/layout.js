// The castle as a list of parts, and the numbers worked out from it. No 3D engine needed here.
// Units are mm at 100%. x = east, y = north, z = up. A part's x,y is the low corner of its walls.
//
// base is 0 for the ground, or the id of the part it stands on: a tower's deck, or a house's walls (its roof then becomes a skirt around the upper part).
//
// parts:    tower  {x,y,base,nx,ny,overhang,deck,hatch}          battlements on top; nx,ny = blocks per side; round = a round one, nx blocks across
//           house  {x,y,base,w,d,height,ridge,floor,hatch}       ridge 'x'|'y' = gabled roof, 'peak' = sloped on all four sides, 'cone' = round, w across; height = its top;
//                                                                eaves = how far the roof sticks out (2); solid = no room inside; posts: false = no corner posts inside; pitch = rise of the roof per mm (1)
//           hang = true on a tower or house: base is a height, and it grows out of a wall there on a pointed foot
//           yard   {x,y,w,d,h}                                   thin courtyard floor that joins separate parts; faced = stone sides, for terraces and low walls
//           leanto {host,side,u,w,d,h}                           low sloped roof against another part
// features: opening {host,side,u,z,w,h,arch}                     z above the host's base, or 'deck'
//           ladder  {host,side,u}                                from the deck (or ground) below up to a tower's deck
// u is the distance from the middle of that side, along +x or +y.

export const W = 3.2, P = 6;                  // battlement block, spacing (so every gap is 2.8)
export const PH = 8.2, MH = 3, FL = 2.4;      // parapet height, block height, deck slab thickness
export const WT = 2.6, PT = 3, F = 2.6;       // wall, corner post, thickness from ceiling to floor above
export const RO = 2, RE = .8, RT = 2;         // roof: eave overhang, gable overhang, thickness
export const LS = .64, LO = 3.2;              // lean-to: slope, eave overhang
export const LW = 5.2, LRUN = .322;           // ladder: width, run per mm of rise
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
      parts.set(p.id, { p, body, top: grow(body, o), base: baseOf(p), deck: p.deck, zb: p.deck - FL, z1: p.deck, crown: p.deck - FL + PH + MH });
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
  return { parts, infos, warnings };
}

/** Highest open deck under a point, or null */
export function deckAt(L, x, y, below = 1e9, skip = null) {
  const q = { x0: x - .1, x1: x + .1, y0: y - .1, y1: y + .1 }; let best = null;
  for (const j of L.infos) if (j !== skip && j.p.kind === 'tower' && j.deck < below && inside(q, j.top) && (best === null || j.deck > best)) best = j.deck;
  return best;
}

/** Where an opening is: wall frame, z0..z1, u range. null when it wants a deck and there is none. */
export function openingAt(L, o) {
  const h = L.parts.get(o.host); if (!h) return null;
  const f = sideOf(h.body, o.side); let z0;
  if (o.z === 'deck') {
    const r = sideRect(f, o.u - .1, o.u + .1, W + .3, W + .5);
    z0 = deckAt(L, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, h.crown, h);
    if (z0 === null || z0 < h.base) return null;
  } else z0 = h.base + o.z;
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
