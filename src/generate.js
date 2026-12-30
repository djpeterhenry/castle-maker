// Random castles in the style of the original, always on the battlement grid.
import { FULL, W, P, PH, FL, LW, SIDES, OPP, topLen, layout, sideOf, sideRect, grow, hits, inside, openingAt, ladderAt, stairsAt, portOf, isHole, doorAt, DOORS, WT } from './layout.js';
import { rng, hash } from './stone.js';
import { symmetrize, dropLoose } from './align.js';

let nextId = 1;
export const newId = doc => { const used = new Set([...doc.parts, ...doc.features].map(o => o.id)); while (used.has('p' + nextId)) nextId++; return 'p' + nextId++; };
export const emptyDoc = (style = {}) => ({ v: 1, name: 'Castle', style: { finish: 'smooth', slope: false, scale: FULL, seed: 1, ...style }, parts: [], features: [] });
const r1 = v => Math.round(v * 10) / 10;

/** stretches of a wall (as u ranges) with nothing in front of them between z0 and z1 */
export function freeSpans(L, i, side, z0, z1, clear = 4, margin = 3.4) {
  const f = sideOf(i.body, side), h = f.len / 2 - margin; let s = [[-h, h]]; if (h <= 0) return [];
  const strip = sideRect(f, -f.len / 2, f.len / 2, .02, clear);
  for (const j of L.infos) {
    if (j === i || j.p.kind === 'yard' || j.base >= z1 || j.crown <= z0) continue;
    const q = j.p.kind === 'tower' && z1 > j.zb ? j.top : j.p.kind === 'house' && z1 > j.eave - 1 ? j.top : j.body; if (!hits(strip, q)) continue;
    const a = (f.ax ? q.x0 : q.y0) - f.mid - 1, b = (f.ax ? q.x1 : q.y1) - f.mid + 1;
    s = s.flatMap(([c, d]) => [[c, Math.min(d, a)], [Math.max(c, b), d]]).filter(([c, d]) => d - c > .5);
  }
  return s;
}
const widest = s => s.reduce((a, b) => !a || b[1] - b[0] > a[1] - a[0] ? b : a, null);

const ROOM = 232, HIGH = 246;                                     // widest and tallest print that fits the P2S with a brim
let LIMIT = ROOM, mirrored = false;                               // the same in castle units: a castle printed at 75% can be a third bigger
export const roomFor = scale => Math.min(420, Math.max(110, ROOM / (scale / 100)));
export const isTower = p => /tower|turret/i.test(p.name || ''), isHouse = p => p.kind === 'house' && !isTower(p) && !['Gatehouse', 'Cone roof'].includes(p.name);
/** towers and houses in a castle, the way the Towers and Houses settings count them */
export const counts = doc => ({ towers: doc.parts.filter(isTower).length, houses: doc.parts.filter(isHouse).length });
/** tall castles get taller faster, walls stay lower than towers */
const stretch = h => .8 + h * .09 + Math.max(0, h - 5) * .07, capped = (p, most = .6) => Math.min(most, p);
const fits = (L, q) => { const b = L.infos.map(i => i.top).concat(q), w = (lo, hi) => Math.max(...b.map(r => r[hi])) - Math.min(...b.map(r => r[lo])); const x = mirrored ? 2 * Math.max(...b.map(r => Math.max(-r.x0, r.x1))) : w('x0', 'x1'); return x <= LIMIT && w('y0', 'y1') <= LIMIT; };
/** can a part go here without bumping into anything but the parts it is meant to join? */
function clearOf(L, cand, joins, gap = 3) {
  if (!fits(L, cand.top)) return false;
  for (const j of L.infos) { if (joins.includes(j.p.id) || j.p.kind === 'yard') continue; if (hits(grow(cand.top, gap), j.top)) return false; }
  return true;
}
const infoOf = (doc, part) => layout({ ...doc, parts: [...doc.parts, part] }).parts.get(part.id);

