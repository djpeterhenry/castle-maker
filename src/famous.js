// Famous castles, simplified to the square blocks this tool builds with. Proportions come from published plans and photos.
import { FULL, P, W, SIDES, layout, topLen } from './layout.js';
import { hash } from './stone.js';

/** slope: whether battlements and wide eaves are sloped underneath. It prints with less support; leave it off where thin eaves make the look */
const start = (name, slope) => ({ v: 1, name, style: { finish: 'smooth', slope, scale: FULL, seed: 7 }, parts: [], features: [] });
const r2 = v => Math.round(v * 100) / 100;
const add = (d, p) => { d.parts.push(p); return p; };
/** a tower given by its battlements: blocks nx x ny, the first one at grid position gx, gy */
const tower = (d, id, name, gx, gy, nx, ny, deck, overhang = 0) => add(d, { id, kind: 'tower', name, x: r2(gx * P + overhang), y: r2(gy * P + overhang), base: 0, nx, ny, overhang, deck, hatch: null });
const house = (d, id, name, x, y, w, dd, height, ridge, more = {}) => add(d, { id, kind: 'house', name, x, y, base: 0, w, d: dd, height, ridge, floor: null, hatch: null, ...more });
const open = (d, host, side, u, z, w, h, arch = true, name = 'Window') => d.features.push({ id: 'f' + (d.features.length + 1), kind: 'opening', name, host, side, u: r2(u), z, w, h, arch });
const row = (d, host, side, us, z, w, h, arch, name) => us.forEach(u => open(d, host, side, u, z, w, h, arch, name));

/** a round tower by its middle, n battlement blocks across */
const drum = (d, id, name, cx, cy, n, deck, overhang = 0) => { const h = ((n - 1) * P + W) / 2 - overhang; return add(d, { id, kind: 'tower', name, x: r2(cx - h), y: r2(cy - h), base: 0, nx: n, ny: n, round: true, overhang, deck, hatch: null }); };
/** a house given by the top of its walls and how steep its roof is; roof 'cone' takes a middle and a width instead */
const steep = (d, id, name, x, y, w, dd, wall, ridge, pitch, more = {}) => house(d, id, name, x, y, w, dd, r2(wall + (ridge === 'peak' ? Math.min(w, dd) : ridge === 'x' ? dd : w) / 2 * pitch), ridge, { pitch, ...more });
const cone = (d, id, name, cx, cy, w, wall, pitch = 1.8, more = {}) => steep(d, id, name, r2(cx - w / 2), r2(cy - w / 2), w, w, wall, 'cone', pitch, more);
/** a little turret hanging on a corner */
const hang = (d, id, cx, cy, from, wall, w = 8, pitch = 2) => cone(d, id, 'Hanging turret', cx, cy, w, wall, pitch, { base: from, hang: true, solid: true, eaves: 1.2 });
const yard = (d, id, name, x, y, w, dd, h) => add(d, { id, kind: 'yard', name, x, y, w, d: dd, h });

