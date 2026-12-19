import { an, ap, gl, program, riderUV, uc, umat } from './context.js';
import { graphics, track } from '../state.js';
import { cube, cyl, materialFor, rgb, rock, sphere } from './mesh.js';

const instanceExt = gl.getExtension('ANGLE_instanced_arrays');
const instanceSlot = gl.getAttribLocation(program, 'partMatrix'),
  instanceFlag = gl.getUniformLocation(program, 'useParts');
const instanceBuffer = gl.createBuffer(),
  partGroups = new Map();

// Repeated opaque primitives can share a draw call. Depth-only rendering
// needs just one batch per shape, irrespective of its surface colour.
function enqueue(g, m, col) {
  const shape = g === cube ? 'box' : g === sphere ? 'ball' : g === cyl ? 'tube' : g === rock ? 'rock' : null;
  if (!shape) return false;
  const key = shape + (graphics.shadowPass ? 'depth' : col);
  let batch = partGroups.get(key);
  if (!batch) {
    batch = { g, col, count: 0, data: new Float32Array(128) };
    partGroups.set(key, batch);
  }
  if (batch.count * 16 === batch.data.length) {
    let a = new Float32Array(batch.data.length * 2);
    a.set(batch.data);
    batch.data = a;
  }
  batch.data.set(m, batch.count++ * 16);
  return true;
}
function flushParts() {
  if (!instanceExt || !partGroups.size) return;
  const depth = graphics.shadowPass;
  const flag = depth ? graphics.shadow.instanceFlag : instanceFlag;
  let enabled = false;
  for (const batch of partGroups.values()) {
    const { count, g, data, col } = batch;
    if (!count) continue;
    if (!enabled) {
      gl.uniform1i(flag, 1);
      gl.disableVertexAttribArray(riderUV);
      gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(instanceSlot + i);
        gl.vertexAttribPointer(instanceSlot + i, 4, gl.FLOAT, false, 64, 16 * i);
        instanceExt.vertexAttribDivisorANGLE(instanceSlot + i, 1);
      }
      enabled = true;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, 24, 0);
    if (!depth) {
      gl.vertexAttribPointer(an, 3, gl.FLOAT, false, 24, 12);
      gl.uniform3fv(uc, rgb(col));
      gl.uniform1f(umat, materialFor(g, col));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 16), gl.STREAM_DRAW);
    instanceExt.drawArraysInstancedANGLE(gl.TRIANGLES, 0, g.n, count);
    batch.count = 0;
  }
  if (enabled) {
    for (let i = 0; i < 4; i++) {
      instanceExt.vertexAttribDivisorANGLE(instanceSlot + i, 0);
      gl.disableVertexAttribArray(instanceSlot + i);
    }
    gl.uniform1i(flag, 0);
    graphics.bound = null;
  }
}

// Only whole, opaque passes may defer their draws. Custom paths need
// per-instance bending and the editor can capture geometry for later.
export function batchParts(drawParts) {
  if (!instanceExt || track.path3 || graphics.capture || graphics.batch) return drawParts();
  graphics.batch = enqueue;
  try {
    drawParts();
    flushParts();
  } finally {
    graphics.batch = null;
    for (const batch of partGroups.values()) batch.count = 0;
  }
}
