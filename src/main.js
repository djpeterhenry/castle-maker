import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import BuildWorker from './worker.js?worker&inline';
import settings from './p2s/project_settings.json?raw';
import model from './p2s/3dmodel.model.txt?raw';
import { W, P, PH, SIDES, clone, layout, sideOf, sideRect, grow, hits, topLen, openingAt, ladderAt } from './layout.js';
import { generate, emptyDoc, newId, placeHouse, cornerTower, addOpening, addLadder, freeSpans, GATE, DOOR, DECKDOOR, WINDOW, SLIT } from './generate.js';
import { original } from './original.js';
import { rng } from './stone.js';
import { place, stl, threeMf, p2s } from './export.js';

const $ = id => document.getElementById(id), r1 = v => Math.round(v * 10) / 10, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
const PLATE = 256, BRIM = 5;

// ---------- state ----------
let doc, gen = { seed: 1, type: 'compact', size: 2, height: 3, towers: 2, houses: 1 }, sel = null, undo = [], redo = [], saved = '', last = null;
const find = id => doc.parts.find(p => p.id === id) || doc.features.find(f => f.id === id), isPart = o => !!o && doc.parts.includes(o);
try { const s = JSON.parse(localStorage.getItem('castle')); if (s?.doc?.parts) { doc = s.doc; gen = { ...gen, ...s.gen }; } } catch { /* start fresh */ }
doc ??= original();

/** call after a finished change: records undo, saves, rebuilds */
function commit() { const now = JSON.stringify(doc); if (now !== saved) { if (saved) undo.push(saved); if (undo.length > 200) undo.shift(); redo = []; saved = now; } store(); refresh(); }
const store = () => { try { localStorage.setItem('castle', JSON.stringify({ doc, gen })); } catch { /* private window */ } };
function step(from, to) { if (!from.length) return; to.push(saved); saved = from.pop(); doc = JSON.parse(saved); if (!find(sel)) sel = null; store(); refresh(); }
function load(d) { doc = d; sel = null; commit(); frame(); }
function refresh(panel = true) { rebuild(); drawSel(); if (panel) panels(); $('name').value = doc.name; $('undo').disabled = !undo.length; $('redo').disabled = !redo.length; for (const b of $('finish').children) b.classList.toggle('on', b.dataset.v === doc.style.finish); }

// ---------- building, off the main thread ----------
const worker = new BuildWorker(), waiting = new Map(); let serial = 0, busy = false, next = false, dragging = null, stoneTimer = 0;
worker.onmessage = ({ data }) => { waiting.get(data.id)?.(data); waiting.delete(data.id); };
worker.onerror = e => { $('status').textContent = 'The 3D engine could not start: ' + e.message; };
const ask = opt => new Promise(done => { const id = ++serial; waiting.set(id, done); worker.postMessage({ id, doc: clone(doc), ...opt }); });
async function rebuild() {                                         // only ever one build at a time; the newest wins
  clearTimeout(stoneTimer); if (busy) { next = true; return; } busy = true;
  let d; do { next = false; d = await ask({ stone: false }); } while (next);
  busy = false; show(d); if (!dragging) stoneTimer = setTimeout(finish, doc.style.finish === 'stone' ? 60 : 250);
}
async function finish() {                                         // the full-quality version, with the print checks
  if (busy) return; busy = true; const d = await ask({ stone: doc.style.finish === 'stone', check: true }); busy = false;
  if (next) return rebuild(); show(d, true);
}

// ---------- 3D view ----------
const canvas = $('c'), gl = new THREE.WebGLRenderer({ canvas, antialias: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, 1, 4000);
gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.shadowMap.enabled = true;
cam.up.set(0, 0, 1);
canvas.addEventListener('pointerdown', down);                      // before the orbit controls, so a drag can claim the pointer
const orbit = new OrbitControls(cam, canvas); orbit.enableDamping = true; orbit.dampingFactor = .12; orbit.minDistance = 30; orbit.maxDistance = 1200;
const dark = matchMedia('(prefers-color-scheme: dark)'), tint = () => { scene.background = new THREE.Color(dark.matches ? '#24221f' : '#dcd6ca'); }; tint(); dark.addEventListener('change', () => { tint(); draw(); });
scene.add(new THREE.HemisphereLight('#ffffff', '#c9b9a0', 2.3));
const fill = new THREE.DirectionalLight('#ffffff', .9); cam.add(fill); scene.add(cam);   // a little light from where you stand
const sun = new THREE.DirectionalLight('#fff2dc', 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0006; sun.shadow.normalBias = .35; scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: .22 })); ground.receiveShadow = true; ground.position.z = -.05; scene.add(ground);
const plate = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#8d8371', transparent: true, opacity: .35 })); scene.add(plate);
const castle = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, flatShading: true })); castle.castShadow = castle.receiveShadow = true; scene.add(castle);
const edges = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#4a3216', transparent: true, opacity: .45 })); scene.add(edges);
const marks = new THREE.Group(); scene.add(marks);
let tags = [], faces = null, queued = false;
const draw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; const moving = orbit.update(); size(); scaleHandles(); gl.render(scene, cam); if (moving) draw(); }); } };
orbit.addEventListener('change', draw); addEventListener('resize', draw); new ResizeObserver(draw).observe($('view'));
let vw = 0, vh = 0; function size() { const w = $('view').clientWidth, h = $('view').clientHeight; if (w !== vw || h !== vh) { vw = w; vh = h; gl.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); } }

