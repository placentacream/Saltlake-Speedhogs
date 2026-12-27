function ortho(l, r, b, t, n, f) {
  return new Float32Array([
    2 / (r - l),
    0,
    0,
    0,
    0,
    2 / (t - b),
    0,
    0,
    0,
    0,
    -2 / (f - n),
    0,
    -(r + l) / (r - l),
    -(t + b) / (t - b),
    -(f + n) / (f - n),
    1,
  ]);
}
const PI = Math.PI,
  clamp = (v, a, b) => Math.max(a, Math.min(b, v)),
  lerp = (a, b, t) => a + (b - a) * t,
  norm = (a) => {
    let n = Math.hypot(...a) || 1;
    return a.map((v) => v / n);
  },
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dot = (a, b) => a.reduce((s, n, i) => s + n * b[i], 0);
const I = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
function mul(a, b) {
  let r = new Float32Array(16);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++)
      r[4 * j + i] =
        a[i] * b[4 * j] + a[4 + i] * b[4 * j + 1] + a[8 + i] * b[4 * j + 2] + a[12 + i] * b[4 * j + 3];
  return r;
}
function model(x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rz = 0, rx = 0) {
  let c = Math.cos(ry),
    s = Math.sin(ry),
    u = Math.cos(rz),
    v = Math.sin(rz),
    a = Math.cos(rx),
    b = Math.sin(rx);
  return new Float32Array([
    c * u * sx,
    v * sx,
    -s * u * sx,
    0,
    (-c * v * a + s * b) * sy,
    u * a * sy,
    (s * v * a + c * b) * sy,
    0,
    (c * v * b + s * a) * sz,
    -u * b * sz,
    (-s * v * b + c * a) * sz,
    0,
    x,
    y,
    z,
    1,
  ]);
}
function perspective(fov, aspect, n, f) {
  let k = 1 / Math.tan(fov / 2);
  return new Float32Array([
    k / aspect,
    0,
    0,
    0,
    0,
    k,
    0,
    0,
    0,
    0,
    (f + n) / (n - f),
    -1,
    0,
    0,
    (2 * f * n) / (n - f),
    0,
  ]);
}
function view(eye, target, up = [0, 1, 0]) {
  let z = norm(eye.map((n, i) => n - target[i])),
    x = norm(cross(up, z)),
    y = cross(z, x);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    -dot(x, eye),
    -dot(y, eye),
    -dot(z, eye),
    1,
  ]);
}

export { I, PI, clamp, cross, dot, lerp, model, mul, norm, ortho, perspective, view };
