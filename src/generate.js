// Random castles in the style of the original, always on the battlement grid.
import { W, P, PH, FL, SIDES, OPP, topLen, layout, sideOf, sideRect, grow, hits, inside, openingAt, ladderAt } from './layout.js';
import { rng, hash } from './stone.js';
import { symmetrize, dropLoose } from './align.js';

let nextId = 1;
export const newId = doc => { const used = new Set([...doc.parts, ...doc.features].map(o => o.id)); while (used.has('p' + nextId)) nextId++; return 'p' + nextId++; };
export const emptyDoc = (style = {}) => ({ v: 1, name: 'Castle', style: { finish: 'smooth', slope: false, scale: 100, seed: 1, ...style }, parts: [], features: [] });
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

const LIMIT = 232;                                                // widest castle that leaves room for a brim on the P2S plate
const fits = (L, q) => { const b = L.infos.map(i => i.top).concat(q), w = (lo, hi) => Math.max(...b.map(r => r[hi])) - Math.min(...b.map(r => r[lo])); return w('x0', 'x1') <= LIMIT && w('y0', 'y1') <= LIMIT; };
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
    const low = infoOf(doc, part).half + 15; if (rise < low) part.height = r1(h.deck + low);      // leave headroom upstairs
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
function busy(L, doc, i, side, u, w, z0, z1) {
  return doc.features.some(q => { if (q.host !== i.p.id || q.side !== side || q.kind !== 'opening') return false; const a = openingAt(L, q); return a && Math.abs(q.u - u) < (q.w + w) / 2 + 3 && a.z0 < z1 + 3 && a.z1 > z0 - 3; });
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

/** a block with towers and houses joined to it */
function compact(doc, R, o, { x = 0, y = 0, small = false, box = null } = {}) {
  const V = o.variety || 0, s = small ? small === true ? 1 : small : o.size, hf = .8 + o.height * .09;
  const nx = Math.round(between(R, 5 + s * .5, 6.4 + s * .9)), ny = Math.round(between(R, 5 + s * .5, 6.4 + s * .8));
  const deck = r1(Math.round(between(R, 31, 39) * hf / .8 * .85));
  const b = { id: newId(doc), kind: 'tower', name: small ? 'Keep' : 'Gate block', x: r1(x - topLen(nx) / 2 + 3.6), y: r1(y - topLen(ny) / 2 + 3.6), base: 0, nx, ny, overhang: 3.6, deck, hatch: null };
  doc.parts.push(b);
  const towers = [], houses = [], rise = () => Math.round(between(R, 20, 32) * hf);
  for (const [cx, cy] of shuffle(R, [[-1, -1], [1, -1], [-1, 1], [1, 1]])) if (towers.length < o.towers) { const t = cornerTower(doc, b, cx, cy, R, rise()); if (t && (!box || inside(infoOf({ ...doc, parts: [] }, t).top, box))) towers.push(t); else if (t) doc.parts.pop(); }
  if (!towers.length && o.towers && nx >= 7 && ny >= 7) {           // or one standing on the deck
    const t = { id: newId(doc), kind: 'tower', name: 'Turret', x: r1(b.x - .4), y: r1(b.y - .4), base: b.id, nx: 4, ny: 4, overhang: 3.6, deck: deck + rise(), hatch: 'W' }; doc.parts.push(t); towers.push(t);
  }
  const wings = [];                                                // lower or higher blocks built against this one
  if (V) for (const side of shuffle(R, SIDES)) if (wings.length < Math.floor(V / 2) && R() < V * .16) { const w = attachBlock(doc, b, side, R, { box }); if (w) wings.push([w, side]); }
  if (V) for (const t of towers) if (R() < V * .09) roofed(doc, t, R);
  const hosts = [b, ...wings.map(w => w[0]), b]; let tries = 0;
  while (houses.length < o.houses && tries++ < 14) {
    const host = pick(R, hosts), side = pick(R, SIDES), h = placeHouse(doc, host.id, side, R, { len: between(R, 18, 26), rise: Math.round(between(R, 27, 38)), k: pick(R, [2, 2, 3]), within: box, shape: roofShape(R, V) }); if (h) houses.push([h, side, host]);
  }
  // the gate goes on the wall with the most room, and in a courtyard any will do
  const L = layout(doc), i = L.parts.get(b.id), best = SIDES.map(q => [q, widest(freeSpans(L, i, q, 0, 17, 14))]).filter(q => q[1]).sort((p, q) => q[1][1] - q[1][0] - p[1][1] + p[1][0]);
  if (best.length) addOpening(doc, b, best[0][0], { ...GATE, w: small ? 7 : 8.5, h: small ? 13.5 : 16.8 }, 10);
  for (const [h, side, host] of houses) dressHouse(doc, h, host, side, R);
  for (const [w, side] of wings) dressBlock(doc, w, b, side, R);
  for (const t of towers) if (t.kind === 'tower') { dressTower(doc, t, R); if (R() < V * .07) turret(doc, t, R); } else dressRoofed(doc, t, R);
  if (!houses.length && !doc.features.some(f => f.kind === 'ladder' && towers.some(t => t.id === f.host))) b.hatch = pick(R, SIDES.filter(q => q !== best[0]?.[0]));
  return b;
}

const roofShape = (R, V) => R() < V * .07 ? 'peak' : R() < V * .07 ? 'across' : null;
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
  const step = pick(R, [-12, -9, 8, 11, 15]), dk = deck ?? r1(Math.min(64, Math.max(22, h.deck + step)));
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
  const V = o.variety || 0, hf = .8 + o.height * .09, n = pick(R, grand ? [5, 6, 6] : [5, 5, 6]), to = n === 5 ? pick(R, [3.6, 4.4, 5]) : 5, s = topLen(n) - 2 * to, ov = 2 * P + 3.2 - 6;
  const most = Math.floor((LIMIT - 2 * (s + to) + 2 * ov - W) / P) + 1;
  const nx = Math.min(most, Math.round(grand ? 14 + o.size * 3.2 + between(R, -1, 1.5) : between(R, 9, 11) + o.size * 1.7)), ny = Math.min(most, Math.round(grand ? 13 + o.size * 3 + between(R, -1.5, 1.5) : between(R, 9, 10.5) + o.size * 1.4));
  const gx = topLen(nx) - 2 * ov, gy = topLen(ny) - 2 * ov;         // clear distance between tower faces
  const wall = r1(Math.round(between(R, 23, 28) * hf)), X = gx / 2, Y = gy / 2, mid = X + s / 2, midY = Y + s / 2, tall = Math.round(between(R, 17, 24) * hf);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], k) => { const c = { id: newId(doc), kind: 'tower', name: 'Tower', x: r1(a < 0 ? -X - s : X), y: r1(b < 0 ? -Y - s : Y), base: 0, nx: n, ny: n, overhang: to, deck: wall + tall + (R() < .2 + V * .1 ? Math.round(between(R, 4, 8 + V * 2)) : 0), hatch: SIDES[(k + 2) % 4] }; doc.parts.push(c); return c; });
  if (R() < V * .12) { const which = pick(R, [[0, 1, 2, 3], [2, 3], [0, 1], [Math.floor(R() * 4)]]); for (const k of which) roofed(doc, corners[k], R); }
  const walls = {}, mk = (side, x, y, a, b, deck = wall, name = 'Wall') => { const p = { id: newId(doc), kind: 'tower', name, x: r1(x - topLen(a) / 2 + 3.6), y: r1(y - topLen(b) / 2 + 3.6), base: 0, nx: a, ny: b, overhang: 3.6, deck, hatch: null }; doc.parts.push(p); walls[side] = p; return p; };
  mk('S', 0, -midY, nx, 3); mk('N', 0, midY, nx, 3); mk('W', -mid, 0, 3, ny); mk('E', mid, 0, 3, ny);
  const guards = [...corners], yards = [{ x0: -mid + 4, x1: mid - 4, y0: -midY + 4, y1: midY - 4 }];
  const gateIn = (host, u = 0) => { for (const q of ['S', 'N']) doc.features.push({ id: newId(doc), kind: 'opening', host: host.id, side: q, ...GATE, u }); };
  /** the way through a wall: a plain arch, a block, a roofed gatehouse, or an arch between two towers */
  const gateway = w => {
    const L = layout(doc), N = w.nx, r = R(), odd = N % 2, two = grand || V > 1;
    if (two && r < .3 && N >= 13) { const m = 3, a = Math.floor(N / 2) - m - (odd ? 0 : 1), l = across(doc, w, a, m, R, { deep: 4, rise: 16, name: 'Gate tower' }), q = l && across(doc, w, N - a - m, m, R, { deep: 4, rise: 16, name: 'Gate tower' }); if (l) guards.push(l); if (q) guards.push(q); gateIn(w); void L; return; }
    if (r < .8) { const m = 4 + odd + (N > 16 && R() < .5 ? 2 : 0), roof = V && r < .3 + V * .08 ? pick(R, ['x', 'x', 'y', 'peak']) : null, g = across(doc, w, (N - m) / 2, m, R, { deep: pick(R, [3, 4]), rise: Math.round(between(R, 13, 18)), name: 'Gatehouse', roof }); if (g) { guards.push(g); gateIn(g); return; } }
    gateIn(w);
  };
  if (grand && gy > 95) {                                            // a wall across the middle makes two yards
    const y = r1(-midY + 2 * midY * between(R, .3, .4)), c = mk('X', 0, y, Math.round((2 * mid + 7.2 - W) / P) + 1, 3, R() < .5 ? wall : wall + 9, 'Cross wall');
    yards.splice(0, 1, { x0: -mid + 4, x1: mid - 4, y0: y + 4, y1: midY - 4 }, { x0: -mid + 4, x1: mid - 4, y0: -midY + 4, y1: y - 4 }); void c;
  }
  gateway(walls.S); if (walls.X) gateway(walls.X);
  // towers along the longer walls
  const roofRow = R() < V * .1 ? 'peak' : null;
  for (const q of ['W', 'E', 'N']) { const w = walls[q], N = Math.max(w.nx, w.ny), m = 3 + (N % 2 ? 0 : 1); if (N < 14 || (!grand && R() > V * .2)) continue; const spots = N >= 23 ? [Math.round(N / 3 - m / 2), N - m - Math.round(N / 3 - m / 2)] : [(N - m) / 2]; for (const a of spots) { const t = across(doc, w, a, m, R, { deep: 4, rise: Math.round(between(R, 11, 16)), roof: roofRow }); if (t) guards.push(t); } }
  // a keep in the biggest yard when there is room, then houses and sheds against the walls
  const yin = yards[0], yw = yin.x1 - yin.x0, yd = yin.y1 - yin.y0; let left = o.houses, keep = null;
  if (yw > 74 && yd > (grand ? 66 : 76) && (grand || o.size >= 3)) {
    const kb = { x0: yin.x0 + 5, x1: yin.x1 - 5, y0: yin.y0 + (grand ? 8 : 20), y1: yin.y1 - 5 }, big = Math.min(5, Math.max(1, Math.floor((Math.min(kb.x1 - kb.x0, kb.y1 - kb.y0) - 52) / 14)));
    const own = left > 1 ? grand ? Math.min(2, Math.floor(left / 2)) : 1 : 0; keep = compact(doc, R, { ...o, towers: grand ? pick(R, [1, 2, 2, 3]) : 1, houses: own, height: o.height + 1.5 }, { x: grand ? 0 : between(R, -4, 4), y: (kb.y0 + kb.y1) / 2, small: grand ? big : true, box: kb }); left -= own;
  }
  const yard = { id: newId(doc), kind: 'yard', name: 'Courtyard floor', x: r1(-mid), y: r1(-midY), w: r1(2 * mid), d: r1(2 * midY), h: 1.6 }; doc.parts.push(yard);
  const hs = [], faces = yards.flatMap((y, k) => [['W', 'E', y], ['E', 'W', y], ...(k === 0 ? [['N', 'S', y]] : [['S', 'N', y]]), ...(walls.X ? [['X', k === 0 ? 'N' : 'S', y]] : [])]); let tries = 0;
  while (hs.length < left && tries++ < 30) { const [w, side, y] = pick(R, faces), h = placeHouse(doc, walls[w].id, side, R, { len: between(R, 18, 23), rise: Math.round(between(R, 24, 32)), k: pick(R, V > 1 ? [2, 2, 3, 4] : [2]), within: grow(y, .5), shape: roofShape(R, V) }); if (h) hs.push([h, walls[w], side]); }
  for (const [h, w, side] of hs) dressHouse(doc, h, w, side, R);
  if (V) for (const [w, side, y] of shuffle(R, faces).slice(0, Math.round(V * (grand ? 1.2 : .5)))) shed(doc, walls[w], side, R, y);
  for (const g of guards) { dressGuard(doc, g, R); if (g.kind === 'tower' && R() < V * .05) turret(doc, g, R); }
  if (!grand && !V && R() < .6) for (const c of corners) for (const q of SIDES) if (R() < .4 && q !== c.hatch) addOpening(doc, c, q, { ...SLIT, z: r1(wall * .55) });
  let steps = 0; for (const [side, k] of shuffle(R, [['W', 'E'], ['E', 'W'], ['N', 'S'], ['S', 'N'], ...(walls.X ? [['X', 'S'], ['X', 'N']] : [])])) if (steps < (grand ? 3 : 2) && addLadder(doc, walls[side], R, { ground: true, sides: [k] })) steps++;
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
  const V = o.variety || 0, hf = .8 + o.height * .09, nx = pick(R, [6, 7, 7, 8, 9]), ny = pick(R, [6, 7, 7, 8]);
  const first = { id: newId(doc), kind: 'tower', name: 'Main block', x: r1(-topLen(nx) / 2 + 3.6), y: r1(-topLen(ny) / 2 + 3.6), base: 0, nx, ny, overhang: 3.6, deck: Math.round(between(R, 32, 42) * hf), hatch: null }; doc.parts.push(first);
  const blocks = [first], joined = [], towers = [], houses = [], reach = 30 + o.size * 17, box = { x0: -reach, x1: reach, y0: -reach, y1: reach };
  const want = 1 + Math.round(o.size * (1.3 + V * .22)); let tries = 0;
  while (joined.length < want && tries++ < want * 6) {
    const host = R() < .35 ? blocks.at(-1) : pick(R, blocks), side = pick(R, SIDES), thin = R() < .3;
    const b = thin ? attachBlock(doc, host, side, R, { box, m: 3, depth: pick(R, [5, 7, 8]), deck: Math.max(22, Math.min(host.deck - 8, 32)), kind: 'Wall' }) : attachBlock(doc, host, side, R, { box, m: Math.min(6, 3 + Math.floor(R() * (2 + o.size * .5))) }); if (!b) continue;
    joined.push([b, host, side]); blocks.push(b);
    if (thin) { const t = attachBlock(doc, b, side, R, { box, m: 3, depth: 3, deck: b.deck + Math.round(between(R, 14, 24)), kind: 'Tower' }) || endTower(doc, b, side, R, box); if (t) towers.push(t); }
  }
  const spots = shuffle(R, blocks.flatMap(b => [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(c => [b, c]))), wantT = o.towers + Math.floor(o.size / 2); let n = 0;
  for (const [b, [x, y]] of spots) if (n < wantT && Math.min(b.nx, b.ny) >= 5) { const t = cornerTower(doc, b, x, y, R, Math.round(between(R, 19, 34) * hf)); if (!t) continue; if (!inside(infoOf({ ...doc, parts: doc.parts.filter(p => p === t || p.id === t.base) }, t).top, grow(box, 8))) { doc.parts.pop(); continue; } n++; if (R() < V * .09) roofed(doc, t, R); towers.push(t); }
  tries = 0; while (houses.length < o.houses && tries++ < 40) { const b = pick(R, blocks), side = pick(R, SIDES), h = placeHouse(doc, b.id, side, R, { len: between(R, 17, 26), rise: Math.round(between(R, 24, 36)), k: pick(R, [2, 2, 3, 4]), within: grow(box, 8), shape: roofShape(R, V) }); if (h) houses.push([h, b, side]); }
  const L = layout(doc), g = blocks.slice(0, 3).flatMap(b => SIDES.map(q => [b, q, widest(freeSpans(L, L.parts.get(b.id), q, 0, 17, 14))])).filter(q => q[2] && q[0].deck > 24).sort((p, q) => q[2][1] - q[2][0] - p[2][1] + p[2][0])[0]; if (g) addOpening(doc, g[0], g[1], { ...GATE }, 10);
  for (const [b, host, side] of joined) dressBlock(doc, b, host, side, R);
  for (const [h, b, side] of houses) dressHouse(doc, h, b, side, R);
  for (const t of towers) if (t.kind === 'house') dressRoofed(doc, t, R); else { dressTower(doc, t, R, { deckDoor: R() < .3 }); if (R() < V * .07) turret(doc, t, R); }
}
/** a tower wider than the wall it ends */
function endTower(doc, wall, side, R, box) {
  const L = layout(doc), w = L.parts.get(wall.id), f = sideOf(w.top, side), s = 18.2, r = sideRect(f, -s / 2, s / 2, -6, s - 6);
  const p = { id: newId(doc), kind: 'tower', name: 'Tower', x: r1(r.x0), y: r1(r.y0), base: 0, nx: 5, ny: 5, overhang: 4.5, deck: wall.deck + Math.round(between(R, 16, 26)), hatch: null }, i = infoOf(doc, p);
  if (!inside(i.top, grow(box, 10)) || !clearOf(L, i, [wall.id], 1)) return null; doc.parts.push(p); return p;
}