const C = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, new THREE.Color(v)]));
const COLORS = {
  smooth: C({ wall: '#cf9f66', floor: '#dcb47e', slope: '#cf9f66', roof: '#b98448', wood: '#e0bd8a', inner: '#b58a57', ground: '#c9a272', joint: '#b58a57', stone: '#cf9f66', shingle: '#b98448', gap: '#8f6433' }),
  stone: C({ wall: '#a6a7a6', floor: '#b0afaa', slope: '#a6a7a6', roof: '#9c5236', wood: '#b9874f', inner: '#8d897f', ground: '#a39a83', joint: '#6f6e6b', stone: '#a6a7a6', shingle: '#9c5236', gap: '#6b3522' }),
};
function show({ r, error }, final) {
  if (error) { $('status').replaceChildren(el('span', { className: 'bad', textContent: 'This castle could not be built: ' + error })); return; }
  castle.geometry.dispose(); edges.geometry.dispose(); castle.geometry = new THREE.BufferGeometry(); edges.geometry = new THREE.BufferGeometry();
  if (!r) { last = null; $('status').textContent = 'Nothing here yet. Add a part or generate a castle.'; draw(); return; }
  const { pos, tri, face } = r.mesh, n = tri.length, p = new Float32Array(n * 3), c = new Float32Array(n * 3), pal = COLORS[doc.style.finish] || COLORS.smooth;
  tags = r.mesh.tags; faces = face;
  for (let i = 0; i < n; i += 3) {
    for (let k = 0; k < 3; k++) for (let m = 0; m < 3; m++) p[(i + k) * 3 + m] = pos[tri[i + k] * 3 + m];
    const a = i * 3, ux = p[a + 3] - p[a], uy = p[a + 4] - p[a + 1], uz = p[a + 5] - p[a + 2], vx = p[a + 6] - p[a], vy = p[a + 7] - p[a + 1], vz = p[a + 8] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, mat = tags[face[i / 3]].mat, q = pal[mat === 'wall' && nz > .99 * Math.hypot(nx, ny, nz) ? 'floor' : mat] || pal.wall;
    for (let k = 0; k < 3; k++) { c[a + k * 3] = q.r; c[a + k * 3 + 1] = q.g; c[a + k * 3 + 2] = q.b; }
  }
  castle.geometry.setAttribute('position', new THREE.BufferAttribute(p, 3)); castle.geometry.setAttribute('color', new THREE.BufferAttribute(c, 3)); castle.geometry.computeVertexNormals();
  if (doc.style.finish !== 'stone' && !dragging) { const g = new THREE.BufferGeometry(); g.setAttribute('position', castle.geometry.attributes.position); edges.geometry = new THREE.EdgesGeometry(g, 20); }
  const mx = (r.min[0] + r.max[0]) / 2, my = (r.min[1] + r.max[1]) / 2, R = Math.max(r.max[0] - r.min[0], r.max[1] - r.min[1], r.max[2]) * .9;
  if (!dragging) {
    sun.position.set(mx - R * .9, my - R * 1.5, R * 2.1); sun.target.position.set(mx, my, 0); Object.assign(sun.shadow.camera, { left: -R * 1.3, right: R * 1.3, top: R * 1.3, bottom: -R * 1.3, near: 1, far: R * 6 }); sun.shadow.camera.updateProjectionMatrix();
    const h = PLATE / 2 / (doc.style.scale / 100), l = [[-h, -h], [h, -h], [h, h], [-h, h]]; plate.geometry.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap((a, i) => [mx + a[0], my + a[1], 0, mx + l[(i + 1) % 4][0], my + l[(i + 1) % 4][1], 0]), 3)); plate.geometry.computeBoundingSphere();
  }
  last = r; status(r, final); draw();
}
function status(r, final) {
  const k = doc.style.scale / 100, d = [0, 1, 2].map(i => (r.max[i] - r.min[i]) * k), bad = [];
  if (r.pieces > 1) bad.push(`${r.pieces} separate pieces: move them together, or add a courtyard floor`);
  if (Math.max(d[0], d[1]) + 2 * BRIM > PLATE || d[2] > PLATE) bad.push('Too big for the P2S plate');
  if (final && r.open) bad.push('Not watertight');
  for (const w of r.warnings) bad.push(w.text);
  const ok = !bad.length && final ? '  ·  one watertight piece, fits the P2S' : '';
  $('status').replaceChildren(`${d.map(v => v.toFixed(1)).join(' × ')} mm${ok}`, ...bad.map(t => el('div', { className: 'bad', textContent: t })));
}
function frame() {
  const L = layout(doc); if (!L.infos.length) return; const b = new THREE.Box3(); for (const i of L.infos) b.expandByPoint(new THREE.Vector3(i.top.x0, i.top.y0, 0)).expandByPoint(new THREE.Vector3(i.top.x1, i.top.y1, i.crown));
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()).length(), dir = new THREE.Vector3(-1, -1.25, .85).normalize(); size();
  orbit.target.copy(c); cam.position.copy(c).addScaledVector(dir, s / 2 / Math.sin(cam.fov * Math.PI / 360) / Math.min(1, cam.aspect) * 1.02); draw();
}

