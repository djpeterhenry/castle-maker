// Carves many surfaces at once and remembers the results, so only what changed is carved again.
/**
 * spawn() starts something with run(job) -> Promise of the job's result. limit: how many at once. room: bytes to remember.
 * all(jobs, owner) gives the results in order, or null when drop(owner) cancelled them first.
 */
export function carvers(spawn, { limit = 4, room = 250e6 } = {}) {
  const known = new Map(), tasks = new Map(), queue = [], idle = []; let started = 0, bytes = 0;
  const size = d => d ? d.pos.byteLength + d.tri.byteLength + 200 : 50, weight = j => j.type === 'round' ? 1e6 + (j.hi - j.lo) * Math.abs(j.R0) : JSON.stringify(j.polys).length;
  const remember = (key, d) => { known.set(key, d); bytes += size(d); };
  function pump() {
    while (queue.length && (idle.length || started < limit)) {
      const t = queue.shift(), w = idle.pop() ?? (started++, spawn());
      t.running = true; w.run(t.job).then(d => { remember(t.job.key, d); tasks.delete(t.job.key); for (const f of t.waiting) f.done(d); }, e => { tasks.delete(t.job.key); for (const f of t.waiting) f.fail(e); }).finally(() => { idle.push(w); pump(); });
    }
  }
  return {
    get remembered() { return { surfaces: known.size, bytes }; },
    async all(jobs, owner) {
      const wait = jobs.map(job => {
        if (known.has(job.key)) { const d = known.get(job.key); known.delete(job.key); known.set(job.key, d); return d; }      // most recently used last
        return new Promise((done, fail) => { let t = tasks.get(job.key); if (!t) { t = { job, waiting: [], heavy: weight(job) }; tasks.set(job.key, t); queue.push(t); } t.waiting.push({ owner, done, fail }); });
      });
      queue.sort((a, b) => b.heavy - a.heavy); pump();             // big ones first, so none is left over at the end
      const got = await Promise.all(wait); if (got.includes(undefined)) return null;
      for (const [key, d] of known) { if (bytes <= room) break; known.delete(key); bytes -= size(d); }
      return got;
    },
    /** forget about jobs nobody else wants; ones already running finish and are remembered */
    drop(owner) {
      for (const t of [...tasks.values()]) {
        const mine = t.waiting.filter(f => f.owner === owner); if (!mine.length) continue; t.waiting = t.waiting.filter(f => f.owner !== owner);
        if (!t.waiting.length && !t.running) { tasks.delete(t.job.key); queue.splice(queue.indexOf(t), 1); } for (const f of mine) f.done(undefined);
      }
    },
  };
}