/** Places a house against a tower, block or wall, lined up with its battlements. Returns the part or null. */
export function placeHouse(doc, hostId, side, R, { len, rise, k = 2, within = null, shape = null } = {}) {
  const L = layout(doc), h = L.parts.get(hostId), f = sideOf(h.top, side), n = Math.round((f.len - W) / P) + 1;
  const spots = []; for (let a = 1; a + k < n - 1; a++) spots.push(a); if (!spots.length) return null;
  spots.sort((a, b) => Math.abs(a + k / 2 - (n - 1) / 2) - Math.abs(b + k / 2 - (n - 1) / 2)); if (R() < .4) spots.sort(() => R() - .5);
  const wide = topLen(k + 1);
  for (const a of spots) for (const l of [len, len * .75]) {
    const u0 = a * P - f.len / 2, r = sideRect(f, u0, u0 + wide, -W, l - W);
    const part = { id: newId(doc), kind: 'house', name: 'House', x: r1(r.x0), y: r1(r.y0), base: h.p.base || 0, w: r1(r.x1 - r.x0), d: r1(r.y1 - r.y0), height: r1(h.deck + rise), ridge: shape === 'peak' ? 'peak' : (shape === 'across') === !!f.ax ? 'x' : 'y', floor: 'deck', hatch: null };
    const low = infoOf(doc, part).rise + 15; if (rise < low) part.height = r1(h.deck + low);      // leave headroom upstairs
    const i = infoOf(doc, part);
    if (within && !inside(i.body, within)) continue;
    if (clearOf(L, i, [hostId], 2)) { doc.parts.push(part); return part; }
  }
  return null;
}
/** a tower standing on a corner of a block, like the original */
export function cornerTower(doc, host, cx, cy, R, rise, k = 2) {
  const L = layout(doc), h = L.parts.get(host.id), t = h.top;
  const n = pick(R, [4, 5, 5, 5, 6]), o = n === 4 ? 3.6 : pick(R, [4, 5]), s = topLen(n) - 2 * o;
  const x = cx > 0 ? t.x1 - k * P : t.x0 + k * P - s, y = cy > 0 ? t.y1 - k * P : t.y0 + k * P - s;
  const part = { id: newId(doc), kind: 'tower', name: 'Tower', x: r1(x), y: r1(y), base: host.base || 0, nx: n, ny: n, overhang: o, deck: r1(h.deck + rise), hatch: null };
  if (!clearOf(L, infoOf(doc, part), [host.id], 1)) return null;
  doc.parts.push(part); return part;
}
const pick = (R, a) => a[Math.floor(R() * a.length)], shuffle = (R, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const between = (R, a, b) => a + (b - a) * R();

/** puts an opening on a wall if there is room; returns it or null */
export function addOpening(doc, host, side, o, clear = 4) {
  const L = layout(doc), i = L.parts.get(host.id); let z0 = i.base + (o.z === 'deck' ? 0 : o.z), spans;
  if (o.z === 'deck') {                                            // needs somewhere to step out onto
    const f = sideOf(i.body, side), h = f.len / 2 - 2.8 - o.w / 2, ok = [];
    for (let u = -h; u <= h + .01; u += .5) {
      const a = openingAt(L, { ...o, host: host.id, side, u: r1(u) }); if (!a) continue;
      const q = sideRect(f, u - o.w / 2, u + o.w / 2, .1, 3);
      if (L.infos.some(j => j !== i && j.p.kind !== 'yard' && hits(q, j.body) && j.z1 > a.z0 + 1 && j.base < a.z1)) continue;
      if (busy(L, doc, i, side, u, o.w, a.z0, a.z1)) continue;
      ok.push([r1(u), a.z0]);
    }
    if (!ok.length) return null; ok.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
    const f2 = { id: newId(doc), kind: 'opening', host: host.id, side, ...o, u: ok[0][0] }; doc.features.push(f2); return f2;
  }
  spans = freeSpans(L, i, side, z0, z0 + o.h, clear); const s = o.u === undefined ? widest(spans) : spans.find(q => o.u - o.w / 2 >= q[0] && o.u + o.w / 2 <= q[1]);
  if (!s || s[1] - s[0] < o.w) return null;
  const u = o.u ?? r1((s[0] + s[1]) / 2); if (busy(L, doc, i, side, u, o.w, z0, z0 + o.h)) return null;
  const f = { id: newId(doc), kind: 'opening', host: host.id, side, ...o, u }; doc.features.push(f); return f;
}
/**
 * Puts an opening on one wall as near as possible to a chosen spot: u along the wall, z up from its foot (the opening's middle).
 * Slides along the wall, then up or down, past whatever is in the way. Returns it, or null when that wall has no room.
 */
export function addAt(doc, host, side, o, { u = 0, z = null } = {}) {
  const L = layout(doc), i = L.parts.get(host.id), f = sideOf(i.body, side); if (host.kind === 'leanto' && side === OPP[host.side]) return null;
  const near = (a, b) => Math.abs(a - u) - Math.abs(b - u), w = r1(Math.min(o.w, f.len - 5.6)); if (w < 1) return null;
  const wells = doc.features.filter(q => q.kind === 'stairs' && q.down).map(q => stairsAt(L, q)).filter(Boolean), ladders = climbs(doc, L); if ((o.kind === 'cannon' || o.door) && w < o.w) return null;      // these don't get smaller
  const lim = (f.len - w) / 2 - (o.door ? 3.4 * L.k : 2.8), us = [u, 0]; for (let k = -Math.floor(lim * 2); k <= lim * 2; k++) us.push(k / 2);
  const line = [...new Set(us.map(v => r1(Math.max(-lim, Math.min(lim, v)))))].sort(near);
  const side2 = o.door === 'swing' ? 3.4 * L.k : .5;               // room beside a door for its handle when it is wide open
  const clear = (v, z0, z1) => { const r = sideRect(f, v - w / 2 - side2, v + w / 2 + side2, .05, o.door ? (o.door === 'flip' ? o.h : w) - 1 : 2); const back = sideRect(f, v - w / 2 - .5, v + w / 2 + .5, -WT - (o.kind === 'cannon' ? 7 : 3), 0); return !wells.some(q => hits(back, q.solid) && q.foot < z1 && q.top > z0) && !busy(L, doc, i, side, v, w + (o.door ? Math.max(0, 7.2 * L.k - 6) : 0), z0, z1) && !ladders.some(q => hits(r, q.r) && q.z0 < z1 && q.z1 > z0) && !L.infos.some(j => j !== i && j.p.kind !== 'yard' && j.base < z1 && j.crown > z0 && hits(r, j.p.kind === 'tower' && z1 > j.zb || j.p.kind === 'house' && z1 > j.eave - 1 ? j.top : j.body) && !(j.p.kind === 'tower' && Math.abs(j.deck - z0) < .01 && inside(r, grow(j.top, -W)))); };      // a door may open onto a deck, inside its battlements
  const put = (v, zz, h) => { const q = { id: newId(doc), kind: 'opening', host: host.id, side, ...o, w, h, u: v, z: zz }; if (q.kind === 'cannon') { delete q.w; delete q.h; } doc.features.push(q); return q; };
  const top = (i.p.kind === 'tower' ? i.zb - (doc.style.slope ? i.p.overhang : 0) : i.p.kind === 'house' ? i.eave - 1 : i.crown - i.p.d * .64) - i.base;
  if (o.z === 'deck') { for (const v of line) { const a = openingAt(L, { ...o, w, host: host.id, side, u: v }); if (a && a.z1 <= i.base + top && clear(v, a.z0, a.z1)) return put(v, 'deck', o.h); } return null; }
  const h = r1(Math.min(o.h, top - 4)), most = top - h - 1.5; if (h < 3 || h < o.h && (o.kind === 'cannon' || o.door)) return null;
  const want = Math.max(0, Math.min(most, z === null ? o.z : z - h / 2)), zs = [want]; if (o.z !== 0) for (let k = 1; k * 2 < top; k++) zs.push(want + k * 2, want - k * 2);
  for (const q of o.z === 0 ? [0] : zs) if (q >= (o.z === 0 ? 0 : Math.min(3, most)) && q <= most + .01) for (const v of line) if (clear(v, i.base + q, i.base + q + h)) return put(v, r1(q), h);
  return null;
}
/** the space taken up by ladders and stairs outside the walls */
export const climbs = (doc, L) => doc.features.flatMap(q => {
  if (q.kind === 'ladder') { const a = ladderAt(L, q); return a ? [{ id: q.id, r: sideRect(a.f, q.u - LW / 2 - .5, q.u + LW / 2 + .5, -.3, a.run + 1.5), z0: a.foot, z1: a.top }] : []; }
  if (q.kind === 'stairs' && !q.down) { const a = stairsAt(L, q); return a ? [{ id: q.id, r: grow(a.rect, .3), z0: a.z0, z1: a.top + 9 }] : []; } return [];
});
/** stairs up to a tower's deck, or down through it, as near as they fit to at.u on that side. Along the wall when there is room, else straight at it */
export function addStairs(doc, host, side, o, at = {}) {
  const L = layout(doc), i = L.parts.get(host.id), f = sideOf(i.top, side), used = climbs(doc, L), u0 = at.u || 0, tries = []; if (host.bare && o.down && i.deck - i.base < 14) return null;
  const holes = doc.features.filter(isHole).map(q => ({ a: openingAt(L, q), q: portOf(q) })).filter(q => q.a), half = f.len / 2, spots = []; for (let u = 1 - half; u <= half - 1; u += .5) spots.push(r1(u)); spots.push(u0);
  for (const way of o.down ? [1, -1] : i.top.round ? [0] : [1, -1, 0]) for (const u of spots) {
    const q = { ...o, way, u }, a = stairsAt(L, { ...q, host: host.id, side }); if (!a) continue;
    if (o.down) {
      if (holes.some(h => hits(sideRect(h.a.f, h.a.u0, h.a.u1, -WT - 3, 0), a.solid) && h.a.z0 < a.top && h.a.z1 > a.foot)) continue;
      if (doc.features.some(h => h.kind === 'stairs' && h.down && h.host === host.id && stairsAt(L, h) && hits(a.rect, stairsAt(L, h).rect))) continue; tries.push([Math.abs(u - u0) + (way < 0 ? .1 : 0), q]); continue;
    }
    if (a.gate[0] < W - half || a.gate[1] > half - W || a.top - a.foot < 4) continue; const r = grow(a.rect, .3);
    if (used.some(h => hits(r, h.r) && h.z0 < a.top && h.z1 > a.z0) || holes.some(h => hits(r, sideRect(h.a.f, h.a.u0, h.a.u1, .1, 4)) && h.a.z0 < a.top + 8 && h.a.z1 > a.z0)) continue;
    if (L.infos.some(j => j !== i && j.p.kind !== 'yard' && hits(r, j.top) && j.crown > a.z0 + 1 && j.base < a.top + 8 && !(a.foot && Math.abs(j.deck - a.foot) < .01 && inside(a.rect, j.p.bare ? j.top : grow(j.top, -W + .4))))) continue;
    const beyond = way ? Math.max(0, Math.max(...a.poly.map(p => Math.abs(p[0]))) - half) : 0; tries.push([Math.abs(u - u0) + beyond * 2 + (way ? way < 0 ? .1 : 0 : 9), q]);
  }
  if (!tries.length) return null; const s = { id: newId(doc), kind: 'stairs', host: host.id, side, ...tries.reduce((a, b) => b[0] < a[0] ? b : a)[1] }; doc.features.push(s); return s;
}
function busy(L, doc, i, side, u, w, z0, z1) {
  return doc.features.some(q => { if (q.host !== i.p.id || q.side !== side || !isHole(q)) return false; const a = openingAt(L, q); return a && Math.abs(q.u - u) < (portOf(q).w + w) / 2 + (q.door ? Math.max(3, 3.6 * L.k) : 3) && a.z0 < z1 + 3 && a.z1 > z0 - 3; });
}
const ladderBox = (a, u) => sideRect(a.f, u - 3.2, u + 3.2, -.3, a.run + 2.5);

/** a ladder up to a tower's deck: from the deck next to it, or (ground = true) from the ground */
export function addLadder(doc, tower, R, { ground = false, sides = SIDES } = {}) {
  const L = layout(doc), i = L.parts.get(tower.id), c = [];
  const used = doc.features.filter(o => o.kind === 'ladder').map(o => ladderAt(L, o) && ladderBox(ladderAt(L, o), o.u)).filter(Boolean);
  const doors = doc.features.filter(o => o.kind === 'opening').map(o => openingAt(L, o) && { a: openingAt(L, o), r: sideRect(openingAt(L, o).f, o.u - o.w / 2, o.u + o.w / 2, -.5, 4) }).filter(q => q.a);
  for (const side of sides) {
    const n = side === 'N' || side === 'S' ? i.p.nx : i.p.ny;
    for (let k = 1; k < n - 1; k++) {
      const u = r1((k - (n - 1) / 2) * P), a = ladderAt(L, { host: tower.id, side, u }); if (!a || (a.foot === 0) !== ground) continue;
      const b = ladderBox(a, u); if (used.some(q => hits(b, q))) continue;
      if (doors.some(q => hits(b, q.r) && q.a.z1 > a.foot && q.a.z0 < a.top)) continue;
      if (L.infos.some(j => j !== i && j.p.kind !== 'yard' && hits(b, j.top) && j.crown > a.foot + 1 && !(j.p.kind === 'tower' && Math.abs(j.deck - a.foot) < .01 && inside(b, grow(j.top, -W + .4))))) continue;
      c.push({ side, u, d: Math.abs(u - 6) });
    }
  }
  if (!c.length) return null; const q = pick(R, c);
  const f = { id: newId(doc), kind: 'ladder', name: 'Ladder', host: tower.id, side: q.side, u: q.u }; doc.features.push(f); return f;
}
export const GATE = { name: 'Gate', z: 0, w: 8.5, h: 16.8, arch: true }, DOOR = { name: 'Door', z: 0, w: 6.2, h: 9, arch: false }, DECKDOOR = { name: 'Deck door', z: 'deck', w: 7, h: 9.6, arch: false };
export const WINDOW = { name: 'Window', z: 20, w: 5, h: 5.6, arch: false }, SLIT = { name: 'Arrow slit', z: 14, w: 1.6, h: 6.4, arch: false };
export const CANNON = { kind: 'cannon', name: 'Cannon', z: 9, r: 1.8, w: 6.2, h: 6.2 }, STAIRS = { name: 'Stairs', w: 7, steep: 1 }, WELL = { name: 'Stairs down', w: 7, steep: 1, down: true };

function dressHouse(doc, h, host, side, R) {
  const L = layout(doc), i = L.parts.get(h.id), up = i.floor ?? i.base, z = r1(up - i.base + 5.2);
  addOpening(doc, h, OPP[side], { ...DECKDOOR });
  addOpening(doc, h, OPP[side], { ...DOOR, name: 'Inner door', h: 8.5, u: 0 }, .3) || plainDoor(doc, h, OPP[side]);
  if (R() < .75) {                                                 // lean-to along one side or the far end
    const s = pick(R, SIDES.filter(q => q !== OPP[side])), f = sideOf(i.body, s), d = r1(between(R, 6.4, 9)), cap = (i.floor ?? 30) - i.base - 4.6;
    const part = { id: newId(doc), kind: 'leanto', name: 'Lean-to', host: h.id, side: s, u: 0, w: r1(f.len), d, h: r1(Math.max(14, Math.min(cap, between(R, 20, 33)))) };
    const yard = doc.parts.find(q => q.kind === 'yard'), t = infoOf(doc, part), roomy = { ...t, top: grow(t.body, .5) };
    if (cap > 16 && clearOf(L, roomy, [h.id, host.id], 3) && (!yard || L.parts.get(host.id).p.name !== 'Wall' || inside(grow(t.body, 3), L.parts.get(yard.id).body))) {
      doc.parts.push(part); if (R() < .7) addOpening(doc, part, s, { ...DOOR, h: 8 });
    }
  }
  const hs = shuffle(R, SIDES.filter(q => q !== OPP[side])); let n = 0;
  for (const s of hs) if (n < 3) { const big = R() < .5; if (addOpening(doc, h, s, { ...WINDOW, z, w: big ? 7.2 : 4.6, h: big ? 6.4 : 4.6 })) n++; }
  const free = hs.filter(s => sideOf(i.body, s).len >= 9.2 + 3); if (i.floor !== null && free.length) h.hatch = pick(R, free);
}
/** a hole at ground level between two parts that touch */
function plainDoor(doc, h, side) { const f = { id: newId(doc), kind: 'opening', name: 'Inner door', host: h.id, side, u: 0, z: 0, w: 6.2, h: 8.5, arch: false }; doc.features.push(f); return f; }

function dressTower(doc, t, R, { deckDoor = false } = {}) {
  const lad = addLadder(doc, t, R); t.hatch = lad ? OPP[lad.side] : pick(R, SIDES);
  if (deckDoor || !lad) for (const s of SIDES) addOpening(doc, t, s, { ...DECKDOOR, w: 5.4, h: 8.4 });
  if (R() < .5) for (const s of shuffle(R, SIDES).slice(0, 2)) if (s !== t.hatch) addOpening(doc, t, s, { ...SLIT, z: r1((t.deck - layout(doc).parts.get(t.id).base) * between(R, .45, .7)) });
}

/** up to n towers on the corners of some blocks, then standing against their sides */
function addTowers(doc, R, blocks, n, rise, box) {
  const out = []; if (n <= 0) return out;
  const keep = t => { if (t && box && !inside(layout(doc).parts.get(t.id).top, box)) { doc.parts = doc.parts.filter(p => p !== t); return; } if (t) out.push(t); };
  for (const [b, [x, y]] of shuffle(R, blocks.flatMap(b => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(c => [b, c])))) if (out.length < n && Math.min(b.nx, b.ny) >= 5) keep(cornerTower(doc, b, x, y, R, rise()));
  if (blocks.length > 1 || n > 4) for (let k = 0; k < n * 4 && out.length < n; k++) { const b = pick(R, blocks); keep(attachBlock(doc, b, pick(R, SIDES), R, { box, m: 3, depth: 3, deck: r1(b.deck + rise()), kind: 'Tower' })); }
  return out;
}
/** any still wanted go on top of the bigger towers */
function addTurrets(doc, R, towers, n) { for (const t of shuffle(R, towers)) if (n > 0 && t.kind === 'tower' && turret(doc, t, R)) n--; return n; }

/** a block with towers and houses joined to it */
function compact(doc, R, o, { x = 0, y = 0, small = false, box = null } = {}) {
  const V = o.variety || 0, s = small ? small === true ? 1 : small : o.size, hf = stretch(o.height), full = Math.floor((LIMIT - 30 - W) / P);
  const nx = Math.min(full, Math.round(between(R, 5 + s * .5, 6.4 + s * .9))), ny = Math.min(full, Math.round(between(R, 5 + s * .5, 6.4 + s * .8)));
  const deck = r1(Math.round(between(R, 31, 39) * hf / .8 * .85));
  const b = { id: newId(doc), kind: 'tower', name: small ? 'Keep' : 'Gate block', x: r1(x - topLen(nx) / 2 + 3.6), y: r1(y - topLen(ny) / 2 + 3.6), base: 0, nx, ny, overhang: 3.6, deck, hatch: null };
  doc.parts.push(b);
  const houses = [], rise = () => Math.round(between(R, 20, 32) * hf);
  const wings = [];                                                // lower or higher blocks built against this one
  if (V) for (const side of shuffle(R, SIDES)) if (wings.length < Math.floor(V / 2) && R() < capped(V * .14, .8)) { const w = attachBlock(doc, b, side, R, { box }); if (w) wings.push([w, side]); }
  const corner = addTowers(doc, R, [b], Math.min(o.towers, 4), rise, box), towers = [...corner, ...addTowers(doc, R, [...wings.map(w => w[0]), b], o.towers - corner.length, rise, box)];
  if (!towers.length && o.towers && nx >= 7 && ny >= 7) {           // or one standing on the deck
    const t = { id: newId(doc), kind: 'tower', name: 'Turret', x: r1(b.x - .4), y: r1(b.y - .4), base: b.id, nx: 4, ny: 4, overhang: 3.6, deck: deck + rise(), hatch: 'W' }; doc.parts.push(t); towers.push(t);
  }
  if (V) for (const t of towers) if (R() < capped(V * .08)) roofed(doc, t, R);
  const hosts = [b, ...wings.map(w => w[0]), b]; let tries = 0;
  while (houses.length < o.houses && tries++ < 14 + o.houses * 5) {
    const host = pick(R, hosts), side = pick(R, SIDES), h = placeHouse(doc, host.id, side, R, { len: between(R, 18, 26), rise: Math.round(between(R, 27, 38)), k: pick(R, [2, 2, 3]), within: box, shape: roofShape(R, V) }); if (h) houses.push([h, side, host]);
  }
  // the gate goes on the wall with the most room, and in a courtyard any will do
  const L = layout(doc), i = L.parts.get(b.id), best = SIDES.map(q => [q, widest(freeSpans(L, i, q, 0, 17, 14))]).filter(q => q[1]).sort((p, q) => q[1][1] - q[1][0] - p[1][1] + p[1][0]);
  if (best.length) addOpening(doc, b, best[0][0], { ...GATE, w: small ? 7 : 8.5, h: small ? 13.5 : 16.8 }, 10);
  for (const [h, side, host] of houses) dressHouse(doc, h, host, side, R);
  for (const [w, side] of wings) dressBlock(doc, w, b, side, R);
  for (const t of towers) if (t.kind === 'tower') { dressTower(doc, t, R); } else dressRoofed(doc, t, R);
  addTurrets(doc, R, towers, o.towers - towers.length);
  if (!houses.length && !doc.features.some(f => f.kind === 'ladder' && towers.some(t => t.id === f.host))) b.hatch = pick(R, SIDES.filter(q => q !== best[0]?.[0]));
  return b;
}

const roofShape = (R, V) => R() < capped(V * .06, .4) ? 'peak' : R() < capped(V * .07, .5) ? 'across' : null;
/** swap a battlemented tower for one of the same width with a pointed roof */
function roofed(doc, t, R) {
  const i = layout(doc).parts.get(t.id), w = r1(i.body.x1 - i.body.x0), d = r1(i.body.y1 - i.body.y0), tall = t.deck + 6 + Math.min(w, d) / 2 + Math.round(between(R, 0, 8));
  for (const k of ['nx', 'ny', 'overhang', 'deck']) delete t[k]; Object.assign(t, { kind: 'house', w, d, height: r1(tall), ridge: 'peak', floor: 'deck' }); return t;
}
function dressRoofed(doc, t, R) {
  const L = layout(doc), i = L.parts.get(t.id), z = r1((i.floor ?? i.ceil - 8) - i.base + 1);
  for (const s of SIDES) addOpening(doc, t, s, { ...DECKDOOR, w: 5.4, h: 8.4 });
  let n = 0; for (const s of shuffle(R, SIDES)) if (n < 3 && z + 12 < i.z1 - i.base && addOpening(doc, t, s, { ...WINDOW, name: 'Tower window', z: r1(z + 4), w: 4.2, h: 6, arch: R() < .5 })) n++;
  t.hatch = i.floor !== null ? pick(R, SIDES) : null;
}
/** a block against another block's side, on the same battlement grid */
function attachBlock(doc, host, side, R, { box = null, m = null, depth = null, deck = null, kind = 'Block' } = {}) {
  const L = layout(doc), h = L.parts.get(host.id); if (h.p.kind !== 'tower') return null;
  const f = sideOf(h.top, side), n = Math.round((f.len - W) / P) + 1, k = m ?? Math.min(n - 2, 3 + Math.floor(R() * 4)), q = depth ?? 3 + Math.floor(R() * 4); if (k < 3) return null;
  const step = pick(R, [-12, -9, 8, 11, 15]), dk = deck ?? r1(Math.min(Math.max(64, host.deck + 11), Math.max(22, h.deck + step)));
  const spots = shuffle(R, Array.from({ length: Math.max(0, n - k - 1) }, (_, a) => a + 1).concat(Math.floor((n - k) / 2)));
  for (const a of spots) for (const d of [q, 3]) {
    const u0 = a * P - f.len / 2, r = sideRect(f, u0, u0 + topLen(k), -W, topLen(d) - W);
    const p = { id: newId(doc), kind: 'tower', name: kind, x: r1(r.x0), y: r1(r.y0), base: h.p.base || 0, nx: f.ax ? k + 1 : d + 1, ny: f.ax ? d + 1 : k + 1, overhang: 3, deck: dk, hatch: null }, i = infoOf(doc, p);
    if (box && !inside(i.top, box)) continue; if (clearOf(L, i, [host.id], 2)) { doc.parts.push(p); return p; }
  }
  return null;
}
function dressBlock(doc, b, host, side, R) {
  const up = b.deck > host.deck ? b : host, s = up === b ? OPP[side] : side; let way = null;
  if (Math.abs(b.deck - host.deck) > 6) { if (R() < .6) way = addLadder(doc, up, R, { sides: [s] }); way ||= addOpening(doc, up, s, { ...DECKDOOR, w: 6, h: Math.min(9, Math.abs(b.deck - host.deck) - 3.4 - .6) }); }
  plainDoor(doc, b, OPP[side]);
  if (R() < .5) addOpening(doc, b, side, { ...pick(R, [DOOR, { ...GATE, w: 7, h: 14 }]) }, 8);
  for (const q of shuffle(R, SIDES).slice(0, 2)) if (R() < .6) addOpening(doc, b, q, { ...SLIT, z: r1(b.deck * .5) });
  if (up === b && !doc.features.some(f => f.kind === 'ladder' && f.host === b.id) || R() < .3) b.hatch = side;
}
/** a small tower standing on a big one's deck, clear of its ladders and hatch */
function turret(doc, t, R) {
  const i = layout(doc).parts.get(t.id); if (Math.min(t.nx, t.ny) < 6) return null;
  const lad = doc.features.filter(f => f.kind === 'ladder' && f.host === t.id).map(f => f.side), bad = [...lad, t.hatch];
  for (const [sx, sy] of shuffle(R, [['W', 'S'], ['E', 'S'], ['W', 'N'], ['E', 'N']])) {
    if (bad.includes(sx) || bad.includes(sy)) continue; const s = topLen(3) - 5.2;
    const p = { id: newId(doc), kind: 'tower', name: 'Turret', x: r1(sx === 'W' ? i.top.x0 + W : i.top.x1 - W - s), y: r1(sy === 'S' ? i.top.y0 + W : i.top.y1 - W - s), base: t.id, nx: 3, ny: 3, overhang: 2.6, deck: t.deck + Math.round(between(R, 18, 26)), hatch: null };
    doc.parts.push(p); if (R() < .4) roofed(doc, p, R); addOpening(doc, p, OPP[sx], { ...DECKDOOR, w: 4, h: 8 }); return p;
  }
  return null;
}
/** a tower or gatehouse built across a wall. a = first battlement it covers, m = how many */
function across(doc, wall, a, m, R, { deep = 3, rise = 14, name = 'Wall tower', roof = null } = {}) {
  const L = layout(doc), w = L.parts.get(wall.id), ew = wall.nx > wall.ny, s = topLen(m), d = topLen(deep), lo = (ew ? w.top.x0 : w.top.y0) + a * P, c = ew ? (w.body.y0 + w.body.y1) / 2 : (w.body.x0 + w.body.x1) / 2;
  const at = ew ? { x: r1(lo), y: r1(c - d / 2) } : { x: r1(c - d / 2), y: r1(lo) }, sz = ew ? [s, d] : [d, s], id = newId(doc);
  const p = roof ? { id, kind: 'house', name, ...at, base: 0, w: r1(sz[0]), d: r1(sz[1]), height: 0, ridge: roof, floor: 'deck', hatch: null } : { id, kind: 'tower', name, ...at, base: 0, nx: (ew ? m : deep) + 1, ny: (ew ? deep : m) + 1, overhang: 3, deck: wall.deck + rise, hatch: null };
  if (roof) p.height = r1(wall.deck + (roof === 'peak' ? Math.min(...sz) : roof === 'x' ? sz[1] : sz[0]) / 2 + 13 + rise * .5);
  if (!clearOf(L, infoOf(doc, p), [wall.id], 1)) return null; doc.parts.push(p); return p;
}
/** walkway doors, hatch and slits for anything standing on or beside a wall */
function dressGuard(doc, t, R) { if (t.kind === 'house') return dressRoofed(doc, t, R); for (const q of SIDES) addOpening(doc, t, q, { ...DECKDOOR, w: 5, h: 8.4 }); t.hatch ??= pick(R, SIDES); if (R() < .35) for (const q of SIDES) if (R() < .5 && q !== t.hatch) addOpening(doc, t, q, { ...SLIT, z: r1(t.deck * .4) }); }

/** curtain walls between corner towers, with things in the yard. grand = bigger, up to two yards, wall towers, a real keep */
function courtyard(doc, R, o, grand = false) {
  const V = o.variety || 0, big = grand || o.size > 6, hf = stretch(o.height), hw = .8 + o.height * .09, n = pick(R, grand ? [5, 6, 6] : [5, 5, 6]), to = n === 5 ? pick(R, [3.6, 4.4, 5]) : 5, s = topLen(n) - 2 * to, ov = 2 * P + 3.2 - 6;
  const most = Math.floor((LIMIT - 2 * (s + to) + 2 * ov - W) / P) + 1;
  const part = (o.size - 1) / 9, from = grand ? 14 : 10, span = (lo, hi) => Math.max(8, Math.min(most, Math.round(Math.min(from, most) + (Math.max(most, from) - from) * part * (grand ? 1 : .8) + between(R, lo, hi))));
  const nx = span(-1, 1.4), ny = span(-2.4, .6);
  const gx = topLen(nx) - 2 * ov, gy = topLen(ny) - 2 * ov;         // clear distance between tower faces
  const wall = r1(Math.round(between(R, 23, 28) * hw)), X = gx / 2, Y = gy / 2, mid = X + s / 2, midY = Y + s / 2, tall = Math.round(between(R, 17, 24) * hf);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], k) => { const c = { id: newId(doc), kind: 'tower', name: 'Tower', x: r1(a < 0 ? -X - s : X), y: r1(b < 0 ? -Y - s : Y), base: 0, nx: n, ny: n, overhang: to, deck: wall + tall + (R() < capped(.2 + V * .1, .8) ? Math.round(between(R, 4, 8 + V * 2)) : 0), hatch: SIDES[(k + 2) % 4] }; doc.parts.push(c); return c; });
  if (R() < capped(V * .12)) { const which = pick(R, [[0, 1, 2, 3], [2, 3], [0, 1], [Math.floor(R() * 4)]]); for (const k of which) roofed(doc, corners[k], R); }
  const walls = {}, mk = (side, x, y, a, b, deck = wall, name = 'Wall') => { const p = { id: newId(doc), kind: 'tower', name, x: r1(x - topLen(a) / 2 + 3.6), y: r1(y - topLen(b) / 2 + 3.6), base: 0, nx: a, ny: b, overhang: 3.6, deck, hatch: null }; doc.parts.push(p); walls[side] = p; return p; };
  const uneven = () => V > 5 && R() < .6 ? wall + Math.round(between(R, 0, (V - 4) * 1.6)) : wall;      // very varied castles have walls of different heights
  mk('S', 0, -midY, nx, 3, uneven()); mk('N', 0, midY, nx, 3, uneven()); mk('W', -mid, 0, 3, ny, uneven()); mk('E', mid, 0, 3, ny, uneven());
  const spare = () => o.towers - doc.parts.filter(isTower).length;
  const guards = [...corners], yards = [{ x0: -mid + 4, x1: mid - 4, y0: -midY + 4, y1: midY - 4 }];
  const gateIn = (host, u = 0) => { for (const q of ['S', 'N']) doc.features.push({ id: newId(doc), kind: 'opening', host: host.id, side: q, ...GATE, u }); };
  /** the way through a wall: a plain arch, a block, a roofed gatehouse, or an arch between two towers */
  const gateway = w => {
    const L = layout(doc), N = w.nx, r = R(), odd = N % 2, two = (grand || V > 1) && spare() >= 2;
    if (two && r < .3 && N >= 13) { const m = 3, a = Math.floor(N / 2) - m - (odd ? 0 : 1), l = across(doc, w, a, m, R, { deep: 4, rise: 16, name: 'Gate tower' }), q = l && across(doc, w, N - a - m, m, R, { deep: 4, rise: 16, name: 'Gate tower' }); if (l) guards.push(l); if (q) guards.push(q); gateIn(w); void L; return; }
    if (r < .8) { const m = 4 + odd + (N > 16 && R() < .5 ? 2 : 0), roof = V && r < .3 + capped(V * .06, .4) ? pick(R, ['x', 'x', 'y', 'peak']) : null, g = across(doc, w, (N - m) / 2, m, R, { deep: pick(R, [3, 4]), rise: Math.round(between(R, 13, 18)), name: 'Gatehouse', roof }); if (g) { guards.push(g); gateIn(g); return; } }
    gateIn(w);
  };
  if (big && gy > 95) {                                            // a wall across the middle makes two yards
    const y = r1(-midY + 2 * midY * between(R, .3, .4)), c = mk('X', 0, y, Math.round((2 * mid + 7.2 - W) / P) + 1, 3, R() < .5 ? wall : wall + 9, 'Cross wall');
    yards.splice(0, 1, { x0: -mid + 4, x1: mid - 4, y0: y + 4, y1: midY - 4 }, { x0: -mid + 4, x1: mid - 4, y0: -midY + 4, y1: y - 4 }); void c;
  }
  gateway(walls.S); if (walls.X) gateway(walls.X);
  // towers along the longer walls
  const roofRow = R() < capped(V * .1, .5) ? 'peak' : null, yin = yards[0], yw = yin.x1 - yin.x0, yd = yin.y1 - yin.y0, room = yw > 74 && yd > (big ? 66 : 76) && (grand || o.size >= 3);
  const forKeep = room ? Math.min(4, Math.round(Math.max(0, spare()) * .35)) : 0, slots = [];
  for (const [q, w] of Object.entries(walls)) if (q !== 'X') { const N = Math.max(w.nx, w.ny), m = 3 + (N % 2 ? 0 : 1), c = Math.floor((N - 5) / (m + 4)); for (let k = 1; k <= c; k++) { const a = Math.round(N * k / (c + 1) - m / 2); if (q !== 'S' || Math.abs(a + m / 2 - N / 2) > 7) slots.push([w, a, m, Math.abs(k / (c + 1) - .5) + R() * .15]); } }
  for (const [w, a, m] of slots.sort((p, q) => p[3] - q[3])) if (spare() > forKeep) { const t = across(doc, w, a, m, R, { deep: 4, rise: Math.round(between(R, 11, V > 5 ? 26 : 16)), roof: V > 5 ? (R() < .4 ? 'peak' : null) : roofRow }); if (t) guards.push(t); }
  // a keep in the biggest yard when there is room, then houses and sheds against the walls
  let left = o.houses, keep = null;
  if (room) {
    const kb = { x0: yin.x0 + 5, x1: yin.x1 - 5, y0: yin.y0 + (big ? 8 : 20), y1: yin.y1 - 5 }, fill = Math.min(9, Math.max(1, Math.floor((Math.min(kb.x1 - kb.x0, kb.y1 - kb.y0) - 52) / 14)));
    const own = left > 1 ? big ? Math.min(4, Math.floor(left / 2.5)) : 1 : 0; keep = compact(doc, R, { ...o, towers: Math.max(0, Math.min(4, spare())), houses: own, height: o.height + 1.5 }, { x: big ? 0 : between(R, -4, 4), y: (kb.y0 + kb.y1) / 2, small: big ? fill : true, box: kb }); left = o.houses - doc.parts.filter(isHouse).length;
  }
  const yard = { id: newId(doc), kind: 'yard', name: 'Courtyard floor', x: r1(-mid), y: r1(-midY), w: r1(2 * mid), d: r1(2 * midY), h: 1.6 }; doc.parts.push(yard);
  const hs = [], faces = yards.flatMap((y, k) => [['W', 'E', y], ['E', 'W', y], ...(k === 0 ? [['N', 'S', y]] : [['S', 'N', y]]), ...(walls.X ? [['X', k === 0 ? 'N' : 'S', y]] : [])]); let tries = 0;
  while (hs.length < left && tries++ < 30 + left * 6) { const [w, side, y] = pick(R, faces), h = placeHouse(doc, walls[w].id, side, R, { len: between(R, 18, 23), rise: Math.round(between(R, 24, 32)), k: pick(R, V > 1 ? [2, 2, 3, 4] : [2]), within: grow(y, .5), shape: roofShape(R, V) }); if (h) hs.push([h, walls[w], side]); }
  for (const [h, w, side] of hs) dressHouse(doc, h, w, side, R);
  if (V) for (const [w, side, y] of shuffle(R, faces).slice(0, Math.round(V * (big ? 1.2 : .5)))) shed(doc, walls[w], side, R, y);
  for (const g of guards) { dressGuard(doc, g, R); }
  addTurrets(doc, R, guards, spare());
  if (!grand && !V && R() < .6) for (const c of corners) for (const q of SIDES) if (R() < .4 && q !== c.hatch) addOpening(doc, c, q, { ...SLIT, z: r1(wall * .55) });
  let steps = 0; for (const [side, k] of shuffle(R, [['W', 'E'], ['E', 'W'], ['N', 'S'], ['S', 'N'], ...(walls.X ? [['X', 'S'], ['X', 'N']] : [])])) if (steps < (big ? 3 : 2) && addLadder(doc, walls[side], R, { ground: true, sides: [k] })) steps++;
}
/** a long low lean-to against the inside of a wall */
function shed(doc, wall, side, R, yard) {
  const L = layout(doc), w = L.parts.get(wall.id), f = sideOf(w.body, side), spans = freeSpans(L, w, side, 0, wall.deck - 3, 13, 2).filter(q => q[1] - q[0] > 18); if (!spans.length) return null;
  const [a, b] = pick(R, spans), len = r1(Math.min(b - a - 3, between(R, 16, 34))), u = r1(a + 1.5 + len / 2 + R() * (b - a - 3 - len)), d = r1(between(R, 7, 9.5));
  const p = { id: newId(doc), kind: 'leanto', name: 'Shed', host: wall.id, side, u, w: len, d, h: r1(between(R, 15, Math.max(15.5, wall.deck - 7))) }, i = infoOf(doc, p);
  if (!inside(i.body, yard) || L.infos.some(j => j !== w && j.p.kind !== 'yard' && hits(grow(i.body, 4), j.body)) || doc.features.some(q => { const at = q.kind === 'opening' ? openingAt(L, q) : ladderAt(L, q); return at && hits(grow(i.body, 2), sideRect(at.f, q.u - 5, q.u + 5, 0, 12)); })) return null;
  doc.parts.push(p); const doors = len > 24 ? [-len / 4, len / 4] : [0]; for (const q of doors) addOpening(doc, p, side, { ...DOOR, u: r1(q), h: 8 }); return p;
}