const A = ['Raven', 'Oak', 'Stone', 'Winter', 'Fox', 'Iron', 'Hazel', 'Falcon', 'Moss', 'Ember', 'Thorn', 'Silver', 'Badger', 'High', 'Old', 'Wolf'], B = ['hold', 'ford', 'keep', 'watch', 'gate', 'crag', 'moor', 'wick', 'mont', 'fell', 'stead', 'burgh'];

/** options: seed, type 'compact'|'rambling'|'courtyard'|'grand', size 1-5, height 1-5, variety 0-5, towers 0-4, houses 0-8, symmetric */
export function generate(opt, style = {}) {
  const o = { seed: 1, type: 'compact', size: 2, height: 3, variety: 0, towers: 1, houses: 1, symmetric: false, ...opt }, R = rng(hash('castle' + o.seed + o.type));
  let doc = emptyDoc({ ...style, seed: hash(o.seed) % 9999 + 1 }); nextId = 1; doc.name = pick(R, A) + pick(R, B);
  if (o.type === 'courtyard' || o.type === 'grand') courtyard(doc, R, o, o.type === 'grand'); else if (o.type === 'rambling') rambling(doc, R, o); else compact(doc, R, o);
  if (o.symmetric) { doc = tidyMirror(doc); doc.sym = { x: 0 }; }
  const L = layout(doc); doc.features = doc.features.filter(f => f.kind === 'ladder' ? ladderAt(L, f) : openingAt(L, f));
  return dropLoose(doc);
}
/** mirror west onto east; anything on the center line that now bumps into its new neighbors goes */
function tidyMirror(doc) {
  const m = symmetrize(doc, 'x', 0, -1, { tidy: true }), before = layout(doc), after = layout(m), moved = new Set(m.parts.filter(p => p.x !== undefined && !/[~^]/.test(p.id) && Math.abs(p.x - doc.parts.find(q => q.id === p.id).x) > .05).map(p => p.id));
  for (const id of moved) { const i = after.parts.get(id), was = before.parts.get(id); if (after.infos.some(j => j !== i && j.p.kind !== 'yard' && !moved.has(j.p.id) && hits(i.body, j.top) && !(before.parts.has(j.p.id) && hits(was.body, before.parts.get(j.p.id).top)))) { m.parts = m.parts.filter(p => p.id !== id && p.host !== id && p.base !== id); } }
  const left = new Set(m.parts.map(p => p.id)); m.parts = m.parts.filter(p => !p.host || left.has(p.host)); m.features = m.features.filter(f => m.parts.some(p => p.id === f.host)); return m;
}
