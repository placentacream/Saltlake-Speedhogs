import { size, step } from './terrain.js';

export const idFor = (i, j, span, stride) => 'g' + i + '/' + j + '/' + span + '/' + stride;

// Predict the next nearby full-resolution blocks. Gameplay never waits on
// a worker. A missing block is generated synchronously, including offline.
export function stream(map, visible) {
  const ready = new Map(),
    pending = new Set();
  let worker;
  function stop() {
    worker?.terminate();
    worker = null;
    ready.clear();
    pending.clear();
  }
  if (typeof Worker === 'function') {
    let url;
    try {
      url = URL.createObjectURL(new Blob([__ISLAND_WORKER__], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onerror = stop;
      worker.onmessage = ({ data: tile }) => {
        const { id, i, j, grid } = tile;
        pending.delete(id);
        if (visible.has(id)) return;
        map.warm(i, j, grid);
        // A 96 m tile is at most 158 KiB. Cap CPU staging separately from GPU cache.
        if (ready.size >= 36) ready.delete(ready.keys().next().value);
        ready.set(id, tile);
      };
    } catch {
      stop();
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  let hits = 0;
  return {
    get stats() {
      return { worker: !!worker, ready: ready.size, pending: pending.size, hits };
    },
    take(id) {
      const mesh = ready.get(id);
      if (mesh) {
        ready.delete(id);
        hits++;
      }
      return mesh;
    },
    ahead(x, d) {
      if (!worker || pending.size >= 8) return;
      let best = 195 * 195,
        next;
      const a = Math.floor(x / size),
        b = Math.floor(d / size);
      for (let i = a - 2; i <= a + 2; i++)
        for (let j = b - 2; j <= b + 2; j++) {
          const dx = Math.max(0, Math.abs((i + 0.5) * size - x) - size * 0.5);
          const dd = Math.max(0, Math.abs((j + 0.5) * size - d) - size * 0.5);
          const dist = dx * dx + dd * dd;
          if (dist > best) continue;
          const id = idFor(i, j, size, step);
          if (ready.has(id) || visible.has(id) || pending.has(id)) continue;
          next = { id, i, j };
          best = dist;
        }
      if (next) {
        pending.add(next.id);
        worker.postMessage(next);
      }
    },
  };
}