/** grows outward from one block: blocks at different heights, towers, houses, walls ending in towers */
function rambling(doc, R, o) {
  const V = o.variety || 0, hf = stretch(o.height), nx = pick(R, [6, 7, 7, 8, 9]), ny = pick(R, [6, 7, 7, 8]);
  const first = { id: newId(doc), kind: 'tower', name: 'Main block', x: r1(-topLen(nx) / 2 + 3.6), y: r1(-topLen(ny) / 2 + 3.6), base: 0, nx, ny, overhang: 3.6, deck: Math.round(between(R, 32, 42) * hf), hatch: null }; doc.parts.push(first);
  const blocks = [first], joined = [], towers = [], houses = [], reach = Math.min(LIMIT / 2 + 8, 30 + o.size * 17), rise = () => Math.round(between(R, 19, 34) * hf), spare = () => o.towers - doc.parts.filter(isTower).length, box = { x0: -reach, x1: reach, y0: -reach, y1: reach };
  const want = 1 + Math.round(o.size * (1.3 + V * .22)); let tries = 0;
  while (joined.length < want && tries++ < want * 6) {
    const host = R() < .35 ? blocks.at(-1) : pick(R, blocks), side = pick(R, SIDES), thin = R() < .3;
    const b = thin ? attachBlock(doc, host, side, R, { box, m: 3, depth: pick(R, [5, 7, 8]), deck: Math.max(22, Math.min(host.deck - 8, 32 * hf)), kind: 'Wall' }) : attachBlock(doc, host, side, R, { box, m: Math.min(7, 3 + Math.floor(R() * (2 + o.size * .5))) }); if (!b) continue;
    joined.push([b, host, side]); blocks.push(b);
    if (thin && spare() > 0) { const t = attachBlock(doc, b, side, R, { box, m: 3, depth: 3, deck: b.deck + Math.round(between(R, 14, 24)), kind: 'Tower' }) || endTower(doc, b, side, R, box); if (t) towers.push(t); }
  }
  towers.push(...addTowers(doc, R, blocks, spare(), rise, grow(box, 8))); if (V) for (const t of towers) if (R() < capped(V * .08)) roofed(doc, t, R);
  tries = 0; while (houses.length < o.houses && tries++ < 40 + o.houses * 5) { const b = pick(R, blocks), side = pick(R, SIDES), h = placeHouse(doc, b.id, side, R, { len: between(R, 17, 26), rise: Math.round(between(R, 24, 36)), k: pick(R, [2, 2, 3, 4]), within: grow(box, 8), shape: roofShape(R, V) }); if (h) houses.push([h, b, side]); }
  const L = layout(doc), g = blocks.slice(0, 3).flatMap(b => SIDES.map(q => [b, q, widest(freeSpans(L, L.parts.get(b.id), q, 0, 17, 14))])).filter(q => q[2] && q[0].deck > 24).sort((p, q) => q[2][1] - q[2][0] - p[2][1] + p[2][0])[0]; if (g) addOpening(doc, g[0], g[1], { ...GATE }, 10);
  for (const [b, host, side] of joined) dressBlock(doc, b, host, side, R);
  for (const [h, b, side] of houses) dressHouse(doc, h, b, side, R);
  for (const t of towers) if (t.kind === 'house') dressRoofed(doc, t, R); else { dressTower(doc, t, R, { deckDoor: R() < .3 }); }
  addTurrets(doc, R, towers, spare());
}
/** a tower wider than the wall it ends */
function endTower(doc, wall, side, R, box) {
  const L = layout(doc), w = L.parts.get(wall.id), f = sideOf(w.top, side), s = 18.2, r = sideRect(f, -s / 2, s / 2, -6, s - 6);
  const p = { id: newId(doc), kind: 'tower', name: 'Tower', x: r1(r.x0), y: r1(r.y0), base: 0, nx: 5, ny: 5, overhang: 4.5, deck: wall.deck + Math.round(between(R, 16, 26)), hatch: null }, i = infoOf(doc, p);
  if (!inside(i.top, grow(box, 10)) || !clearOf(L, i, [wall.id], 1)) return null; doc.parts.push(p); return p;
}