// ---------- selection, handles ----------
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), lineMat = new THREE.LineBasicMaterial({ color: '#e0561b', depthTest: false, transparent: true, opacity: .95 }), handleMat = new THREE.MeshBasicMaterial({ color: '#e0561b', depthTest: false, transparent: true }), ball = new THREE.SphereGeometry(1, 20, 14), tip = new THREE.ConeGeometry(1.1, 2.4, 20).rotateX(Math.PI / 2);
const boxOf = (r, z0, z1) => new THREE.Box3(v3(r.x0, r.y0, z0), v3(r.x1, r.y1, z1));
function featureBox(L, o) {
  if (o.kind === 'opening') { const a = openingAt(L, o); return a && boxOf(sideRect(a.f, a.u0, a.u1, -.3, .4), a.z0, a.z1); }
  const a = ladderAt(L, o); return a && boxOf(sideRect(a.f, o.u - 2.6, o.u + 2.6, -.5, a.run + 1), a.foot, a.top);
}
function drawSel() {
  for (const m of [...marks.children]) { marks.remove(m); if (m.isLineSegments) m.geometry.dispose(); }
  const o = find(sel); if (o) {
    const L = layout(doc), add = b => { const g = new THREE.BoxGeometry(...b.getSize(v3()).toArray()), m = new THREE.LineSegments(new THREE.EdgesGeometry(g), lineMat); g.dispose(); b.getCenter(m.position); m.renderOrder = 5; marks.add(m); };
    if (isPart(o)) {
      const i = L.parts.get(o.id); if (i) {
        add(boxOf(i.body, i.base, i.p.kind === 'tower' ? i.zb : i.z1)); if (i.p.kind === 'tower') add(boxOf(i.top, i.zb, i.crown)); else if (i.p.kind === 'house') add(boxOf(i.top, i.eave - 1, i.crown));
        const cx = (i.body.x0 + i.body.x1) / 2, cy = (i.body.y0 + i.body.y1) / 2, knob = (kind, x, y, z, up) => { const m = new THREE.Mesh(up ? tip : ball, handleMat); m.position.set(x, y, z); m.userData = { handle: kind }; m.renderOrder = 6; marks.add(m); };
        if (o.kind !== 'yard') knob('up', cx, cy, i.crown + 4, true); const z = i.base + (i.z1 - i.base) * .5;
        for (const s of o.kind === 'leanto' ? [o.side] : SIDES) { const f = sideOf(i.body, s), q = sideRect(f, 0, 0, 1.5, 1.5); knob(s, q.x0, q.y0, z); }
      }
    } else { const b = featureBox(L, o); if (b) add(b); }
  }
  $('hint').textContent = !o ? 'Click a part to select it. Drag to turn the view, right-drag to pan, scroll to zoom.' : isPart(o) ? 'Drag it to move, or pull the orange handles to resize.' : 'Drag it along the wall, or onto another wall.'; draw();
}
function scaleHandles() { for (const m of marks.children) if (m.userData.handle) m.scale.setScalar(cam.position.distanceTo(m.position) * .0085); }

