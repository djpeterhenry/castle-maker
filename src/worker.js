import Module from 'manifold-3d';
import wasm from 'manifold-3d/manifold.wasm?url&inline';
import { makeBuilder, weld, openEdges } from './solid.js';
const ready = Module({ locateFile: () => wasm }).then(m => { m.setup?.(); return makeBuilder(m); });
onmessage = async ({ data: { id, doc, stone, check } }) => {
  try {
    const { build } = await ready, r = build(doc, { stone });
    if (r && check) r.open = openEdges(weld(r.mesh));
    postMessage({ id, r }, r ? [r.mesh.pos.buffer, r.mesh.face.buffer].filter((b, i, a) => a.indexOf(b) === i) : []);
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
