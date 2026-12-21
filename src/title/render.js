import { Matrix4 } from 'three/src/math/Matrix4.js';
import { PerspectiveCamera } from 'three/src/cameras/PerspectiveCamera.js';
import { Vector3 } from 'three/src/math/Vector3.js';
import { motorcycle, radius } from './motorcycle.js';
import { skyline } from './sky.js';
import { modelVertex, modelFragment, screenVertex, landscape } from './shaders.js';

function program(gl, vs, fs, locations) {
  const p = gl.createProgram();
  for (const [type, src] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(p, sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const attr = locations.map((n) => gl.getAttribLocation(p, n));
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    uniforms[name] = gl.getUniformLocation(p, name);
  }
  return { attr, p, ...uniforms };
}
function texture(gl, slot, data, wrap = false) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + slot);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (wrap) gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 256, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, data);
  const mode = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, mode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, mode);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}
function buffer(gl, { vertices, indices }, shader, layout) {
  const handle = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, handle);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  const elements = indices && gl.createBuffer();
  if (elements) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }
  const stride = layout.reduce((a, b) => a + b);
  const count = indices ? indices.length : vertices.length / stride;
  return () => {
    gl.bindBuffer(gl.ARRAY_BUFFER, handle);
    let offset = 0;
    shader.attr.forEach((loc, i) => {
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, layout[i], gl.FLOAT, false, stride * 4, offset * 4);
      }
      offset += layout[i];
    });
    if (elements) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    } else gl.drawArrays(gl.TRIANGLES, 0, count);
    for (const loc of shader.attr) if (loc >= 0) gl.disableVertexAttribArray(loc);
  };
}

export function createChase(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: true });
  if (!gl) throw Error('The cinematic needs WebGL');
  const bg = program(gl, screenVertex, landscape, ['position']);
  const mesh = program(gl, modelVertex, modelFragment, ['position', 'normal', 'coat', 'joint']);
  const quad = buffer(gl, { vertices: new Float32Array([-1, -1, 3, -1, -1, 3]) }, bg, [2]);
  const hero = buffer(gl, motorcycle(), mesh, [3, 3, 4, 1]);
  const guest = buffer(gl, motorcycle(false), mesh, [3, 3, 4, 1]);
  texture(gl, 0, skyline());
  let seed = 713;
  texture(
    gl,
    1,
    Uint8Array.from({ length: 65536 }, () => {
      seed = Math.imul(seed, 1664525) + 1013904223;
      return seed >>> 24;
    }),
    true
  );
  const cam = new PerspectiveCamera(23, 1, 0.05, 360);
  const { sin, cos } = Math;
  const colors = [
    [1, 0.247, 0.025],
    [0.008, 0.73, 0.92],
    [1, 0.01, 0.069],
    [0.53, 0.07, 0.91],
  ];
  const vp = new Matrix4(),
    inv = new Matrix4(),
    mat = new Matrix4();
  return function draw(time, width, height, zoom = 0, d = time * 30) {
    if (width !== canvas.width || height !== canvas.height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    const aspect = width / height,
      port = aspect <= 1;
    const x = port ? 0.57 : 0.739 - 0.24 * zoom ** 2,
      y = (port ? 0.435 : 0.501) - 0.145 * zoom; // opening dolly
    const yaw = 0.59 + 0.134 * sin(time * 0.62);
    const orbit = 4.88 + 0.164 * sin(time * 0.835) - 1.6 * zoom ** 2;
    cam.position.set(-orbit * sin(yaw), 0.55 + 0.12 * sin(time), orbit * cos(yaw));
    cam.lookAt(0, 0.84, 0);
    cam.aspect = aspect;
    cam.fov = port ? Math.max(49.6, 22 / aspect) : Math.max(27.7, 39 / aspect);
    cam.setViewOffset(width, height, (0.5 - x) * width, (0.5 - y) * height, width, height);
    cam.updateMatrixWorld();
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    inv.copy(vp).invert();
    const horizon =
      (1 + new Vector3(0, 0, 0).sub(cam.position).setY(0).multiplyScalar(300).project(cam).y) / 2;
    const eye = cam.position.toArray();
    const riders = [
      [0, 0, 0, 0.16 + 0.1 * sin(0.82 * time)],
      [1.84 + 0.28 * cos(time), 0, -7.8 + 1.43 * sin(time * 0.68 + 0.48), 0.25 * sin(time * 0.65 + 0.41)],
      [0.61 + 0.32 * sin(time * 0.75), 0, -12.2 + 2.1 * cos(time * 0.53), 0.18 * cos(time * 0.72)],
      [3.14 + 0.43 * sin(time * 0.5), 0, -13.9 + 2.3 * sin(time * 0.56), -0.2 * cos(time * 0.61)],
    ];
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(bg.p);
    gl.uniform1i(bg.skyline, 0);
    gl.uniform1i(bg.grain, 1);
    gl.uniform2f(bg.size, width, height);
    gl.uniform1f(bg.distanceM, d);
    gl.uniform1f(bg.horizon, horizon);
    gl.uniform1f(bg.skyScale, port ? 0.56 : 0.78);
    gl.uniform1f(bg.sunX, (port ? 0.57 - 0.144 / aspect : 0.562) - 0.046 * sin(time * 0.62));
    gl.uniformMatrix4fv(bg.inverseVP, false, inv.elements);
    gl.uniform3fv(bg.eye, eye);
    gl.uniform3fv(
      bg.bike,
      riders.flatMap((a) => a.slice(0, 3))
    );
    quad();
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(mesh.p);
    gl.uniformMatrix4fv(mesh.vp, false, vp.elements);
    gl.uniform3fv(mesh.eye, eye);
    for (let i = 0; i < riders.length; i++) {
      let [px, py, pz, lean] = riders[i];
      mat.makeRotationZ(lean).setPosition(px, py + 0.002 * sin(time * 19 + i) + 0.25 * (1 - cos(lean)), pz);
      gl.uniformMatrix4fv(mesh.model, false, mat.elements);
      gl.uniform3fv(mesh.team, colors[i]);
      gl.uniform1f(mesh.spin, (d + pz) / radius);
      gl.uniform1f(mesh.turn, 0.068 + 0.14 * sin(0.58 * time + i));
      (i === 0 ? hero : guest)();
    }
  };
}
