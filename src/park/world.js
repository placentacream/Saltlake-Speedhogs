import { blastSites } from '../race/throwables.js';
import { contactHeight } from '../physics/suspension.js';
import { gl, program, ap, an, riderUV } from '../render/context.js';
import { graphics } from '../state.js';
import { I } from '../math.js';
import { moonshot } from './layout.js';
import { makePark, parkTile } from './geometry.js';
import { vertexSource, fragmentSource } from './shaders.js';

let world;
function createWorld() {
  const shader = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertexSource],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ]) {
    const stage = gl.createShader(type);
    gl.shaderSource(stage, source);
    gl.compileShader(stage);
    if (!gl.getShaderParameter(stage, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(stage));
    gl.attachShader(shader, stage);
    gl.deleteShader(stage);
  }
  gl.bindAttribLocation(shader, ap, 'position');
  gl.bindAttribLocation(shader, an, 'normal');
  gl.bindAttribLocation(shader, riderUV, 'paint');
  gl.linkProgram(shader);
  if (!gl.getProgramParameter(shader, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(shader));
  const uniforms = {};
  for (const name of [
    'vp',
    'light',
    'eye',
    'rider',
    'ramp',
    'contact',
    'enabled',
    'shadowTex',
    'parkCutCount',
    'parkCuts[0]',
  ])
    uniforms[name] = gl.getUniformLocation(shader, name);
  const parts = [];
  makePark((data, bounds, shadow, tile) => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    parts.push({ tile, buffer, bounds, shadow, count: data.length / 10 });
  });
  startParkWorkers();
  return { shader, uniforms, parts };
}

export function drawPark(vp, eye, p) {
  const { shader, uniforms: u, parts } = (world ??= createWorld());
  const depth = graphics.shadowPass;
  if (depth) gl.uniformMatrix4fv(graphics.shadow.sm, false, I);
  else {
    gl.useProgram(shader);
    gl.enableVertexAttribArray(riderUV);
    gl.uniformMatrix4fv(u.vp, false, vp);
    gl.uniformMatrix4fv(u.light, false, graphics.lightVP || I);
    gl.uniform3fv(u.eye, eye);
    gl.uniform3f(u.rider, p.x, p.alt, -p.d);
    gl.uniform4f(u.ramp, moonshot.start, moonshot.lip, moonshot.height, moonshot.halfWidth);
    gl.uniform1f(u.contact, Math.exp(-Math.max(0, p.alt - contactHeight(p.x, p.d))));
    gl.uniform1f(u.enabled, graphics.shadow ? 1 : 0);
    gl.uniform1i(u.shadowTex, 0);
    const cuts = [];
    for (const b of blastSites)
      if (!b.park && b.radius && Math.abs(b.d - p.d) < 360)
        cuts.push(b.x, -b.d, b.radius, b.wide ? -b.phase : b.phase);
    gl.uniform1i(u.parkCutCount, cuts.length / 4);
    if (cuts.length) gl.uniform4fv(u['parkCuts[0]'], new Float32Array(cuts));
  }
  for (const part of parts) {
    if (depth && !part.shadow) continue;
    const [x, y, z, r] = part.bounds;
    if (graphics.clipPlanes.some((a) => a[0] * x + a[1] * y + a[2] * z + a[3] < -r)) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
    gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 40, 0);
    if (!depth) {
      gl.vertexAttribPointer(an, 3, gl.FLOAT, false, 40, 12);
      gl.vertexAttribPointer(riderUV, 4, gl.FLOAT, false, 40, 24);
    }
    gl.drawArrays(gl.TRIANGLES, 0, part.count);
  }
  if (!depth) {
    gl.disableVertexAttribArray(riderUV);
    gl.useProgram(program);
  }
  graphics.bound = null;
}

// Coalesce overlapping blasts. Ignore stale geometry when a tile changes
// during a rebuild, with a synchronous fallback for browsers without workers.
let parkPool,
  parkDisabled = false;
function uploadParkTile(part, mesh) {
  gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
  part.bounds = mesh.bounds;
  part.count = mesh.data.length / 10;
  graphics.bound = null;
}
function stopParkWorkers(error) {
  if (parkDisabled) return;
  parkDisabled = true;
  const pool = parkPool;
  parkPool = null;
  if (!pool) return;
  console.warn('Park terrain workers unavailable', error);
  for (const lane of pool.lanes) {
    lane.worker.terminate();
    if (lane.part) pool.pending.add(lane.part);
  }
  for (const part of pool.pending) uploadParkTile(part, parkTile(part.tile.i, part.tile.j));
}
function pumpPark() {
  const pool = parkPool;
  if (!pool) return;
  for (const lane of pool.lanes) {
    if (lane.part || !pool.pending.size) continue;
    let part;
    for (const candidate of pool.pending) {
      if (!pool.lanes.some((other) => other.part === candidate)) {
        part = candidate;
        break;
      }
    }
    if (!part) continue;
    pool.pending.delete(part);
    lane.part = part;
    lane.serial = part.serial;
    try {
      lane.worker.postMessage({
        i: part.tile.i,
        j: part.tile.j,
        sites: blastSites.map(({ x, d, radius, phase, depth, soil, wide, park }) => ({
          x,
          d,
          radius,
          phase,
          depth,
          soil,
          wide,
          park,
        })),
      });
    } catch (error) {
      stopParkWorkers(error);
      return;
    }
  }
}
function startParkWorkers() {
  if (parkPool || parkDisabled || typeof Worker === 'undefined') return;
  const pool = (parkPool = { pending: new Set(), lanes: [] });
  let url;
  try {
    const src = __PARK_WORKER__;
    url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    for (let k = 0; k < 2; k++) {
      const worker = new Worker(url),
        lane = { worker, part: null };
      pool.lanes.push(lane);
      worker.onerror = stopParkWorkers;
      worker.onmessageerror = stopParkWorkers;
      worker.onmessage = ({ data }) => {
        if (parkPool !== pool) return;
        const part = lane.part;
        lane.part = null;
        if (!pool.pending.has(part) && part.serial === lane.serial) uploadParkTile(part, data);
        pumpPark();
      };
    }
  } catch (error) {
    stopParkWorkers(error);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
export function refreshParkGround(changes) {
  if (!world || !changes.some((v) => v?.park)) return;
  startParkWorkers();
  for (const part of world.parts) {
    if (
      !part.tile ||
      !changes.some(
        (v) =>
          v?.park &&
          Math.abs(part.bounds[0] - v.x) < 18 + 1.86 * v.radius &&
          Math.abs(part.bounds[2] + v.d) < 18 + 1.86 * v.radius
      )
    )
      continue;
    part.serial = (part.serial || 0) + 1;
    if (parkPool) parkPool.pending.add(part);
    else uploadParkTile(part, parkTile(part.tile.i, part.tile.j));
  }
  pumpPark();
}
