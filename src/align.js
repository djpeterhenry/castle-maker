// Symmetry, matching and alignment. All of it edits the parts list; nothing here needs the 3D engine.
import { P, W, SIDES, clone, layout, hits, grow, topLen, isHole } from './layout.js';
const r2 = v => Math.round(v * 100) / 100;
const AX = { x: { lo: 'x0', hi: 'x1', k: 'x', flip: { E: 'W', W: 'E' }, mark: '~' }, y: { lo: 'y0', hi: 'y1', k: 'y', flip: { N: 'S', S: 'N' }, mark: '^' } };
const along = (axis, side) => (axis === 'x') === (side === 'N' || side === 'S');      // does u run along this axis on that side?
export const mid = (i, axis) => (i.body[AX[axis].lo] + i.body[AX[axis].hi]) / 2;
export const free = p => p.kind !== 'leanto';                      // has a position of its own

/** the other half's id; doing it twice gives the first one back */
export function twin(id, axis) { const has = { '~': id.includes('~'), '^': id.includes('^') }, m = AX[axis].mark; has[m] = !has[m]; return id.replace(/[~^]/g, '') + (has['~'] ? '~' : '') + (has['^'] ? '^' : ''); }

/** the line a castle is most naturally symmetric about: middle of the courtyard, or of the biggest part */
export function centerLine(doc, axis) {
  const L = layout(doc), a = L.infos.filter(i => free(i.p)); if (!a.length) return 0;
  const size = i => (i.p.kind === 'yard' ? 1e6 : 0) + (i.body.x1 - i.body.x0) * (i.body.y1 - i.body.y0); return r2(mid(a.reduce((p, q) => size(q) > size(p) ? q : p), axis));
}
/** -1 low side, 0 on the line, 1 high side */
export function halfOf(doc, o, axis, c, L = layout(doc), tol = 1.6) {
  const of = (h, side, u) => { const s = halfOf(doc, h, axis, c, L, tol); if (s) return s; if (along(axis, side)) return Math.abs(u) < tol ? 0 : Math.sign(u); return side === 'E' || side === 'N' ? 1 : -1; };
  if (o.host) { const h = doc.parts.find(p => p.id === o.host); return h ? of(h, o.side, o.u) : 0; }
  const d = mid(L.parts.get(o.id), axis) - c; return Math.abs(d) < tol ? 0 : Math.sign(d);
}
function flip(o, axis, c, L, hostStays) {
  const a = AX[axis], q = clone(o);
  if (q.side) { if (along(axis, q.side)) { q.u = r2(-q.u); if (q.way) q.way = -q.way; if (q.hinge) q.hinge = -q.hinge; } else q.side = a.flip[q.side]; }
  if (q.hatch && a.flip[q.hatch]) q.hatch = a.flip[q.hatch];
  if (q.host && !hostStays(q.host)) q.host = twin(q.host, axis);
  if (typeof q.base === 'string' && !hostStays(q.base)) q.base = twin(q.base, axis);
  if (o.x !== undefined) { const b = L.parts.get(o.id).body; q[a.k] = r2(2 * c - b[a.hi]); }
  return q;
}
/**
 * Make one half of the castle a mirror image of the other. from: -1 copies the low (west/south) half, 1 the high half.
 * tidy: parts that straddle the line are centered on it instead of being doubled up.
 */
