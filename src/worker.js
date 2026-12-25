import Module from 'manifold-3d';
import wasm from 'manifold-3d/manifold.wasm?url&inline';
import { makeBuilder, weld, openEdges } from './solid.js';
const ready = Module({ locateFile: () => wasm }).then(m => { m.setup?.(); return makeBuilder(m); });
let held = null;                                                   // a stone castle waiting for its grooves
onmessage = async ({ data: { id, doc, stone, check, job, carved } }) => {
  try {
    const { build, start, finish, carveJob } = await ready;
    if (job) { const d = carveJob(job); return postMessage({ id, d }, d ? [...new Set([d.pos.buffer, d.tri.buffer, d.from.buffer, d.to.buffer, d.runs.buffer])] : []); }
    if (doc && stone) { held = start(doc, true); return postMessage({ id, jobs: held ? held.jobs : [], empty: !held }); }
    const r = carved ? finish(held, carved) : build(doc); if (carved) held = null;
    if (r && check) r.open = openEdges(weld(r.mesh));
    postMessage({ id, r }, r ? [r.mesh.pos.buffer, r.mesh.face.buffer].filter((b, i, a) => a.indexOf(b) === i) : []);
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
