import { an, ap, gl, program, riderUV, uc, um, umat } from './context.js';
import { graphics, track } from '../state.js';
import { I, PI, cross, model, mul, norm } from '../math.js';
import { pathMatrix } from '../world/path.js';

// Bake stable, repeatable road grain and slab seams once. Filter across mip levels.
const streetMaps = [];
function streetTexture(paving, unit, name) {
  const n = 512,
    data = new Uint8Array(n * n * 4);
  let seed = 9437;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const tones = Array.from({ length: 32 }, () => random() * 18 - 9);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (x + y * n) * 4;
      let v = 128 + (random() + random() - 1) * 82;
      if (paving) {
        const row = x >> 7,
          dy = (y + row * 41) % 64,
          dx = x % 128;
        v = 150 + tones[row * 8 + (((y + row * 41) >> 6) % 8)] + (random() + random() - 1) * 21;
        if (dx < 2 || dy === 0) v *= 0.59;
        else if (dx === 2 || dy === 1) v += 12;
      }
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, (streetMaps[unit] = gl.createTexture()));
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic');
  if (ext)
    gl.texParameterf(
      gl.TEXTURE_2D,
      ext.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(4, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT))
    );
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, name), unit);
  gl.activeTexture(gl.TEXTURE0);
}
streetTexture(true, 1, 'uPaving');
streetTexture(false, 2, 'uAsphalt');

function mesh(data) {
  let b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return { b, n: data.length / 6 };
}
function vertex(data, p, n) {
  data.push(...p, ...n);
}
function tri(d, a, b, c, n) {
  if (!n)
    n = norm(
      cross(
        b.map((v, i) => v - a[i]),
        c.map((v, i) => v - a[i])
      )
    );
  for (let p of [a, b, c]) vertex(d, p, n);
}
function cubeMesh(raw = false) {
  let d = [];
  for (let axis = 0; axis < 3; axis++)
    for (let sign of [-1, 1]) {
      let n = [0, 0, 0];
      n[axis] = sign;
      let u = (axis + 1) % 3,
        v = (axis + 2) % 3,
        pts = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([a, b]) => {
          let p = [0, 0, 0];
          p[axis] = sign * 0.5;
          p[u] = a * 0.5;
          p[v] = b * 0.5;
          return p;
        });
      tri(d, pts[0], pts[1], pts[2], n);
      tri(d, pts[0], pts[2], pts[3], n);
    }
  return raw ? d : mesh(d);
}
function sphereMesh(rows = 8, cols = 12) {
  let d = [];
  function p(r, c) {
    let a = (PI * r) / rows,
      b = (2 * PI * c) / cols;
    return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
  }
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      let a = p(r, c),
        b = p(r + 1, c),
        e = p(r + 1, c + 1),
        f = p(r, c + 1);
      for (let v of [a, b, e, a, e, f]) vertex(d, v, v);
    }
  return mesh(d);
}
function cylinderMesh(sides = 12) {
  let d = [];
  for (let i = 0; i < sides; i++) {
    let a = (i * 2 * PI) / sides,
      b = ((i + 1) * 2 * PI) / sides,
      x = Math.cos(a),
      z = Math.sin(a),
      X = Math.cos(b),
      Z = Math.sin(b),
      p = [x, -0.5, z],
      q = [X, -0.5, Z],
      r = [X, 0.5, Z],
      s = [x, 0.5, z];
    for (let [v, n] of [
      [p, [x, 0, z]],
      [q, [X, 0, Z]],
      [r, [X, 0, Z]],
      [p, [x, 0, z]],
      [r, [X, 0, Z]],
      [s, [x, 0, z]],
    ])
      vertex(d, v, n);
    tri(d, [0, 0.5, 0], s, r, [0, 1, 0]);
    tri(d, [0, -0.5, 0], q, p, [0, -1, 0]);
  }
  return mesh(d);
}
const cube = cubeMesh(),
  sphere = sphereMesh(),
  cyl = cylinderMesh(),
  rock = sphereMesh(4, 7),
  dynamic = { b: gl.createBuffer(), n: 0 };
const colors = new Map();
function rgb(h) {
  if (!colors.has(h)) {
    let n = parseInt(h.replace('#', ''), 16);
    colors.set(h, [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]);
  }
  return colors.get(h);
}
// Clip only centred primitive meshes. Custom meshes can carry world coordinates.

