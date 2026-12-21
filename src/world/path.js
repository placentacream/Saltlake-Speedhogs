import { clamp, lerp, model, mul } from '../math.js';
import { track } from '../state.js';

// Coordinates for physics are lateral metres and distance down the route.
// Resample the drawn curve by arc length so marker distances stay in metres.

function makePath(points, L) {
  if (!points || points.length < 2) return null;
  let pts = [],
    dist = 0,
    prev;
  for (let i = 0; i < points.length - 1; i++) {
    let a = points[i - 1] || points[i],
      b = points[i],
      c = points[i + 1],
      d = points[i + 2] || c;
    for (let j = i ? 1 : 0; j <= 100; j++) {
      let t = j / 100,
        u = t * t,
        v = t * u;
      let q = b.map(
        (n, k) =>
          n +
          0.5 *
            ((c[k] - a[k]) * t +
              (2 * a[k] - 5 * n + 4 * c[k] - d[k]) * u +
              (-a[k] + 3 * n - 3 * c[k] + d[k]) * v)
      );
      if (prev) dist += Math.hypot(q[0] - prev[0], q[1] - prev[1]);
      pts.push([q[0], q[1], dist]);
      prev = q;
    }
  }
  if (dist < 1) return null;
  let table = [],
    k = 1;
  for (let i = 0; i <= L; i++) {
    let at = (i * dist) / L;
    while (k < pts.length - 1 && pts[k][2] < at) k++;
    let a = pts[k - 1],
      b = pts[k],
      t = (at - a[2]) / (b[2] - a[2] || 1);
    table.push({
      x: ((lerp(a[0], b[0], t) - pts[0][0]) * L) / dist,
      z: ((lerp(a[1], b[1], t) - pts[0][1]) * L) / dist,
    });
  }
  for (let i = 0; i <= L; i++) {
    let a = table[Math.max(0, i - 2)],
      b = table[Math.min(L, i + 2)],
      h = Math.atan2(b.x - a.x, a.z - b.z);
    if (i) {
      let prev = table[i - 1].h;
      h = prev + Math.atan2(Math.sin(h - prev), Math.cos(h - prev));
    }
    table[i].h = h;
  }
  return { table, L, pts };
}
function pathAt(d) {
  let { table, L } = track.path3,
    i = clamp(Math.floor(d), 0, L - 1),
    a = table[i],
    b = table[i + 1],
    t = d - i;
  return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), h: lerp(a.h, b.h, clamp(t, 0, 1)) };
}
function pathPoint(v) {
  if (!track.path3) return v;
  let a = pathAt(-v[2]);
  return [a.x + v[0] * Math.cos(a.h), v[1], a.z + v[0] * Math.sin(a.h)];
}
// Swept meshes draw with an identity matrix. Project each new render vertex
// (position, normal, optional UVs) without changing the simulated joints.
function pathVertex(vertex) {
  if (!track.path3) return vertex;
  const { x, z, h } = pathAt(-vertex[2]);
  const c = Math.cos(h),
    s = Math.sin(h);
  const lateral = vertex[0],
    nx = vertex[3],
    nz = vertex[5];
  vertex[0] = x + lateral * c;
  vertex[2] = z + lateral * s;
  vertex[3] = c * nx - s * nz;
  vertex[5] = s * nx + c * nz;
  return vertex;
}
function pathMatrix(m) {
  let a = pathAt(-m[14]),
    c = Math.cos(a.h),
    s = Math.sin(a.h),
    out = new Float32Array(m);
  for (let k = 0; k < 12; k += 4) {
    out[k] = c * m[k] - s * m[k + 2];
    out[k + 2] = s * m[k] + c * m[k + 2];
  }
  out[12] = a.x + c * m[12];
  out[14] = a.z + s * m[12];
  return out;
}
function routeView(mat, d) {
  if (!track.path3) return mat;
  let a = pathAt(d);
  return mul(mat, mul(model(0, 0, -d, 1, 1, 1, a.h), model(-a.x, 0, -a.z)));
}
function localPoint(v, d) {
  if (!track.path3) return v;
  let a = pathAt(d),
    x = v[0] - a.x,
    z = v[2] - a.z;
  return [x * Math.cos(a.h) + z * Math.sin(a.h), v[1], -d + z * Math.cos(a.h) - x * Math.sin(a.h)];
}
function unbend(v, focus) {
  if (!track.path3) return v;
  let a = pathAt(focus),
    z = v[2] + focus;
  let x = a.x + v[0] * Math.cos(a.h) - z * Math.sin(a.h),
    w = a.z + v[0] * Math.sin(a.h) + z * Math.cos(a.h),
    d = -v[2];
  for (let i = 0; i < 5; i++) {
    let b = pathAt(d);
    d += clamp((x - b.x) * Math.sin(b.h) - (w - b.z) * Math.cos(b.h), -25, 25);
  }
  let b = pathAt(d);
  return [(x - b.x) * Math.cos(b.h) + (w - b.z) * Math.sin(b.h), v[1], -d];
}

export { localPoint, makePath, pathAt, pathMatrix, pathPoint, pathVertex, routeView, unbend };
