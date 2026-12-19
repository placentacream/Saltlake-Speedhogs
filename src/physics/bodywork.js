import { gl } from '../render/context.js';
import { clamp, model, mul } from '../math.js';
import { graphics } from '../state.js';
import { box, draw } from '../render/mesh.js';
import { panelImpact } from '../render/car.js';

const carColors = ['c4cbd2', '496978', 'a5463a', 'f4e6cc', '678c76', '2c3b4e'];

function lattice() {
  let points = [];
  for (let z = 0; z < 9; z++)
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 5; x++) {
        let i = points.length,
          n = {
            pos: [x * 0.5 - 1, y * 0.45 + 0.15, z * 0.525 - 2.1],
            d: [0, 0, 0],
            v: [0, 0, 0],
            rest: [0, 0, 0],
            links: [],
          };
        points.push(n);
        for (let j of [x ? i - 1 : -1, y ? i - 5 : -1, z ? i - 20 : -1])
          if (j >= 0) {
            points[j].links.push(n);
            n.links.push(points[j]);
          }
      }
  return { points, panels: [], time: 0, rev: 0 };
}
function dent(t, dx, dz, y, nx, nz, ny, j, closing = j / t.mass) {
  if (j < 680 || ![dx, dz, y, nx, nz, ny, j].every(Number.isFinite)) return;
  let body = (t.shell ??= lattice()),
    c = Math.cos(t.az),
    s = Math.sin(t.az),
    sign = t.targetV < 0 ? -1 : 1;
  let x = clamp(sign * (dx * c - dz * s), -1, 1),
    z = clamp(-sign * (dx * s + dz * c), -2, 2);
  let force = [sign * (nx * c - nz * s), ny, -sign * (nx * s + nz * c)];
  panelImpact(t, x, y, z, [nx, ny, -nz], j * clamp(0.67 + j / 28000, 0.67, 1));
  let severity = clamp((j - 680) / 9200, 0, 1.3);
  for (let n of body.points) {
    let dist = (n.pos[0] - x) ** 2 + (n.pos[1] - y) ** 2 + (n.pos[2] - z) ** 2;
    let scale = 0.25 + severity * 0.48,
      core = Math.exp(-dist / scale),
      rim = Math.exp(-dist / (scale * 2.1));
    let w = 1.26 * core - 0.26 * rim;
    for (let k = 0; k < 3; k++) {
      let fold = k === 1 && Math.abs(ny) < 0.5 ? 0.18 * Math.sin(9 * n.pos[1] + 3 * x + 2 * z) * core : 0;
      let delta = (force[k] * w + fold) * severity;
      // Softer front/rear rails buckle around a stiffer passenger cell.
      const end = clamp((Math.abs(n.pos[2]) - 0.75) / 1.1, 0, 1);
      const crush = clamp((j - 1100) / 8700, 0, 1);
      const yieldFactor = k === 2 ? 0.32 + 0.56 * end : k === 0 ? 0.46 + 0.17 * end : 0.31;
      const inward = -Math.sign(n.pos[2]) * force[2];
      const buckle =
        k === 1 && inward > 0
          ? 0.18 * crush * end * inward * Math.exp(-dist / 1.45) * Math.sin(n.pos[2] * 5.3)
          : 0;
      const limit = k === 2 ? 0.26 + 0.55 * end : k === 0 ? 0.49 : 0.36;
      const old = n.rest[k];
      n.rest[k] = clamp(old + delta * yieldFactor + buckle, -limit, limit);
      n.v[k] += clamp((n.rest[k] - old) * 8, -4, 4);
    }
  }
  body.time = 1.3;
  const dv = j / t.mass;
  t.damage = Math.min(1, t.damage + severity * 0.092 + Math.min(0.65, dv * dv * 0.00056));
  // Use normal closing speed for ignition and the car's own change of speed for ejection.
  if (!t.tumble && dv >= 15) {
    if (closing >= 50 && dv >= 23 && force[2] > 0.9 && z < -1.35 && Math.abs(x) < 0.8) t.ignite = true;
    if (!t.impact || dv > t.impact.dv) t.impact = { dv, nx, nz, y, side: force[0], front: force[2] };
  }
  t.rollV += sign * (nx * c - nz * s) * j * 0.00025;
  t.diveV += sign * (nx * s + nz * c) * j * 0.00012;
}
function flex(t, dt) {
  let body = t.shell;
  if (!body || body.time <= 0) return;
  body.time -= dt;
  body.rev++;
  for (let n of body.points)
    for (let k = 0; k < 3; k++) {
      let f = 430 * (n.rest[k] - n.d[k]) - 31 * n.v[k];
      for (let b of n.links) f += 59 * (b.d[k] - n.d[k]);
      n.v[k] += dt * f;
    }
  for (let n of body.points) for (let k = 0; k < 3; k++) n.d[k] += dt * n.v[k];
}
function deform(body, p, out = p.slice()) {
  if (!p.every(Number.isFinite)) return p.slice();
  let X = clamp((p[0] + 1) * 2, 0, 3.9999),
    Y = clamp((p[1] - 0.15) / 0.45, 0, 2.9999),
    Z = clamp((p[2] + 2.1) / 0.525, 0, 7.9999);
  let i = Math.floor(X),
    j = Math.floor(Y),
    k = Math.floor(Z);
  out[0] = p[0];
  out[1] = p[1];
  out[2] = p[2];
  X -= i;
  Y -= j;
  Z -= k;
  for (let a = 0; a < 2; a++)
    for (let b = 0; b < 2; b++)
      for (let c = 0; c < 2; c++) {
        let node = body.points[i + a + 5 * (j + b) + 20 * (k + c)],
          w = (a ? X : 1 - X) * (b ? Y : 1 - Y) * (c ? Z : 1 - Z);
        for (let l = 0; l < 3; l++) out[l] += node.d[l] * w;
      }
  if (body.dimples)
    for (let d of body.dimples) {
      let r2 = (p[0] - d.origin[0]) ** 2 + (p[1] - d.origin[1]) ** 2 + (p[2] - d.origin[2]) ** 2;
      let amount = d.depth * (1.18 * Math.exp(-r2 / 0.044) - 0.18 * Math.exp(-r2 / 0.14));
      for (let k = 0; k < 3; k++) out[k] += amount * d.dir[k];
    }
  return out;
}
function skin(t, m, col, x, y, z, w, h, l) {
  if (!t.shell) {
    box(m, col, x, y, z, w, h, l);
    return;
  }
  let body = t.shell,
    g = body.panels[t.panelIndex++] ?? null;
  if (!g) {
    g = { b: gl.createBuffer(), rev: -1 };
    body.panels[t.panelIndex - 1] = g;
  }
  if (g.rev !== body.rev) {
    let size = [w, h, l],
      step = body.dimples ? 0.14 : 0.31,
      counts = size.map((v) => Math.ceil(v / step));
    let [A, B, C] = counts,
      needed = 72 * (A * B + A * C + B * C);
    if (g.data?.length !== needed) g.data = new Float32Array(needed);
    let data = g.data,
      at = 0;
    function face(a, b, c) {
      let x = b[0] - a[0],
        y = b[1] - a[1],
        z = b[2] - a[2],
        u = c[0] - a[0],
        v = c[1] - a[1],
        w = c[2] - a[2];
      let nx = y * w - z * v,
        ny = z * u - x * w,
        nz = x * v - y * u,
        len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      for (let i = 0; i < 3; i++) {
        let p = i === 0 ? a : i === 1 ? b : c;
        data[at++] = p[0];
        data[at++] = p[1];
        data[at++] = p[2];
        data[at++] = nx;
        data[at++] = ny;
        data[at++] = nz;
      }
    }
    for (let axis = 0; axis < 3; axis++)
      for (let sign of [-1, 1]) {
        let u = (axis + 1) % 3,
          v = (axis + 2) % 3,
          U = Math.ceil(size[u] / (body.dimples ? 0.14 : 0.31)),
          V = Math.ceil(size[v] / (body.dimples ? 0.14 : 0.31));
        function point(i, j) {
          let p = [x, y, z];
          p[axis] += sign * 0.5 * size[axis];
          p[u] += (i / U - 0.5) * size[u];
          p[v] += (j / V - 0.5) * size[v] * sign;
          return deform(body, p);
        }
        let row = [],
          next = [];
        for (let j = 0; j <= V; j++) row[j] = point(0, j);
        for (let i = 0; i < U; i++) {
          for (let j = 0; j <= V; j++) next[j] = point(i + 1, j);
          for (let j = 0; j < V; j++) {
            face(row[j], next[j], next[j + 1]);
            face(row[j], next[j + 1], row[j + 1]);
          }
          let tmp = row;
          row = next;
          next = tmp;
        }
      }
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    graphics.bound = null;
    g.n = data.length / 6;
    g.rev = body.rev;
  }
  draw(g, m, col);
}
const panels = [];
{
  let t = { color: null },
    add = (...args) => panels.push(args);
  add(t.color, 0, 0.65, 0, 1.9, 0.75, 3.9);
  add('202a31', 0, 1.12, 0.24, 1.7, 0.54, 1.87);
  add('384e5c', 0, 1.14, 0.25, 1.73, 0.41, 1.72);
  add(t.color, 0, 1.4, 0.24, 1.74, 0.12, 1.93);
  add(t.color, 0, 0.94, -1.27, 1.82, 0.18, 1.12);
  add('9dadb6', 0, 0.48, -1.99, 1.8, 0.18, 0.1);
  add('6a7a82', 0, 0.48, 1.99, 1.8, 0.17, 0.1);
  for (let s of [-1, 1]) {
    add('f7e6b9', s * 0.55, 0.78, -1.96, 0.35, 0.19, 0.075);
    add('c93229', s * 0.6, 0.8, 1.96, 0.33, 0.18, 0.075);
    add('526572', s * 0.86, 1.13, 0.25, 0.035, 0.48, 0.12);
  }
  add('e4ded0', 0, 0.64, 1.99, 0.41, 0.15, 0.026);
}
const loose = { debris: [] };
function scatter(parts, owner, v, w, mass) {
  if (!parts?.length) return;
  let x = 0,
    y = 0,
    z = 0;
  for (let a of parts) {
    x += a.m[12];
    y += a.m[13];
    z += a.m[14];
  }
  x /= parts.length;
  y /= parts.length;
  z /= parts.length;
  for (let a of parts) a.m = mul(model(-x, -y, -z), a.m);
  loose.debris.push({
    name: 'fragment',
    parts,
    owner,
    mass,
    x,
    y,
    z,
    vx: v[0],
    vy: v[1],
    vz: v[2],
    spin: w[0],
    yawRate: w[1],
    roll: w[2],
    rx: 0,
    ry: 0,
    rz: 0,
    bounce: 0.19,
    age: 0,
  });
}

export { carColors, deform, dent, flex, lattice, loose, panels, scatter, skin };