export function symmetrize(doc, axis, c, from = -1, { tidy = false } = {}) {
  const L = layout(doc), a = AX[axis], half = new Map(), out = clone(doc); out.parts = []; out.features = [];
  for (const p of doc.parts) {
    let h = halfOf(doc, p, axis, c, L); const i = L.parts.get(p.id);
    if (tidy && h && free(p) && i.body[a.lo] < c - .5 && i.body[a.hi] > c + .5) h = 0;
    half.set(p.id, h);
  }
  const stays = id => half.get(id) === 0, same = new Set();
  const put = (list, o, h, place) => {
    if (h === 0) { if (same.has(twin(o.id, axis))) return; same.add(o.id); const q = clone(o); place(q); list.push(q); }
    else if (h === from) list.push(clone(o), { ...flip(o, axis, c, L, stays), id: twin(o.id, axis) });
  };
  for (const p of doc.parts) {
    if (p.host && !half.has(p.host)) continue;
    if (p.host && half.get(p.host) && half.get(p.host) !== from) continue;
    put(out.parts, p, half.get(p.id), q => { if (free(q)) { const i = L.parts.get(p.id); q[a.k] = r2(c - (i.body[a.hi] - i.body[a.lo]) / 2); } else if (along(axis, q.side)) q.u = 0; });
  }
  const kept = new Set(out.parts.map(p => p.id));
  for (const f of doc.features) {
    let h = half.get(f.host); if (h === undefined) continue;
    if (h === 0) { h = halfOf(doc, { ...f }, axis, c, L); if (h && along(axis, f.side) && Math.abs(f.u) < (f.kind === 'ladder' ? 3.2 : (f.kind === 'cannon' ? f.r + 1.3 : f.w / 2) + 1)) h = 0; }
    put(out.features, f, h, q => { if (along(axis, q.side)) q.u = 0; });
  }
  out.features = out.features.filter(f => kept.has(f.host)); for (const p of out.parts) if (typeof p.base === 'string' && !kept.has(p.base)) p.base = 0;
  return out;
}
/** copies of some parts (with their doors, lean-tos and ladders) on the other side of a line; returns the new ids */
export function mirrorCopy(doc, ids, axis, c, newId) {
  const L = layout(doc), map = new Map(), add = (o, list) => { const q = flip(o, axis, c, L, () => true); q.id = newId(doc); map.set(o.id, q.id); if (q.host && map.has(q.host)) q.host = map.get(q.host); if (map.has(q.base)) q.base = map.get(q.base); delete q.link; list.push(q); };
  const first = doc.parts.filter(p => ids.includes(p.id)); for (const p of first) add(p, doc.parts);
  for (const p of doc.parts.filter(p => p.host && map.has(p.host) && !map.has(p.id))) add(p, doc.parts);
  for (const f of doc.features.filter(f => map.has(f.host))) add(f, doc.features);
  return first.map(p => map.get(p.id));
}

/** change a tower's deck height, or a house's height, and take whatever stands on it along */
export function setTop(doc, o, deck) {
  const key = p => p.kind === 'house' ? 'height' : 'deck', k = key(o), was = o[k], i = layout(doc).parts.get(o.id);
  o[k] = Math.min(k === 'height' ? 245 : 240, Math.max(i.base + (k === 'height' ? i.rise + (o.solid ? .5 : 12) : 8), r2(deck)));
  const by = o[k] - was, carry = id => { for (const q of doc.parts) if (q.base === id && q.kind !== 'leanto') { q[key(q)] = r2(q[key(q)] + by); carry(q.id); } }; carry(o.id);
}
const SHAPE = { tower: ['nx', 'ny', 'overhang', 'round'], house: ['w', 'd', 'ridge', 'pitch', 'eaves'], yard: ['w', 'd', 'h'], leanto: ['w', 'd'], opening: ['w', 'h', 'arch', 'door'], cannon: ['r'], stairs: ['w', 'steep'] };
/** give the other parts the key part's size, height or windows. Parts stay centered where they are. */
export function match(doc, key, others, what) {
  for (const o of others) {
    if (o === key) continue;
    if (what === 'size' && o.kind === key.kind && SHAPE[o.kind]) {
      const b = free(o) && 'x' in o ? layout(doc).parts.get(o.id) : null, cx = b && mid(b, 'x'), cy = b && mid(b, 'y');
      for (const k of SHAPE[o.kind]) o[k] = key[k];
      if (b) { const n = layout(doc).parts.get(o.id).body; o.x = r2(cx - (n.x1 - n.x0) / 2); o.y = r2(cy - (n.y1 - n.y0) / 2); }
    }
    if (what === 'height') {
      const L = layout(doc), k = L.parts.get(key.id), i = L.parts.get(o.id);
      if (isHole(o)) { if (isHole(key)) o.z = key.z; } else if (!k || !i) continue;
      else if (o.kind === 'tower') setTop(doc, o, key.kind === 'tower' ? key.deck : o.deck + k.crown - i.crown);
      else if (o.kind === 'house') o.height = r2(k.crown); else if (o.kind === 'leanto' && key.kind === 'leanto') o.h = key.h;
    }
    if (what === 'openings' && doc.parts.includes(o)) {            // its own deck doors and ladders stay: they depend on the neighbors
      doc.features = doc.features.filter(f => !(f.host === o.id && isHole(f) && f.z !== 'deck'));
      const used = new Set(doc.features.map(f => f.id)); let n = 1;
      for (const f of doc.features.filter(f => f.host === key.id && isHole(f) && f.z !== 'deck')) { while (used.has('m' + n)) n++; used.add('m' + n); doc.features.push({ ...clone(f), id: 'm' + n, host: o.id }); }
    }
  }
}
/** linked parts share their size and height */
export function syncLinks(doc, o) { if (!o?.link) return; const g = doc.parts.filter(p => p.link === o.link && p !== o && p.kind === o.kind); match(doc, o, g, 'size'); match(doc, o, g, 'height'); }

