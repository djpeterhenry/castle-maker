import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import BuildWorker from './worker.js?worker&inline';
import settings from './p2s/project_settings.json?raw';
import model from './p2s/3dmodel.model.txt?raw';
import { FULL, percent, sticksOut, W, P, PH, SIDES, clone, layout, sideOf, sideRect, grow, hits, topLen, openingAt, ladderAt, stairsAt, isHole, portOf, DOORS } from './layout.js';
import { generate, counts, roomFor, FEWEST, emptyDoc, newId, placeHouse, cornerTower, addOpening, addHere, wallsOf, freeSpans, DECKDOOR, ONTOWERS } from './generate.js';
import { SHAPES, FILLS, shapeOf, fillOf, kindFor, remember, setShape, setFill, setInside } from './openings.js';
import { original } from './original.js';
import { second } from './second.js';
import { FAMOUS, fresh as freshCopy, newer, keep } from './famous.js';
import { rng } from './stone.js';
import { symmetrize, halfOf, centerLine, twin, mirrorCopy, setTop as raise, match, syncLinks, alignTo, spread, snapTo, free, mid } from './align.js';
import { carvers } from './carvers.js';
import { place, stl, threeMf, p2s, layDoors } from './export.js';

const $ = id => document.getElementById(id), r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const PLATE = 256, BRIM = 5, G_PER_CM3 = 1.11, HOURS_PER_G = { stone: .12, smooth: .097 };   // from castles sliced for the P2S at 0.12 mm; good to about 20%

// ---------- state ----------
let menu = null;                                                   // the open menu's name
let doc, gen = { seed: 1, type: 'compact', size: 3, height: 3, variety: 2, auto: true, towers: 2, houses: 2, symmetric: false, round: 'square', slope: false }, sel = null, also = [], side = { x: -1, y: -1 }, spot = null, guides = [], undo = [], redo = [], saved = '', last = null;
const chosen = () => [sel, ...also].map(find).filter(Boolean);
const find = id => doc.parts.find(p => p.id === id) || doc.features.find(f => f.id === id), isPart = o => !!o && doc.parts.includes(o);
try { const s = JSON.parse(localStorage.getItem('castle')); if (s?.doc?.parts) { doc = s.doc; gen = { ...gen, ...s.gen }; if (gen.towers === null) gen.towers = 2; } } catch { /* start fresh */ }
doc ??= original();

/** keep linked parts equal and the two halves of a symmetric castle alike, copying from the side being worked on */
function settle() {
  const o = find(sel); if (isPart(o)) syncLinks(doc, o);
  for (const axis of ['x', 'y']) if (doc.sym?.[axis] !== undefined) {
    const c = doc.sym[axis], q = find(sel); if (q) side[axis] = halfOf(doc, q, axis, c) || side[axis];
    const n = symmetrize(doc, axis, c, side[axis]), old = new Map([...doc.parts, ...doc.features].map(p => [p.id, p]));
    const same = v => { const w = old.get(v.id); if (!w) return v; for (const k of Object.keys(w)) if (!(k in v)) delete w[k]; return Object.assign(w, v); };   // the panels hold on to these objects
    doc.parts = n.parts.map(same); doc.features = n.features.map(same);
  }
  also = also.filter(find);
}
/** change a size without pushing a centered part off the line of symmetry */
function resize(o, fn, was) {
  const L = layout(doc), on = was ?? ['x', 'y'].filter(a => doc.sym?.[a] !== undefined && isPart(o) && free(o) && !halfOf(doc, o, a, doc.sym[a], L)); fn();
  for (const a of on) o[a] = r1(o[a] + doc.sym[a] - mid(layout(doc).parts.get(o.id), a));
}
/** call after a finished change: records undo, saves, rebuilds */
function commit() { settle(); const now = JSON.stringify(doc); if (now !== saved) { if (saved) undo.push(saved); if (undo.length > 200) undo.shift(); redo = []; saved = now; } store(); refresh(); }
const store = () => { try { localStorage.setItem('castle', JSON.stringify({ doc, gen })); } catch { /* private window */ } };
function step(from, to) { if (!from.length) return; to.push(saved); saved = from.pop(); doc = JSON.parse(saved); if (!find(sel)) sel = null; also = also.filter(find); store(); refresh(); }
function load(d) { doc = d; sel = null; spot = null; also = []; side = { x: -1, y: -1 }; commit(); $('parts').scrollTop = 0; frame(); }
function refresh(panel = true) { rebuild(); drawSel(); if (panel) panels(); $('name').value = doc.name; $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; for (const b of $('finish').children) b.classList.toggle('on', b.dataset.v === doc.style.finish); }

// ---------- building, off the main thread ----------
let serial = 0, busy = false, next = false, dragging = null, finishTimer = 0, round = 0;
function crew() {                                                  // a worker you can ask for builds, or stop
  const waiting = new Map(); let w = null;
  const start = () => { w = new BuildWorker(); w.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); }; w.onerror = e => { $('status').textContent = 'The 3D engine could not start: ' + e.message; }; };
  start(); return {
    ask: opt => new Promise(done => { const id = ++serial; waiting.set(id, done); w.postMessage({ id, ...opt.job || opt.carved ? {} : { doc: clone(doc) }, ...opt }); }),
    stop() { if (!waiting.size) return; for (const done of waiting.values()) done({ stopped: true }); waiting.clear(); w.terminate(); start(); },
    end() { w.terminate(); },
  };
}
const quick = crew(), careful = crew(), exporter = { ask: opt => { const c = crew(); return full(c, opt, 'export').finally(() => setTimeout(() => c.end?.(), 0)); } };
const stones = carvers(() => { const c = crew(); return { run: async job => { const { d, error } = await c.ask({ job }); if (error) throw new Error(error); return d; } }; }, { limit: clamp((navigator.hardwareConcurrency || 4) - 3, 1, 6) });
/** a build with its stones: the plain castle, then each surface (carved side by side, or remembered), then all of it together */
async function full(crew, opt, owner) {
  const a = await crew.ask(opt); if (!opt.stone || a.stopped || a.error) return a; if (a.empty) return { r: null };
  try { const carved = await stones.all(a.jobs, owner); return carved ? await crew.ask({ carved, check: opt.check }) : { stopped: true }; } catch (e) { return { error: e.message }; }
}
async function rebuild() {                                         // plain shape first, one at a time, the newest wins
  clearTimeout(finishTimer); round++; careful.stop(); stones.drop('view'); if (busy) { next = true; return; } busy = true;
  let d; do { next = false; d = await quick.ask({ stone: false }); } while (next);
  busy = false; show(d); if (!dragging) finishTimer = setTimeout(finish, 60);
}
async function finish() {                                          // then the full-quality version, with the print checks
  const mine = round, d = await full(careful, { stone: doc.style.finish === 'stone', check: true }, 'view'); if (!d.stopped && mine === round && !dragging) show(d, true);
}

// ---------- 3D view ----------
const canvas = $('c'), gl = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 1, 4000);
gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.shadowMap.enabled = true;
cam.up.set(0, 0, 1);
canvas.addEventListener('pointerdown', down);                      // before the orbit controls, so a drag can claim the pointer
const orbit = new OrbitControls(cam, canvas); orbit.enableDamping = true; orbit.dampingFactor = .12; orbit.minDistance = 30; orbit.maxDistance = 1200;
/** N, E, S and W standing around the castle, always turned toward you */
const compass = Object.fromEntries(['N', 'E', 'S', 'W'].map(t => {
  const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 128; g.font = '600 104px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(t, 64, 70);
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); scene.add(m); return [t, m];
}));
const dark = matchMedia('(prefers-color-scheme: dark)'), tint = () => { for (const m of Object.values(compass)) m.material.color.set(dark.matches ? '#d9a27c' : '#8a5a3c'); scene.background = new THREE.Color(dark.matches ? '#24221f' : '#dcd6ca'); }; tint(); dark.addEventListener('change', () => { tint(); draw(); });
scene.add(new THREE.HemisphereLight('#ffffff', '#c9b9a0', 2.3));
const fill = new THREE.DirectionalLight('#ffffff', .9); cam.add(fill); scene.add(cam);   // a little light from where you stand
const sun = new THREE.DirectionalLight('#fff2dc', 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .35; scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: .22 })); ground.receiveShadow = true; ground.position.z = -.05; scene.add(ground);
const plate = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#8d8371', transparent: true, opacity: .35 })); scene.add(plate);
const castle = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, flatShading: true })); castle.castShadow = castle.receiveShadow = true; scene.add(castle);
const doorsMat = new THREE.MeshStandardMaterial({ color: '#8f5a2e', roughness: .85, flatShading: true }), hung = new THREE.Group(); scene.add(hung); let ajar = false;      // the working doors, and whether to show them open
function showDoors() {
  for (const m of [...hung.children]) { hung.remove(m); m.geometry.dispose(); }
  for (const d of last?.doors || []) { const { pos, tri } = ajar ? d.open : d.shut, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(tri, 1)); const m = new THREE.Mesh(g, doorsMat); m.castShadow = m.receiveShadow = true; hung.add(m); } draw();
}
const edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#4a3216', transparent: true, opacity: .45 })); scene.add(edges);
const marks = new THREE.Group(), tints = new THREE.Group(); scene.add(tints, marks);
let tags = [], faces = null, queued = false;
const draw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; const moving = orbit.update(); size(); scaleHandles(); gl.render(scene, cam); if (moving) draw(); }); } };
orbit.addEventListener('change', draw); addEventListener('resize', draw); new ResizeObserver(draw).observe($('view'));
let vw = 0, vh = 0; function size() { const w = $('view').clientWidth, h = $('view').clientHeight; if (w !== vw || h !== vh) { vw = w; vh = h; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } }

