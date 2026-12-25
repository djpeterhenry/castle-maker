// Famous castles, simplified to the square blocks this tool builds with. Proportions come from published plans and photos.
import { P, W, SIDES, layout } from './layout.js';

const start = (name, slope) => ({ v: 1, name, style: { finish: 'smooth', slope, scale: 100, seed: 7 }, parts: [], features: [] });
const r2 = v => Math.round(v * 100) / 100;
const add = (d, p) => { d.parts.push(p); return p; };
/** a tower given by its battlements: blocks nx x ny, the first one at grid position gx, gy */
const tower = (d, id, name, gx, gy, nx, ny, deck, overhang = 0) => add(d, { id, kind: 'tower', name, x: r2(gx * P + overhang), y: r2(gy * P + overhang), base: 0, nx, ny, overhang, deck, hatch: null });
const house = (d, id, name, x, y, w, dd, height, ridge, more = {}) => add(d, { id, kind: 'house', name, x, y, base: 0, w, d: dd, height, ridge, floor: null, hatch: null, ...more });
const open = (d, host, side, u, z, w, h, arch = true, name = 'Window') => d.features.push({ id: 'f' + (d.features.length + 1), kind: 'opening', name, host, side, u: r2(u), z, w, h, arch });
const row = (d, host, side, us, z, w, h, arch, name) => us.forEach(u => open(d, host, side, u, z, w, h, arch, name));

/** The keep of the Tower of London: 36 by 32 m and 27 m high, four capped corner turrets, the chapel's end bulging out at one corner */
export function whiteTower() {
  const d = start('White Tower', false), deck = 67, w = 15.2;
  tower(d, 'keep', 'Keep', 0, 0, 14, 16, deck);                                  // 81 x 93 mm
  tower(d, 'apse', 'Chapel end', 12, 3, 4, 5, deck);
  const X = 13 * P + W, Y = 15 * P + W, o = 1.6;
  for (const [id, x, y] of [['sw', -o, -o], ['se', X + o - w, -o], ['nw', -o, Y + o - w], ['ne', X + o - w, Y + o - w]]) {
    house(d, id, 'Turret ' + id.toUpperCase(), r2(x), r2(y), w, w, 97, 'peak', { eaves: 1 });
    for (const s of SIDES) if (id.toUpperCase().includes(s)) { open(d, id, s, 0, 78, 3, 5); open(d, id, s, 0, 46, 2.2, 6); open(d, id, s, 0, 22, 2.2, 6); }
  }
  tower(d, 'stair', 'Entrance stair', 3, -3, 4, 4, 15);
  d.features.push({ id: 'f0', kind: 'ladder', name: 'Stair', host: 'stair', side: 'E', u: 0 });
  const main = { S: [-9, 2, 13, 23], N: [-24, -12, 0, 12, 24], W: [-28, -14, 0, 14, 28], E: [8, 19, 30] };
  for (const [s, us] of Object.entries(main)) { row(d, 'keep', s, us, 26, 5, 9); row(d, 'keep', s, us, 46, 5, 8); }
  open(d, 'keep', 'S', -23 + 7.5, 'deck', 6, 11, true, 'Entrance'); open(d, 'keep', 'S', -21, 46, 5, 8);
  row(d, 'apse', 'E', [-8, 0, 8], 26, 3.6, 8); row(d, 'apse', 'E', [-8, 0, 8], 46, 3.6, 8);
  return d;
}