function clipFor(m) {
  const planes = [];
  for (let k = 0; k < 3; k++)
    for (const sign of [-1, 1]) {
      const v = [0, 4, 8, 12].map((i) => m[i + 3] + sign * m[i + k]);
      const len = Math.hypot(v[0], v[1], v[2]);
      planes.push(v.map((x) => x / len));
    }
  return planes;
}
function outside(m) {
  const radius = Math.sqrt(
    m[0] ** 2 + m[1] ** 2 + m[2] ** 2 + m[4] ** 2 + m[5] ** 2 + m[6] ** 2 + m[8] ** 2 + m[9] ** 2 + m[10] ** 2
  );
  for (const a of graphics.clipPlanes)
    if (m[12] * a[0] + m[13] * a[1] + m[14] * a[2] + a[3] < -radius) return true;
  return false;
}
// Surface identifiers consumed by the regular and instanced draw paths.
function materialFor(g, col) {
  if (g.gear) return 7;
  if (col === '818b98') return 6;
  if (col === '9babae') return 5;
  if (g === flame || col === 'fff0a2' || col === 'ffc262' || col === 'ff8c24') return -1;
  if (col === '383e45') return 1;
  if (g === rock && col !== 'b8a17c') return 3;
  if (col === '8d8068' || col === 'a79771') return 2;
  return 0;
}
function draw(g, m, col) {
  if (graphics.capture) {
    if (col !== '4b493e' && col !== '22252a') (graphics.capture[graphics.group] ??= []).push({ g, m, col });
    return;
  }
  if (
    graphics.shadowPass &&
    ('22252a' === col ||
      '4b493e' === col ||
      '504e45' === col ||
      '3f4c53' === col ||
      '31363a' === col ||
      'e4b34a' === col ||
      'a1aeb0' === col ||
      '4a555b' === col ||
      'e0d0ac' === col ||
      'e15035' === col)
  )
    return;
  if (track.path3 && m !== I) m = pathMatrix(m);
  if (graphics.clipPlanes && (g === cube || g === sphere || g === cyl) && outside(m)) return;
  if (graphics.batch?.(g, m, col)) return;
  if (graphics.bound !== g.b) {
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    const stride = g.gear ? 32 : 24;
    gl.vertexAttribPointer(ap, 3, gl.FLOAT, false, stride, 0);
    if (!graphics.shadowPass) {
      gl.vertexAttribPointer(an, 3, gl.FLOAT, false, stride, 12);
      if (g.gear) {
        gl.enableVertexAttribArray(riderUV);
        gl.vertexAttribPointer(riderUV, 2, gl.FLOAT, false, 32, 24);
      } else gl.disableVertexAttribArray(riderUV);
    }
    graphics.bound = g.b;
  }
  if (graphics.shadowPass) gl.uniformMatrix4fv(graphics.shadow.sm, false, m);
  else {
    gl.uniformMatrix4fv(um, false, m);
    gl.uniform3fv(uc, rgb(col));
    gl.uniform1f(umat, materialFor(g, col));
  }
  gl.drawArrays(gl.TRIANGLES, 0, g.n);
}
function part(g, parent, col, x, y, z, a, b, c, ry = 0, rz = 0, rx = 0) {
  draw(g, mul(parent, model(x, y, z, a, b, c, ry, rz, rx)), col);
}
function box(parent, col, x, y, z, a, b, c, ry = 0, rz = 0, rx = 0) {
  part(cube, parent, col, x, y, z, a, b, c, ry, rz, rx);
}
function ball(parent, col, x, y, z, a, b, c, ry = 0, rz = 0, rx = 0) {
  part(sphere, parent, col, x, y, z, a, b, c, ry, rz, rx);
}
function rod(parent, col, a, b, r) {
  let y = norm(b.map((v, i) => v - a[i])),
    x = norm(cross(y, Math.abs(y[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0])),
    z = cross(x, y),
    l = Math.hypot(...b.map((v, i) => v - a[i])),
    p = a.map((v, i) => (v + b[i]) / 2);
  draw(
    cyl,
    mul(
      parent,
      new Float32Array([
        ...x.map((v) => v * r),
        0,
        ...y.map((v) => v * l),
        0,
        ...z.map((v) => v * r),
        0,
        ...p,
        1,
      ])
    ),
    col
  );
}

function flameMesh() {
  const data = [],
    rings = [
      [0, 0.72, 0],
      [0.22, 1, 0.06],
      [0.56, 0.64, -0.16],
      [0.78, 0.32, 0.23],
      [1, 0, 0.44],
    ];
  function point(i, j) {
    const [y, r, lean] = rings[i],
      a = (j * PI) / 4 + i * 0.32;
    return [r * Math.cos(a) + lean, y, r * Math.sin(a)];
  }
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < 8; j++) {
      const a = point(i, j),
        b = point(i, j + 1),
        c = point(i + 1, j),
        d = point(i + 1, j + 1);
      tri(data, a, c, b);
      if (i < rings.length - 2) tri(data, b, c, d);
    }
  return mesh(data);
}
const flame = flameMesh(),
  blastMesh = sphereMesh(4, 7);

export {
  ball,
  blastMesh,
  box,
  clipFor,
  cube,
  cubeMesh,
  cyl,
  draw,
  flame,
  materialFor,
  mesh,
  outside,
  part,
  rgb,
  rock,
  rod,
  sphere,
  streetMaps,
  tri,
  vertex,
};