// ---------- mouse ----------
const caster = new THREE.Raycaster(); let press = null;
function aim(e) { const b = canvas.getBoundingClientRect(); caster.setFromCamera({ x: (e.clientX - b.left) / b.width * 2 - 1, y: 1 - (e.clientY - b.top) / b.height * 2 }, cam); return caster.ray; }
function pick(e) {
  const ray = aim(e), L = layout(doc); let hit = caster.intersectObject(castle, false)[0], best = hit && { id: tags[faces[hit.faceIndex]]?.part, d: hit.distance, p: hit.point };
  for (const o of doc.features) { const b = featureBox(L, o), p = b && ray.intersectBox(b, v3()); if (!p) continue; const d = p.distanceTo(ray.origin); if (!best || d < best.d + .6) best = { id: o.id, d, p }; }
  return best;
}
function down(e) {
  if (e.button !== 0) return; canvas.focus?.(); document.activeElement?.blur?.(); press = { x: e.clientX, y: e.clientY };
  aim(e); const knob = caster.intersectObjects(marks.children.filter(m => m.userData.handle), false)[0], o = find(sel);
  if (knob && o) begin(e, { mode: 'handle', which: knob.object.userData.handle, at: knob.object.position.clone() });
  else { const h = pick(e); press.id = h?.id ?? null; if (h && h.id === sel && o && (isPart(o) || o.kind)) begin(e, { mode: isPart(o) ? 'move' : 'slide', at: h.p }); }
}
function begin(e, d) { orbit.enabled = false; canvas.setPointerCapture(e.pointerId); dragging = { ...d, start: clone(find(sel)), doc: clone(doc), moved: false, info: layout(doc).parts.get(sel) }; }
canvas.addEventListener('pointermove', e => {
  if (!dragging) return; if (!dragging.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return; dragging.moved = true;
  const o = find(sel), ray = aim(e); if (dragging.mode === 'move') movePart(o, ray, e.altKey); else if (dragging.mode === 'slide') slide(o, ray); else pull(o, ray);
  refresh();
});
function up(e) {
  const d = dragging; dragging = null; orbit.enabled = true;
  if (d?.moved) { commit(); return; }
  if (press && e.type === 'pointerup' && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4 && d?.mode !== 'handle') select(press.id); press = null;
}
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
function select(id) { sel = find(id) ? id : null; drawSel(); panels(); }

/** nudge a part so its walls land on nearby battlement edges or line up with nearby walls */
function snap(part, axis) {
  const L = layout(doc), i = L.parts.get(part.id), lo = axis ? 'y0' : 'x0', hi = axis ? 'y1' : 'x1'; let best = null;
  for (const j of L.infos) {
    if (j === i || j.host === i || !hits(grow(i.top, 8), j.top)) continue; const c = [j.body[lo], j.body[hi]];
    if (j.p.kind === 'tower') for (let v = j.top[lo]; v < j.top[hi]; v += P) c.push(v, v + W);
    for (const v of c) for (const m of [i.body[lo], i.body[hi]]) if (Math.abs(v - m) < 1.6 && (best === null || Math.abs(v - m) < Math.abs(best))) best = v - m;
  }
  const k = axis ? 'y' : 'x'; part[k] = r1(best === null ? Math.round(part[k] * 2) / 2 : part[k] + best);
}
function movePart(o, ray, free) {
  const q = ray.intersectPlane(new THREE.Plane(v3(0, 0, 1), -dragging.at.z), v3()); if (!q || q.distanceTo(dragging.at) > 600) return; const s = dragging.start;
  if (o.kind === 'leanto') { const ax = dragging.info.f.ax; o.u = r1(s.u + (ax ? q.x - dragging.at.x : q.y - dragging.at.y)); limit(o); return; }
  o.x = s.x + q.x - dragging.at.x; o.y = s.y + q.y - dragging.at.y; if (free) { o.x = r1(o.x); o.y = r1(o.y); } else { snap(o, 0); snap(o, 1); }
}
function slide(o, ray) {                                           // find the wall under the pointer
  const L = layout(doc); let best = null;
  for (const i of L.infos) {
    if (i.p.kind === 'yard' || (o.kind === 'ladder' && i.p.kind !== 'tower')) continue;
    for (const side of SIDES) {
      if (i.p.kind === 'leanto' && side === { N: 'S', S: 'N', E: 'W', W: 'E' }[i.p.side]) continue;
      const f = sideOf(i.body, side), n = v3(f.ax ? 0 : f.s, f.ax ? f.s : 0, 0); if (ray.direction.dot(n) >= 0) continue;
      const q = ray.intersectPlane(new THREE.Plane(n, -f.s * f.c), v3()); if (!q) continue;
      const u = (f.ax ? q.x : q.y) - f.mid, top = i.p.kind === 'tower' ? i.zb : i.z1; if (Math.abs(u) > f.len / 2 || q.z < i.base - 1 || q.z > top) continue;
      const d = q.distanceTo(ray.origin); if (!best || d < best.d) best = { d, i, side, u, z: q.z, f };
    }
  }
  if (!best) return; const { i, side, u, z } = best; o.host = i.p.id; o.side = side;
  if (o.kind === 'ladder') { const n = side === 'N' || side === 'S' ? i.p.nx : i.p.ny, c = (n - 1) / 2; o.u = r1((clamp(Math.round(u / P + c), 1, n - 2) - c) * P); return; }
  o.u = Math.abs(u) < 1.2 ? 0 : Math.round(u * 2) / 2; o.z = 'deck'; limit(o); const a = openingAt(layout(doc), o);
  if (a && Math.abs(a.z0 + o.h / 2 - z) < o.h * .7) return;
  const v = z - i.base - o.h / 2; o.z = v < 3 ? 0 : r1(Math.round(v * 2) / 2); limit(o);
}
function pull(o, ray) {
  const w = dragging.which, at = dragging.at, s = dragging.start, i = dragging.info, dir = w === 'up' ? v3(0, 0, 1) : w === 'E' ? v3(1, 0, 0) : w === 'W' ? v3(-1, 0, 0) : w === 'N' ? v3(0, 1, 0) : v3(0, -1, 0);
  const a = dir, b = ray.direction, r = at.clone().sub(ray.origin), ab = a.dot(b), den = 1 - ab * ab; if (den < 1e-3) return;
  const t = (ab * b.dot(r) - a.dot(r)) / den;                      // how far along the handle's line the pointer is
  if (w === 'up') { if (o.kind === 'tower') setTop(o, Math.round(s.deck + t)); else if (o.kind === 'house') o.height = Math.round(s.height + t); else o.h = Math.round(s.h + t); }
  else if (o.kind === 'leanto') o.d = r1(Math.round((s.d + t) * 2) / 2);
  else if (o.kind === 'tower') { const k = w === 'E' || w === 'W' ? 'nx' : 'ny'; o[k] = clamp(s[k] + Math.round(t / P), 3, 36); if (w === 'W') o.x = r1(s.x - (o.nx - s.nx) * P); if (w === 'S') o.y = r1(s.y - (o.ny - s.ny) * P); }
  else { const k = w === 'E' || w === 'W' ? 'w' : 'd'; o[k] = r1(Math.max(8, Math.round((s[k] + t) * 2) / 2)); if (w === 'W') o.x = r1(s.x - (o.w - s.w)); if (w === 'S') o.y = r1(s.y - (o.d - s.d)); }
  limit(o);
}
/** change a tower's height and take whatever stands on it along */
function setTop(o, deck) { const was = o.deck; o.deck = clamp(deck, layout(doc).parts.get(o.id).base + 8, 240); for (const q of doc.parts) if (q.base === o.id) { if (q.kind === 'tower') setTop(q, r1(q.deck + o.deck - was)); else q.height = r1(q.height + o.deck - was); } }
/** keep sizes buildable */
function limit(o) {
  const L = layout(doc);
  if (o.kind === 'tower') { o.nx = clamp(Math.round(o.nx), 3, 36); o.ny = clamp(Math.round(o.ny), 3, 36); o.overhang = clamp(o.overhang, 0, Math.min(6, (topLen(Math.min(o.nx, o.ny)) - 6) / 2)); }
  else if (o.kind === 'house') { o.w = clamp(o.w, 8, 120); o.d = clamp(o.d, 8, 120); o.height = clamp(o.height, L.parts.get(o.id).base + (o.ridge === 'x' ? o.d : o.w) / 2 + 12, 245); }
  else if (o.kind === 'yard') { o.w = clamp(o.w, 8, 246); o.d = clamp(o.d, 8, 246); o.h = clamp(o.h, .8, 6); }
  else if (o.kind === 'leanto') { const h = L.parts.get(o.host); if (!h) return; const len = sideOf(h.body, o.side).len; o.w = r1(clamp(o.w, 6, len)); o.u = r1(clamp(o.u, -(len - o.w) / 2, (len - o.w) / 2)); o.d = clamp(o.d, 4, 30); o.h = r1(clamp(o.h, o.d * .64 + 6, h.z1 - h.base - 3)); }
  else if (o.kind === 'opening') { const h = L.parts.get(o.host); if (!h) return; const len = sideOf(h.body, o.side).len; o.w = r1(clamp(o.w, 1, Math.max(1, len - 5.6))); const m = Math.max(0, (len - o.w) / 2 - 2.8); o.u = r1(clamp(o.u, -m, m)); const top = (h.p.kind === 'tower' ? h.zb : h.z1) - h.base; o.h = r1(clamp(o.h, 1, top - 2)); if (o.z !== 'deck') o.z = r1(clamp(o.z, 0, Math.max(0, top - o.h - 1.5))); }
}

// ---------- adding, copying, removing ----------
const facing = () => { const d = cam.position.clone().sub(orbit.target), v = { E: d.x, W: -d.x, N: d.y, S: -d.y }; return [...SIDES].sort((a, b) => v[b] - v[a]); };
const hostFor = ok => { const o = find(sel), h = o && (isPart(o) ? o : find(o.host)); return h && ok(h) ? h : doc.parts.filter(ok).sort((a, b) => (b.nx * b.ny || 0) - (a.nx * a.ny || 0))[0]; };
function beside(w, d) { const L = layout(doc), x = L.infos.length ? Math.max(...L.infos.map(i => i.top.x1)) + 6 : -w / 2, y = L.infos.length ? (Math.min(...L.infos.map(i => i.top.y0)) + Math.max(...L.infos.map(i => i.top.y1)) - d) / 2 : -d / 2; return { x: r1(x), y: r1(y) }; }
function add(what) {
  const R = rng(Math.random() * 1e9), isT = p => p.kind === 'tower', open = p => p.kind !== 'yard', id = newId(doc); let o = null;
  const part = p => { doc.parts.push(p); return p; };
  if (what === 'tower') { const h = hostFor(p => isT(p) && p.nx > 4 && p.ny > 4); if (h) for (const [x, y] of facing().slice(0, 2).includes('S') ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if ((o = cornerTower(doc, h, x, y, R, 24))) break; o ??= part({ id, kind: 'tower', name: 'Tower', ...beside(17, 17), base: 0, nx: 5, ny: 5, overhang: 4, deck: 56, hatch: 'N' }); }
  if (what === 'block') o = part({ id, kind: 'tower', name: 'Block', ...beside(32, 32), base: 0, nx: 7, ny: 7, overhang: 3.6, deck: 36, hatch: null });
  if (what === 'wall') {
    const h = hostFor(isT); if (h) for (const s of facing()) { const L = layout(doc), f = sideOf(L.parts.get(h.id).body, s), r = sideRect(f, -7.6, 7.6, -9.2, topLen(9) - 9.2), q = sideRect(f, -7, 7, 1, topLen(9) - 9.2); if (L.infos.some(j => j.p.id !== h.id && j.p.kind !== 'yard' && hits(q, j.body))) continue; o = part({ id, kind: 'tower', name: 'Wall', x: r1(r.x0 + 3.6), y: r1(r.y0 + 3.6), base: 0, nx: f.ax ? 3 : 9, ny: f.ax ? 9 : 3, overhang: 3.6, deck: Math.max(12, Math.min(26, h.deck - 12)), hatch: null }); break; }
    o ??= part({ id, kind: 'tower', name: 'Wall', ...beside(44, 8), base: 0, nx: 9, ny: 3, overhang: 3.6, deck: 26, hatch: null });
  }
  if (what === 'house') { const h = hostFor(isT); if (h) for (const s of facing()) if ((o = placeHouse(doc, h.id, s, R, { len: 22, rise: 32 }))) { addOpening(doc, o, { N: 'S', S: 'N', E: 'W', W: 'E' }[s], { ...DECKDOOR }); break; } o ??= part({ id, kind: 'house', name: 'House', ...beside(23, 16), base: 0, w: 23, d: 16, height: 40, ridge: 'x', floor: null, hatch: null }); }
  if (what === 'leanto') { const h = hostFor(p => p.kind === 'house') || hostFor(isT); if (!h) return; const L = layout(doc), i = L.parts.get(h.id), s = facing().find(q => { const f = freeSpans(L, i, q, 0, 25, 8, 0)[0]; return f && f[1] - f[0] > sideOf(i.body, q).len - 1; }) || facing()[0]; o = part({ id, kind: 'leanto', name: 'Lean-to', host: h.id, side: s, u: 0, w: r1(sideOf(i.body, s).len), d: 7.2, h: 24 }); }
  if (what === 'yard') { const L = layout(doc); if (!L.infos.length) return; const b = f => L.infos.map(i => i.body[f]), x = Math.min(...b('x0')) + 3, y = Math.min(...b('y0')) + 3; o = part({ id, kind: 'yard', name: 'Courtyard floor', x: r1(x), y: r1(y), w: r1(Math.max(...b('x1')) - 3 - x), d: r1(Math.max(...b('y1')) - 3 - y), h: 1.6 }); }
  const K = { gate: GATE, door: DOOR, deckdoor: DECKDOOR, window: WINDOW, slit: SLIT }[what];
  if (K) { const h = hostFor(open); if (!h) return; for (const s of facing()) if ((o = addOpening(doc, h, s, { ...K }))) break; if (!o && K.z === 'deck') return note('There is no deck next to that part for a door to open onto.'); if (!o) { o = { id: newId(doc), kind: 'opening', host: h.id, side: facing()[0], ...K, u: 0 }; doc.features.push(o); } }
  if (what === 'ladder') { const h = hostFor(isT); if (h) o = addLadder(doc, h, R, { sides: facing() }) || addLadder(doc, h, R, { ground: true, sides: facing() }); if (!o) return note('There is no clear spot for a ladder on that tower.'); }
  if (o) { sel = o.id; limit(o); commit(); }
}
let noteTimer; function note(t) { $('hint').textContent = t; clearTimeout(noteTimer); noteTimer = setTimeout(drawSel, 4000); }
function remove() {
  const o = find(sel); if (!o) return; const gone = new Set([o.id]); for (let k = 0; k < 3; k++) for (const p of doc.parts) if (gone.has(p.host)) gone.add(p.id);
  for (const p of doc.parts) if (gone.has(p.base)) p.base = 0;
  doc.parts = doc.parts.filter(p => !gone.has(p.id)); doc.features = doc.features.filter(f => !gone.has(f.id) && !gone.has(f.host)); sel = null; commit();
}
function copy() {
  const o = find(sel); if (!o) return; const ids = new Map(), dup = q => { const c = { ...clone(q), id: newId(doc) }; ids.set(q.id, c.id); (isPart(q) ? doc.parts : doc.features).push(c); return c; }, c = dup(o);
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

function runGen() { const g = generate(gen, { finish: doc.style.finish, slope: doc.style.slope, scale: doc.style.scale }); load(g); }
function leftPanel() {
  const live = (k, label, min, max) => { const s = slider(label, gen[k], min, max, 1, v => { gen[k] = clamp(Math.round(v), k === 'seed' ? 0 : min, k === 'seed' ? 1e9 : max); }); for (const i of s.querySelectorAll('input')) { const f = i.onchange; i.onchange = () => { if (i.type === 'number' && i.value !== '') gen[k] = clamp(Math.round(+i.value), min, max); runGen(); }; void f; } return s; };
  const seed = el('input', { type: 'number', value: gen.seed, id: 'seed', min: 0 }); seed.onchange = () => { gen.seed = Math.abs(Math.round(+seed.value)) || 1; runGen(); };
  $('left').replaceChildren(
    el('h2', { textContent: 'Generate' }), seg(gen.type, [['compact', 'Compact'], ['courtyard', 'Courtyard']], k => { gen.type = k; runGen(); }),
    live('size', 'Size', 1, 5), live('height', 'Height', 1, 5), ...(gen.type === 'compact' ? [live('towers', 'Towers', 0, 4)] : []), live('houses', 'Houses', 0, 4), row('Seed', seed, 'seed'),
    btn('New castle', () => { gen.seed = 1 + Math.floor(Math.random() * 99999); runGen(); }, { className: 'main wide' }),
    btn('Surprise me', () => { const r = (a, b) => a + Math.floor(Math.random() * (b - a + 1)); gen = { seed: r(1, 99999), type: Math.random() < .5 ? 'compact' : 'courtyard', size: r(1, 5), height: r(1, 5), towers: r(1, 4), houses: r(0, 3) }; runGen(); }, { className: 'wide' }),
    btn('Your original castle', () => { const d = original(); d.style = { ...d.style, finish: doc.style.finish }; load(d); }, { className: 'wide' }), btn('Start empty', () => load(emptyDoc({ finish: doc.style.finish })), { className: 'wide' }),
    el('h2', { textContent: 'Add' }), el('div', { className: 'grid' }, ...[['tower', 'Tower'], ['block', 'Block'], ['wall', 'Wall'], ['house', 'House'], ['leanto', 'Lean-to'], ['yard', 'Yard floor'], ['gate', 'Gate'], ['door', 'Door'], ['deckdoor', 'Deck door'], ['window', 'Window'], ['slit', 'Arrow slit'], ['ladder', 'Ladder']].map(([k, t]) => btn(t, () => add(k)))),
    el('p', { className: 'dim', textContent: 'New pieces join the selected part, on the side facing you.' }));
}
const SIDE_NAMES = [['N', 'North'], ['E', 'East'], ['S', 'South'], ['W', 'West']];
function inspector(o) {
  const set = k => v => { o[k] = v; limit(o); refresh(false); }, L = layout(doc), i = L.parts.get(o.id), out = [];
  const nm = el('input', { type: 'text', value: o.name || '', id: 'pname' }); nm.onchange = () => { o.name = nm.value; commit(); }; out.push(row('Name', nm, 'pname'));
  const hatch = () => choose('Hatch and inside ladder', o.hatch || '', [['', 'None'], ...SIDE_NAMES], v => { o.hatch = v || null; });
  const stands = () => choose('Stands on', String(o.base || ''), [['', 'Ground'], ...doc.parts.filter(p => p.kind === 'tower' && p.id !== o.id && p.base !== o.id).map(p => [p.id, p.name + ' deck'])], v => { const was = i.base; o.base = v || 0; const d = layout(doc).parts.get(o.id).base - was; if (o.kind === 'tower') setTop(o, r1(o.deck + d)); else o.height = r1(o.height + d); });
  if (o.kind === 'tower') out.push(slider('Blocks east', o.nx, 3, 24, 1, set('nx')), slider('Blocks north', o.ny, 3, 24, 1, set('ny')), slider('Deck height', o.deck, 10, 130, 1, v => { setTop(o, v); refresh(false); }), slider('Overhang', o.overhang, 0, 6, .2, set('overhang')), stands(), hatch());
  if (o.kind === 'house') out.push(slider('Width', o.w, 8, 60, .5, set('w')), slider('Depth', o.d, 8, 60, .5, set('d')), slider('Height', o.height, 20, 140, 1, set('height')), choose('Roof ridge', o.ridge, [['x', 'East to west'], ['y', 'North to south']], v => { o.ridge = v; limit(o); }), check('Upper room level with deck', o.floor === 'deck', v => { o.floor = v ? 'deck' : null; }), stands(), hatch());
  if (o.kind === 'leanto') out.push(choose('Side', o.side, SIDE_NAMES, v => { o.side = v; limit(o); }), slider('Position', o.u, -30, 30, .5, set('u')), slider('Width', o.w, 6, 60, .5, set('w')), slider('Depth', o.d, 4, 24, .2, set('d')), slider('Height', o.h, 10, 60, .5, set('h')));
  if (o.kind === 'yard') out.push(slider('Width', o.w, 8, 240, .5, set('w')), slider('Depth', o.d, 8, 240, .5, set('d')), slider('Thickness', o.h, .8, 6, .2, set('h')));
  if (o.kind === 'opening') { const h = L.parts.get(o.host), a = openingAt(L, o); out.push(choose('Side', o.side, SIDE_NAMES, v => { o.side = v; limit(o); }), slider('Position', o.u, -40, 40, .5, set('u')), check('At deck level', o.z === 'deck', v => { o.z = v ? 'deck' : r1(a ? a.z0 - h.base : 0); limit(o); }), ...(o.z === 'deck' ? [] : [slider('Height up', o.z, 0, 100, .5, set('z'))]), slider('Width', o.w, 1, 24, .2, set('w')), slider('Height', o.h, 1, 40, .2, set('h')), check('Arched', !!o.arch, v => { o.arch = v; })); }
  if (o.kind === 'ladder') out.push(choose('Side', o.side, SIDE_NAMES, v => { o.side = v; o.u = 0; }), slider('Position', o.u, -40, 40, .5, v => { const h = find(o.host), n = o.side === 'N' || o.side === 'S' ? h.nx : h.ny, m = (n - 1) / 2 * P - 3; o.u = r1(clamp(v, -m, m)); refresh(false); }));
  out.push(el('div', { className: 'grid', style: 'margin-top:10px' }, btn('Duplicate', copy), btn('Delete', remove))); return out;
}
function rightPanel() {
  const o = find(sel), list = el('div', { className: 'list' }); let n = 0;
  for (const p of doc.parts) { list.append(btn(p.name || p.kind, () => select(p.id), { className: p.id === sel ? 'on' : '' })); for (const f of doc.features) if (f.host === p.id) { n++; list.append(btn(`${f.name || f.kind}, ${f.side}`, () => select(f.id), { className: 'kid' + (f.id === sel ? ' on' : '') })); } } void n;
  $('right').replaceChildren(...(o ? [el('h2', { textContent: 'Selected' }), ...inspector(o)] : []), el('h2', { textContent: 'Print' }),
    slider('Scale %', doc.style.scale, 50, 200, 1, v => { doc.style.scale = clamp(v, 20, 400); if (last) status(last); }), check('Sloped overhangs', doc.style.slope, v => { doc.style.slope = v; }), el('p', { className: 'dim', textContent: 'Sloped overhangs need less support under the battlements.' }),
    ...(doc.style.finish === 'stone' ? [check('Shingled roofs', doc.style.shingles !== false, v => { doc.style.shingles = v; }), btn('Reshuffle the stones', () => { doc.style.seed = 1 + Math.floor(Math.random() * 9999); commit(); }, { className: 'wide' })] : []), el('h2', { textContent: 'Parts' }), list);
}
function panels() { if (dragging) { return; } leftPanel(); rightPanel(); }

// ---------- files ----------
function give(data, name, type = 'application/octet-stream') { const a = el('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); }
const fileName = () => (doc.name || 'castle').trim().replace(/[^\w-]+/g, '-').toLowerCase() || 'castle';
async function output(kind) {
  const { r, error } = await ask({ stone: doc.style.finish === 'stone', check: true }); if (error || !r) return note(error || 'There is nothing to export yet.');
  if (r.open || r.pieces > 1) { if (!confirm(r.open ? 'This castle is not watertight, so it may not slice correctly. Export anyway?' : `This castle is in ${r.pieces} separate pieces. Export anyway?`)) return; }
  const q = place(r, doc.style.scale), n = `${fileName()}-${doc.style.finish}-${doc.style.scale}`;
  if (kind === 'stl') give(stl(q.castle), n + '.stl'); if (kind === '3mf') give(threeMf(q.castle), n + '.3mf'); if (kind === 'p2s') give(p2s(q, doc.name, { settings, model }), n + '-P2S.3mf');
}
$('xstl').onclick = () => output('stl'); $('x3mf').onclick = () => output('3mf'); $('xp2s').onclick = () => output('p2s');
$('save').onclick = () => give(JSON.stringify(doc, null, 1), fileName() + '.castle.json', 'application/json'); $('open').onclick = () => $('file').click();
$('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()); if (!Array.isArray(d.parts) || !Array.isArray(d.features)) throw 0; load({ ...emptyDoc(), ...d, style: { ...emptyDoc().style, ...d.style } }); } catch { note('That file is not a saved castle.'); } };
$('undo').onclick = () => step(undo, redo); $('redo').onclick = () => step(redo, undo); $('name').onchange = () => { doc.name = $('name').value; commit(); };
for (const b of $('finish').children) b.onclick = () => { doc.style.finish = b.dataset.v; commit(); };
addEventListener('keydown', e => {
  if (e.target.matches('input:not([type=range]):not([type=checkbox]),select')) return; const m = e.metaKey || e.ctrlKey, o = find(sel);
  if (m && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? step(redo, undo) : step(undo, redo); } else if (m && e.key.toLowerCase() === 'd') { e.preventDefault(); copy(); } else if (m) return;
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); } else if (e.key === 'Escape') select(null);
  else if (e.key.startsWith('Arrow') && o && !e.target.matches('input')) { e.preventDefault(); const d = e.shiftKey ? 5 : .5, x = { ArrowLeft: -d, ArrowRight: d }[e.key] || 0, y = { ArrowDown: -d, ArrowUp: d }[e.key] || 0; if ('x' in o) { o.x = r1(o.x + x); o.y = r1(o.y + y); } else { o.u = r1(o.u + x); if (typeof o.z === 'number') o.z = r1(o.z + y); limit(o); } commit(); }
});
window.castleMaker = { get doc() { return doc; }, get last() { return last; }, get sel() { return sel; }, project: (x, y, z) => { const v = v3(x, y, z).project(cam), b = canvas.getBoundingClientRect(); return [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height]; } };
commit(); frame();