const A = ['Raven', 'Oak', 'Stone', 'Winter', 'Fox', 'Iron', 'Hazel', 'Falcon', 'Moss', 'Ember', 'Thorn', 'Silver', 'Badger', 'High', 'Old', 'Wolf'], B = ['hold', 'ford', 'keep', 'watch', 'gate', 'crag', 'moor', 'wick', 'mont', 'fell', 'stead', 'burgh'];

/** how many towers and houses suit a layout, when nobody asked for a number */
function suggest(o) {
  const R = rng(hash('counts' + o.seed + o.type)), n = (base, per) => Math.max(0, Math.round(base + per * o.size + between(R, -1, 1)));
  return { compact: [n(.8, .35), n(.8, .3)], rambling: [n(1.5, .8), n(1, .6)], courtyard: [n(4.5, .6), n(1, .5)], grand: [n(8, .8), n(2.5, .7)] }[o.type];
}
export const FEWEST = { compact: 0, rambling: 0, courtyard: 4, grand: 4 };                 // courtyards always have their corner towers
/**
 * options: seed, type 'compact'|'rambling'|'courtyard'|'grand', size 1-10 (10 fills the plate), height 1-10, variety 0-10, symmetric,
 * round: 'square' (the default), 'mixed' or 'round' towers,
 * towers and houses: totals to aim for, or null to let the generator choose.
 * Tries a few variations and keeps the one closest to the numbers asked for.
 */
