// What an opening is, and changing it into something else where it stands. An opening has a shape, or is filled with something that brings its own shape.
import { layout, openingAt, portOf, isHole, doorAt } from './layout.js';
import { addKind, addStairs, KINDS, WELL, STAIRS } from './generate.js';

export const SHAPES = [['window', 'Window'], ['slit', 'Arrow slit'], ['door', 'Doorway'], ['gate', 'Arched gate']];
export const FILLS = [['', 'Nothing'], ['swing', 'Swinging door'], ['flip', 'Flip-up panel'], ['cannon', 'Cannon']];
const STANDS = ['door', 'gate', 'swing', 'flip'];                  // these stand on the ground or a deck when they are added
const NAMES = ['Door', 'Gate', 'Deck door', 'Inner door', 'Window', 'Arrow slit', 'Cannon', 'Working door', 'Swinging door', 'Flip-up panel'], STAIRNAMES = ['Stairs', 'Stairs down'];      // names nobody typed, so they change along
const low = o => o.z === 'deck' || o.z < 3;

export const fillOf = o => o.kind === 'cannon' ? 'cannon' : o.door || '';
export const shapeOf = o => { const p = portOf(o); return low(p) ? p.arch ? 'gate' : p.w <= 2.6 ? 'slit' : 'door' : p.w <= 2.6 && p.h > p.w ? 'slit' : 'window'; };
export const kindOf = o => fillOf(o) || shapeOf(o);

/** what was used last: standing on something, higher up, and for stairs */
const recent = { low: 'door', high: 'window', stairs: 'stairs' };
export const remember = o => { if (isHole(o)) { const k = kindOf(o); recent[STANDS.includes(k) ? 'low' : 'high'] = k; } else if (o.kind === 'stairs') recent.stairs = o.down ? 'down' : 'stairs'; };
/** what the Opening and Stairs buttons add at this spot: like the selected one, else a doorway near the ground or a deck and a window higher up */
export function kindFor(doc, what, host, at, picked) {
  if (what === 'stairs') return recent.stairs; if (what !== 'opening') return what; if (picked && isHole(picked)) return kindOf(picked); if (at.z === null || at.z === undefined || !host) return recent.high;
  const L = layout(doc), a = at.side !== 'all' && openingAt(L, { kind: 'opening', host: host.id, side: at.side, u: at.u || 0, z: 'deck', w: 1, h: 1 }), over = a ? at.z - (a.z0 - a.h.base) : -9;
  return at.z < 8 || over > -1 && over < 8 ? recent.low : recent.high;
}

const before = new WeakMap();                                      // the shape an opening had before it was filled
/** take a feature out, let make() put its replacement in, and turn the old one into that. False, and nothing changed, when there is no room */
function swap(doc, o, make) {
  const at = doc.features.indexOf(o); doc.features.splice(at, 1); const q = make(); if (q) doc.features.splice(doc.features.indexOf(q), 1); doc.features.splice(at, 0, o); if (!q) return false;
  const { id, name } = o, auto = !name || [...NAMES, ...STAIRNAMES].includes(name); for (const k of Object.keys(o)) delete o[k]; Object.assign(o, q, { id, name: auto ? q.name : name }); return true;
}
/** make an opening another kind, as near as possible to where it is. Returns why not, or '' */
function turn(doc, o, kind, more) {
  const L = layout(doc), a = openingAt(L, o), host = doc.parts.find(p => p.id === o.host); if (!a) return 'it is not on a wall'; const base = a.h.base, was = low(portOf(o)), fill = ['swing', 'flip', 'cannon'].includes(kind);
  const stand = STANDS.includes(kind) && (was || !fill), h = more?.h ?? KINDS[kind]?.h ?? 0, z = !STANDS.includes(kind) && was ? a.z0 - base + 5.2 + h / 2 : stand && was ? a.z0 - base + 4 : (a.z0 + a.z1) / 2 - base;      // a doorway that turns into a window gets a sill
  const smooth = o.smooth; if (swap(doc, o, () => addKind(doc, host, o.side, kind, { u: o.u, z }, { more, stand }))) { if (o.door && smooth) o.smooth = true; return ''; }
  return kind === 'swing' || kind === 'flip' ? doorAt(L, { ...o, kind: 'opening', door: kind, w: 0, h: 0 }).why?.replace(/^a working door needs an opening.*/, '') || 'there is no room for it' : 'there is no room for it';
}
export function setShape(doc, o, shape) { if (kindOf(o) === shape) return ''; const why = turn(doc, o, shape); if (!why) remember(o); return why; }
export function setFill(doc, o, fill) {
  if (fillOf(o) === fill) return '';
  if (fill) { const was = fillOf(o) ? before.get(o) : { kind: shapeOf(o), w: o.w, h: o.h, arch: o.arch, name: o.name }, why = turn(doc, o, fill); if (!why) { if (was) before.set(o, was); remember(o); } return why; }
  const p = portOf(o), was = before.get(o), auto = NAMES.includes(o.name); before.delete(o);
  if (!was || turn(doc, o, was.kind, { w: was.w, h: was.h, arch: was.arch })) { const { id, name, host, side, u, z, w, h } = p; for (const k of Object.keys(o)) delete o[k]; Object.assign(o, { id, kind: 'opening', name, host, side, u, z, w, h, arch: false }); if (auto) o.name = KINDS[shapeOf(o)].name; }
  else if (auto) o.name = was.name; remember(o); return '';
}
/** move stairs outside or inside */
export function setInside(doc, o, down) {
  if (!!o.down === down) return ''; const host = doc.parts.find(p => p.id === o.host), { side, u, w, steep } = o;
  if (!swap(doc, o, () => addStairs(doc, host, side, { ...down ? WELL : STAIRS, w, steep }, { u }))) return down ? 'there is no room for them inside' : 'there is no room for them outside'; remember(o); return '';
}