const C = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, new THREE.Color(v)]));
const COLORS = {
  smooth: C({ wall: '#cf9f66', floor: '#dcb47e', slope: '#cf9f66', roof: '#b98448', wood: '#e0bd8a', stair: '#dcb47e', iron: '#6b5a4a', inner: '#b58a57', ground: '#c9a272', joint: '#b58a57', stone: '#cf9f66', shingle: '#b98448', gap: '#8f6433' }),
  stone: C({ wall: '#a6a7a6', floor: '#b0afaa', slope: '#a6a7a6', roof: '#9c5236', wood: '#b9874f', stair: '#b0afaa', iron: '#4a4c50', inner: '#8d897f', ground: '#a39a83', joint: '#6f6e6b', stone: '#a6a7a6', shingle: '#9c5236', gap: '#6b3522' }),
};
function show({ r, error }, final) {
  if (error) { $('status').replaceChildren(el('span', { className: 'bad', textContent: 'This castle could not be built: ' + error })); return; }
  castle.geometry.dispose(); edges.geometry.dispose(); castle.geometry = new THREE.BufferGeometry(); edges.geometry = new THREE.BufferGeometry();
  if (!r) { last = null; showDoors(); $('status').textContent = 'Nothing here yet. Add a part or generate a castle.'; draw(); return; }
  const { pos, tri, face } = r.mesh, n = tri.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), pal = COLORS[doc.style.finish] || COLORS.smooth;
  tags = r.mesh.tags; faces = face;
  for (let i = 0; i < n; i += 3) {
    for (let k = 0; k < 3; k++) for (let m = 0; m < 3; m++) p[(i + k) * 3 + m] = pos[tri[i + k] * 3 + m];
    const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, mat = tags[face[i / 3]].mat, q = pal[(mat === 'wall' || mat === 'step') && nz > .99 * Math.hypot(nx, ny, nz) ? 'floor' : mat] || pal.wall;
    for (let k = 0; k < 3; k++) { c[a + k * 3] = q.r; c[a + k * 3 + 1] = q.g; c[a + k * 3 + 2] = q.b; }
  }
  castle.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); castle.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); castle.geometry.computeVertexNormals();
  if (doc.style.finish !== 'stone' && !dragging) { const g = new THREE.BufferGeometry(); g.setAttribute('position', castle.geometry.attributes.position); edges.geometry = new THREE.EdgesGeometry(g, 20); }
  const mx = (r.min[0] + r.max[0]) / 2, my = (r.min[1] + r.max[1]) / 2, R = Math.max(r.max[0] - r.min[0], r.max[1] - r.min[1], r.max[2]) * .9;
  if (!dragging) {
    const s = clamp(R * .1, 7, 16), o = s * .9; for (const [t, x, y] of [['N', mx, r.max[1] + o], ['S', mx, r.min[1] - o], ['E', r.max[0] + o, my], ['W', r.min[0] - o, my]]) { compass[t].position.set(x, y, s * .45); compass[t].scale.setScalar(s); }
    sun.position.set(mx - R * .9, my - R * 1.5, R * 2.1); sun.target.position.set(mx, my, 0); Object.assign(sun.shadow.camera, { left: -R * 1.3, right: R * 1.3, top: R * 1.3, bottom: -R * 1.3, near: 1, far: R * 6 }); sun.shadow.camera.updateProjectionMatrix();
    const h = PLATE / 2 / (doc.style.scale / 100), l = [[-h, -h], [h, -h], [h, h], [-h, h]]; plate.geometry.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap((a, i) => [mx + a[0], my + a[1], 0, mx + l[(i + 1) % 4][0], my + l[(i + 1) % 4][1], 0]), 3)); plate.geometry.computeBoundingSphere();
  }
  last = r; status(r, final); showDoors(); shade(); draw();
}
function status(r, final) {
  const k = doc.style.scale / 100, d = [0, 1, 2].map(i => (r.max[i] - r.min[i]) * k), bad = [];
  if (r.pieces > 1) bad.push(`${r.pieces} separate pieces: move them together, or add a courtyard floor`);
  if (Math.max(d[0], d[1]) + 2 * BRIM > PLATE || d[2] > PLATE) bad.push('Too big for the P2S plate');
  if (final && r.open) bad.push('Not watertight');
  for (const w of r.warnings) bad.push(w.text);
  const ok = !bad.length && final ? '  ·  one watertight piece, fits the P2S' : '', wait = !final && !dragging && doc.style.finish === 'stone' ? '  ·  carving the stones…' : '';
  const g = r.volume / 1000 * k ** 3 * G_PER_CM3, h = g * HOURS_PER_G[doc.style.finish === 'stone' ? 'stone' : 'smooth'];
  const cost = `  ·  roughly ${g < 995 ? Math.round(g) + ' g' : (g / 1000).toFixed(1) + ' kg'}, ${h < 10 ? h.toFixed(1) : Math.round(h)} hours`;
  const n = r.doors.length, doors = n ? `  ·  ${n} working door${n > 1 ? 's' : ''}, printed separately` : '';
  $('status').replaceChildren(`${d.map(v => v.toFixed(1)).join(' × ')} mm${ok}${cost}${doors}${wait}`, ...bad.map(t => el('div', { className: 'bad', textContent: t })));
}
function frame() {
  const L = layout(doc); if (!L.infos.length) return; const b = new THREE.Box3(); for (const i of L.infos) b.expandByPoint(new THREE.Vector3(i.top.x0, i.top.y0, 0)).expandByPoint(new THREE.Vector3(i.top.x1, i.top.y1, i.crown));
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).length(), dir = new THREE.Vector3(-1, -1.25, .85).normalize(); size();
  orbit.target.copy(c); cam.position.copy(c).addScaledVector(dir, s / 2 / Math.sin(cam.fov * Math.PI / 360) / Math.min(1, cam.aspect) * 1.02); draw();
}

// ---------- selection, handles ----------
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), alsoMat = new THREE.LineBasicMaterial({ color: '#2f7fb8', depthTest: false, transparent: true }), guideMat = new THREE.LineBasicMaterial({ color: '#d81b7a', depthTest: false, transparent: true }), symMat = new THREE.LineDashedMaterial({ color: '#2f7fb8', dashSize: 4, gapSize: 3, depthTest: false, transparent: true, opacity: .7 }), lineMat = new THREE.LineBasicMaterial({ color: '#e0561b', depthTest: false, transparent: true, opacity: .95 }), wallMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: '#e0561b', depthTest: false, depthWrite: false, transparent: true, opacity: .2 }), handleMat = new THREE.MeshBasicMaterial({ color: '#e0561b', depthTest: false, transparent: true }), ball = new THREE.SphereGeometry(1, 20, 14), tip = new THREE.ConeGeometry(1.1, 2.4, 20).rotateX(Math.PI / 2);
for (const m of [alsoMat, lineMat]) { m.faint = m.clone(); m.faint.opacity = .16; m.depthTest = true; }
const boxOf = (r, z0, z1) => new THREE.Box3(v3(r.x0, r.y0, z0), v3(r.x1, r.y1, z1));
function featureBox(L, o) {
  if (o.kind === 'stairs') { const a = stairsAt(L, o); return a && boxOf(a.rect, a.z0, a.top); }
  if (isHole(o)) { const a = openingAt(L, o); return a && boxOf(sideRect(a.f, a.u0, a.u1, -.3, .4), a.z0, a.z1); }
  const a = ladderAt(L, o); return a && boxOf(sideRect(a.f, o.u - 2.6, o.u + 2.6, -.5, a.run + 1), a.foot, a.top);
}
let what = 'opening', ghosts = 0;                                  // what the outline on the wall stands for
const ghostMat = new THREE.MeshBasicMaterial({ color: '#08796c', side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true }), paneMat = new THREE.MeshBasicMaterial({ color: '#d8fff6', side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true, opacity: .8 }), badMat = Object.assign(ghostMat.clone(), { color: new THREE.Color('#c01818') }), badPane = Object.assign(paneMat.clone(), { color: new THREE.Color('#ffd9d6') });
const wallTop = i => i.p.kind === 'tower' ? i.zb : i.p.kind === 'house' ? i.eave - 1 : i.f ? i.z1 : i.crown;
/** a strip from low(k) to high(k), k = 0..n */
function strip(n, low, high, mat) { const v = [], q = []; for (let k = 0; k <= n; k++) { v.push(low(k), high(k)); if (k) q.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1); } const g = new THREE.BufferGeometry().setFromPoints(v); g.setIndex(q); return new THREE.Mesh(g, mat); }
/** a point on a wall, u along it and n out from it; follows the curve of a round one */
function onWall(f, u, z, n) { const c = f.R ? f.c - f.s * f.R : 0, a = f.R ? Math.asin(clamp(u / f.R, -1, 1)) : 0, w = f.R ? (f.R + n) * Math.sin(a) : u, d = f.R ? c + f.s * (f.R + n) * Math.cos(a) : f.c + f.s * n; return f.ax ? v3(f.mid + w, d, z) : v3(d, f.mid + w, z); }
function patch(f, u0, u1, z0, z1, n, mat) { const N = 24, u = k => u0 + (u1 - u0) * k / N; return strip(N, k => onWall(f, u(k), typeof z0 === 'function' ? z0(u(k)) : z0, n), k => onWall(f, u(k), z1(u(k)), n), mat); }
/** a life-size opening: a frame around its true outline, with a cross where there is no room */
function openingGhost(f, u, w, z0, z1, arch, bad) {
  const r = w / 2, sp = Math.max(z0 + .5, z1 - r), top = e => v => arch ? sp + (z1 - sp + e) * Math.sqrt(Math.max(0, 1 - ((v - u) / (r + e)) ** 2)) : z1 + e, E = .6, line = (a, b) => patch(f, u - r, u + r, v => a(v) - .3, v => a(v) + .3, .35, badMat);
  return [patch(f, u - r - E, u + r + E, z0 - (z0 > E ? E : 0), top(E), .25, bad ? badMat : ghostMat), patch(f, u - r, u + r, z0, top(0), .3, bad ? badPane : paneMat), ...(bad ? [line(v => z0 + (z1 - z0) * (v - u + r) / w), line(v => z1 - (z1 - z0) * (v - u + r) / w)] : [])];
}
function ladderGhost(a, o) {
  const at = (u, n, z) => { const q = sideRect(a.f, u, u, n, n); return v3(q.x0, q.y0, z); }, side = (u0, u1, mat, n) => strip(1, k => at(k ? u1 : u0, a.run + n, a.foot), k => at(k ? u1 : u0, n, a.top), mat);
  return [side(o.u - 2.6, o.u + 2.6, ghostMat, .3), side(o.u - 1.8, o.u + 1.8, paneMat, .4)];
}
/** every step of a flight, drawn as its tread */
function stairsGhost(a) {
  const P = a.poly.slice(1, -1), out = []; for (let k = 0; k + 1 < P.length; k++) if (Math.abs(P[k][1] - P[k + 1][1]) < 1e-6) { const [p, q, z] = [P[k][0], P[k + 1][0], P[k][1]], r = a.down ? sideRect(a.f, Math.min(p, q), Math.max(p, q), -a.n0 - a.w, -a.n0) : a.way ? sideRect(a.f, Math.min(p, q), Math.max(p, q), 0, a.w) : sideRect(a.f, ...a.gate, Math.max(0, Math.min(p, q)), Math.max(p, q)); out.push(strip(1, i => v3(i ? r.x1 : r.x0, r.y0, z), i => v3(i ? r.x1 : r.x0, r.y1, z), k % 4 ? paneMat : ghostMat)); }
  return out;
}
/** surface colors: orange = selected, blue = selected with it, yellow = what a click would pick */
const film = (color, opacity) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), FILM = { sel: film('#e0561b', .42), also: film('#2f7fb8', .38), over: film('#ffe14a', .5) };
let over = null;                                                   // the piece under the pointer
/** color the surfaces you can see of the selected pieces and the one under the pointer */
function shade() {
  for (const m of [...tints.children]) { tints.remove(m); m.geometry.dispose(); } const at = castle.geometry.attributes.position; if (!at || !faces) return;
  const role = id => id === sel ? 'sel' : also.includes(id) ? 'also' : id === over ? 'over' : null, kinds = tags.map(t => t.feat && role(t.feat) || t.part && role(t.part)), lists = { sel: [], also: [], over: [] };
  if (kinds.some(Boolean)) for (let i = 0; i < faces.length; i++) { const k = kinds[faces[i]]; if (k) lists[k].push(i); }
  for (const k in lists) if (lists[k].length) { const p = new Float32Array(lists[k].length * 9); lists[k].forEach((i, n) => p.set(at.array.subarray(i * 9, i * 9 + 9), n * 9)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); const m = new THREE.Mesh(g, FILM[k]); m.renderOrder = 1; tints.add(m); }
  const o = role(over) === 'over' && find(over), b = o && !isPart(o) && o.kind !== 'stairs' && featureBox(layout(doc), o); if (b) { b.expandByScalar(.15); const m = new THREE.Mesh(new THREE.BoxGeometry(...b.getSize(v3()).toArray()), FILM.over); b.getCenter(m.position); m.renderOrder = 1; tints.add(m); }
}
/** a box outline: clear where it can be seen, faint where it is hidden inside something */
function outline(b, mat) {
  b = b.clone().expandByScalar(.12); const g = new THREE.BoxGeometry(...b.getSize(v3()).toArray());
  for (const m of [mat, mat.faint]) { const l = new THREE.LineSegments(new THREE.EdgesGeometry(g), m); b.getCenter(l.position); l.renderOrder = 5; marks.add(l); } g.dispose();
}
function drawSel() {
  for (const m of [...marks.children]) { marks.remove(m); if (m.isLineSegments || m.userData.once) m.geometry.dispose(); }
  const o = find(sel), all = layout(doc), xs = all.infos.flatMap(i => [i.top.x0, i.top.x1]), ys = all.infos.flatMap(i => [i.top.y0, i.top.y1]);
  const rule = (axis, v, mat, z = .3) => { if (!xs.length) return; const a = Math.min(...(axis === 'x' ? ys : xs)) - 14, b = Math.max(...(axis === 'x' ? ys : xs)) + 14, g = new THREE.BufferGeometry().setFromPoints(axis === 'x' ? [v3(v, a, z), v3(v, b, z)] : [v3(a, v, z), v3(b, v, z)]), m = new THREE.LineSegments(g, mat); m.computeLineDistances(); m.renderOrder = 4; marks.add(m); };
  for (const a of ['x', 'y']) if (doc.sym?.[a] !== undefined) rule(a, doc.sym[a], symMat);
  if (dragging) for (const g of guides) rule(g.axis, g.v, guideMat);
  for (const id of also) { const q = find(id), i = q && all.parts.get(id), b = i ? boxOf(i.top, i.base, i.crown) : q && featureBox(all, q); if (b) outline(b, alsoMat); }
  const adding = menu === 'wall', gaps = []; ghosts = 0;
  if (o && !dragging && (adding || spot && chosen().every(isPart))) {   // the wall that was picked, and where a window or whatever the menu points at would go
    const at = aimAt(), put = (m, k) => { m.renderOrder = k; m.userData.once = true; marks.add(m); };
    for (const p of hosts()) for (const s of wallsOf(p, at.side)) { const i = all.parts.get(p.id), f = sideOf(i.body, s), e = f.R ? f.R * Math.SQRT1_2 : f.len / 2; put(patch(f, -e, e, i.base, () => wallTop(i), .15, wallMat), 4); }
    const tries = clone(doc), kind = kindHere(what), L = () => layout(tries);
    for (const { p, side: s, o: q, size } of addHere(tries, hosts(), kind, at)) {
      if (!q) gaps.push(s); if (!q && !adding) continue;
      if (q?.kind === 'ladder') { const a = ladderAt(L(), q); for (const m of ladderGhost(a, q)) put(m, 5); ghosts++; continue; }
      if (q?.kind === 'stairs') { for (const m of stairsGhost(stairsAt(L(), q))) put(m, 5); ghosts++; continue; } if (!q && ONTOWERS.includes(what)) { ghosts++; continue; }
      const i = all.parts.get(p.id), a = q && openingAt(L(), q), top = wallTop(i), w = q ? portOf(q).w : size.w, h = q ? portOf(q).h : Math.min(size.h ?? top - i.base, top - i.base), f = sideOf(i.body, s), e = Math.max(0, f.len / 2 - w / 2), u = q ? q.u : clamp(at.u, -e, e), z0 = a ? a.z0 : i.base + clamp(size.z === 0 ? 0 : at.z === null ? size.z === 'deck' ? 0 : size.z : at.z - h / 2, 0, top - i.base - h);
      for (const m of openingGhost(f, u, w, z0, z0 + h, q ? q.arch : size.arch, !q)) put(m, 5); ghosts++;
    }
  }
  if (o) {
    const plain = adding; const L = all, add = b => outline(b, lineMat);
    if (isPart(o)) {
      const i = L.parts.get(o.id); if (i) {
        add(boxOf(i.body, i.base, i.p.kind === 'tower' ? i.zb : i.z1)); if (i.p.kind === 'tower') add(boxOf(i.top, i.zb, i.crown)); else if (i.p.kind === 'house') add(boxOf(i.top, i.eave - 1, i.crown));
        const cx = (i.body.x0 + i.body.x1) / 2, cy = (i.body.y0 + i.body.y1) / 2, knob = (kind, x, y, z, up) => { if (plain) return; const m = new THREE.Mesh(up ? tip : ball, handleMat); m.position.set(x, y, z); m.userData = { handle: kind }; m.renderOrder = 6; marks.add(m); };
        if (!also.length && o.kind !== 'yard') knob('up', cx, cy, i.crown + 4, true); const z = i.base + (i.z1 - i.base) * .5;
        for (const s of also.length ? [] : o.kind === 'leanto' ? [o.side] : SIDES) { const f = sideOf(i.body, s), q = sideRect(f, 0, 0, 1.5, 1.5); knob(s, q.x0, q.y0, z); }
      }
    } else { const b = featureBox(L, o); if (b) add(b); }
  }
  nameWall(); $('hint').textContent = adding && o ? gaps.length && !(ghosts - gaps.length) ? noRoom(aimAt().side) : `The green outline shows where it will go.${gaps.length ? ' Red walls have no room.' : ''} Click a wall to choose another place.` : also.length ? 'Drag to move them together. Blue parts line up with or match the orange one. Shift-click adds or removes.' : !o ? 'Click a part to select it, shift-click for more. Drag to turn the view, right-drag to pan, scroll to zoom.' : dragging?.level ? dragging.level : deeper() ? `${label(sel)}. Click again for ${label(deeper())}.` : isPart(o) ? 'Click a wall to choose where a window or door goes. Drag to move, or pull the orange handles to resize.' : 'Drag it along the wall, or onto another wall.'; shade(); draw();
}
function scaleHandles() { for (const m of marks.children) if (m.userData.handle) m.scale.setScalar(cam.position.distanceTo(m.position) * .0085); }

