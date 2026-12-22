import { an, ap, gl, riderUV, uc, um, umat } from './context.js';
import { graphics, race, track } from '../state.js';
import { I, PI, cross, model, mul, norm } from '../math.js';
import { pathMatrix } from '../world/path.js';
import { addInstance } from './batching.js';
import { currentTheme } from './theme.js';
import { countDraw } from './profiling.js';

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
// Weathered shapes for cliffs and foliage. Each keeps close to the unit sphere,
// so the ellipsoids used for collisions still match what is on screen.
function lumpMesh(seed, rows, cols, shape, mat) {
  const data = [],
    point = (r, c) => {
      const a = (PI * r) / rows,
        b = (2 * PI * (c % cols)) / cols + (r % 2) * 0.12;
      return shape([Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)], b, seed);
    };
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const a = point(r, c),
        b = point(r + 1, c),
        e = point(r + 1, c + 1),
        f = point(r, c + 1);
      if (r < rows - 1) tri(data, a, e, b);
      if (r > 0) tri(data, a, f, e);
    }
  const g = mesh(data);
  g.mat = mat;
  return g;
}
const wobble = (a, b, seed) =>
  Math.sin(a * 3 + seed) * 0.5 + Math.sin(b * 5 + seed * 2.3) * 0.3 + Math.sin(a * 11 + b * 7 + seed) * 0.2;
const crags = [1, 2, 3, 4].map((seed) =>
  lumpMesh(
    seed * 1.9,
    15,
    26,
    ([x, y, z], b, s) => {
      // Ledges step in towards a flat top, cut by vertical gullies.
      const ledge = Math.round(y * 4.5) / 4.5,
        level = y * 0.45 + ledge * 0.55;
      const wide = Math.sqrt(Math.max(0, 1 - Math.min(0.97, Math.abs(ledge)) ** 2.6));
      const flat = Math.hypot(x, z) || 1;
      const r = wide * (0.97 + 0.055 * wobble(b, ledge * 2, s) - 0.075 * Math.abs(Math.sin(b * 4 + s)) ** 6);
      return Math.abs(y) > 0.995 ? [0, y * 0.93, 0] : [(x / flat) * r, level * 0.96, (z / flat) * r];
    },
    22
  )
);
const foliage = [1, 2, 3].map((seed) =>
  lumpMesh(
    seed * 2.7,
    7,
    11,
    ([x, y, z], b, s) => {
      const r = 0.93 + 0.17 * wobble(b, y * 3, s);
      return [x * r, y * r, z * r];
    },
    26
  )
);
const cube = cubeMesh(),
  sphere = sphereMesh(12, 18),
  cyl = cylinderMesh(18),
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

const specialMaterials = new Set([
  '687c83',
  '9a7964',
  '777e72',
  '566b85',
  'a49a83',
  '77646b',
  '818b98',
  '9babae',
  'f7e6b9',
  'fff0a2',
  'ffc262',
  'ff8c24',
  '383e45',
  '8d8068',
  'a79771',
]);

// Awning edges, rooftop markers, lamp heads and signal lenses glow after dark.
const neon = new Set([
  'ffbd46',
  '53cfc3',
  '69f3eb',
  'faf4cd',
  'ffe7a1',
  'ffe594',
  'ff3026',
  'ffbb15',
  '22ff98',
  '68ffee',
  'fffacf',
  'fe392e',
  'ff292f',
  '37baff',
  'c93229',
  'ffb326',
]);

function draw(g, m, col) {
  if (graphics.riderStretch) m = mul(graphics.riderStretch, m);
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
  if (!graphics.riderStretch && track.path3 && race.mode !== 'finished' && m !== I) m = pathMatrix(m);
  if (graphics.clipPlanes && (g === cube || g === sphere || g === cyl) && outside(m)) return;
  if (
    graphics.batchCity &&
    (g === cube || g === sphere || g === cyl) &&
    (graphics.shadowPass || !(specialMaterials.has(col) || (neon.has(col) && currentTheme().night)))
  ) {
    addInstance(g, m, col);
    return;
  }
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
    gl.uniform1f(
      umat,
      g.mat != null
        ? g.mat
        : neon.has(col) && currentTheme().night
          ? 27
          : g.moto
            ? col === '1b1d24' || col === '191d24'
              ? 17
              : g.moto === 'pipe' || col === 'a7b6b8'
                ? 18
                : 16
            : g.gear
              ? g.sculptAtlas
                ? 8
                : 7
              : g.stoneTrim
                ? 10
                : g.sunBank
                  ? col === 'c7b47d' || col === 'e5cc91'
                    ? 14.25
                    : 11.25
                  : track.course?.jungle && ['36583b', '647a43'].includes(col)
                    ? 11
                    : track.course?.jungle && ['66543a', '887050'].includes(col)
                      ? 12
                      : track.course?.jungle &&
                          ['315b32', '244d30', '47723c', '477d36', '537d38'].includes(col)
                        ? 13
                        : track.course?.jungle && ['c7b47d', 'e5cc91', 'd5aa69'].includes(col)
                          ? 14
                          : track.course?.jungle && ['218f9a', '7fc5bc', '57aeb0', 'e6e9d4'].includes(col)
                            ? 15
                            : ['687c83', '9a7964', '777e72', '566b85', 'a49a83', '77646b'].includes(col)
                              ? 9
                              : col === '818b98'
                                ? 6
                                : col === '9babae'
                                  ? 5
                                  : g === flame ||
                                      col === 'f7e6b9' ||
                                      col === 'fff0a2' ||
                                      col === 'ffc262' ||
                                      col === 'ff8c24'
                                    ? -1
                                    : col === '383e45'
                                      ? 1
                                      : g === rock && col !== 'b8a17c'
                                        ? 3
                                        : col === '8d8068' || col === 'a79771'
                                          ? 2
                                          : graphics.gloss
                                            ? 19
                                            : 0
    );
  }
  (countDraw(g.n), gl.drawArrays(gl.TRIANGLES, 0, g.n));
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

// Coordinates for physics are lateral metres and distance down the route.
// Resample the drawn curve by arc length so marker distances stay in metres.

export {
  ball,
  box,
  clipFor,
  crags,
  cube,
  cubeMesh,
  cyl,
  draw,
  foliage,
  mesh,
  outside,
  part,
  rgb,
  rock,
  rod,
  sphere,
  sphereMesh,
  tri,
  vertex,
};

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
export const flame = flameMesh();