/** A square moated castle of 1385: tall corner towers, a square tower in the middle of each side, a twin-towered gatehouse to the north */
export function bodiam() {
  const d = start('Bodiam Castle', true), wall = 33, high = 51, N = 20, o = 2.6;          // battlement columns 0..N, so 123 mm
  for (const [id, x, y] of [['sw', 0, 0], ['se', N - 4, 0], ['nw', 0, N - 4], ['ne', N - 4, N - 4]]) {
    tower(d, id, 'Corner tower ' + id.toUpperCase(), x, y, 5, 5, high, o);
    for (const s of SIDES) if (id.toUpperCase().includes(s)) { open(d, id, s, 0, 33, 2.6, 6); open(d, id, s, 0, 14, 2, 7, false, 'Arrow slit'); }
  }
  const T = 3, L = N - 7;                                         // walls three blocks thick, running from corner tower to corner tower
  tower(d, 'south', 'South wall', 4, 1, L, T, wall, 2); tower(d, 'north', 'North wall', 4, N - 3, L, T, wall, 2);
  tower(d, 'west', 'West wall', 1, 4, T, L, wall, 2); tower(d, 'east', 'East wall', N - 3, 4, T, L, wall, 2);
  tower(d, 'wt', 'West tower', -1, 8, 5, 5, high, o); tower(d, 'et', 'East tower', N - 3, 8, 5, 5, high, o);
  tower(d, 'postern', 'Postern tower', 8, -1, 5, 5, high, o);
  tower(d, 'gate', 'Gatehouse', 8, N - 4, 5, 5, high - 5, 2);
  tower(d, 'g1', 'Gate tower west', 5, N - 3, 4, 5, high, o); tower(d, 'g2', 'Gate tower east', 12, N - 3, 4, 5, high, o);
  open(d, 'gate', 'N', 0, 0, 8.5, 17, true, 'Gate'); open(d, 'gate', 'S', 0, 0, 8.5, 17, true, 'Gate'); open(d, 'gate', 'N', 0, 25, 4, 7);
  open(d, 'postern', 'S', 0, 0, 7, 13, true, 'Postern gate'); open(d, 'postern', 'N', 0, 0, 7, 13, true, 'Postern gate'); open(d, 'postern', 'S', 0, 32, 3.4, 6);
  for (const g of ['g1', 'g2']) { open(d, g, 'N', 0, 33, 2.6, 6); open(d, g, 'N', 0, 14, 2, 7, false, 'Arrow slit'); }
  open(d, 'wt', 'W', 0, 33, 3.4, 6); open(d, 'wt', 'W', 0, 15, 3.4, 6); open(d, 'et', 'E', 0, 33, 3.4, 6); open(d, 'et', 'E', 0, 15, 3.4, 6);
  row(d, 'south', 'S', [-20, 20], 14, 3.4, 7); row(d, 'west', 'W', [-20, 20], 14, 3.4, 7); row(d, 'east', 'E', [-20, 20], 14, 3.4, 7);
  add(d, { id: 'hall', kind: 'leanto', name: 'Great hall', host: 'south', side: 'N', u: 18, w: 26, d: 12, h: 25 });
  add(d, { id: 'rooms', kind: 'leanto', name: 'Lodgings', host: 'east', side: 'W', u: 12, w: 34, d: 12, h: 25 });
  add(d, { id: 'chapel', kind: 'leanto', name: 'Servants\' rooms', host: 'west', side: 'E', u: 0, w: 44, d: 12, h: 25 });
  const mid = N * P / 2 + W / 2;
  add(d, { id: 'court', kind: 'yard', name: 'Courtyard', x: 20, y: 20, w: r2(2 * (mid - 20)), d: r2(2 * (mid - 20)), h: 1.6 });
  add(d, { id: 'bridge', kind: 'yard', name: 'Bridge', x: r2(mid - 5), y: r2(N * P - 6), w: 10, d: 44, h: 1.6 });
  add(d, { id: 'island', kind: 'yard', name: 'Moat island', x: r2(mid - 10), y: r2(N * P + 24), w: 20, d: 20, h: 1.6 });
  return d;
}