export function generate(opt, style = {}) {
  const o = { seed: 1, type: 'compact', size: 3, height: 3, variety: 0, towers: null, houses: null, symmetric: false, ...opt }, auto = suggest(o), scale = (style.scale || 100) / 100;
  const want = { towers: Math.max(FEWEST[o.type], o.towers ?? auto[0]), houses: o.houses ?? auto[1] }; let aim = { ...want }, best = null, low = Infinity;
  LIMIT = roomFor(scale * 100); mirrored = !!o.symmetric;
  for (let k = 0; k < 16 && low > 0; k++) {
    const doc = attempt({ ...o, ...aim }, style, k), n = counts(doc), miss = Math.abs(want.towers - n.towers) + Math.abs(want.houses - n.houses), over = Math.max(...layout(doc).infos.map(i => i.crown)) > HIGH / scale ? 100 : 0;
    if (miss + over < low) { low = miss + over; best = doc; }
    for (const q of ['towers', 'houses']) aim[q] = Math.max(0, Math.min(want[q] + 6, aim[q] + Math.sign(want[q] - n[q])));
  }
  return best;
}
function attempt(o, style, k) {
  const R = rng(hash('castle' + o.seed + o.type + (k ? ':' + k : '')));
  let doc = emptyDoc({ ...style, seed: hash(o.seed) % 9999 + 1 }); nextId = 1; const N = rng(hash('name' + o.seed + o.type)); doc.name = pick(N, A) + pick(N, B);
  if (o.type === 'courtyard' || o.type === 'grand') courtyard(doc, R, o, o.type === 'grand'); else if (o.type === 'rambling') rambling(doc, R, o); else compact(doc, R, o);
  if (o.symmetric) { doc = tidyMirror(doc); doc.sym = { x: 0 }; }
  if (o.round && o.round !== 'square') roundOff(doc, o);
  const L = layout(doc); doc.features = doc.features.filter(f => f.kind === 'ladder' ? ladderAt(L, f) : openingAt(L, f));
  return dropLoose(doc);
}
/** turn square towers round, where they stay joined to everything they touch, and give some of them a cone roof */
function roundOff(doc, o) {
  const all = o.round === 'round';
  for (const p of doc.parts.filter(p => p.kind === 'tower' && isTower(p) && p.nx === p.ny && p.nx >= 4)) {
    const R = rng(hash('round' + o.seed + p.id.replace(/[~^]/g, ''))); if (R() > (all ? 1 : .5)) continue; const roof = R() < (all ? .5 : .4);
    const before = layout(doc), was = before.parts.get(p.id), old = { round: p.round, hatch: p.hatch }, mine = doc.features.filter(f => f.host === p.id), us = mine.map(f => f.u);
    const near = before.infos.filter(j => j !== was && (hits(was.body, j.top, .2) || hits(was.top, j.body, .2))), works = L => doc.features.map(f => !!(f.kind === 'ladder' ? ladderAt(L, f) : openingAt(L, f)));
    p.round = true; p.hatch = null; mine.forEach(f => { f.u = 0; });
    const after = layout(doc), i = after.parts.get(p.id), a = works(before), b = works(after), clash = mine.some((f, k) => mine.some((g, m) => m > k && f.side === g.side && (f.kind === 'ladder' || g.kind === 'ladder' || (() => { const x = openingAt(after, f), y = openingAt(after, g); return !x || !y || x.z0 < y.z1 + 2 && y.z0 < x.z1 + 2; })())));
    if (clash || a.some((v, k) => v && !b[k]) || near.some(j => j.p.host === p.id || !(hits(i.body, j.body, 1.6) || (j.p.kind === 'tower' && hits(i.body, j.top, 1.6)) || (Math.abs(j.base - i.deck) < .1 && inside(j.body, i.top))))) { Object.assign(p, old); mine.forEach((f, k) => { f.u = us[k]; }); continue; }
    if (!roof || mine.some(f => f.kind === 'ladder') || doc.parts.some(q => q.base === p.id) || after.infos.some(j => j !== i && j.p.kind !== 'yard' && j.crown > i.deck && hits(i.top, j.top))) continue;
    const w = r1(topLen(p.nx) - 2 * W - .8), t = i.top; doc.parts.push({ id: p.id + 'c', kind: 'house', name: 'Cone roof', x: r1((t.x0 + t.x1 - w) / 2), y: r1((t.y0 + t.y1 - w) / 2), base: p.id, w, d: w, height: r1(p.deck + 9.4 + w * .8), ridge: 'cone', pitch: 1.6, eaves: 1.4, floor: null, hatch: null, solid: true });
  }
}
/** mirror west onto east; anything on the center line that now bumps into its new neighbors goes */
function tidyMirror(doc) {
  const m = symmetrize(doc, 'x', 0, -1, { tidy: true }), before = layout(doc), after = layout(m), moved = new Set(m.parts.filter(p => p.x !== undefined && !/[~^]/.test(p.id) && Math.abs(p.x - doc.parts.find(q => q.id === p.id).x) > .05).map(p => p.id));
  for (const id of moved) { const i = after.parts.get(id), was = before.parts.get(id); if (after.infos.some(j => j !== i && j.p.kind !== 'yard' && !moved.has(j.p.id) && hits(i.body, j.top) && !(before.parts.has(j.p.id) && hits(was.body, before.parts.get(j.p.id).top)))) { m.parts = m.parts.filter(p => p.id !== id && p.host !== id && p.base !== id); } }
  const left = new Set(m.parts.map(p => p.id)); m.parts = m.parts.filter(p => !p.host || left.has(p.host)); m.features = m.features.filter(f => m.parts.some(p => p.id === f.host)); return m;
}