/** line parts up with the key part. how: -1 low edges, 0 centers, 1 high edges */
export function alignTo(doc, key, others, axis, how) {
  const L = layout(doc), a = AX[axis], k = L.parts.get(key.id), at = i => how < 0 ? i.body[a.lo] : how > 0 ? i.body[a.hi] : mid(i, axis); if (!k) return;
  for (const o of others) if (o !== key && free(o) && L.parts.has(o.id)) o[a.k] = r2(o[a.k] + at(k) - at(L.parts.get(o.id)));
}
/** equal gaps between parts (or openings on one wall); the outermost two stay put */
export function spread(doc, items, axis) {
  if (items.length < 3) return;
  if (isHole(items[0])) { const s = [...items].sort((a, b) => a.u - b.u), d = (s.at(-1).u - s[0].u) / (s.length - 1); s.forEach((o, i) => { o.u = r2(s[0].u + d * i); }); return; }
  const L = layout(doc), a = AX[axis], s = items.filter(free).map(o => ({ o, i: L.parts.get(o.id) })).sort((p, q) => mid(p.i, axis) - mid(q.i, axis)), len = q => q.i.body[a.hi] - q.i.body[a.lo];
  if (s.length < 3) return; const gap = (s.at(-1).i.body[a.lo] - s[0].i.body[a.hi] - s.slice(1, -1).reduce((t, q) => t + len(q), 0)) / (s.length - 1);
  let at = s[0].i.body[a.hi]; for (const q of s.slice(1, -1)) { q.o[a.k] = r2(q.o[a.k] + at + gap - q.i.body[a.lo]); at += gap + len(q); }
}

/** drop parts that don't touch the rest, and anything attached to them */
export function dropLoose(doc) {
  const L = layout(doc), all = L.infos; if (!all.length) return doc;
  const touch = (a, b) => (a.host === b || b.host === a) || (hits(grow(a.body, .1), b.body, -.05) && a.base <= b.z1 + .1 && b.base <= a.z1 + .1) || (b.p.kind === 'tower' && hits(a.body, b.top, .2) && Math.min(over(a.body, b.body, 'x'), over(a.body, b.body, 'y')) > -b.p.overhang && Math.max(over(a.body, b.body, 'x'), over(a.body, b.body, 'y')) > 1);
  const over = (a, b, k) => Math.min(a[k + '1'], b[k + '1']) - Math.max(a[k + '0'], b[k + '0']);
  const seen = new Set([all[0]]), todo = [all[0]]; while (todo.length) { const a = todo.pop(); for (const b of all) if (!seen.has(b) && (touch(a, b) || touch(b, a))) { seen.add(b); todo.push(b); } }
  const ok = new Set([...seen].map(i => i.p.id)); doc.parts = doc.parts.filter(p => ok.has(p.id)); doc.features = doc.features.filter(f => ok.has(f.host)); return doc;
}

/** where a dragged part should land: battlement edges nearby, then edges and middles of anything. Returns {shift, line} or null */
export function snapTo(doc, part, axis, extra = []) {
  const L = layout(doc), i = L.parts.get(part.id), a = AX[axis], lo = i.body[a.lo], hi = i.body[a.hi], m = (lo + hi) / 2; let best = null;
  const tryAt = (v, from, reach, line) => { const d = v - from, w = Math.abs(d) + (line ? .25 : 0); if (Math.abs(d) < reach && (!best || w < best.w)) best = { w, shift: d, line: line ? v : null }; };
  for (const j of L.infos) {
    if (j === i || j.host === i || !free(j.p)) continue;
    if (j.p.kind === 'tower' && hits(grow(i.top, 8), j.top)) for (let v = j.top[a.lo]; v < j.top[a.hi]; v += P) for (const q of [v, v + W]) { tryAt(q, lo, 1.6); tryAt(q, hi, 1.6); }
    for (const v of [j.body[a.lo], j.body[a.hi]]) { tryAt(v, lo, 1.2, true); tryAt(v, hi, 1.2, true); } tryAt(mid(j, axis), m, 1.2, true);
  }
  for (const v of extra) tryAt(v, m, 1.6, true); return best;
}
export { SIDES, topLen };