/** The keep of the Tower of London: 36 by 32 m and 27 m high, four capped corner turrets, the chapel's end bulging out at one corner */
export function whiteTower() {
  const d = start('White Tower', false), deck = 67, w = 15.2;
  tower(d, 'keep', 'Keep', 0, 0, 14, 16, deck);                                  // 81 x 93 mm
  drum(d, 'apse', 'Chapel end', 72, 25, 6, deck);
  const X = 13 * P + W, Y = 15 * P + W, o = 1.6;
  for (const [id, x, y] of [['sw', -o, -o], ['se', X + o - w, -o], ['nw', -o, Y + o - w], ['ne', X + o - w, Y + o - w]]) {
    house(d, id, 'Turret ' + id.toUpperCase(), r2(x), r2(y), w, w, 97, id === 'ne' ? 'cone' : 'peak', { eaves: 1 });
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
    tower(d, id, 'Corner tower ' + id.toUpperCase(), x, y, 5, 5, high, o).round = true;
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
  const d = start('Himeji Castle', false), G = 6;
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

/** England's biggest square keep, inside a ring of walls with square towers and two twin-towered gates */
export function dover() {
  const d = start('Dover Castle', false), wall = 21, high = 29;
  // the ring as corners on the battlement grid, with one corner stepped in
  const path = [[0, 0], [17, 0], [17, 5], [22, 5], [22, 24], [5, 24], [5, 19], [0, 19]], mids = [];
  path.forEach(([x, y], k) => {
    const [a, b] = path[(k + 1) % path.length], ew = y === b, lo = ew ? Math.min(x, a) : Math.min(y, b), n = Math.abs(ew ? a - x : b - y) + 1;
    if (ew) tower(d, 'wall' + k, 'Wall', lo, y - 1, n, 3, wall); else tower(d, 'wall' + k, 'Wall', x - 1, lo, 3, n, wall);
    tower(d, 'corner' + k, 'Wall tower', x - 1 + ([0, 5, 6, 7].includes(k) ? -.7 : .7), y - 1 + (k < 4 ? -.7 : .7), 3, 3, high);
    const long = n > 14 ? 2 : 0; for (let j = 0; j < long; j++) { const m = lo + (n - 1) / 2 + (j ? 1 : -1) * (ew ? 2.2 : n / 6); mids.push([ew, ew ? m : x, ew ? y : m, k]); }        // two flank each gate
  });
  const mx = 66 + W / 2, my = 72 + W / 2;
  mids.forEach(([ew, x, y, k], j) => { const out = ew ? (y > 12 ? .8 : -.8) : (x > 11 ? .8 : -.8); tower(d, `mid${j}`, 'Wall tower', x - 1 + (ew ? 0 : out), y - 1 + (ew ? out : 0), 3, 3, high); });
  open(d, 'wall4', 'N', 0, 0, 8, 13, true, 'King\'s Gate'); open(d, 'wall4', 'S', 0, 0, 8, 13, true, 'King\'s Gate'); open(d, 'wall0', 'S', 0, 0, 8, 13, true, 'Palace Gate'); open(d, 'wall0', 'N', 0, 0, 8, 13, true, 'Palace Gate');
  // the keep: four corner turrets, a flat buttress up the middle of each side, and the stair building wrapped around a corner
  const K = 9, gx = 7, gy = 8, deck = 62, x0 = gx * P, y0 = gy * P, s = topLen(K);
  tower(d, 'keep', 'Great Tower', gx, gy, K, K, deck);
  for (const [id, x, y] of [['sw', 0, 0], ['se', 1, 0], ['nw', 0, 1], ['ne', 1, 1]]) {
    const t = tower(d, 't' + id, 'Keep tower ' + id.toUpperCase(), 0, 0, 3, 3, 72); t.x = r2(x ? x0 + s - 15.2 + 2 : x0 - 2); t.y = r2(y ? y0 + s - 15.2 + 2 : y0 - 2);
    for (const q of SIDES) if (id.toUpperCase().includes(q)) for (const z of [20, 40, 57]) open(d, t.id, q, 0, z, 2.6, 6);
  }
  for (const [q, x, y] of [['S', x0 + s / 2, y0 + 5.6], ['N', x0 + s / 2, y0 + s - 5.6], ['W', x0 + 5.6, y0 + s / 2]]) { const t = tower(d, 'b' + q, 'Buttress', 0, 0, 3, 3, deck); t.x = r2(x - 7.6); t.y = r2(y - 7.6); }
  for (const q of ['S', 'N', 'W']) for (const u of [-11.5, 11.5]) { open(d, 'keep', q, u, 22, 4, 8); open(d, 'keep', q, u, 42, 4, 8); }
  row(d, 'keep', 'E', [-6, 8], 44, 4, 8);
  const F = x0 + s; tower(d, 'fore1', 'Stair building', 0, 0, 3, 7, 34); tower(d, 'fore2', 'Stair tower', 0, 0, 3, 3, 40); tower(d, 'fore3', 'Stair foot', 0, 0, 4, 3, 24);
  Object.assign(d.parts.find(p => p.id === 'fore1'), { x: r2(F - 2), y: y0 + 7 }); Object.assign(d.parts.find(p => p.id === 'fore2'), { x: r2(F + 1), y: y0 + 1 }); Object.assign(d.parts.find(p => p.id === 'fore3'), { x: r2(F - 14), y: r2(y0 - 13) });
  open(d, 'fore1', 'E', 6, 18, 3.6, 7); open(d, 'fore1', 'E', 14, 18, 3.6, 7); open(d, 'fore3', 'S', 0, 0, 6, 11, true, 'Door');
  // buildings along the walls
  add(d, { id: 'h1', kind: 'leanto', name: 'Royal lodgings', host: 'wall7', side: 'E', u: 6, w: 52, d: 13, h: 19 });
  add(d, { id: 'h2', kind: 'leanto', name: 'Barracks', host: 'wall3', side: 'W', u: 0, w: 60, d: 13, h: 19 });
  yard(d, 'court', 'Inner bailey', 4, 4, 98, 110, 1.6); yard(d, 'court2', 'Inner bailey', 34, 34, 98, 110, 1.6);
  return d;
}

/** An Irish tower house of about 1425: four corner towers, with a giant arch between them at each end */
export function bunratty() {
  const d = start('Bunratty Castle', false), high = 96, main = 80;                 // 11 x 15 blocks, 63 x 87 mm
  tower(d, 'main', 'Great hall block', 1, 2, 9, 11, main);
  for (const [id, x, y] of [['sw', 0, 0], ['se', 7, 0], ['nw', 0, 11], ['ne', 7, 11]]) {
    tower(d, id, 'Corner tower ' + id.toUpperCase(), x, y, 4, 4, high);
    for (const s of SIDES) if (id.toUpperCase().includes(s)) { for (const z of [14, 33, 52, 71]) open(d, id, s, z % 2 ? 2 : -2, z, 2.4, 7, false, 'Arrow slit'); open(d, id, s, 0, 84, 3.4, 5, false); }
  }
  for (const [id, y, s] of [['as', 0, 'S'], ['an', 12, 'N']]) { tower(d, id, 'Arch ' + s, 3, y, 5, 3, main - 1).posts = false; open(d, id, s, 0, 0, 20, 66, true, 'Giant arch'); }
  open(d, 'main', 'S', 0, 0, 7, 13, true, 'Entrance'); open(d, 'main', 'S', 0, 36, 5, 9); open(d, 'main', 'N', 0, 13, 5, 10); open(d, 'main', 'N', 0, 36, 5, 9);
  for (const s of ['E', 'W']) { row(d, 'main', s, [-9, 9], 44, 4.4, 12); row(d, 'main', s, [-9, 0, 9], 22, 3, 6); open(d, 'main', s, 0, 47, 4, 8); open(d, 'main', s, 9, 0, 5, 9, true, 'Door'); }
  steep(d, 'roof', 'Hall roof', 20.6, 24, 22, 39, main + 8, 'y', 1, { base: 'main', solid: true });
  return d;
}

/** Ludwig II's fairy-tale palace: a tall hall, the great round stair tower, a square tower, and a gatehouse at the end of two courtyards */
export function neuschwanstein() {
  const d = start('Neuschwanstein', true);
  // the Palas, with a turret on each corner and stair towers against both long sides
  steep(d, 'palas', 'Palas', 0, 0, 80, 32, 62, 'x', 1.6, { eaves: 2 });
  for (const [id, x, y] of [['p1', 0, 0], ['p2', 0, 32], ['p3', 80, 0], ['p4', 80, 32]]) hang(d, id, x, y, 50, 76, 9, 2.2);
  cone(d, 'stair', 'Great stair tower', 50, 34, 17, 112, 2.2, { eaves: 2.6 }); cone(d, 'stairtop', 'Turret beside it', 60, 38, 9, 92, 2.4); drum(d, 'gallery', 'Tower gallery', 50, 34, 4, 91, .8);
  cone(d, 'stair2', 'South stair tower', 52, -2, 13, 74, 2.2);
  // a balcony tower on the west front
  steep(d, 'west', 'Throne hall front', -8, 8, 16, 16, 46, 'x', 1.4);
  for (const z of [12, 27, 41]) { row(d, 'palas', 'S', [-32, -23, -14, -5], z, 3.8, 8); row(d, 'palas', 'S', [22, 31], z, 3.8, 8); row(d, 'palas', 'N', [-32, -23, -14, -5], z, 3.8, 8); row(d, 'palas', 'N', [27, 34], z, 3.8, 8); }
  row(d, 'palas', 'E', [-9, 0, 9], 41, 4, 9); row(d, 'palas', 'E', [-9, 9], 27, 4, 8); open(d, 'palas', 'E', 0, 9, 7, 13, true, 'Palace door'); row(d, 'west', 'W', [-3.6, 3.6], 10, 3, 8); row(d, 'west', 'W', [-3.6, 3.6], 28, 3, 8);
  for (const z of [24, 50, 72]) { open(d, 'stair', 'N', 0, z, 3, 7); open(d, 'stair2', 'S', 0, z - 14, 2.6, 6); } for (const s of SIDES) open(d, 'stair', s, 0, 99.8, 3, 4.6);
  // north side: the Knights' House and the gallery running to the square tower
  steep(d, 'link', 'Gallery', 74, 26, 78, 10, 28, 'x', 1.4); steep(d, 'knights', 'Knights\' House', 90, 25, 42, 18, 42, 'x', 1.5); steep(d, 'kn2', 'Knights\' House gable', 103, 22, 15, 24, 44, 'y', 1.6);
  row(d, 'knights', 'S', [-16, 16], 14, 3.6, 7); row(d, 'knights', 'S', [-16, 16], 29, 3.6, 7); row(d, 'knights', 'N', [-16, 16], 14, 3.6, 7); row(d, 'knights', 'N', [-16, 16], 29, 3.6, 7); row(d, 'kn2', 'S', [-3.4, 3.4], 14, 3, 7); row(d, 'kn2', 'S', [-3.4, 3.4], 29, 3, 7); row(d, 'kn2', 'N', [-3.4, 3.4], 14, 3, 7); row(d, 'kn2', 'N', [-3.4, 3.4], 29, 3, 7);
  const sq = add(d, { id: 'square', kind: 'tower', name: 'Square tower', x: 146, y: 24, base: 0, nx: 4, ny: 4, overhang: 2.6, deck: 74, hatch: null });
  cone(d, 'sqtop', 'Tower top', sq.x + 8, sq.y + 8, 11, 92, 2, { base: 'square' }); for (const s of SIDES) { open(d, 'square', s, 0, 58, 3.4, 7); open(d, 'square', s, 0, 40, 2.6, 7); }
  steep(d, 'link2', 'Gallery', 158, 27, 30, 10, 24, 'x', 1.4); row(d, 'link2', 'S', [-6, 0, 6], 12, 3, 6); row(d, 'link2', 'N', [-9, 0, 9], 12, 3, 6); row(d, 'link', 'S', [27, 33], 12, 3, 7);
  // south side: the Bower, its west end against the corner of the Palas
  steep(d, 'bower', 'Bower', 77, -14, 47, 15, 40, 'x', 1.6); steep(d, 'bower2', 'Bower gable', 94, -18, 14, 21, 42, 'y', 1.6); hang(d, 'bt', 124, -14, 26, 44, 8, 2.2);
  row(d, 'bower', 'S', [-13.5, 12.5, 19.5], 14, 3.4, 7); row(d, 'bower', 'S', [-13.5, 12.5, 19.5], 27, 3.4, 7); row(d, 'bower2', 'S', [-3.4, 3.4], 14, 3, 7); row(d, 'bower2', 'S', [-3.4, 3.4], 27, 3, 7); row(d, 'bower', 'N', [-13.5, 12.5, 19.5], 14, 3.4, 7); row(d, 'bower', 'N', [-13.5, 12.5, 19.5], 27, 3.4, 7);
  // the gatehouse
  steep(d, 'gate', 'Gatehouse', 182, -10, 16, 48, 34, 'y', 1.3); steep(d, 'gate2', 'Gate gable', 178, 3, 24, 22, 40, 'x', 1.4);
  cone(d, 'g1', 'Gate turret', 199, -9, 12, 48, 2); cone(d, 'g2', 'Gate turret', 199, 37, 12, 48, 2);
  open(d, 'gate2', 'E', 0, 0, 9, 16, true, 'Gate'); open(d, 'gate2', 'W', 0, 4, 9, 14, true, 'Gate'); row(d, 'gate2', 'E', [-5, 5], 24, 3.4, 8); row(d, 'gate', 'E', [-16, 16], 20, 3.4, 7);
  for (const g of ['g1', 'g2']) { open(d, g, 'E', 0, 14, 2.4, 6); open(d, g, 'E', 0, 34, 2.4, 6); }
  // the upper courtyard, and steps down to the lower one. The south side is open to the view, with only a low parapet: the wing planned there was never built
  const up = 9, down = 4, edge = -9.5, low = (id, name, x, y, w, dd, h) => { yard(d, id, name, x, y, w, dd, h).faced = true; };
  low('court', 'Upper courtyard', 78, 0, 72, 30, up); low('terrace', 'Terrace', 122, edge, 28, 10.5, up); low('lower', 'Lower courtyard', 148, edge, 36, 39.5, down);
  low('par1', 'Terrace parapet', 122, edge, 28, 2.4, up + 2.6); low('par2', 'Courtyard parapet', 147.6, 1, 2.4, 25, up + 2.6); low('par3', 'Lower parapet', 149, edge, 34, 2.4, down + 2.6);
  for (const k of [1, 2, 3]) low('step' + k, 'Step', 149, -7.5, 1 + 2.6 * (4 - k), 8.5, r2(down + (up - down) * k / 4));
  return d;
}

/** The count's castle inside the walled city: round towers with cone roofs, one tall square watchtower, and a round outwork before the gate */
export function carcassonne() {
  const d = start('Carcassonne', true), wall = 32, X = 93.2, Y = 141.2, c = 7.6;      // 16 x 24 blocks around
  tower(d, 'east', 'East wall', 13, 1, 3, 22, wall, 2); tower(d, 'westw', 'West wall', 0, 1, 3, 22, wall, 2); tower(d, 'south', 'South wall', 1, 0, 14, 3, wall, 2); tower(d, 'north', 'North wall', 1, 21, 14, 3, wall, 2);
  const at = { se: [X - 6, 6], sw: [6, 6], ne: [X - 6, Y - 6], nw: [6, Y - 6], e1: [X - 5, 40], e2: [X - 5, Y - 40], g1: [X - 4, Y / 2 - 12.5], g2: [X - 4, Y / 2 + 12.5], s1: [X / 2, 5], w1: [6, 46] };
  const names = { g1: 'Gate tower', g2: 'Gate tower', se: 'Corner tower', sw: 'Corner tower', ne: 'Corner tower', nw: 'Corner tower' };
  for (const [id, [x, y]] of Object.entries(at)) {
    const g = id[0] === 'g', w = g ? 17 : names[id] ? 20 : 17, z = g ? 56 : names[id] ? 52 : 49; cone(d, id, names[id] || 'Wall tower', x, y, w, z, 1.6, { eaves: 3 });
    const out = { se: 'SE', sw: 'SW', ne: 'NE', nw: 'NW', s1: 'S', w1: 'W' }[id] || 'E'; for (const s of out) { open(d, id, s, 0, 14, 2.2, 8, false, 'Arrow slit'); open(d, id, s, 0, 38, 3, 6); }
  }
  open(d, 'east', 'E', 0, 0, 7, 14, true, 'Gate'); open(d, 'east', 'W', 0, 0, 7, 14, true, 'Gate');
  tower(d, 'pinte', 'Watchtower', 0, 13, 3, 3, 88); for (const s of SIDES) { open(d, 'pinte', s, 0, 76, 3, 6); open(d, 'pinte', s, 0, 50, 2.4, 6); }
  steep(d, 'wing', 'Count\'s palace', 12, 18, 20, 58, 42, 'y', 1.2); steep(d, 'wing2', 'South wing', 28, 13, 48, 18, 38, 'x', 1.2);
  for (const z of [10, 24]) { row(d, 'wing', 'E', [-4, 6, 16, 24], z, 4, 8); row(d, 'wing2', 'N', [-8, 2, 12, 20], z, 4, 7.5); } open(d, 'wing', 'E', 11, 0, 6, 9, true, 'Door');
  row(d, 'south', 'S', [-20, 20], 16, 3, 7); row(d, 'north', 'N', [-24, 0, 24], 16, 3, 7);
  yard(d, 'court', 'Courtyard', 10, 10, 74, 122, 1.6); yard(d, 'bridge', 'Bridge', 88, r2(Y / 2 - 5), 60, 10, 3);
  drum(d, 'barbican', 'Barbican', 134, Y / 2, 8, 12); open(d, 'barbican', 'E', 0, 0, 8, 9, true, 'Gate'); open(d, 'barbican', 'W', 0, 0, 8, 9, true, 'Gate');
  return d;
}

/** A family castle in a German forest valley: tall narrow houses packed around a tiny court, with steep roofs and corner turrets */
export function eltz() {
  const d = start('Eltz Castle', true);
  yard(d, 'rock', 'Rock', -2, -4, 80, 104, 6); yard(d, 'rock2', 'Forecourt', 8, -44, 52, 44, 6);
  const windows = (id, s, us, zs, w = 3, h = 6) => zs.forEach(z => row(d, id, s, us, z, w, h, false));
  steep(d, 'platt', 'Platteltz', 26, 76, 23, 21, 72, 'peak', 1.9); windows('platt', 'N', [-5, 5], [24, 42, 58]); windows('platt', 'W', [0], [34, 54]); windows('platt', 'E', [4], [34, 54]);
  steep(d, 'rueb', 'Rübenach house', 50, 42, 24, 40, 70, 'y', 1.7); windows('rueb', 'E', [-13, -4, 5, 14], [18, 34, 50]); windows('rueb', 'N', [6], [30, 48]);
  steep(d, 'kemp1', 'Kempenich house', 3, 58, 26, 27, 66, 'x', 1.7); windows('kemp1', 'W', [-7, 0, 7], [20, 36, 51]); windows('kemp1', 'N', [-6], [30, 48]);
  steep(d, 'kemp2', 'Kempenich house', 5, 36, 22, 25, 78, 'peak', 2); windows('kemp2', 'W', [-6, 4], [26, 44, 62]);
  steep(d, 'rod1', 'Rodendorf house', 10, 8, 24, 31, 72, 'y', 1.7); windows('rod1', 'S', [-6, 0, 6], [22, 38, 55]); windows('rod1', 'W', [-8], [30, 50]); 
  steep(d, 'rod2', 'Rodendorf house', 32, 4, 22, 25, 62, 'peak', 2); windows('rod2', 'S', [-5, 5], [20, 35, 49]);
  steep(d, 'rod3', 'Rodendorf house', 51, 14, 21, 31, 56, 'x', 1.5); windows('rod3', 'E', [-9, 0, 9], [18, 32, 45]); windows('rod3', 'S', [3], [20, 38]);
  for (const [id, x, y, z, top] of [['t1', 74, 42, 58, 78], ['t2', 74, 82, 58, 78], ['t3', 50, 82, 58, 78], ['t4', 3, 85, 54, 74], ['t5', 3, 58, 54, 72], ['t6', 10, 8, 60, 80], ['t7', 34, 8, 60, 80], ['t8', 26, 97, 60, 78], ['t9', 49, 97, 60, 78], ['t10', 72, 14, 44, 62]]) hang(d, id, x, y, z, top, 8, 2.2);
  cone(d, 'st1', 'Stair tower', 34, 58, 12, 88, 2.2); cone(d, 'st2', 'Stair tower', 47, 34, 11, 74, 2.2);
  cone(d, 'big', 'Round tower', 9, 27, 20, 42, 1.7, { eaves: 3 }); windows('big', 'W', [0], [16, 31], 2.6);
  // the lower gate at the end of the approach
  steep(d, 'gh', 'Gatehouse', 26, -38, 18, 18, 32, 'y', 1.7); hang(d, 'gt1', 26, -38, 22, 38, 8, 2.2); hang(d, 'gt2', 44, -38, 22, 38, 8, 2.2); open(d, 'gh', 'S', 0, 0, 8, 15, true, 'Gate'); open(d, 'gh', 'N', 0, 6, 8, 11, true, 'Gate'); open(d, 'gh', 'S', 0, 23, 4, 6, false);
  steep(d, 'chap', 'Bailiff\'s house', 45, -30, 17, 26, 26, 'y', 1.6); windows('chap', 'E', [-7, 0, 7], [13], 3, 6); add(d, { id: 'fw', kind: 'tower', name: 'Forecourt wall', x: 9, y: -34, base: 0, nx: 3, ny: 7, overhang: 0, deck: 17, hatch: null }); cone(d, 'ft', 'Forecourt tower', 14, -34, 15, 26, 1.7);
  return d;
}

/** One of Edward I's castles in Wales, begun in 1283: a low outer wall close around a high inner one, with a huge gatehouse to the east */
export function harlech() {
  const d = start('Harlech Castle', true), low = 12, wall = 38, high = 54;
  // inner ward: 16 x 15 blocks, five blocks in from the outer wall
  const g = 5, X0 = g * P, Y0 = g * P, X1 = X0 + topLen(16), Y1 = Y0 + topLen(15), my = (Y0 + Y1) / 2;
  tower(d, 'west', 'West wall', g, g + 1, 3, 13, wall, 1.6); tower(d, 'east', 'East wall', g + 13, g + 1, 3, 13, wall, 1.6);
  tower(d, 'south', 'South wall', g + 1, g, 14, 3, wall, 1.6); tower(d, 'north', 'North wall', g + 1, g + 12, 14, 3, wall, 1.6);
  for (const [id, name, x, y, out] of [['sw', 'Southwest tower', X0 + 6, Y0 + 6, 'SW'], ['nw', 'Northwest tower', X0 + 6, Y1 - 6, 'NW'], ['se', 'Southeast tower', X1 - 6, Y0 + 6, 'SE'], ['ne', 'Northeast tower', X1 - 6, Y1 - 6, 'NE']]) {
    drum(d, id, name, x, y, 5, high, 1.6); for (const s of out) { open(d, id, s, 0, 18, 2.2, 8, false, 'Arrow slit'); open(d, id, s, 0, 37, 3, 6); }
    if (id[1] === 'w') drum(d, id + 't', 'Stair turret', x + 6, y + (id === 'sw' ? 6 : -6), 3, 65);       // the two seaward towers carry a stair turret
  }
  // the gatehouse: round towers either side of the gate, a big block behind, stair turrets at its inner corners
  tower(d, 'gate', 'Gatehouse', g + 9, g + 3, 7, 9, 56, 1); for (const [k, q] of [['g1', -1], ['g2', 1]]) { drum(d, k, 'Gate tower', X1 - 2, my + q * 15.5, 4, 56, 1); for (const z of [16, 36]) open(d, k, 'E', 0, z, 2.6, 7); }
  drum(d, 'st1', 'Gate stair turret', g * P + 9 * P + 2, my - 24, 3, 68); drum(d, 'st2', 'Gate stair turret', g * P + 9 * P + 2, my + 24, 3, 68);
  open(d, 'gate', 'E', 0, 0, 8.5, 17, true, 'Gate'); open(d, 'gate', 'W', 0, 0, 8.5, 17, true, 'Gate'); open(d, 'gate', 'E', 0, 32, 4.5, 9); row(d, 'gate', 'W', [-14, -5, 5, 14], 36, 4, 9); row(d, 'gate', 'W', [-14, 14], 21, 4, 8);
  // buildings along the inside of the walls
  add(d, { id: 'hall', kind: 'leanto', name: 'Great hall', host: 'west', side: 'E', u: -8, w: 38, d: 14, h: 27 }); add(d, { id: 'chapel', kind: 'leanto', name: 'Chapel', host: 'north', side: 'S', u: -4, w: 26, d: 12, h: 25 }); add(d, { id: 'kitchen', kind: 'leanto', name: 'Kitchen', host: 'south', side: 'N', u: -4, w: 26, d: 12, h: 23 });
  row(d, 'west', 'W', [-22, -10, 2, 14], 17, 3.4, 7); open(d, 'west', 'W', 25, 0, 5, 10, true, 'Postern'); row(d, 'hall', 'E', [-10, 10], 4, 4, 7);
  // the outer ward
  const nx = 26, ny = 25, A = topLen(nx), B = topLen(ny);
  tower(d, 'ow', 'Outer wall', 0, 1, 3, ny - 2, low); tower(d, 'oe', 'Outer wall', nx - 3, 1, 3, ny - 2, low); tower(d, 'os', 'Outer wall', 1, 0, nx - 2, 3, low); tower(d, 'on', 'Outer wall', 1, ny - 3, nx - 2, 3, low);
  for (const [x, y, k] of [[9, 9, 1], [A - 9, 9, 2], [9, B - 9, 3], [A - 9, B - 9, 4]]) drum(d, 'o' + k, 'Outer bastion', x, y, 5, low);
  for (const [k, q] of [['og1', -1], ['og2', 1]]) drum(d, k, 'Outer gate turret', A - 2, my + q * 12, 3, 20); open(d, 'oe', 'E', r2(my - B / 2), 0, 7.5, 8.4, true, 'Outer gate'); open(d, 'oe', 'W', r2(my - B / 2), 0, 7.5, 8.4, true, 'Outer gate');
  for (const [k, q] of [['ow1', -1], ['ow2', 1]]) drum(d, k, 'Water gate turret', 2, my + 20 + q * 9, 3, 16);
  yard(d, 'ward', 'Outer ward', 10, 10, A - 20, B - 20, 1.6); yard(d, 'bridge', 'Bridge', A - 8, r2(my - 5), 36, 10, 1.6);
  return d;
}

export const FAMOUS = [
  { name: 'White Tower', make: whiteTower, about: 'The keep at the heart of the Tower of London. One turret and the chapel end are round, like the real ones.' },
  { name: 'Bodiam Castle', make: bodiam, about: 'A moated castle in Sussex, England, begun in 1385, with round towers at its corners.' },
  { name: 'Himeji Castle', make: himeji, about: 'Japan\'s White Heron castle: the main keep and three small keeps. Its curved roofs are straight here.' },
  { name: 'Dover Castle', make: dover, about: 'Henry II\'s Great Tower in Kent, England, inside its ring of walls. The keep is drawn a little large for the walls.' },
  { name: 'Bunratty Castle', make: bunratty, about: 'A tower house in County Clare, Ireland, with a giant arch at each end.' },
  { name: 'Neuschwanstein', make: neuschwanstein, about: 'Ludwig II\'s fairy-tale palace in Bavaria. The bend in its long plan is straightened here.' },
  { name: 'Carcassonne', make: carcassonne, about: 'The Château Comtal, the castle inside the walled city in the south of France.' },
  { name: 'Eltz Castle', make: eltz, about: 'A family castle in a forest valley in Germany. Its crooked houses are squared up here.' },
  { name: 'Harlech Castle', make: harlech, about: 'One of Edward I\'s castles in Wales, begun in 1283: walls within walls and a massive gatehouse. Its slightly skewed plan is squared up here.' },
];

// ---------- versions: a saved castle remembers which version of a famous one it came from ----------
const print = d => hash(JSON.stringify([d.parts, d.features, !!d.style.slope])), now = new Map();
const current = c => { if (!now.has(c.name)) now.set(c.name, print(c.make())); return now.get(c.name); };
/** a fresh copy that knows where it came from */
export function fresh(c) { const d = c.make(); d.from = { name: c.name, v: current(c) }; return d; }
/** null, or the famous castle this one is an older version of; changed = it differs from what was opened, or nobody can tell */
export function newer(doc) {
  const c = FAMOUS.find(c => c.name === (doc.from?.name ?? doc.name)); if (!c) return null; const v = current(c), mine = print(doc);
  if (mine === v || (doc.from?.seen ?? doc.from?.v) === v) return null; return { castle: c, changed: mine !== doc.from?.v, sure: !!doc.from?.v };
}
/** stop offering this version */
export function keep(doc) { const c = newer(doc)?.castle; if (c) doc.from = { ...doc.from, name: c.name, seen: current(c) }; }
