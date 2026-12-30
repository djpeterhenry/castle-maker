// STL, plain 3MF, and a ready-to-slice Bambu Studio project for the P2S
import { zipSync, strToU8 } from 'fflate';
import { weld } from './solid.js';

/** scaled, centered on the plate and joined up; every mesh gets the same shift */
export function place(res, scale) {
  const k = scale / 100, cx = (res.min[0] + res.max[0]) / 2, cy = (res.min[1] + res.max[1]) / 2, z = res.min[2];
  const f = m => { const pos = new Float32Array(m.pos.length); for (let i = 0; i < pos.length; i += 3) { pos[i] = (m.pos[i] - cx) * k; pos[i + 1] = (m.pos[i + 1] - cy) * k; pos[i + 2] = (m.pos[i + 2] - z) * k; } return weld({ pos, tri: m.tri }); };
  return { castle: f(res.mesh), blockers: res.blockers.map(f), props: (res.props || []).map(f) };
}
/** all the working doors side by side, flat, ready to print. They are real mm already, so they are never scaled */
export function layDoors(doors) {
  const items = doors.map(d => { const lo = [1e9, 1e9], hi = [-1e9, -1e9]; for (let i = 0; i < d.flat.pos.length; i++) if (i % 3 < 2) { lo[i % 3] = Math.min(lo[i % 3], d.flat.pos[i]); hi[i % 3] = Math.max(hi[i % 3], d.flat.pos[i]); } return { ...d.flat, lo, w: hi[0] - lo[0], h: hi[1] - lo[1] }; }).sort((a, b) => b.h - a.h);
  const wide = Math.max(60, Math.sqrt(items.reduce((s, q) => s + (q.w + 4) * (q.h + 4), 0)) * 1.2), pos = [], tri = []; let x = 0, y = 0, row = 0;
  for (const q of items) { if (x && x + q.w > wide) { x = 0; y += row + 4; row = 0; } const n = pos.length / 3; for (let i = 0; i < q.pos.length; i += 3) pos.push(q.pos[i] - q.lo[0] + x, q.pos[i + 1] - q.lo[1] + y, q.pos[i + 2]); for (const v of q.tri) tri.push(v + n); x += q.w + 4; row = Math.max(row, q.h); }
  const mid = k => { let a = 1e9, b = -1e9; for (let i = k; i < pos.length; i += 3) { a = Math.min(a, pos[i]); b = Math.max(b, pos[i]); } return (a + b) / 2; }, cx = mid(0), cy = mid(1); for (let i = 0; i < pos.length; i += 3) { pos[i] -= cx; pos[i + 1] -= cy; }
  return { castle: weld({ pos: Float32Array.from(pos), tri: Uint32Array.from(tri) }), blockers: [], props: [] };
}
export function stl({ pos, tri }) {
  const n = tri.length / 3, b = new ArrayBuffer(84 + n * 50), d = new DataView(b); d.setUint32(80, n, true);
  for (let i = 0; i < n; i++) {
    const v = [0, 1, 2].map(k => pos.subarray(tri[i * 3 + k] * 3, tri[i * 3 + k] * 3 + 3)), a = [0, 1, 2].map(k => v[1][k] - v[0][k]), c = [0, 1, 2].map(k => v[2][k] - v[0][k]);
    const N = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]], l = Math.hypot(...N) || 1;
    [...N.map(x => x / l), ...v[0], ...v[1], ...v[2]].forEach((x, k) => d.setFloat32(84 + i * 50 + k * 4, x, true));
  }
  return new Uint8Array(b);
}
const num = v => String(+v.toFixed(5));                            // enough digits that separate corners never merge
function meshXml({ pos, tri }) {
  const o = ['<mesh><vertices>']; for (let i = 0; i < pos.length; i += 3) o.push(`<vertex x="${num(pos[i])}" y="${num(pos[i + 1])}" z="${num(pos[i + 2])}"/>`);
  o.push('</vertices><triangles>'); for (let i = 0; i < tri.length; i += 3) o.push(`<triangle v1="${tri[i]}" v2="${tri[i + 1]}" v3="${tri[i + 2]}"/>`); o.push('</triangles></mesh>'); return o.join('');
}
const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n', REL = 'http://schemas.openxmlformats.org/package/2006/relationships', TYPE = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel';
const rels = t => `${HEAD}<Relationships xmlns="${REL}"><Relationship Target="${t}" Id="rel-1" Type="${TYPE}"/></Relationships>`;
const TYPES = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
const pack = files => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });

export const threeMf = mesh => pack({
  '[Content_Types].xml': TYPES, '_rels/.rels': rels('/3D/3dmodel.model'),
  '3D/3dmodel.model': `${HEAD}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model">${meshXml(mesh)}</object></resources><build><item objectid="1"/></build></model>`,
});

/** Same layout as castle-ideal-100-P2S.3mf: tree supports and brim on, with blockers in the rooms you can't reach into */
export function p2s(placed, name, { settings, model }, flat = false) {
  const parts = [[flat ? 'Doors' : 'Castle', 'normal_part', placed.castle], ...placed.blockers.map((b, i) => [`No supports: ${i + 1}`, 'support_blocker', b]), ...(placed.props || []).map((b, i) => [`Supports: doorway ${i + 1}`, 'support_enforcer', b])], id = parts.length + 1;
  const uid = (n, tail) => String(10000 + n).padStart(8, '0') + tail;
  const S = flat ? { enable_support: 0, brim_type: 'no_brim' } : { enable_support: 1, support_type: 'tree(auto)', support_on_build_plate_only: 0, brim_type: 'outer_only', brim_width: 5, ...placed.props?.length && { thick_bridges: 1 } }, meta = (k, v) => `<metadata key="${k}" value="${esc(v)}"/>`;
  const comps = parts.map((_, i) => `<component p:path="/3D/Objects/object_1.model" objectid="${i + 1}" p:UUID="${uid(i + 1, '-b206-40ff-9872-83e8017abed1')}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>`).join('');
  const main = model.replace(/<components>[\s\S]*<\/components>/, `<components>${comps}</components>`).replace('<object id="9"', `<object id="${id}"`).replace('<item objectid="9"', `<item objectid="${id}"`);
  const objs = parts.map(([, , m], i) => `<object id="${i + 1}" p:UUID="${uid(i + 1, '-81cb-4c03-9d28-80fed5dfa1dc')}" type="model">${meshXml(m)}</object>`).join('\n');
  const cfg = parts.map(([n, t], i) => `<part id="${i + 1}" subtype="${t}">${meta('name', n)}${meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1')}</part>`).join('\n');
  return pack({
    '[Content_Types].xml': TYPES, '_rels/.rels': rels('/3D/3dmodel.model'), '3D/3dmodel.model': main, '3D/_rels/3dmodel.model.rels': rels('/3D/Objects/object_1.model'),
    '3D/Objects/object_1.model': `${HEAD}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">\n<metadata name="BambuStudio:3mfVersion">1</metadata><resources>${objs}</resources><build/></model>`,
    'Metadata/project_settings.config': settings,
    'Metadata/model_settings.config': `${HEAD}<config><object id="${id}">${meta('name', name)}${meta('extruder', 1)}${Object.entries(S).map(([k, v]) => meta(k, v)).join('')}${cfg}</object><plate>${meta('plater_id', 1)}${meta('plater_name', '')}${meta('locked', 'false')}${meta('filament_map_mode', 'Auto For Flush')}${meta('filament_maps', 1)}<model_instance>${meta('object_id', id)}${meta('instance_id', 0)}${meta('identify_id', 15)}</model_instance></plate><assemble></assemble></config>`,
  });
}