export const ONTOWERS = ['ladder', 'stairs', 'down'];              // these go up to a deck
export const KINDS = { gate: GATE, door: DOOR, window: WINDOW, slit: SLIT, cannon: CANNON };
/** a working door is the same real size at any print scale, so it is bigger in castle units when the castle is printed smaller */
const working = (door, k) => ({ name: door === 'flip' ? 'Flip-up panel' : 'Swinging door', z: 0, w: r1(DOORS[door].size[0] * k), h: r1(DOORS[door].size[1] * k), arch: false, door });
const specOf = (kind, k) => kind === 'swing' || kind === 'flip' ? working(kind, k) : KINDS[kind];
/**
 * One opening of some kind (window, slit, door, gate, swing, flip, cannon) as near as it fits to at = {u, z}. Doors and gates stand on the ground, or on the deck beside the wall when that is
 * closer to the spot; stand = false leaves one up in the wall. more = sizes to use instead of the usual ones.
 */
export function addKind(doc, host, side, kind, at, { more, stand = !['window', 'slit', 'cannon'].includes(kind) } = {}) {
  const L = layout(doc), i = L.parts.get(host.id), K = { ...specOf(kind, L.k), ...more }, ok = o => { if (o && o.door && doorAt(layout(doc), o).why) { doc.features.splice(doc.features.indexOf(o), 1); return null; } return o; };
  if (K.door && i.body.round) return null; if (!stand) return ok(addAt(doc, host, side, { ...K, z: K.z || 20 }, at));
  const D = kind === 'door' && !more ? { ...DECKDOOR } : { ...K, z: 'deck' }, d = openingAt(L, { ...D, kind: 'opening', host: host.id, side, u: at.u || 0 }), up = d && d.z0 - i.base, none = at.z === null || at.z === undefined;
  for (const q of none ? [K, D] : d && Math.abs(up + 4.5 - at.z) < Math.abs(4.5 - at.z) ? [D, K] : [K]) { const o = ok(addAt(doc, host, side, { ...q }, at)); if (o) return o; }
  return null;
}
/** the sides of a part that something can go on; side = 'all' or one of them */
export const wallsOf = (p, side) => SIDES.filter(s => (side === 'all' || s === side) && !(p.kind === 'leanto' && s === OPP[p.side]));
/**
 * Put one of the kinds above, a ladder, stairs, or stairs down on the chosen side of each part, as near as it fits to at = {side, u, z}. Stairs go inside when there is no room outside, and the other way around.
 * Returns one {p, side, o} per wall; o is null where there is no room, and size says what was tried. The same castle always gives the same places, so on a copy it is a preview.
 */
export function addHere(doc, parts, what, at) {
  const K = ONTOWERS.includes(what) ? null : specOf(what, layout(doc).k), R = rng(1), out = [], flight = (p, side, down) => addStairs(doc, p, side, { ...down ? WELL : STAIRS }, at);
  for (const p of parts) for (const side of wallsOf(p, at.side)) {
    if (!K && p.kind !== 'tower') continue;
    const o = K ? addKind(doc, p, side, what, at) : what === 'ladder' ? addLadder(doc, p, R, { sides: [side] }) || addLadder(doc, p, R, { ground: true, sides: [side] }) : flight(p, side, what === 'down') || flight(p, side, what !== 'down'); out.push({ p, side, o: o || null, size: K || { w: 5.2, h: null, z: 0 } });
  }
  return out;
}
