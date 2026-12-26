import { blastSites } from '../race/throwables.js';
import { contactHeight } from '../physics/suspension.js';
import { gl, program, ap, an, riderUV } from '../render/context.js';
import { graphics } from '../state.js';
import { I } from '../math.js';
import { moonshot } from './layout.js';
import { makePark } from './geometry.js';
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

export function refreshParkGround(changes) {
  if (!world || !changes.some((v) => v?.park)) return;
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
    const mesh = part.tile();
    gl.bindBuffer(gl.ARRAY_BUFFER, part.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    part.bounds = mesh.bounds;
    part.count = mesh.data.length / 10;
  }
  graphics.bound = null;
}
