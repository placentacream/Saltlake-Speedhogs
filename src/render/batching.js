import { an, ap, gl, program, riderUV, uc, umat } from './context.js';
import { graphics, track } from '../state.js';
import { cube, cyl, draw, outside, rgb, sphere } from './mesh.js';
import { countDraw, profilePass } from './profiling.js';

const instanceExt = gl.getExtension('ANGLE_instanced_arrays');
const instanceSlot = gl.getAttribLocation(program, 'partMatrix'),
  instanceFlag = gl.getUniformLocation(program, 'useParts');
const instanceBuffer = gl.createBuffer(),
  partGroups = new Map();
function queuePart(g, m, col) {
  if (g.shard && instanceExt && !graphics.shadowPass && !track.path3 && !graphics.capture) {
    if (!graphics.clipPlanes || !outside(m)) addInstance(g, m, col, 'rock' + g.shard + col);
    return;
  }
  if (
    !instanceExt ||
    graphics.shadowPass ||
    track.path3 ||
    graphics.capture ||
    !(g === cube || g === sphere || g === cyl) ||
    ['818b98', '9babae', 'fff0a2', 'ffc262', 'ff8c24', '383e45', '8d8068', 'a79771'].includes(col)
  )
    return draw(g, m, col);
  if (graphics.clipPlanes && outside(m)) return;
  addInstance(g, m, col);
}
function addInstance(g, m, col, groupKey = null) {
  if (graphics.activePass) graphics.activePass.queued++;
  const key =
    groupKey ||
    (g === cube ? 'b' : g === sphere ? 's' : 'c') +
      (graphics.shadowPass ? 'depth' : col + (graphics.gloss ? '*' : ''));
  let batch = partGroups.get(key);
  if (!batch) {
    batch = { g, col, gloss: graphics.gloss && !graphics.shadowPass, count: 0, data: new Float32Array(128) };
    partGroups.set(key, batch);
  }
  if (batch.count * 16 === batch.data.length) {
    let a = new Float32Array(batch.data.length * 2);
    a.set(batch.data);
    batch.data = a;
  }
  batch.data.set(m, batch.count++ * 16);
}
function flushParts(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'batchFlush', flushPartsRaw, ...a);
}
function flushPartsRaw() {
  if (!instanceExt || !partGroups.size) return;
  const flag = graphics.shadowPass ? graphics.shadow.instances : instanceFlag;
  let enabled = false;
  for (const batch of partGroups.values()) {
    const { count, g, data, col } = batch;
    if (!count) continue;
    if (!enabled) {
      gl.disableVertexAttribArray(riderUV);
      gl.uniform1i(flag, 1);
      if (!graphics.shadowPass) gl.uniform1f(umat, 0);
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
    if (!graphics.shadowPass) {
      gl.vertexAttribPointer(an, 3, gl.FLOAT, false, 24, 12);
      gl.uniform3fv(uc, rgb(col));
      gl.uniform1f(umat, batch.gloss ? 19 : 0);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * 16), gl.STREAM_DRAW);
    countDraw(g.n, count);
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

export { addInstance, flushParts, instanceExt, instanceFlag, instanceSlot, partGroups, queuePart };
