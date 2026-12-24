// Random castles in the style of the original, always on the battlement grid.
import { W, P, PH, FL, SIDES, OPP, topLen, layout, sideOf, sideRect, grow, hits, inside, openingAt, ladderAt } from './layout.js';
import { rng, hash } from './stone.js';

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

/** can a part go here without bumping into anything but the parts it is meant to join? */
function clearOf(L, cand, joins, gap = 3) {
  for (const j of L.infos) { if (joins.includes(j.p.id) || j.p.kind === 'yard') continue; if (hits(grow(cand.top, gap), j.top)) return false; }
  return true;
}
const infoOf = (doc, part) => layout({ ...doc, parts: [...doc.parts, part] }).parts.get(part.id);

/** Places a house against a tower, block or wall, lined up with its battlements. Returns the part or null. */
export function placeHouse(doc, hostId, side, R, { len, rise, k = 2, within = null } = {}) {
  const L = layout(doc), h = L.parts.get(hostId), f = sideOf(h.top, side), n = Math.round((f.len - W) / P) + 1;
  const spots = []; for (let a = 1; a + k < n - 1; a++) spots.push(a); if (!spots.length) return null;
  spots.sort((a, b) => Math.abs(a + k / 2 - (n - 1) / 2) - Math.abs(b + k / 2 - (n - 1) / 2)); if (R() < .4) spots.sort(() => R() - .5);
  const wide = topLen(k + 1);
  for (const a of spots) for (const l of [len, len * .75]) {
    const u0 = a * P - f.len / 2, r = sideRect(f, u0, u0 + wide, -W, l - W);
    const part = { id: newId(doc), kind: 'house', name: 'House', x: r1(r.x0), y: r1(r.y0), base: h.p.base || 0, w: r1(r.x1 - r.x0), d: r1(r.y1 - r.y0), height: r1(h.deck + rise), ridge: f.ax ? 'y' : 'x', floor: 'deck', hatch: null };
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
  const s = small ? 1 : o.size, hf = .8 + o.height * .09;
  const nx = Math.round(between(R, 5 + s * .5, 6.4 + s * .9)), ny = Math.round(between(R, 5 + s * .5, 6.4 + s * .8));
  const deck = r1(Math.round(between(R, 31, 39) * hf / .8 * .85));
  const b = { id: newId(doc), kind: 'tower', name: small ? 'Keep' : 'Gate block', x: r1(x - topLen(nx) / 2 + 3.6), y: r1(y - topLen(ny) / 2 + 3.6), base: 0, nx, ny, overhang: 3.6, deck, hatch: null };
  doc.parts.push(b);
  const towers = [], houses = [], rise = () => Math.round(between(R, 20, 32) * hf);
  for (const [cx, cy] of shuffle(R, [[-1, -1], [1, -1], [-1, 1], [1, 1]])) if (towers.length < o.towers) { const t = cornerTower(doc, b, cx, cy, R, rise()); if (t && (!box || inside(infoOf({ ...doc, parts: [] }, t).top, box))) towers.push(t); else if (t) doc.parts.pop(); }
  if (!towers.length && o.towers && nx >= 7 && ny >= 7) {           // or one standing on the deck
    const t = { id: newId(doc), kind: 'tower', name: 'Turret', x: r1(b.x - .4), y: r1(b.y - .4), base: b.id, nx: 4, ny: 4, overhang: 3.6, deck: deck + rise(), hatch: 'W' }; doc.parts.push(t); towers.push(t);
  }
  for (const side of shuffle(R, SIDES)) if (houses.length < o.houses) {
    const h = placeHouse(doc, b.id, side, R, { len: between(R, 18, 26), rise: Math.round(between(R, 27, 38)), k: pick(R, [2, 2, 3]), within: box }); if (h) houses.push([h, side]);
  }
  // the gate goes on the wall with the most room, and in a courtyard any will do
  const L = layout(doc), i = L.parts.get(b.id), best = SIDES.map(q => [q, widest(freeSpans(L, i, q, 0, 17, 14))]).filter(q => q[1]).sort((p, q) => q[1][1] - q[1][0] - p[1][1] + p[1][0]);
  if (best.length) addOpening(doc, b, best[0][0], { ...GATE, w: small ? 7 : 8.5, h: small ? 13.5 : 16.8 }, 10);
  for (const [h, side] of houses) dressHouse(doc, h, b, side, R);
  for (const t of towers) dressTower(doc, t, R);
  if (!houses.length && !doc.features.some(f => f.kind === 'ladder' && towers.some(t => t.id === f.host))) b.hatch = pick(R, SIDES.filter(q => q !== best[0]?.[0]));
  return b;
}

/** curtain walls between four corner towers, with things in the yard */
function courtyard(doc, R, o) {
  const hf = .8 + o.height * .09, n = pick(R, [5, 5, 6]), to = n === 5 ? pick(R, [3.6, 4.4, 5]) : 5, s = topLen(n) - 2 * to, ov = 2 * P + 3.2 - 6;
  const nx = Math.round(between(R, 9, 11) + o.size * 1.7), ny = Math.round(between(R, 9, 10.5) + o.size * 1.4);
  const gx = topLen(nx) - 2 * ov, gy = topLen(ny) - 2 * ov;         // clear distance between tower faces
  const wall = r1(Math.round(between(R, 23, 28) * hf)), X = gx / 2, Y = gy / 2, mid = X + s / 2, midY = Y + s / 2, tall = Math.round(between(R, 17, 24) * hf);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], k) => ({ id: newId(doc), kind: 'tower', name: 'Tower', x: r1(a < 0 ? -X - s : X), y: r1(b < 0 ? -Y - s : Y), base: 0, nx: n, ny: n, overhang: to, deck: wall + tall + (R() < .4 ? Math.round(between(R, 4, 12)) : 0), hatch: SIDES[(k + 2) % 4] }));
  corners.forEach(c => doc.parts.push(c) && (nextId++));
  const walls = {}, mk = (side, w, x, y, a, b) => { const p = { id: newId(doc), kind: 'tower', name: 'Wall', x: r1(x - topLen(a) / 2 + 3.6), y: r1(y - topLen(b) / 2 + 3.6), base: 0, nx: a, ny: b, overhang: 3.6, deck: wall, hatch: null }; doc.parts.push(p); walls[side] = p; };
  mk('S', 0, 0, -midY, nx, 3); mk('N', 0, 0, midY, nx, 3); mk('W', 0, -mid, 0, 3, ny); mk('E', 0, mid, 0, 3, ny);
  const yard = { id: newId(doc), kind: 'yard', name: 'Courtyard floor', x: r1(-mid), y: r1(-midY), w: r1(2 * mid), d: r1(2 * midY), h: 1.6 };
  const yin = { x0: -mid + 4, x1: mid - 4, y0: -midY + 4, y1: midY - 4 };
  // gate, on its own or in a gatehouse
  let gh = null;
  if (R() < .65) {
    const m = 6 + nx % 2 - (nx > 12 ? 0 : 2) , k = Math.max(5 + nx % 2 - 1, m), w = topLen(k), front = R() < .5 ? 4 : 5;
    gh = { id: newId(doc), kind: 'tower', name: 'Gatehouse', x: r1(-w / 2), y: r1(-midY - topLen(front) / 2), base: 0, nx: k + 1, ny: front + 1, overhang: 3, deck: wall + Math.round(between(R, 13, 18)), hatch: 'W' }; doc.parts.push(gh);
  }
  const g = gh || walls.S; for (const q of ['S', 'N']) doc.features.push({ id: newId(doc), kind: 'opening', host: g.id, side: q, ...GATE, u: 0 });
  // a keep in the yard when there is room, houses against the walls
  const yw = yin.x1 - yin.x0, yd = yin.y1 - yin.y0; let left = o.houses;
  if (o.size >= 3 && yw > 74 && yd > 76) {
    const kbox = { x0: yin.x0 + 5, x1: yin.x1 - 5, y0: yin.y0 + 20, y1: yin.y1 - 5 };
    compact(doc, R, { ...o, towers: 1, houses: left > 1 ? 1 : 0, height: o.height + 1.5 }, { x: between(R, -4, 4), y: (kbox.y0 + kbox.y1) / 2, small: true, box: kbox }); if (left > 1) left--;
  }
  doc.parts.push(yard);
  const hs = [];
  for (const side of shuffle(R, ['N', 'E', 'W', 'N', 'E', 'W'])) if (hs.length < left) { const h = placeHouse(doc, walls[side].id, OPP[side], R, { len: between(R, 18, 23), rise: Math.round(between(R, 24, 32)), k: 2, within: grow(yin, .5) }); if (h) hs.push([h, side]); }
  for (const [h, side] of hs) dressHouse(doc, h, walls[side], OPP[side], R);
  for (const c of gh ? [...corners, gh] : corners) { for (const q of SIDES) addOpening(doc, c, q, { ...DECKDOOR, w: 5, h: 8.4 }); }
  if (R() < .6) for (const c of corners) for (const q of SIDES) if (R() < .4 && q !== c.hatch) addOpening(doc, c, q, { ...SLIT, z: r1(wall * .55) });
  for (const [side, k] of Object.entries({ W: 'E', E: 'W', N: 'S', S: 'N' })) if (addLadder(doc, walls[side], R, { ground: true, sides: [k] }) && R() < .6) break;
}

const A = ['Raven', 'Oak', 'Stone', 'Winter', 'Fox', 'Iron', 'Hazel', 'Falcon', 'Moss', 'Ember', 'Thorn', 'Silver', 'Badger', 'High', 'Old', 'Wolf'], B = ['hold', 'ford', 'keep', 'watch', 'gate', 'crag', 'moor', 'wick', 'mont', 'fell', 'stead', 'burgh'];

/** options: seed, type 'compact'|'courtyard', size 1-5, height 1-5, towers 0-4 (compact), houses 0-4 */
export function generate(opt, style = {}) {
  const o = { seed: 1, type: 'compact', size: 2, height: 3, towers: 1, houses: 1, ...opt }, R = rng(hash('castle' + o.seed + o.type));
  const doc = emptyDoc({ ...style, seed: hash(o.seed) % 9999 + 1 }); nextId = 1; doc.name = pick(R, A) + pick(R, B);
  if (o.type === 'courtyard') courtyard(doc, R, o); else compact(doc, R, o);
  const L = layout(doc); doc.features = doc.features.filter(f => f.kind === 'ladder' ? ladderAt(L, f) : openingAt(L, f));
  return doc;
}