// ---------- mouse ----------
const caster = new THREE.Raycaster(); let press = null;
function aim(e) { const b = canvas.getBoundingClientRect(); caster.setFromCamera({ x: (e.clientX - b.left) / b.width * 2 - 1, y: 1 - (e.clientY - b.top) / b.height * 2 }, cam); return caster.ray; }
function pick(e) {
  const ray = aim(e), L = layout(doc); let hit = caster.intersectObject(castle, false)[0], t = hit && tags[faces[hit.faceIndex]], best = hit && { id: find(t?.feat) ? t.feat : t?.part, d: hit.distance, p: hit.point };
  for (const o of doc.features) { if (o.kind === 'stairs') continue; const b = featureBox(L, o), p = b && ray.intersectBox(b, v3()); if (!p) continue; const d = p.distanceTo(ray.origin); if (!best || d < best.d + .6) best = { id: o.id, d, p }; }
  return best;
}
const label = id => { const o = find(id); return !o ? '' : isPart(o) ? o.name || o.kind : `${o.name || o.kind}, ${SIDE_NAMES.find(q => q[0] === o.side)[1].toLowerCase()} side`; };
/** clicking the same place again goes on to the next piece behind: ids are what is under that place, front to back, and k the one selected */
let cycle = null;
const sameView = () => cam.position.distanceTo(cycle.cam) < .05;      // it still settles by a hair after stopping
const sameSpot = e => cycle && !menu && !e.shiftKey && !also.length && sel === cycle.ids[cycle.k] && Math.hypot(e.clientX - cycle.x, e.clientY - cycle.y) < 5 && sameView();
const deeper = () => cycle && !menu && !also.length && cycle.ids.length > 1 && sel === cycle.ids[cycle.k] ? cycle.ids[(cycle.k + 1) % cycle.ids.length] : null;
/** how far along a ray it enters a part's walls, or null */
function entry(ray, i) {
  const o = ray.origin, g = ray.direction, b = i.body; let a = 0, z = Infinity; const cut = (p, q) => { a = Math.max(a, Math.min(p, q)); z = Math.min(z, Math.max(p, q)); }, slab = (p, v, lo, hi) => { if (Math.abs(v) > 1e-9) cut((lo - p) / v, (hi - p) / v); else if (p < lo || p > hi) z = -1; };
  slab(o.z, g.z, i.base, i.p.kind === 'tower' ? i.crown : i.z1);
  if (b.round) { const R = (b.x1 - b.x0) / 2, x = o.x - (b.x0 + b.x1) / 2, y = o.y - (b.y0 + b.y1) / 2, A = g.x ** 2 + g.y ** 2, B = x * g.x + y * g.y, D = B * B - A * (x * x + y * y - R * R); if (A < 1e-9 || D < 0) return null; cut((-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A); } else { slab(o.x, g.x, b.x0, b.x1); slab(o.y, g.y, b.y0, b.y1); }
  return z - a > .5 ? a : null;
}
/** the piece that was hit, then the ones it is built into that lie behind it at this place */
function under(ray, id) {
  const o = find(id); if (!o) return []; const L = layout(doc), h = isPart(o) ? id : o.host, i = L.parts.get(h); if (!i) return [id];
  const rest = L.infos.filter(j => j !== i && j.p.kind !== 'yard' && hits(i.body, j.body) && j.base < i.crown && i.base < j.crown).map(j => [entry(ray, j), j.p.id]).filter(q => q[0] !== null).sort((a, b) => a[0] - b[0]).map(q => q[1]); return [...new Set([id, h, ...rest])];
}
const spotOn = (ray, id) => { const o = find(id), w = o && wallAt(ray, p => p.id === (isPart(o) ? o.id : o.host)); return w && { side: w.side, u: r1(w.u), z: r1(w.z - w.i.base) }; };
function click(e, id) {
  if (sameSpot(e)) cycle.k = (cycle.k + 1) % cycle.ids.length; else cycle = e.shiftKey || !id ? null : { x: e.clientX, y: e.clientY, k: 0, cam: cam.position.clone(), ids: under(aim(e), id) };
  const next = cycle ? cycle.ids[cycle.k] : id; select(next, e.shiftKey, spotOn(aim(e), next));
}
orbit.addEventListener('change', () => { if (cycle && !sameView()) { cycle = null; drawSel(); } });
/** name and color what a click would pick */
let hoverAt = null;
function hover(e) { const was = hoverAt; hoverAt = e; if (!was && e) requestAnimationFrame(() => { const q = hoverAt; hoverAt = null; if (q) point(q); }); if (!e) point(null); }
function point(e) {
  const t = $('tag'), knob = e && (aim(e), caster.intersectObjects(marks.children.filter(m => m.userData.handle), false)[0]), id = !e || knob || dragging ? null : pick(e)?.id ?? null, next = id && sameSpot(e) ? deeper() : null; t.hidden = !id; canvas.style.cursor = knob ? 'grab' : id ? 'pointer' : '';
  if (id) { t.textContent = next ? `Click again: ${label(next)}` : label(id); const b = canvas.getBoundingClientRect(), x = e.clientX - b.left + 14, y = e.clientY - b.top + 18; t.style.left = Math.min(x, b.width - t.offsetWidth - 8) + 'px'; t.style.top = Math.min(y, b.height - t.offsetHeight - 8) + 'px'; }
  if ((next || id) !== over) { over = next || id; shade(); draw(); }
}
canvas.addEventListener('pointerleave', () => hover(null));
function down(e) {
  if (e.button !== 0) return; canvas.focus?.(); document.activeElement?.blur?.(); press = { x: e.clientX, y: e.clientY };
  hover(null); aim(e); const knob = caster.intersectObjects(marks.children.filter(m => m.userData.handle), false)[0], o = find(sel), h = pick(e), again = sameSpot(e); press.id = h?.id ?? null; press.again = again;
  if (knob && o) begin(e, { mode: 'handle', which: knob.object.userData.handle, at: knob.object.position.clone() });
  else if (h && (again || h.id === sel || also.includes(h.id)) && o && !e.shiftKey) begin(e, { mode: isPart(o) ? 'move' : 'slide', at: h.p });      // what a second click reached can be dragged from the same place
}
function begin(e, d) { orbit.enabled = false; canvas.setPointerCapture(e.pointerId); dragging = { ...d, start: clone(find(sel)), doc: clone(doc), moved: false, info: layout(doc).parts.get(sel), rest: also.map(find).filter(q => q && q.x !== undefined).map(clone), centered: isPart(find(sel)) && free(find(sel)) ? ['x', 'y'].filter(a => doc.sym?.[a] !== undefined && !halfOf(doc, find(sel), a, doc.sym[a])) : [] }; guides = []; }
canvas.addEventListener('pointermove', e => {
  if (!dragging) { if (!e.buttons && e.pointerType !== 'touch') hover(e); return; } if (!dragging.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return; dragging.moved = true;
  const o = find(sel), ray = aim(e); guides = []; if (dragging.mode === 'move') movePart(o, ray, e.altKey); else if (dragging.mode === 'slide') slide(o, ray); else resize(o, () => pull(o, ray), dragging.centered);
  settle(); refresh();
});
function up(e) {
  const d = dragging; dragging = null; orbit.enabled = true;
  guides = []; if (d?.moved) { if (d.mode === 'slide') spot = null; commit(); return; }
  if (press && e.type === 'pointerup' && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4 && (d?.mode !== 'handle' || press.again)) click(e, press.id); press = null;
}
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
/** the last one picked is the orange one that the others line up with */
function select(id, more, at = null) {
  const o = find(id); spot = at;
  if (more) { if (!o) return; if (sel === id) sel = also.pop() ?? null; else if (also.includes(id)) also = also.filter(q => q !== id); else { if (sel) also.push(sel); sel = id; } }
  else { sel = o ? id : null; also = []; }
  drawSel(); panels();
}

/** nudge a part onto nearby battlement edges, or in line with the edges and middles of other parts */
function snap(part, axis) { const b = snapTo(doc, part, axis, doc.sym?.[axis] !== undefined ? [doc.sym[axis]] : []); part[axis] = r1(b ? part[axis] + b.shift : Math.round(part[axis] * 2) / 2); if (b?.line != null) guides.push({ axis, v: b.line }); }
function movePart(o, ray, free) {
  const q = ray.intersectPlane(new THREE.Plane(v3(0, 0, 1), -dragging.at.z), v3()); if (!q || q.distanceTo(dragging.at) > 600) return; const s = dragging.start;
  if (o.kind === 'leanto') { const ax = dragging.info.f.ax; o.u = r1(s.u + (ax ? q.x - dragging.at.x : q.y - dragging.at.y)); limit(o); return; }
  o.x = s.x + q.x - dragging.at.x; o.y = s.y + q.y - dragging.at.y; if (free) { o.x = r1(o.x); o.y = r1(o.y); } else { snap(o, 'x'); snap(o, 'y'); }
  for (const r of dragging.rest) { const q = find(r.id); if (q) { q.x = r1(r.x + o.x - s.x); q.y = r1(r.y + o.y - s.y); } }
}
/** the wall under the pointer, and where on it */
function wallAt(ray, ok) {
  const L = layout(doc); let best = null;
  for (const i of L.infos) {
    if (i.p.kind === 'yard' || !ok(i.p)) continue;
    for (const side of SIDES) {
      if (i.p.kind === 'leanto' && side === { N: 'S', S: 'N', E: 'W', W: 'E' }[i.p.side]) continue;
      if (i.body.round && side !== 'N') continue; if (i.body.round) { // where the ray meets the curve; the side is the one it faces most
        const F = sideOf(i.body, 'N'), E = sideOf(i.body, 'E'), o = ray.origin, g = ray.direction, x = o.x - F.mid, y = o.y - E.mid, A = g.x ** 2 + g.y ** 2, B = x * g.x + y * g.y, D = B * B - A * (x * x + y * y - F.R ** 2); if (A < 1e-9 || D < 0) continue;
        const d = (-B - Math.sqrt(D)) / A, X = x + d * g.x, Y = y + d * g.y, z = o.z + d * g.z; if (d < 0 || z < i.base - 1 || z > (i.p.kind === 'tower' ? i.zb : i.z1) || best && d >= best.d) continue;
        const ax = Math.abs(Y) > Math.abs(X), sd = ax ? Y > 0 ? 'N' : 'S' : X > 0 ? 'E' : 'W'; best = { d, i, side: sd, u: ax ? X : Y, z, f: sideOf(i.body, sd) }; continue;
      }
      const f = sideOf(i.body, side), n = v3(f.ax ? 0 : f.s, f.ax ? f.s : 0, 0); if (ray.direction.dot(n) >= 0) continue;
      const q = ray.intersectPlane(new THREE.Plane(n, -f.s * f.c), v3()); if (!q) continue;
      const u = (f.ax ? q.x : q.y) - f.mid, top = i.p.kind === 'tower' ? i.zb : i.z1; if (Math.abs(u) > f.len / 2 || q.z < i.base - 1 || q.z > top) continue;
      const d = q.distanceTo(ray.origin); if (!best || d < best.d) best = { d, i, side, u, z: q.z, f };
    }
  }
  return best;
}
function slide(o, ray) {
  const best = wallAt(ray, p => !['ladder', 'stairs'].includes(o.kind) || p.kind === 'tower'); if (!best) return; const { i, side, u, z } = best; o.host = i.p.id; o.side = side;
  if (o.kind === 'ladder') { const n = side === 'N' || side === 'S' ? i.p.nx : i.p.ny, c = (n - 1) / 2; o.u = r1((clamp(Math.round(u / P + c), 1, n - 2) - c) * P); return; }
  o.u = Math.abs(u) < 1.2 ? 0 : Math.round(u * 2) / 2; if (o.kind === 'stairs') return limit(o); const tall = portOf(o).h; if (o.kind === 'opening') { o.z = 'deck'; limit(o); const a = openingAt(layout(doc), o);
    if (a && Math.abs(a.z0 + o.h / 2 - z) < o.h * .7) return; }
  const v = z - i.base - tall / 2; o.z = v < 3 ? 0 : r1(Math.round(v * 2) / 2); limit(o);
}
function pull(o, ray) {
  const w = dragging.which, at = dragging.at, s = dragging.start, i = dragging.info, dir = w === 'up' ? v3(0, 0, 1) : w === 'E' ? v3(1, 0, 0) : w === 'W' ? v3(-1, 0, 0) : w === 'N' ? v3(0, 1, 0) : v3(0, -1, 0);
  const a = dir, b = ray.direction, r = at.clone().sub(ray.origin), ab = a.dot(b), den = 1 - ab * ab; if (den < 1e-3) return;
  const t = (ab * b.dot(r) - a.dot(r)) / den;                      // how far along the handle's line the pointer is
  if (w === 'up') { const k = o.kind === 'tower' ? 'deck' : 'height', level = doc.parts.find(q => q !== o && q.kind === o.kind && Math.abs(q[k] - s[k] - t) < 1.3 && !q.id.startsWith(o.id.replace(/[~^]/g, '') + '~')); if (o.kind !== 'leanto') clearTimeout(noteTimer), dragging.level = level ? `Same height as ${level.name}` : ''; if (o.kind === 'tower') setTop(o, level ? level.deck : Math.round(s.deck + t)); else if (o.kind === 'house') setTop(o, level ? level.height : Math.round(s.height + t)); else o.h = Math.round(s.h + t); }
  else if (o.kind === 'leanto') o.d = r1(Math.round((s.d + t) * 2) / 2);
  else if (o.kind === 'tower') { const k = w === 'E' || w === 'W' ? 'nx' : 'ny'; o[k] = clamp(s[k] + Math.round(t / P), 3, 36); if (o.round) { const c = (o[k] - s[k]) * P; o.nx = o.ny = o[k]; o.x = r1(s.x - (w === 'W' ? c : w === 'E' ? 0 : c / 2)); o.y = r1(s.y - (w === 'S' ? c : w === 'N' ? 0 : c / 2)); } else if (w === 'W') o.x = r1(s.x - (o.nx - s.nx) * P); if (!o.round && w === 'S') o.y = r1(s.y - (o.ny - s.ny) * P); }
  else { const k = w === 'E' || w === 'W' ? 'w' : 'd'; o[k] = r1(Math.max(8, Math.round((s[k] + t) * 2) / 2)); if (o.ridge === 'cone') { const c = o[k] - s[k]; o.w = o.d = o[k]; o.x = r1(s.x - (w === 'W' ? c : w === 'E' ? 0 : c / 2)); o.y = r1(s.y - (w === 'S' ? c : w === 'N' ? 0 : c / 2)); return limit(o); } if (w === 'W') o.x = r1(s.x - (o.w - s.w)); if (w === 'S') o.y = r1(s.y - (o.d - s.d)); }
  limit(o);
}
const setTop = (o, deck) => raise(doc, o, deck);
const standsOn = (p, id) => { for (let n = 0; p && n < 40; n++) { if (p.id === id) return true; p = doc.parts.find(q => q.id === p.base); } return false; };
/** keep sizes buildable */
function limit(o) {
  const L = layout(doc);
  if (o.kind === 'tower' && o.round) { o.ny = o.nx; o.hatch = null; for (const f of doc.features) if (f.host === o.id && f.kind === 'ladder') f.u = 0; }
  if (o.kind === 'house' && o.ridge === 'cone') { o.d = o.w; o.hatch = null; }
  if (o.kind === 'ladder' && find(o.host)?.round) o.u = 0;
  if (o.hang && typeof o.base === 'string') o.hang = undefined;
  if (o.kind === 'tower') { o.nx = clamp(Math.round(o.nx), 3, 36); o.ny = clamp(Math.round(o.ny), 3, 36); o.overhang = clamp(o.overhang, 0, Math.min(6, (topLen(Math.min(o.nx, o.ny)) - 6) / 2)); }
  else if (o.kind === 'house') { o.w = clamp(o.w, 8, 120); o.d = clamp(o.d, 8, 120); o.pitch = o.pitch === undefined ? undefined : clamp(o.pitch, .6, 3); const i = layout(doc).parts.get(o.id); o.height = clamp(o.height, i.base + i.rise + (o.solid ? .5 : 12), 245); o.eaves = o.eaves === undefined ? undefined : clamp(o.eaves, 1, 6); }
  else if (o.kind === 'yard') { o.w = clamp(o.w, 1.6, 246); o.d = clamp(o.d, 1.6, 246); o.h = clamp(o.h, .8, 20); }
  else if (o.kind === 'leanto') { const h = L.parts.get(o.host); if (!h) return; const len = sideOf(h.body, o.side).len; o.w = r1(clamp(o.w, 6, len)); o.u = r1(clamp(o.u, -(len - o.w) / 2, (len - o.w) / 2)); o.d = clamp(o.d, 4, 30); o.h = r1(clamp(o.h, o.d * .64 + 6, h.z1 - h.base - 3)); }
  else if (o.kind === 'stairs') { const h = L.parts.get(o.host); if (!h) return; const len = sideOf(h.top, o.side).len; o.w = r1(clamp(o.w ?? 7, 4, 30)); o.steep = clamp(o.steep ?? 1, .6, 1.5); const m = Math.max(0, len / 2 - W - (o.down ? 0 : o.way && !h.top.round ? 3 : o.w / 2)); o.u = r1(clamp(o.u, -m, m)); if (o.way === 0 && o.down) o.way = 1; }
  else if (o.kind === 'cannon') { const h = L.parts.get(o.host); if (!h) return; const len = sideOf(h.body, o.side).len; o.r = clamp(o.r, 1.2, Math.max(1.2, Math.min(3.5, (len - 8.2) / 2))); const q = portOf(o), m = Math.max(0, (len - q.w) / 2 - 2.8), top = (h.p.kind === 'tower' ? h.zb : h.z1) - h.base; o.u = r1(clamp(o.u, -m, m)); o.z = r1(clamp(o.z, 3, Math.max(3, top - q.h - 1.5))); }
  else if (o.kind === 'opening') { const h = L.parts.get(o.host); if (!h) return; const len = sideOf(h.body, o.side).len; if (o.door) { const D = DOORS[o.door], k = L.k, m = Math.max(0, len / 2 - 3.4 * k); o.arch = false; o.w = r1(clamp(o.w, Math.ceil(D.w[0] * k * 10) / 10, Math.floor(D.w[1] * k * 10) / 10)); o.h = r1(clamp(o.h, Math.ceil(D.h[0] * k * 10) / 10, Math.floor(D.h[1] * k * 10) / 10)); o.u = r1(clamp(o.u, -Math.max(0, m - o.w / 2), Math.max(0, m - o.w / 2))); if (o.z !== 'deck') o.z = r1(clamp(o.z, 0, Math.max(0, (h.p.kind === 'tower' ? h.deck : h.z1 - 1) - h.base - o.h - 3 * k))); return; } o.w = r1(clamp(o.w, 1, Math.max(1, len - 5.6))); const m = Math.max(0, (len - o.w) / 2 - 2.8); o.u = r1(clamp(o.u, -m, m)); const top = (h.p.kind === 'tower' ? h.zb : h.z1) - h.base; o.h = r1(clamp(o.h, 1, top - 2)); if (o.z !== 'deck') o.z = r1(clamp(o.z, 0, Math.max(0, top - o.h - 1.5))); }
}

// ---------- adding, copying, removing ----------
const facing = () => { const d = cam.position.clone().sub(orbit.target), v = { E: d.x, W: -d.x, N: d.y, S: -d.y }; return [...SIDES].sort((a, b) => v[b] - v[a]); };
const hostFor = ok => { const o = find(sel), h = o && (isPart(o) ? o : find(o.host)); return h && ok(h) ? h : doc.parts.filter(ok).sort((a, b) => (b.nx * b.ny || 0) - (a.nx * a.ny || 0))[0]; };
function beside(w, d) { const L = layout(doc), x = L.infos.length ? Math.max(...L.infos.map(i => i.top.x1)) + 6 : -w / 2, y = L.infos.length ? (Math.min(...L.infos.map(i => i.top.y0)) + Math.max(...L.infos.map(i => i.top.y1)) - d) / 2 : -d / 2; return { x: r1(x), y: r1(y) }; }
/** the parts that new windows and doors go on, and which wall */
const hosts = () => [...new Set(chosen().map(o => isPart(o) ? o : find(o.host)))].filter(p => p && p.kind !== 'yard');
const aimAt = () => { const o = find(sel); if (spot) return spot; if (!o || isPart(o)) return { side: facing()[0], u: 0, z: null }; const a = isHole(o) && openingAt(layout(doc), o); return { side: o.side, u: o.u, z: a ? r1((a.z0 + a.z1) / 2 - a.h.base) : null }; };
const sideName = s => SIDE_NAMES.find(q => q[0] === s)?.[1].toLowerCase();
const noRoom = s => `There is no room for that on ${s === 'all' ? 'any side' : `the ${sideName(s)} side`}. Try another side.`;
/** what a button in the wall menu adds right now */
const kindHere = k => kindFor(doc, k, hosts()[0], aimAt(), find(sel));
/** the button says which wall is chosen; the menu's outline shows the exact place */
function nameWall() { const b = $('m-wall'); if (b) b.textContent = !spot ? 'Add to wall ▾' : spot.side === 'all' ? 'Add to all sides ▾' : `Add to ${sideName(spot.side)} ${hosts().length > 1 ? 'sides' : 'side'} ▾`; }
function addToWalls(k) {
  const at = aimAt(), tried = addHere(doc, hosts(), kindHere(k), at), made = tried.filter(t => t.o).map(t => t.o.id); if (!made.length) return note(noRoom(at.side));
  if (k === 'opening') remember(find(made[0])); spot = { ...at }; sel = made[0]; also = made.slice(1); commit(); if (made.length < tried.length) note(`Added ${made.length} of ${tried.length}. The other walls have no room.`);
}
function wallPanel() {
  const on = hosts(); if (!on.length) return []; const at = aimAt(), turn = s => { spot = { ...at, auto: false, side: s, u: s === at.side ? at.u : 0 }; drawSel(); panels(); }, all = chosen(), holes = all.every(isHole), stairs = all.every(o => o.kind === 'stairs');
  return [el('h2', { textContent: on.length > 1 ? `Add to all ${on.length}` : `Add to ${on[0].name || 'this part'}` }), row('Side', seg(at.side, [...SIDE_NAMES.map(([k]) => [k, k]), ['all', 'All']], turn)),
    el('div', { className: 'grid' }, ...[['opening', 'Opening'], ...(on.some(p => p.kind === 'tower') ? [['stairs', 'Stairs'], ['ladder', 'Ladder']] : [])].map(([k, t]) => btn(t, () => addToWalls(k), { value: k }))),
    ...(holes || stairs ? [el('h2', { textContent: all.length > 1 ? `The ${all.length} selected` : 'The selected one' }), ...(holes ? holeRows(all) : [whereRow(all)])] : []),
    el('p', { className: 'dim', textContent: holes ? 'The next opening will be like this one.' : 'Click the wall where you want it, then press a button. An opening can become a window, doorway, gate, door or cannon once it is there.' })];
}
function add(what) {
  const R = rng(Math.random() * 1e9), isT = p => p.kind === 'tower', id = newId(doc); let o = null;
  const part = p => { doc.parts.push(p); return p; };
  if (what === 'tower') { const h = hostFor(p => isT(p) && p.nx > 4 && p.ny > 4); if (h) for (const [x, y] of facing().slice(0, 2).includes('S') ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if ((o = cornerTower(doc, h, x, y, R, 24))) break; o ??= part({ id, kind: 'tower', name: 'Tower', ...beside(17, 17), base: 0, nx: 5, ny: 5, overhang: 4, deck: 56, hatch: 'N' }); }
  if (what === 'turret') {
    const h = hostFor(p => p.kind === 'tower' || p.kind === 'house'); if (!h) return note('Add a tower or house first; a turret hangs on its corner.'); const j = layout(doc).parts.get(h.id), [a, b] = facing(), E = [a, b].includes('E'), N = [a, b].includes('N'), w = 10, top = h.kind === 'tower' ? j.zb : j.eave, z = r1(Math.max(j.base + 8, top - 12));
    const c = j.body.round ? sideRect(sideOf(j.body, a), 0, 0, 0, 0) : { x0: E ? j.body.x1 : j.body.x0, y0: N ? j.body.y1 : j.body.y0 };
    o = part({ id, kind: 'house', name: 'Turret', x: r1(c.x0 - w / 2), y: r1(c.y0 - w / 2), base: z, hang: true, solid: true, w, d: w, height: r1(Math.max(j.crown - (h.kind === 'house' ? 6 : 0), top + 10) + w), ridge: 'cone', pitch: 1.8, floor: null, hatch: null });
  }
  if (what === 'wall') {
    const h = hostFor(isT); if (h) for (const s of facing()) { const L = layout(doc), f = sideOf(L.parts.get(h.id).body, s), r = sideRect(f, -7.6, 7.6, -9.2, topLen(9) - 9.2), q = sideRect(f, -7, 7, 1, topLen(9) - 9.2); if (L.infos.some(j => j.p.id !== h.id && j.p.kind !== 'yard' && hits(q, j.body))) continue; o = part({ id, kind: 'tower', name: 'Wall', x: r1(r.x0 + 3.6), y: r1(r.y0 + 3.6), base: 0, nx: f.ax ? 3 : 9, ny: f.ax ? 9 : 3, overhang: 3.6, deck: Math.max(12, Math.min(26, h.deck - 12)), hatch: null }); break; }
    o ??= part({ id, kind: 'tower', name: 'Wall', ...beside(44, 8), base: 0, nx: 9, ny: 3, overhang: 3.6, deck: 26, hatch: null });
  }
  if (what === 'house') { const h = hostFor(isT); if (h) for (const s of facing()) if ((o = placeHouse(doc, h.id, s, R, { len: 22, rise: 32 }))) { addOpening(doc, o, { N: 'S', S: 'N', E: 'W', W: 'E' }[s], { ...DECKDOOR }); break; } o ??= part({ id, kind: 'house', name: 'House', ...beside(23, 16), base: 0, w: 23, d: 16, height: 40, ridge: 'x', floor: null, hatch: null }); }
  if (what === 'leanto') { const h = hostFor(p => p.kind === 'house') || hostFor(isT); if (!h) return; const L = layout(doc), i = L.parts.get(h.id), s = facing().find(q => { const f = freeSpans(L, i, q, 0, 25, 8, 0)[0]; return f && f[1] - f[0] > sideOf(i.body, q).len - 1; }) || facing()[0]; o = part({ id, kind: 'leanto', name: 'Lean-to', host: h.id, side: s, u: 0, w: r1(sideOf(i.body, s).len), d: 7.2, h: 24 }); }
  if (what === 'yard') { const L = layout(doc); if (!L.infos.length) return; const b = f => L.infos.map(i => i.body[f]), x = Math.min(...b('x0')) + 3, y = Math.min(...b('y0')) + 3; o = part({ id, kind: 'yard', name: 'Floor', x: r1(x), y: r1(y), w: r1(Math.max(...b('x1')) - 3 - x), d: r1(Math.max(...b('y1')) - 3 - y), h: 1.6 }); }
  if (o) { sel = o.id; also = []; spot = null; limit(o); commit(); }
}
let noteTimer; function note(t) { $('hint').textContent = t; clearTimeout(noteTimer); noteTimer = setTimeout(drawSel, 4000); }
function remove() {
  const all = chosen(); if (!all.length) return; const gone = new Set(all.map(o => o.id)); for (const a of ['x', 'y']) if (doc.sym?.[a] !== undefined) for (const id of [...gone]) gone.add(twin(id, a)); for (let k = 0; k < 3; k++) for (const p of doc.parts) if (gone.has(p.host)) gone.add(p.id);
  for (const p of doc.parts) if (gone.has(p.base)) p.base = 0;
  doc.parts = doc.parts.filter(p => !gone.has(p.id)); doc.features = doc.features.filter(f => !gone.has(f.id) && !gone.has(f.host)); sel = null; also = []; commit();
}
function copy() {
  const o = find(sel); if (!o) return; const ids = new Map(), dup = q => { const c = { ...clone(q), id: newId(doc) }; ids.set(q.id, c.id); delete c.link; (isPart(q) ? doc.parts : doc.features).push(c); return c; }, c = dup(o);
  if (isPart(o)) { if (o.kind === 'leanto') c.u += 4; else { const L = layout(doc).parts.get(o.id); c.x = r1(c.x + L.top.x1 - L.top.x0 + 3); } for (const p of doc.parts.filter(p => p.host === o.id)) dup(p).host = c.id; for (const f of doc.features.filter(f => ids.has(f.host))) dup(f).host = ids.get(f.host); } else { c.u += c.w ? c.w + 4 : P; limit(c); }
  sel = c.id; commit();
}

// ---------- panels ----------
let uid = 0;
const row = (label, ctl, id) => el('div', { className: 'row' }, el(id ? 'label' : 'span', id ? { textContent: label, htmlFor: id } : { textContent: label }), ctl);
function slider(label, v, min, max, by, set) {
  const id = 'i' + uid++, a = el('input', { type: 'range', min, max, step: by, value: v, ariaLabel: label }), b = el('input', { type: 'number', step: by, value: v, id });
  a.oninput = () => { b.value = a.value; set(+a.value); }; a.onchange = () => commit(); b.onchange = () => { if (b.value !== '' && isFinite(b.value)) { set(+b.value); commit(); } };
  return row(label, el('div', { className: 'num' }, a, b), id);
}
const choose = (label, v, opts, set) => { const id = 'i' + uid++, s = el('select', { id }, ...opts.map(([k, t]) => el('option', { value: k, textContent: t }))); s.value = v; s.onchange = () => { set(s.value); commit(); }; return row(label, s, id); };
const check = (label, v, set) => { const id = 'i' + uid++, c = el('input', { type: 'checkbox', checked: v, id }); c.onchange = () => { set(c.checked); commit(); }; return row(label, c, id); };
const btn = (t, f, o = {}) => { const b = el('button', { textContent: t, ...o }); b.onclick = f; return b; };
const seg = (v, opts, set) => { const d = el('div', { className: 'seg group' }); for (const [k, t] of opts) d.append(btn(t, () => set(k), { className: k === v ? 'on' : '' })); return d; };

let made = '';                                                      // tells a freshly generated castle from an edited one
function runGen() { const g = generate({ ...gen, ...(gen.auto ? { towers: null, houses: null } : {}) }, { finish: doc.style.finish, slope: gen.slope, scale: doc.style.scale, ...doc.style.floors === false && { floors: false }, ...doc.style.steps === false && { steps: false } }); made = g.parts.length + ':' + g.name; load(g); }
function leftPanel() {
  const live = (k, label, min, max, tip) => { const s = slider(label, gen[k], min, max, 1, () => {}); s.title = tip; for (const i of s.querySelectorAll('input')) i.onchange = () => { if (i.value === '' || !isFinite(i.value)) return; gen[k] = clamp(Math.round(+i.value), min, max); runGen(); }; return s; };
  const few = FEWEST[gen.type], n = counts(doc), many = (v, w) => `${v} ${w}${v === 1 ? '' : 's'}`, short = [['towers', Math.max(few, gen.towers)], ['houses', gen.houses]].filter(([k, v]) => n[k] < v).map(([k, v]) => `${n[k]} of ${v} ${k}`), fresh = made && made === doc.parts.length + ':' + doc.name;
  const tally = gen.auto || !fresh || !short.length ? `This castle has ${many(n.towers, 'tower')} and ${many(n.houses, 'house')}.` : `Only ${short.join(' and ')} fit. ${gen.size < 10 ? 'Try a bigger size.' : 'Try Grand, or a smaller print scale.'}`;
  const genSym = check('Symmetric', !!gen.symmetric, () => {}); genSym.querySelector('input').onchange = e => { gen.symmetric = e.target.checked; runGen(); };
  const seed = el('input', { type: 'number', value: gen.seed, id: 'seed', min: 0 }); seed.onchange = () => { gen.seed = Math.abs(Math.round(+seed.value)) || 1; runGen(); };
  $('left').replaceChildren(
    el('h2', { textContent: 'Generate' }), el('div', { className: 'grid' }, ...[['compact', 'Compact'], ['rambling', 'Rambling'], ['courtyard', 'Courtyard'], ['grand', 'Grand']].map(([k, t]) => btn(t, () => { gen.type = k; runGen(); }, { className: gen.type === k ? 'on' : '' }))),
    live('size', 'Size', 1, 10, 'How much ground the castle covers'), live('height', 'Height', 1, 10, 'How tall the towers and walls are'), live('variety', 'Variety', 0, 10, 'How often unusual features turn up'),
    el('p', { className: 'dim', textContent: gen.variety === 0 ? 'Variety 0: plain and regular.' : gen.variety < 6 ? 'Variety adds pointed roofs, side blocks, sheds, gatehouse styles and mixed tower heights.' : 'High variety also makes walls of different heights and mixes tower styles along them.' }),
    row('Towers and houses', seg(gen.auto, [[true, 'Auto'], [false, 'Choose']], k => { if (gen.auto && !k) { gen.towers = Math.max(few, n.towers); gen.houses = n.houses; } gen.auto = k; runGen(); })),
    row('Tower shape', seg(gen.round, [['square', 'Square'], ['mixed', 'Mixed'], ['round', 'Round']], k => { gen.round = k; runGen(); })),
    row('Under overhangs', seg(gen.slope, UNDER, k => { gen.slope = k; runGen(); })),
    ...(gen.auto ? [] : [live('towers', 'Towers', few, 20, 'All towers and turrets, including corner, wall and keep towers'), live('houses', 'Houses', 0, 16, 'All houses with an upper room; sheds and gatehouses are extra')]),
    el('p', { className: 'dim', textContent: FAMOUS.some(c => c.name === doc.name) ? 'Used for the next generated castle.' : tally + (!gen.auto && few ? ' Towers include the four corner ones.' : '') }), genSym, row('Seed', seed, 'seed'),
    btn('New castle', () => { gen.seed = 1 + Math.floor(Math.random() * 99999); runGen(); }, { className: 'main wide' }),
    btn('Surprise me', () => { const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1)); gen = { seed: r(1, 99999), type: ['compact', 'rambling', 'courtyard', 'grand'][r(0, 3)], size: r(1, 10), height: r(1, 8), variety: r(1, 10), auto: true, towers: gen.towers, houses: gen.houses, symmetric: Math.random() < .3, round: ['square', 'mixed', 'mixed', 'round'][r(0, 3)], slope: gen.slope }; runGen(); }, { className: 'wide' }),
    btn("Carl's First Castle", () => { const d = original(); d.style = { ...d.style, finish: doc.style.finish }; load(d); }, { className: 'wide' }), btn("Carl's Second Castle", () => { const d = second(); d.style.finish = doc.style.finish; load(d); }, { className: 'wide', title: 'With stairs, cannons and working doors' }), btn('Start empty', () => load(emptyDoc({ finish: doc.style.finish })), { className: 'wide' }),
    el('h2', { textContent: 'Famous castles' }), el('div', { className: 'grid' }, ...FAMOUS.map(c => btn(c.name.replace(' Castle', ''), () => { const d = freshCopy(c); d.style = { ...d.style, finish: doc.style.finish }; load(d); }, { title: c.about, className: doc.name === c.name ? 'on' : '' }))),
    el('p', { className: 'dim', textContent: FAMOUS.find(c => c.name === doc.name)?.about || 'Simplified versions. Change them like any other castle.' }));
}
const SIDE_NAMES = [['N', 'North'], ['E', 'East'], ['S', 'South'], ['W', 'West']];
function inspector(o) {
  const set = k => v => { resize(o, () => { o[k] = v; limit(o); }); settle(); refresh(false); }, L = layout(doc), i = L.parts.get(o.id), out = [];
  const nm = el('input', { type: 'text', value: o.name || '', id: 'pname' }); nm.onchange = () => { o.name = nm.value; commit(); }; out.push(row('Name', nm, 'pname'));
  const hatch = () => choose('Hatch and inside ladder', o.hatch || '', [['', 'None'], ...SIDE_NAMES], v => { o.hatch = v || null; });
  const stands = () => choose('Stands on', o.hang ? 'hang' : String(o.base || ''), [['', 'Ground'], ['hang', 'Nothing, hangs on a wall'], ...doc.parts.filter(p => (p.kind === 'tower' || p.kind === 'house') && !standsOn(p, o.id)).map(p => [p.id, p.name + (p.kind === 'tower' ? ' deck' : ' walls')])], v => { const was = i.base; o.hang = v === 'hang' || undefined; o.base = v === 'hang' ? r1(Math.max(12, was)) : v || 0; const d = layout(doc).parts.get(o.id).base - was; setTop(o, r1((o.kind === 'tower' ? o.deck : o.height) + d)); });
  const bottom = () => o.hang ? [slider('Bottom at', i.base, 6, 140, .5, v => { const by = v - (+o.base || 0); o.base = v; setTop(o, r1((o.kind === 'tower' ? o.deck : o.height) + by)); settle(); refresh(false); })] : [];
  if (o.kind === 'tower') out.push(choose('Shape', o.round ? 'round' : 'square', [['square', 'Square'], ['round', 'Round']], v => { o.round = v === 'round' || undefined; if (o.round) { o.nx = o.ny = Math.max(4, Math.min(o.nx, o.ny)); o.y = r1(o.y); } limit(o); }), ...(o.round ? [slider('Blocks across', o.nx, 3, 24, 1, set('nx'))] : [slider('Blocks east', o.nx, 3, 24, 1, set('nx')), slider('Blocks north', o.ny, 3, 24, 1, set('ny'))]), slider('Deck height', o.deck, 10, 130, 1, v => { setTop(o, v); settle(); refresh(false); }), slider('Overhang', o.overhang, 0, 6, .2, set('overhang')), check('Battlements', !o.bare, v => { o.bare = !v || undefined; }), stands(), ...bottom(), ...(o.round ? [] : [hatch()]));
  if (o.kind === 'house') out.push(slider('Width', o.w, 8, 120, .5, set('w')), ...(o.ridge === 'cone' ? [] : [slider('Depth', o.d, 8, 120, .5, set('d'))]), slider('Height', o.height, 20, 140, 1, v => { setTop(o, v); settle(); refresh(false); }), slider('Roof steepness', o.pitch ?? 1, .6, 3, .1, v => { const z = layout(doc).parts.get(o.id).z1; o.pitch = v; o.height = r1(z + layout(doc).parts.get(o.id).rise); limit(o); settle(); refresh(false); }), slider('Eaves', o.eaves ?? 2, 1, 6, .5, set('eaves')), choose('Roof', o.ridge, [['x', 'East to west'], ['y', 'North to south'], ['peak', 'Pointed'], ['cone', 'Round, with a cone']], v => { o.ridge = v; limit(o); }), check('Upper room level with deck', o.floor === 'deck', v => { o.floor = v ? 'deck' : null; }), check('Solid, no room inside', !!o.solid, v => { o.solid = v || undefined; limit(o); }), stands(), ...bottom(), ...(o.ridge === 'cone' ? [] : [hatch()]));
  if (o.kind === 'leanto') out.push(choose('Side', o.side, SIDE_NAMES, v => { o.side = v; limit(o); }), slider('Position', o.u, -30, 30, .5, set('u')), slider('Width', o.w, 6, 60, .5, set('w')), slider('Depth', o.d, 4, 24, .2, set('d')), slider('Height', o.h, 10, 60, .5, set('h')));
  if (o.kind === 'yard') out.push(slider('Width', o.w, 2, 240, .5, set('w')), slider('Depth', o.d, 2, 240, .5, set('d')), slider('Thickness', o.h, .8, 20, .2, set('h')), check('Stone sides', !!o.faced, v => { o.faced = v || undefined; }));
  if (o.kind === 'opening') { const h = L.parts.get(o.host), a = openingAt(L, o); out.push(...holeRows([o]), choose('Side', o.side, SIDE_NAMES, v => { spot = null; o.side = v; limit(o); }), slider('Position', o.u, -40, 40, .5, set('u')), check('At deck level', o.z === 'deck', v => { o.z = v ? 'deck' : r1(a ? a.z0 - h.base : 0); limit(o); }), ...(o.z === 'deck' ? [] : [slider('Height up', o.z, 0, 100, .5, set('z'))]), slider('Width', o.w, 1, 24, .2, set('w')), slider('Height', o.h, 1, 40, .2, set('h')), ...(o.door || o.z === 'deck' || o.z < 3 ? [] : [check('Arched', !!o.arch, v => { o.arch = v; })]), ...doorRows(o)); }
  if (o.kind === 'cannon') out.push(...holeRows([o]), choose('Side', o.side, SIDE_NAMES, v => { spot = null; o.side = v; limit(o); }), slider('Position', o.u, -40, 40, .5, set('u')), slider('Height up', o.z, 3, 100, .5, set('z')), slider('Barrel', o.r, 1.2, 3.5, .1, set('r')));
  if (o.kind === 'stairs') out.push(whereRow([o]), choose('Side', o.side, SIDE_NAMES, v => { spot = null; o.side = v; limit(o); }), choose('Climbing', String(o.way), ways(o), v => { o.way = +v; limit(o); }), slider('Position', o.u, -60, 60, .5, set('u')), slider('Width', o.w, 4, 30, .5, set('w')), slider('Steepness', o.steep ?? 1, .6, 1.5, .1, set('steep')));
  if (o.kind === 'ladder') out.push(choose('Side', o.side, SIDE_NAMES, v => { spot = null; o.side = v; o.u = 0; }), slider('Position', o.u, -40, 40, .5, v => { const h = find(o.host), n = o.side === 'N' || o.side === 'S' ? h.nx : h.ny, m = (n - 1) / 2 * P - 3; o.u = r1(clamp(v, -m, m)); settle(); refresh(false); }));
  const tied = tiedTo(o); if (tied) out.push(el('p', { className: 'dim', textContent: `Linked: size and height follow ${tied} other part${tied > 1 ? 's' : ''}.` }));
  out.push(el('div', { className: 'row3' }, btn('Duplicate', copy), btn('Delete', remove), ...more()));
  return out;
}
/** change every one of these with f(o), which says why it can't; the menu shows the value they share */
function turnRow(label, list, opts, now, f) {
  const vs = new Set(list.map(now)), mixed = vs.size > 1; return choose(label, mixed ? '?' : [...vs][0], mixed ? [['?', 'Mixed'], ...opts] : opts, v => {
    if (v === '?') return; const bad = list.map(o => f(o, v)).filter(Boolean); if (bad.length) setTimeout(() => note(list.length > 1 ? `Changed ${list.length - bad.length} of ${list.length}. For the rest, ${bad[0]}.` : `Not here: ${bad[0]}.`), 0); });
}
/** what fills an opening, and its shape when nothing does: a door or cannon brings its own */
const holeRows = list => [turnRow('Filled with', list, FILLS, fillOf, (o, v) => setFill(doc, o, v)), ...(list.some(fillOf) ? [] : [turnRow('Shape', list, SHAPES, shapeOf, (o, v) => setShape(doc, o, v))])];
const whereRow = list => turnRow('Where', list, [['out', 'Outside'], ['in', 'Inside, through the deck']], o => o.down ? 'in' : 'out', (o, v) => setInside(doc, o, v === 'in'));
/** the settings of a working door */
function doorRows(o) {
  if (!o.door) return []; const right = o.side === 'S' || o.side === 'E' ? 1 : -1;      // +u is on your right there, seen from outside
  return [...(o.door === 'swing' ? [choose('Hinge', String((o.hinge || 1) * right), [['-1', 'Left, from outside'], ['1', 'Right, from outside']], v => { o.hinge = +v * right; })] : []), check('Wood grain', !o.smooth, v => { o.smooth = !v || undefined; }), ajarRow(), el('p', { className: 'dim', textContent: 'Prints flat in its own file, in any color, and snaps in. Its real size stays the same at any print scale.' })];
}
const ajarRow = () => row('Show doors', seg(ajar, [[false, 'Closed'], [true, 'Open']], v => { ajar = v; showDoors(); panels(); }));
/** which way stairs can go: along the wall either way, or straight at it when they are outside */
const ways = o => { const ns = o.side === 'N' || o.side === 'S'; return [...(find(o.host)?.round ? [] : [['1', ns ? 'Toward the east' : 'Toward the north'], ['-1', ns ? 'Toward the west' : 'Toward the south']]), ...(o.down ? [] : [['0', 'Straight at the wall']])]; };
const tiedTo = o => o.link ? doc.parts.filter(q => q.link === o.link && q !== o).length : 0;
/** what the More menu holds for the current selection */
function moreItems() {
  const o = find(sel), out = []; if (!o) return out;
  if (chosen().every(isPart) && chosen().some(free)) out.push(btn('Mirror E–W', () => mirror('x'), { className: 'wide' }), btn('Mirror N–S', () => mirror('y'), { className: 'wide' }));
  if (also.length) return out;
  const like = [...doc.parts, ...doc.features].filter(q => q !== o && q.kind === o.kind && q.name === o.name); if (like.length) out.push(btn(`Select all ${like.length + 1} named ${o.name}`, () => { also = like.map(q => q.id); drawSel(); panels(); }, { className: 'wide' }));
  if (tiedTo(o)) out.push(btn('Unlink this one', () => { delete o.link; commit(); }, { className: 'wide' }));
  return out;
}
const more = () => moreItems().length ? [btn('More ▾', () => toggleMenu('more'), { id: 'm-more' })] : [];
function mirror(axis) {
  const ids = chosen().filter(o => isPart(o) && free(o)).map(o => o.id), rest = { ...doc, parts: doc.parts.filter(p => !ids.includes(p.id) && !ids.includes(p.host)) }, c = doc.sym?.[axis] ?? centerLine(rest.parts.length ? rest : doc, axis);
  if (ids.some(id => Math.abs(mid(layout(doc).parts.get(id), axis) - c) < 1)) return note('That part is already in the middle, so its mirror image would land on itself.');
  const made = mirrorCopy(doc, ids, axis, c, newId); sel = made.at(-1); also = made.slice(0, -1); commit();
}
/** tools for several parts at once; everything follows the orange one */
function groupPanel() {
  const key = find(sel), all = chosen(), others = all.filter(o => o !== key), parts = all.every(isPart), wins = all.every(isHole), out = [el('p', { className: 'dim', textContent: `Others follow ${key.name || 'the orange one'}. Shift-click another to change which.` })];
  const act = (t, f, title) => btn(t, () => { f(); for (const o of chosen()) limit(o); commit(); }, { title }), trio = (label, b) => row(label, el('div', { className: 'group seg' }, ...b));
  if (parts) {
    const al = (axis, how) => () => alignTo(doc, key, others, axis, how);
    out.push(trio('Line up', [act('West', al('x', -1), 'Line up the west walls'), act('Mid', al('x', 0), 'Line up the middles, east to west'), act('East', al('x', 1), 'Line up the east walls')]), trio('', [act('South', al('y', -1), 'Line up the south walls'), act('Mid', al('y', 0), 'Line up the middles, north to south'), act('North', al('y', 1), 'Line up the north walls')]));
    if (all.filter(free).length > 2) out.push(trio('Even gaps', [act('E–W', () => spread(doc, all, 'x')), act('N–S', () => spread(doc, all, 'y'))]));
    out.push(trio('Match', [act('Size', () => match(doc, key, others, 'size')), act('Height', () => match(doc, key, others, 'height')), act('Windows', () => match(doc, key, others, 'openings'), 'Copy its doors, windows and arrow slits')]));
    const g = all.filter(o => o.kind === key.kind && free(o)), tied = g.length > 1 && g.every(o => o.link && o.link === key.link);
    if (g.length > 1) out.push(tied ? btn('Unlink', () => { for (const o of g) delete o.link; commit(); }, { className: 'wide' }) : btn('Link sizes and heights', () => { let n = 1; while (doc.parts.some(p => p.link === 'g' + n)) n++; for (const o of g) o.link = 'g' + n; commit(); }, { className: 'wide', title: 'From now on, resizing one resizes them all' }));
  } else if (wins) {
    out.push(...holeRows(all));
    out.push(trio('Match', [act('Size', () => match(doc, key, others, 'size')), act('Height up', () => match(doc, key, others, 'height'))]));
    if (all.length > 2 && all.every(o => o.host === key.host && o.side === key.side)) out.push(trio('Even gaps', [act('Along the wall', () => spread(doc, all))]));
  } else if (all.every(o => o.kind === 'stairs')) out.push(whereRow(all)); else out.push(el('p', { className: 'dim', textContent: 'Pick only parts, or only doors and windows, to line them up or match them.' }));
  out.push(el('div', { className: 'row3' }, btn(`Delete all ${all.length}`, remove), ...more())); return out;
}
function symPanel() {
  const v = ['x', 'y'].filter(a => doc.sym?.[a] !== undefined).join('');
  return [el('h2', { textContent: 'Symmetry' }), choose('Keep alike', v, [['', 'Off'], ['x', 'East and west'], ['y', 'North and south'], ['xy', 'Both']], k => {
    const was = doc.sym || {}; doc.sym = {}; side = { x: -1, y: -1 }; for (const a of k) doc.sym[a] = was[a] ?? centerLine(doc, a); if (!k) delete doc.sym;
  }), el('p', { className: 'dim', textContent: v ? 'Edits are copied to the other side of the dashed line.' : 'Turning this on copies the selected part\u2019s side over the other. With nothing selected, west and south are copied.' })];
}
const UNDER = [[false, 'Flat'], [true, 'Sloped']];
/** how this castle looks, saved with it. New castles have their own choice under Generate, so opening one castle never changes the next */
function stylePanel() {
  const any = sticksOut(layout(doc)), on = !!doc.style.slope, pick = seg(any ? on : null, UNDER, k => { doc.style.slope = k; commit(); }); if (!any) for (const b of pick.children) b.disabled = true;
  return [el('h2', { textContent: 'Style' }), check('Closed bottom', !!doc.style.bottom, v => { doc.style.bottom = v || undefined; }), row('Under overhangs', pick),
    el('p', { className: 'dim', textContent: !any ? 'Nothing on this castle sticks out far enough to slope.' : on ? 'Sloped overhangs need less support when printing.' : 'Flat overhangs need more support when printing. Sloped ones need less.' }),
    ...(doc.style.finish === 'stone' ? [check('Stone floors', doc.style.floors !== false, v => { doc.style.floors = v; }), check('Stone stairs', doc.style.steps !== false, v => { doc.style.steps = v; }), check('Shingled roofs', doc.style.shingles !== false, v => { doc.style.shingles = v; }), btn('Reshuffle the stones', () => { doc.style.seed = 1 + Math.floor(Math.random() * 9999); commit(); }, { className: 'wide' })] : [])];
}
function printPanel() {
  return [el('h2', { textContent: 'Print' }), slider('Scale %', percent(doc.style.scale), 50, 200, 1, v => { const k = doc.style.scale; doc.style.scale = r2(clamp(v, 20, 400) * FULL / 100); for (const o of doc.features) if (o.door) { o.w = r2(o.w * k / doc.style.scale); o.h = r2(o.h * k / doc.style.scale); } if (last) status(last, true); }),
    el('p', { className: 'dim', textContent: `New castles can be up to ${Math.round(roomFor(doc.style.scale) * doc.style.scale / 500) * 5} mm wide when printed. A smaller scale fits a bigger castle on the plate, with finer detail.` })];
}
function addPanel() {
  return [el('h2', { textContent: 'Add a piece' }), el('div', { className: 'grid' }, ...[['tower', 'Tower'], ['wall', 'Wall'], ['house', 'House'], ['turret', 'Turret'], ['leanto', 'Lean-to'], ['yard', 'Floor']].map(([k, t]) => btn(t, () => add(k)))),
    el('p', { className: 'dim', textContent: 'New pieces join the selected part, on the side facing you. A tower can be made round, or wide and low, in its settings. For windows, doors, cannons, stairs and ladders, click a wall.' })];
}

/** every key and mouse action; keep it in step with the keydown and pointer handlers */
const MAC = /Mac|iPhone|iPad/.test(navigator.platform), CMD = MAC ? '⌘' : 'Ctrl', KEYS = [
  ['Keyboard', [[[CMD, 'Z'], 'Undo'], [[MAC ? '⇧' : 'Shift', CMD, 'Z'], 'Redo'], [[CMD, 'D'], 'Duplicate what is selected'], [['Delete'], 'Delete what is selected'], [['←', '→', '↑', '↓'], 'Move it a little: parts along the ground, windows and doors on their wall'], [['Shift', '←'], 'Move it ten times as far'], [['Esc'], 'Close a menu, or select nothing'], [['?'], 'Show or hide this help']]],
  ['Mouse', [[['Click'], 'Select. Click again for the piece behind'], [['Shift', 'Click'], 'Select several'], [['Drag'], 'Turn the view, or move what is selected'], [[MAC ? 'Option' : 'Alt', 'Drag'], 'Move a part without lining it up'], [['Right-drag'], 'Slide the view'], [['Scroll'], 'Zoom']]]];
const helpPanel = () => [...KEYS.flatMap(([t, rows]) => [el('h2', { textContent: t }), el('dl', { className: 'keys' }, ...rows.flatMap(([ks, does]) => [el('dt', {}, ...ks.map(k => el('kbd', { textContent: k }))), el('dd', { textContent: does })]))]),
  el('p', { className: 'dim' }, el('a', { href: 'https://github.com/djpeterhenry/castle-maker#controls-worth-knowing', target: '_blank', rel: 'noopener', textContent: 'More about the controls' }))];

// ---------- menus: one at a time, hanging from the button m-<name> ----------
const MENUS = { castle: () => [...symPanel(), ...stylePanel(), ...(last?.doors.length ? [ajarRow()] : []), ...printPanel()], add: addPanel, help: helpPanel, wall: wallPanel, more: moreItems };
const ONCE = ['add', 'more'];                                      // these close when something is picked; the others stay open
function toggleMenu(k) { if (menu) { const was = menu; closeMenu(); if (was === k) return; } menu = k; if (k === 'wall') { what = 'opening'; spot ??= { ...aimAt(), auto: true }; drawSel(); } showMenu(true); }
function closeMenu(back) { const was = menu, b = was && $('m-' + was); menu = null; showMenu(); if (was === 'wall') { if (spot?.auto) spot = null; what = 'opening'; drawSel(); } if (back) b?.focus(); }
const pointAt = e => { const k = e.type === 'pointerleave' ? 'opening' : e.target.closest('button[value]')?.value || 'opening'; if (menu === 'wall' && k !== what) { what = k; drawSel(); } };   // the outline takes the shape of whatever is pointed at
for (const t of ['pointerover', 'pointerleave', 'focusin']) $('menu').addEventListener(t, pointAt);
/** fill the open menu again, keeping the keyboard where it was */
function showMenu(opened) {
  const m = $('menu'), kids = menu && $('m-' + menu) ? MENUS[menu]() : [], fields = () => [...m.querySelectorAll('button,input,select')], at = fields().indexOf(document.activeElement), top = m.scrollTop; if (!kids.length) menu = null;
  m.replaceChildren(...kids); m.hidden = !menu; for (const b of document.querySelectorAll('[id^=m-]')) b.setAttribute('aria-expanded', b.id === 'm-' + menu);
  if (!menu) return; m.setAttribute('aria-label', $('m-' + menu).textContent.replace(' ▾', '')); placeMenu(); m.scrollTop = opened ? 0 : top; if (opened) fields().find(f => !f.disabled)?.focus({ focusVisible: false }); else if (at >= 0) fields()[at]?.focus();
}
function placeMenu() {
  const b = menu && $('m-' + menu); if (!b) return; const m = $('menu'), r = b.getBoundingClientRect(), wide = b.closest('#right') ? 228 : menu === 'help' ? 330 : 256; m.style.width = wide + 'px'; m.style.maxHeight = 'none';
  const h = m.offsetHeight, below = innerHeight - r.bottom - 12, above = r.top - 12, up = h > below && above > below; m.style.maxHeight = (up ? above : below) + 'px';
  m.style.left = Math.max(8, Math.min(wide === 228 ? r.right - wide : r.left, innerWidth - wide - 8)) + 'px'; m.style.top = (up ? r.top - 4 - Math.min(h, above) : r.bottom + 4) + 'px';
}
$('m-castle').onclick = () => toggleMenu('castle'); $('m-add').onclick = () => toggleMenu('add'); $('m-help').onclick = () => toggleMenu('help'); $('undo').title = `Undo (${CMD}+Z)`; $('redo').title = `Redo (Shift+${CMD}+Z)`;
$('menu').addEventListener('click', e => { if (ONCE.includes(menu) && e.target.closest('button')) closeMenu(); });
addEventListener('pointerdown', e => { if (menu && !e.target.closest('#menu, [id^=m-]') && !(menu === 'wall' && e.target === canvas)) closeMenu(); }, true);   // picking another wall keeps the wall menu open
addEventListener('keydown', e => { if (menu && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(true); } }, true);
addEventListener('resize', placeMenu); $('picked').addEventListener('scroll', placeMenu);

/** every part, with the windows and doors of the selected ones; scrolls to a new selection */
let shown = null;
function partsList() {
  const list = $('parts'), open = new Set(chosen().map(o => isPart(o) ? o.id : o.host)), look = id => id === sel ? ' on' : also.includes(id) ? ' too' : '', top = list.scrollTop;
  list.replaceChildren(...doc.parts.flatMap(p => { const kids = doc.features.filter(f => f.host === p.id), b = btn(p.name || p.kind, e => select(p.id, e.shiftKey), { className: look(p.id) }); if (kids.length && !open.has(p.id)) b.append(el('span', { className: 'count', textContent: kids.length, title: `${kids.length} on its walls` }));
    return [b, ...(open.has(p.id) ? kids.map(f => btn(`${f.name || f.kind}, ${f.side}`, e => select(f.id, e.shiftKey), { className: 'kid' + look(f.id) })) : [])]; }));
  list.scrollTop = top; const on = list.querySelector('.on'); if (sel === shown || !on) { shown = sel; return; } shown = sel;
  const box = list.getBoundingClientRect(), r = on.getBoundingClientRect(); if (r.top < box.top || r.bottom > box.bottom) list.scrollTop += r.top - box.top - box.height / 3;
}
function rightPanel() {
  const o = find(sel); const wall = hosts().length ? [btn('Add to wall ▾', () => toggleMenu('wall'), { id: 'm-wall', className: 'wide' })] : [];
  partsList();
  $('picked').replaceChildren(...(!o ? [el('p', { className: 'dim', textContent: doc.parts.length ? 'Click a part to change it.' : 'Use Add to place the first piece.' })] : [el('h2', { textContent: also.length ? `${also.length + 1} selected` : 'Selected' }), ...wall, ...(also.length ? groupPanel() : inspector(o))]));
  nameWall(); $('m-castle').textContent = doc.sym && Object.keys(doc.sym).length ? 'Castle · symmetric ▾' : 'Castle ▾'; for (const b of $('picked').querySelectorAll('[id^=m-]')) b.setAttribute('aria-haspopup', 'dialog');
}
/** says when the open castle is an older version of a famous one */
function news() {
  const n = newer(doc), box = $('news'); box.hidden = !n; if (!n) return box.replaceChildren(); const name = n.castle.name;
  box.replaceChildren(el('span', { textContent: `There is a newer version of ${name}. ${!n.changed ? '' : n.sure ? 'Updating replaces your changes; Undo brings them back.' : 'If you changed yours, updating replaces that; Undo brings it back.'}` }),
    btn('Update', () => { const d = freshCopy(n.castle); d.style = { ...doc.style, slope: d.style.slope }; load(d); }, { className: 'main' }), btn('Keep mine', () => { keep(doc); commit(); }));
}
function panels() { if (dragging) return; leftPanel(); rightPanel(); showMenu(); news(); }

// ---------- files ----------
function give(data, name, type = 'application/octet-stream') { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
const fileName = () => (doc.name || 'castle').trim().replace(/[^\w-]+/g, '-').toLowerCase() || 'castle';
async function output(kind) {
  const { r, error } = await exporter.ask({ stone: doc.style.finish === 'stone', check: true }); if (error || !r) return note(error || 'There is nothing to export yet.');
  if (r.open || r.pieces > 1) { if (!confirm(r.open ? 'This castle is not watertight, so it may not slice correctly. Export anyway?' : `This castle is in ${r.pieces} separate pieces. Export anyway?`)) return; }
  const q = place(r, doc.style.scale), n = `${fileName()}-${doc.style.finish}-${percent(doc.style.scale)}`;
  if (kind === 'stl') give(stl(q.castle), n + '.stl'); if (kind === '3mf') give(threeMf(q.castle), n + '.3mf'); if (kind === 'p2s') give(p2s(q, doc.name, { settings, model }), n + '-P2S.3mf');
  if (r.doors.length) {                                            // their own file, so they can be another color
    const d = layDoors(r.doors), m = `${fileName()}-doors-${percent(doc.style.scale)}`; await new Promise(f => setTimeout(f, 400));
    if (kind === 'stl') give(stl(d.castle), m + '.stl'); if (kind === '3mf') give(threeMf(d.castle), m + '.3mf'); if (kind === 'p2s') give(p2s(d, doc.name + ' doors', { settings, model }, true), m + '-P2S.3mf'); note(`Two files saved: the castle, and its ${r.doors.length > 1 ? 'doors' : 'door'} to print flat.`);
  }
}
$('xstl').onclick = () => output('stl'); $('x3mf').onclick = () => output('3mf'); $('xp2s').onclick = () => output('p2s');
$('save').onclick = () => give(JSON.stringify(doc, null, 1), fileName() + '.castle.json', 'application/json'); $('open').onclick = () => $('file').click();
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.parts) || !Array.isArray(d.features)) throw 0; load({ ...emptyDoc(), ...d, style: { ...emptyDoc().style, ...d.style } }); } catch { note('That file is not a saved castle.'); } };
$('undo').onclick = () => step(undo, redo); $('redo').onclick = () => step(redo, undo); $('name').onchange = () => { doc.name = $('name').value; commit(); };
for (const b of $('finish').children) b.onclick = () => { doc.style.finish = b.dataset.v; commit(); };
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox]),select')) return; const m = e.metaKey || e.ctrlKey, o = find(sel);
  if (m && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } else if (m && e.key.toLowerCase() === 'd') { e.preventDefault(); copy(); } else if (m) return;
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); } else if (e.key === 'Escape') select(null); else if (e.key === '?') { e.preventDefault(); toggleMenu('help'); }
  else if (e.key.startsWith('Arrow') && o && !e.target.matches('input')) { e.preventDefault(); const d = e.shiftKey ? 5 : .5, x = { ArrowLeft: -d, ArrowRight: d }[e.key] || 0, y = { ArrowDown: -d, ArrowUp: d }[e.key] || 0; if ('x' in o) { for (const q of chosen()) if ('x' in q) { q.x = r1(q.x + x); q.y = r1(q.y + y); } } else { o.u = r1(o.u + x); if (typeof o.z === 'number') o.z = r1(o.z + y); limit(o); } commit(); }
});
window.castleMaker = { get doc() { return doc; }, get last() { return last; }, get sel() { return sel; }, get also() { return also; }, get stones() { return stones.remembered; }, project: (x, y, z) => { const v = v3(x, y, z).project(cam), b = canvas.getBoundingClientRect(); return [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height]; } };
commit(); frame();