/** Japan's White Heron castle: a five-roofed main keep joined by roofed corridors to three small keeps, around a little court */
export function himeji() {
  const d = start('Himeji Castle', true), G = 6;
  /** roofs on roofs: tiers are [width, depth, top of the walls]; the last one gets a ridge */
  const keep = (id, name, cx, cy, tiers, eaves, ridge = 'x') => tiers.map(([w, dd, z], k) => { const last = k === tiers.length - 1; return house(d, id + (k + 1), `${name}, floor ${k + 1}`, r2(cx - w / 2), r2(cy - dd / 2), w, dd, z + (last ? (ridge === 'x' ? dd : w) : Math.min(w, dd)) / 2, last ? ridge : 'peak', { base: k ? id + k : 0, eaves }); });
  /** a triangular gable sitting on a roof, showing on both sides */
  const gable = (id, on, w, across, inset = -1.8) => { const h = d.parts.find(p => p.id === on), i = layout(d).parts.get(on), y = across === 'y'; house(d, id, 'Gable', r2(y ? h.x + (h.w - w) / 2 : h.x + inset), r2(y ? h.y + inset : h.y + (h.d - w) / 2), y ? w : r2(h.w - 2 * inset), y ? r2(h.d - 2 * inset) : w, r2(i.z1 + w / 2 + .6), across, { base: on, solid: true }); };
  const mx = 88, my = 30;
  keep('m', 'Main keep', mx, my, [[66, 52, 32], [60, 46, 47], [48, 36, 63], [40, 28, 78], [32, 21, 94]], 4);
  gable('gb1', 'm1', 26, 'x'); gable('gb2', 'm2', 30, 'y'); gable('gb3', 'm3', 15, 'y'); gable('gb4', 'm3', 15, 'x');
  const small = [[26, 22, 28], [20, 16, 41]];
  keep('w', 'West small keep', 34, 18, small, 3); keep('n', 'Northwest small keep', 24, 78, [[28, 26, 30], [22, 20, 43]], 3, 'y'); keep('e', 'East small keep', 90, 80, small, 3);
  house(d, 'c1', 'Corridor', 44, 11, 14, 14, 29, 'x'); house(d, 'c2', 'Corridor', 20, 26, 14, 42, 29, 'y');
  house(d, 'c3', 'Corridor', 35, 72, 45, 14, 29, 'x'); house(d, 'c4', 'Corridor', 83, 53, 14, 19, 29, 'y');
  add(d, { id: 'terrace', kind: 'yard', name: 'Stone terrace', x: 4, y: -2, w: 123, d: 99, h: G });
  const every = (n, gap) => Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * gap), slits = (id, side, n, gap, z, w = 2.4, h = 4.4) => row(d, id, side, every(n, gap), z, w, h, false);
  for (const s of ['S', 'N']) { slits('m1', s, 7, 8, 16); slits('m2', s, 2, 44, 7); slits('m3', s, 2, 34, 7); slits('m4', s, 4, 8, 6.4, 2.4, 3.6); slits('m5', s, 4, 6, 5.6, 3.6, 4.4); }
  for (const s of ['E', 'W']) { slits('m1', s, s === 'E' ? 5 : 1, 8, 16); slits('m2', s, 3, 11, 7); slits('m4', s, 2, 9, 6.4, 2.4, 3.6); slits('m5', s, 2, 6, 5.6, 3.6, 4.4); }
  slits('w1', 'S', 3, 6, 14); slits('w1', 'W', 2, 7, 14); slits('n1', 'W', 3, 6, 14); slits('n1', 'N', 3, 6, 14); slits('e1', 'N', 3, 6, 14); slits('e1', 'E', 2, 7, 14);
  for (const k of ['w2', 'n2', 'e2']) for (const s of SIDES) slits(k, s, 2, 6, 5, 2.6, 3.6);
  slits('c2', 'W', 5, 7, 12); slits('c3', 'N', 5, 7, 12);
  open(d, 'm1', 'E', 0, 0, 8, 12, true, 'Gate');
  return d;
}

export const FAMOUS = [
  { name: 'White Tower', make: whiteTower, about: 'The keep at the heart of the Tower of London. Its round turret and rounded chapel end are square here.' },
  { name: 'Bodiam Castle', make: bodiam, about: 'A moated castle in Sussex, England, begun in 1385. Its round corner towers are square here.' },
  { name: 'Himeji Castle', make: himeji, about: 'Japan\'s White Heron castle: the main keep and three small keeps. Its curved roofs are straight here.' },
];
