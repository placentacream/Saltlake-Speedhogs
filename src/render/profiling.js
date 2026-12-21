import { gl } from './context.js';
import { graphics } from '../state.js';

// All profile data belongs to the originating frame, even when GPU results arrive later.
function profilePass(name, fn, ...args) {
  if (!graphics.passStats) return fn(...args);
  const parent = graphics.activePass,
    t = performance.now();
  const stat =
    (graphics.activePass =
    graphics.passStats[name] ??=
      { ms: 0, draws: 0, triangles: 0, queued: 0 });
  try {
    return fn(...args);
  } finally {
    stat.ms += performance.now() - t;
    graphics.activePass = parent;
  }
}
function countDraw(n, c = 1) {
  if (!graphics.activePass) return;
  graphics.activePass.draws++;
  graphics.activePass.triangles += (n * c) / 3;
}
const gpuTimers = (() => {
  let ext = null;
  try {
    ext = gl.getExtension('EXT_disjoint_timer_query');
  } catch {}
  const queue = [];
  let current = null;
  function clear() {
    for (const x of queue) {
      x.row.gpuStatus = 'discarded';
      try {
        ext.deleteQueryEXT(x.q);
      } catch {}
    }
    queue.length = 0;
  }
  function disable() {
    clear();
    ext = null;
    current = null;
  }
  return {
    begin(row) {
      row.gpuStatus = 'unavailable';
      if (!ext) return;
      try {
        if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
          clear();
          row.gpuStatus = 'disjoint';
          return;
        }
        while (queue.length && ext.getQueryObjectEXT(queue[0].q, ext.QUERY_RESULT_AVAILABLE_EXT)) {
          const x = queue.shift();
          x.row.gpuMs = ext.getQueryObjectEXT(x.q, ext.QUERY_RESULT_EXT) / 1e6;
          x.row.gpuStatus = 'ready';
          ext.deleteQueryEXT(x.q);
        }
        if (queue.length >= 8) {
          row.gpuStatus = 'backlog';
          return;
        }
        const q = ext.createQueryEXT();
        if (!q) return;
        ext.beginQueryEXT(ext.TIME_ELAPSED_EXT, q);
        current = { q, row };
        row.gpuStatus = 'pending';
      } catch {
        disable();
      }
    },
    end() {
      if (!current) return;
      try {
        ext.endQueryEXT(ext.TIME_ELAPSED_EXT);
        queue.push(current);
        current = null;
      } catch {
        disable();
      }
    },
  };
})();

export { countDraw, gpuTimers, profilePass };
