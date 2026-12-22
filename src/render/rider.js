import modelData from './rider-model.json';
import sculptData from './rider-sculpt.json';
import { pathMatrix } from '../world/path.js';
import { shade as tint } from '../edition.js';
import { City } from '../world/city.js';
import { $, an, ap, depthSkin, gl, mainSkin, program, riderUV, skinExtra } from './context.js';
import { graphics, race, workshop, track } from '../state.js';
import { I, PI, clamp, cross, dot, lerp, model, mul, norm } from '../math.js';
import { ball, box, cyl, draw, mesh, part, rod, tri } from './mesh.js';
import { inks } from './marks.js';
import { CrashEngine } from '../vendor/cannon.js';
import { fabrics, kit } from './gear.js';
import { drawSkye } from './skye.js';
import { drawCustomBody, drawRiderAccessories } from './custom.js';
import { instanceSlot } from './batching.js';
import { contactHeight } from '../physics/suspension.js';
import { rotateBy } from '../physics/fragments.js';
import { drawHog } from './hog.js';
import { bunnySelected, hogSelected, skyeSelected } from '../race/simulation.js';
import { profilePass } from './profiling.js';

let look;
export function setRiderStyle(style) {
  if (look === style) return;
  look = style;
  workshop.repaint76();
}

function drawLabBoot(q, P, i, head) {
  const b = q.rig?.boots[i];
  let x, y, z;
  if (b) {
    const R = b.quaternion.mult(b.rest.inverse());
    [x, y, z] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((a) => R.vmult(new CrashEngine.Vec3(...a)).toArray());
  } else {
    y = norm(P[i - 1].map((v, k) => v - P[i][k]));
    z = norm(cross(y, Array.from(head.slice(0, 3))));
    x = cross(y, z);
  }
  const M = new Float32Array([...x, 0, ...y, 0, ...z, 0, ...P[i], 1]);
  ball(M, '17202a', 0, 0.061, 0, 0.096, 0.117, 0.094);
  ball(M, 'e57c28', 0, 0.125, 0, 0.101, 0.035, 0.103);
  ball(M, '252d39', 0, -0.007, 0.058, 0.096, 0.066, 0.153);
  ball(M, 'ffa128', 0, -0.016, 0.143, 0.093, 0.046, 0.085);
  ball(M, 'e3e5dc', 0, -0.056, 0.069, 0.1, 0.021, 0.164);
}

function headAxes(q) {
  let pts = q.doll.points;
  let axis = (a, b) => norm(pts[a].pos.map((v, k) => v - pts[b].pos[k]));
  let x = axis(9, 3),
    z = norm(cross(x, axis(1, 0))),
    y = cross(z, x);
  return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...pts[2].pos, 1]);
}
// Seven independent locks with fixed segment lengths and gravity, drag and body contact.
function hairStep(q, dt) {
  if (q.doll.player && (bunnySelected() || skyeSelected() || hogSelected() || kit.length >= 2)) return;
  const ponytail = q.doll.racer === 'VIPER';
  if (!q.doll.player && !ponytail) return;
  let M = headAxes(q),
    nodes = q.doll.points;
  q.hair ??= [];
  for (let i = 0; i < (ponytail ? 3 : 7); i++) {
    let side = ponytail ? i - 1 : (i - 3) / 3,
      len = ponytail ? 0.1 : 0.078 - 0.013 * Math.abs(side) + (i % 2) * 0.006;
    let root = rotateBy(
      M,
      ponytail ? [side * 0.045, 0.125, 0.185] : [side * 0.16, 0.018, 0.18 - 0.078 * side * side]
    ).map((v, k) => v + M[12 + k]);
    let line = (q.hair[i] ??= Array.from({ length: 7 }, (_, j) => ({
      pos: root.map((v, k) => v + j * len * (0.68 * M[k + 8] - 0.73 * M[k + 4])),
      vel: nodes[2].vel.slice(),
    })));
    line[0].pos = root;
    if (!dt) continue;
    for (let j = 1; j < line.length; j++) {
      let n = line[j];
      n.last ??= [0, 0, 0];
      for (let k = 0; k < 3; k++) n.last[k] = n.pos[k];
      let drag = 1 / (1 + dt * 0.32 * Math.hypot(...n.vel));
      for (let k = 0; k < 3; k++) {
        n.vel[k] = n.vel[k] * drag - (k === 1 ? 9.81 * dt : 0);
        n.pos[k] += n.vel[k] * dt;
      }
    }
    for (let pass = 0; pass < 6; pass++)
      for (let j = 1; j < line.length; j++) {
        const np = line[j].pos,
          ap = line[j - 1].pos;
        const dx = np[0] - ap[0],
          dy = np[1] - ap[1],
          dz = np[2] - ap[2];
        const err = 1 - len / (Math.hypot(dx, dy, dz) || len);
        for (let k = 0; k < 3; k++) {
          const push = (np[k] - ap[k]) * err * (j === 1 ? 1 : 0.5);
          np[k] -= push;
          if (j > 1) ap[k] += push;
        }
        for (let idx = 0; idx < 5; idx++) {
          const h = idx < 3 ? 2 - idx : idx === 3 ? 3 : 9,
            body = nodes[h],
            bp = body.pos;
          const r = body.radius + (h === 2 ? -0.016 : 0.042),
            x = np[0] - bp[0],
            y = np[1] - bp[1],
            z = np[2] - bp[2];
          if (x * x + y * y + z * z >= r * r) continue;
          const dist = Math.hypot(x, y, z);
          if (dist > 1e-6) {
            const f = r / dist - 1;
            np[0] += x * f;
            np[1] += y * f;
            np[2] += z * f;
          }
        }
      }
    for (let j = 1; j < line.length; j++) {
      let n = line[j];
      if (q.name === 'rider') n.pos[1] = Math.max(n.pos[1], contactHeight(n.pos[0], -n.pos[2]) + 0.012);
      for (let k = 0; k < 3; k++)
        n.vel[k] = lerp((n.pos[k] - n.last[k]) / dt, nodes[2].vel[k], 1 - Math.exp(-dt * 5));
    }
  }
}
// A single mipmapped clothing atlas. UVs are fixed to the rider's local mesh.

const gearMap = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  let seed = 125;
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function stroke(col, w, ...pts) {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.stroke();
  }
  function poly(col, ...pts) {
    g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath();
    g.fillStyle = col;
    g.fill();
  }
  function ring(x, y, r, w, col) {
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 4; i++) {
    g.save();
    g.translate(0, i * 256);
    const grad = g.createLinearGradient(0, 0, 0, 256);
    const colors = [
      ['#504842', '#2e2a2b', '#191923'],
      ['#435e79', '#304860', '#1d2b3c'],
      ['#d99360', '#c67b4d', '#ab603b'],
      ['#413e40', '#23232c', '#14151c'],
    ][i];
    colors.forEach((v, j) => grad.addColorStop(j / 2, v));
    g.fillStyle = grad;
    g.fillRect(0, 0, 1024, 256);
    if (i === 1) for (let j = -256; j < 1024; j += 4) stroke('#abc8db30', 1, j, 0, j + 256, 256);
    if (i !== 2) {
      for (const x of [247, 777]) {
        stroke('#10101a', 8, x, 0, x, 256);
        g.setLineDash([4, 3]);
        stroke('#b59670', 1.6, x + 5, 0, x + 5, 256);
        g.setLineDash([]);
      }
      for (let j = 0; j < 50; j++) {
        let x = rng() * 1024,
          y = 22 + rng() * 210;
        poly('#ffffff0a', x, y, x + 30, y - 3, x + 95, y + 4);
      }
    }
    g.restore();
  }
  const ivory = '#f2dcc0',
    gold = '#ffab39',
    ink = '#191921',
    rust = '#b94724';
  // Leather yoke, stitched piping, waist band and zipper.
  for (const flip of [1, -1]) {
    g.save();
    g.translate(512, 0);
    g.scale(flip, 1);
    poly('#18181e', 0, 0, 512, 0, 512, 44, 235, 61, 0, 34);
    stroke('#c58441', 3, 0, 34, 235, 61, 512, 44);
    stroke('#16171d', 11, 152, 48, 129, 160, 148, 232);
    g.setLineDash([4, 3]);
    stroke('#99714c', 2, 158, 48, 135, 160, 154, 232);
    g.setLineDash([]);
    // Swept feathers on both sides of the wheel.
    for (let j = 0; j < 3; j++) {
      let y = 107 + j * 21,
        x = 123 - j * 20;
      poly(ink, 26, y + 2, x + 7, y - 34, x - 10, y - 3, 32, y + 20);
      poly(j === 0 ? ivory : gold, 29, y + 5, x, y - 27, x - 12, y - 7, 31, y + 15);
    }
    stroke(ink, 16, 423, 105, 343, 117);
    stroke('#be8f56', 3, 423, 103, 343, 115);
    g.restore();
  }
  g.fillStyle = ink;
  g.fillRect(0, 224, 1024, 32);
  stroke('#926949', 2, 0, 228, 1024, 228);
  for (let x = 0; x < 1024; x += 64) ring(x, 239, 3, 3, '#c8b28a');
  for (let y = 20; y < 226; y += 5) stroke('#c3ad89', 3, 0, y, 8, y, 0, y + 4);
  ring(512, 130, 38, 16, ink);
  ring(512, 130, 39, 5, ivory);
  ring(512, 130, 30, 4, rust);
  poly(gold, 517, 103, 491, 136, 510, 134, 504, 158, 534, 121, 516, 124);
  g.textAlign = 'center';
  g.fillStyle = ivory;
  g.font = 'bold 24px sans-serif';
  g.fillText('SPEEDHOGS', 512, 81, 156);
  g.font = 'bold 15px sans-serif';
  g.fillText('S A L T   L A K E', 512, 198, 130);
  // Worn knees, glove cuffs and ink around the upper arm.
  for (let y of [276, 282, 483, 489]) stroke('#d2a16a', 1.5, 0, y, 1024, y);
  for (let y of [792, 802, 978]) stroke('#af7641', 5, 0, y, 1024, y);
  for (let y of [620, 648]) stroke('#593e36', 4, 0, y, 1024, y);
  for (let x = 0; x < 1024; x += 32) poly('#49332d', x, 624, x + 28, 624, x + 14, 644);
  const pixels = g.getImageData(0, 0, 1024, 1024),
    data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rng() + rng() - 1) * (i >= 2097152 && i < 3145728 ? 9 : 32);
    for (let j = 0; j < 3; j++) data[i + j] += n;
  }
  g.putImageData(pixels, 0, 0);
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.uniform1i(gl.getUniformLocation(program, 'gear'), 3);
  gl.activeTexture(gl.TEXTURE0);
  return t;
})();
function tailor(profile, strip, N = 14) {
  const data = [],
    rows = profile.map(([y, w, d, z = 0], i) =>
      Array.from({ length: N + 1 }, (_, j) => {
        const a = 2 * Math.PI * (j / N - 0.5),
          s = Math.sin(a),
          c = Math.cos(a);
        const lo = profile[Math.max(0, i - 1)],
          hi = profile[Math.min(i + 1, profile.length - 1)],
          dy = hi[0] - lo[0];
        const normal = norm([
          s / w,
          -(((hi[1] - lo[1]) * s * s) / w + (((hi[2] - lo[2]) * c + (hi[3] || 0) - (lo[3] || 0)) * c) / d) /
            dy,
          c / d,
        ]);
        let v = (y - profile[0][0]) / (profile.at(-1)[0] - profile[0][0]);
        if (strip === 2 && profile[0][0] === -0.18) v *= 0.38;
        return [w * s, y, d * c + z, ...normal, j / N, (strip + 0.03 + 0.94 * (strip === 0 ? 1 - v : v)) / 4];
      })
    );
  for (let i = 1; i < rows.length; i++)
    for (let j = 0; j < N; j++) {
      const a = rows[i - 1],
        b = rows[i];
      data.push(...a[j], ...a[j + 1], ...b[j], ...b[j], ...a[j + 1], ...b[j + 1]);
    }
  // Solid-colour pieces share the profile normals but need no atlas.
  if (strip == null) return mesh(data.filter((_, i) => i % 8 < 6));
  const m = mesh(data);
  m.n = data.length / 8;
  m.gear = true;
  return m;
}
const vest57 = tailor(
  [
    [0.09, 0.01, 0.01],
    [0.12, 0.208, 0.167],
    [0.19, 0.222, 0.175],
    [0.26, 0.213, 0.166],
    [0.42, 0.221, 0.165],
    [0.65, 0.275, 0.193],
    [0.82, 0.302, 0.194],
    [0.95, 0.308, 0.169],
    [1.04, 0.252, 0.137],
    [1.09, 0.128, 0.108],
    [1.11, 0.01, 0.01],
  ],
  0,
  32
);
const upper57 = tailor(
  [
    [-0.2, 0.006, 0.006],
    [-0.14, 0.092, 0.091],
    [0.02, 0.133, 0.139],
    [0.23, 0.127, 0.13],
    [0.45, 0.113, 0.128],
    [0.61, 0.105, 0.117],
    [0.87, 0.084, 0.083],
    [1, 0.085, 0.086],
    [1.17, 0.009, 0.01],
  ],
  2
);
const fore57 = tailor(
  [
    [-0.18, 0.008, 0.008],
    [0, 0.086, 0.084],
    [0.22, 0.098, 0.099],
    [0.49, 0.083, 0.081],
    [0.83, 0.062, 0.066],
    [1, 0.055, 0.057],
    [1.07, 0.006, 0.006],
  ],
  2
);
const glove57 = tailor(
  [
    [0.58, 0.006, 0.006],
    [0.61, 0.083, 0.085],
    [0.69, 0.085, 0.085],
    [0.79, 0.074, 0.068],
    [0.94, 0.094, 0.089],
    [1.12, 0.092, 0.074],
    [1.23, 0.059, 0.06],
    [1.28, 0.009, 0.009],
  ],
  3
);
const thigh57 = tailor(
  [
    [-0.17, 0.01, 0.01],
    [0, 0.123, 0.123],
    [0.18, 0.135, 0.14],
    [0.43, 0.132, 0.128],
    [0.81, 0.102, 0.109],
    [0.96, 0.107, 0.107],
    [1.12, 0.076, 0.076],
    [1.19, 0.008, 0.008],
  ],
  1
);
const calf57 = tailor(
  [
    [-0.16, 0.007, 0.007],
    [0, 0.104, 0.105],
    [0.21, 0.107, 0.103],
    [0.36, 0.105, 0.108],
    [0.71, 0.08, 0.082],
    [0.94, 0.07, 0.071],
    [1.08, 0.01, 0.01],
  ],
  1
);
function fit57(g, a, b, ref, col = 'ffffff') {
  const diff = b.map((v, k) => v - a[k]),
    y = norm(diff);
  let x = Array.from(ref.slice(0, 3));
  if (Math.abs(dot(x, y)) > 0.97) x = Array.from(ref.slice(8, 11));
  const z = norm(cross(x, y));
  x = cross(y, z);
  draw(g, new Float32Array([...x, 0, ...diff, 0, ...z, 0, ...a, 1]), col);
}

const seat57 = tailor(
  [
    [-0.14, 0.025, 0.025],
    [-0.11, 0.165, 0.14],
    [-0.052, 0.242, 0.185],
    [0.045, 0.253, 0.194],
    [0.108, 0.228, 0.177],
    [0.142, 0.198, 0.151],
    [0.148, 0.02, 0.02],
  ],
  1,
  20
);
// Continuous articulated skin: rings share vertices across the elbow/knee.
const skin58 = Array.from({ length: 4 }, () => {
  let g = mesh([]);
  g.gear = true;
  return g;
});
function sweep58(g, a, b, c, ref, leg) {
  const mix = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
  const u = norm(b.map((v, k) => v - a[k])),
    v = norm(c.map((v, k) => v - b[k]));
  const rings = [
    [mix(a, b, -0.19), 0.075],
    [a, leg ? 0.13 : 0.135],
    [mix(a, b, 0.25), leg ? 0.143 : 0.13],
    [mix(a, b, 0.72), leg ? 0.115 : 0.103],
    [mix(a, b, 0.94), leg ? 0.108 : 0.088],
    [b, leg ? 0.108 : 0.088],
    [mix(b, c, 0.09), leg ? 0.106 : 0.09],
    [mix(b, c, 0.35), leg ? 0.107 : 0.096],
    [mix(b, c, 0.75), leg ? 0.083 : 0.071],
    [c, leg ? 0.071 : 0.056],
  ];
  const N = 16,
    rows = [],
    data = [];
  let strip = leg ? 1 : 2;
  for (let i = 0; i < rings.length; i++) {
    const [p, r] = rings[i];
    let t = i < 4 ? u : i > 6 ? v : norm(mix(u, v, (i - 3) / 4));
    if (dot(t, t) < 0.01) t = u;
    let x = Array.from(ref.slice(0, 3));
    if (Math.abs(dot(x, t)) > 0.95) x = Array.from(ref.slice(8, 11));
    let z = norm(cross(x, t));
    x = cross(t, z);
    rows.push(
      Array.from({ length: N + 1 }, (_, j) => {
        let angle = 2 * PI * (j / N - 0.5),
          n = x.map((w, k) => w * Math.sin(angle) + z[k] * Math.cos(angle));
        return [
          ...p.map((w, k) => w + r * n[k]),
          ...n,
          j / N,
          (strip + 0.04 + 0.92 * (leg ? i / 9 : (i / 9) * 0.38)) / 4,
        ];
      })
    );
  }
  for (let i = 1; i < rows.length; i++)
    for (let j = 0; j < N; j++) {
      let a = rows[i - 1],
        b = rows[i];
      data.push(...a[j], ...a[j + 1], ...b[j], ...b[j], ...a[j + 1], ...b[j + 1]);
    }
  gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
  graphics.bound = null;
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.DYNAMIC_DRAW);
  g.n = data.length / 8;
  draw(g, I, 'ffffff');
}

let delta,
  rev = 0,
  sculptSurface74;
const rider74 = (() => {
  const [verts, tris] = JSON.parse(modelData);
  const mesh74 = mesh([]),
    out = new Float32Array(24 * tris.length);
  mesh74.n = tris.length * 3;
  mesh74.gear = true;
  mesh74.sculptAtlas = true;
  const tex = document.createElement('canvas');
  tex.width = 2048;
  tex.height = 4096;
  const c = tex.getContext('2d');
  const map = gl.createTexture();
  workshop.repaint76 = () => {
    c.clearRect(0, 0, 2048, 4096);
    const red = ['#bc3925', '#e89c26', '#275ebc', '#238159', '#292833'][kit.top],
      ink = '#192234',
      cream = '#ffe4ad',
      teal = '#13676a';
    for (let side = 0; side < 2; side++) {
      c.save();
      c.translate(512 + side * 1024, 512);
      c.scale(side ? -550 : 550, -550);
      function rect(col, x, y, w, h) {
        c.fillStyle = col;
        c.fillRect(x, y, w, h);
      }
      function path(col, ...xy) {
        c.fillStyle = col;
        c.beginPath();
        for (let i = 0; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
        c.closePath();
        c.fill();
      }
      rect(
        look?.jeans ? '#' + look.jeans : ['#324865', '#7594af', '#353539', '#ab885e'][kit.denim],
        -1,
        -1,
        2,
        2
      );
      for (let y = -1; y < 0.2; y += 0.006) rect('#9dbbd71a', -1, y, 2, 0.002);
      for (let s of [-1, 1]) {
        c.save();
        c.scale(s, 1);
        rect('#1c3147', 0.236, -1, 0.02, 1);
        rect('#ae8f68', 0.239, -1, 0.003, 1);
        for (let i = 0; i < 5; i++) rect('#202d4077', 0.061, -0.42 + i * 0.017, 0.18, 0.007);
        c.restore();
      }
      rect(ink, -1, 0.063, 2, 0.067);
      rect(red, -1, 0.13, 2, 0.7);
      rect(teal, -1, 0.13, 2, 0.123);
      rect(ink, -1, 0.127, 2, 0.031);
      rect(cream, -1, 0.206, 2, 0.036);
      rect(red, -1, 0.216, 2, 0.009);
      for (let s of [-1, 1]) {
        c.save();
        c.scale(s, 1);
        path(ink, 0.14, 0.64, 0.44, 0.705, 0.9, 0.25, 0.9, -0.09, 0.55, -0.09, 0.31, 0.306, 0.245, 0.475);
        path(teal, 0.23, 0.64, 0.4, 0.637, 0.82, 0.236, 0.6, 0.07, 0.322, 0.404);
        path(cream, 0.337, 0.678, 0.39, 0.667, 0.8, 0.268, 0.745, 0.253);
        path(red, 0.395, 0.339, 0.6, 0.526, 0.75, 0.348, 0.554, 0.168);
        for (let t of [0.796, 0.854, 0.872]) {
          path(cream, 0.28, t - 0.28, 0.75, t - 0.75, 0.75, t - 0.73, 0.28, t - 0.26);
        }
        path('#161824', 0.47, -0.1, 0.88, -0.1, 0.88, 0.39, 0.47, -0.02);
        path(ink, 0.465, 0.1, 0.703, 0.338, 0.79, 0.24, 0.56, 0.005);
        path('#cd762e', 0.468, 0.08, 0.698, 0.31, 0.71, 0.298, 0.48, 0.068);
        c.restore();
      }
      rect(ink, -0.16, 0.585, 0.32, 0.043);
      rect('#' + ['bd7140', 'efb889', 'ac6c44', '814626', '542d1c'][kit.skin], -0.16, 0.628, 0.32, 0.28);
      c.scale(1, -1);
      c.textAlign = 'center';
      if (!side) {
        c.font = 'italic 900 .305px sans-serif';
        c.save();
        c.scale(0.001, 0.001);
        c.font = 'italic 900 305px sans-serif';
        c.lineWidth = 23;
        c.strokeStyle = ink;
        c.strokeText(kit.number, -5, -0.274 * 1000, 0.34 * 1000);
        c.fillStyle = cream;
        c.fillText(kit.number, -5, -274, 340);
        c.font = '900 51px sans-serif';
        c.fillText('SALTLAKE', 0, -514, 289);
        c.restore();
      } else {
        rect(ink, -0.012, -0.62, 0.024, 0.49);
        rect('#d7b797', -0.003, -0.59, 0.006, 0.44);
        c.scale(0.001, 0.001);
        c.fillStyle = cream;
        c.font = 'italic 900 83px sans-serif';
        c.fillText(kit.number, 115, -410, 110);
        rect(ink, -193, -461, 134, 42);
        rect(cream, -184, -450, 114, 5);
        rect(cream, -175, -436, 98, 5);
      }
      c.restore();
    }
    for (let front = 0; front < 2; front++) {
      c.save();
      c.translate(512 + 1024 * front, 1536);
      c.scale(1, -1);
      const dark = '#141318',
        edge = '#887464',
        brass = '#e8b873',
        ivory = '#ffdfab',
        ox = '#983921';
      function line(color, w, ...pts) {
        c.beginPath();
        for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
        c.strokeStyle = color;
        c.lineWidth = w;
        c.stroke();
      }
      function panel(col, ...pts) {
        c.beginPath();
        for (let i = 0; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
        c.closePath();
        c.fillStyle = col;
        c.fill();
        c.lineWidth = 3;
        c.strokeStyle = dark;
        c.stroke();
      }
      function stud(x, y, r) {
        for (const [k, col] of [
          [1, dark],
          [0.79, brass],
          [0.45, '#775740'],
        ]) {
          c.fillStyle = col;
          c.beginPath();
          c.arc(x, y, r * k, 0, Math.PI * 2);
          c.fill();
        }
      }
      const grad = c.createLinearGradient(0, 74, 0, 370);
      for (const [a, b] of [
        [0, '#211d20'],
        [0.25, '#383033'],
        [0.55, '#241f22'],
        [0.87, '#433a37'],
        [1, '#1c191b'],
      ])
        grad.addColorStop(
          a,
          look?.jacket
            ? '#' + tint(look.jacket, 0.65 + parseInt(b.slice(1, 3), 16) / 100)
            : [b, '#72202a', '#9e6138', '#223961'][kit.jacket] || b
        );
      c.fillStyle = grad;
      c.fillRect(-512, -512, 1024, 1024);
      for (const s of [-1, 1]) {
        c.save();
        c.scale(s, 1);
        line(dark, 9, 118, 64, 104, 167, 140, 256, 153, 375);
        line(edge, 1.6, 115, 64, 101, 167, 137, 256, 150, 375);
        line(dark, 14, 168, 382, 330, 220);
        line(ox, 9, 168, 382, 330, 220);
        line(brass, 3, 181, 382, 343, 220);
        for (let j = 0; j < 5; j++) {
          const t = 11 * j;
          line(dark, 6, 245 + t, 101 - t, 331 + t, 187 - t);
          line('#524845', 2, 245 + t, 104 - t, 331 + t, 190 - t);
        }
        line(dark, 18, 290, 32, 405, 147);
        line(edge, 2, 292, 40, 399, 147);
        panel('#262328', 54, 352, 222, 330, 206, 309, 75, 317);
        line(edge, 2, 81, 346, 207, 328);
        stud(105, 332, 7);
        if (front) {
          line(dark, 11, 25, 70, 32, 180, 89, 341);
          c.setLineDash([3, 2]);
          line(brass, 4, 25, 70, 32, 180, 89, 341);
          c.setLineDash([]);
          panel('#544944', 34, 181, 136, 278, 97, 288, 137, 303, 78, 355, 61, 274);
          line('#aa8a69', 2, 40, 197, 129, 276, 92, 285);
          stud(111, 270, 7);
          stud(111, 306, 6);
          line(dark, 11, 68, 114, 114, 165);
          line(brass, 3, 68, 114, 114, 165);
          stud(111, 161, 4);
        } else {
          line(dark, 6, 0, 293, 107, 306, 158, 336);
          line(edge, 2, 0, 289, 109, 302, 158, 332);
          for (let i = 0; i < 3; i++)
            panel(
              i === 0 ? ivory : '#cf7a39',
              50,
              236 - i * 17,
              124 - i * 10,
              252 - i * 20,
              107 - i * 10,
              231 - i * 19,
              51,
              222 - i * 16
            );
        }
        c.restore();
      }
      line(dark, 17, -170, 94, 170, 94);
      line(edge, 2, -170, 101, 170, 101);
      if (!front) {
        for (const [r, col] of [
          [73, dark],
          [69, brass],
          [66, ox],
          [60, dark],
        ]) {
          c.beginPath();
          c.arc(0, 211, r, 0, Math.PI * 2);
          c.fillStyle = col;
          c.fill();
        }
        c.scale(1, -1);
        c.textAlign = 'center';
        c.fillStyle = ivory;
        c.font = 'italic 900 86px sans-serif';
        c.fillText(kit.number, -3, -181, 107);
        c.font = '900 24px sans-serif';
        c.fillText('SALTLAKE', 0, -298, 149);
        c.fillStyle = brass;
        c.font = '900 18px sans-serif';
        c.fillText('SPEEDHOGS', 0, -112, 134);
      }
      c.restore();
    }
    for (let side = 0; side < 2; side++) {
      c.save();
      c.translate(512 + side * 1024, 2348);
      c.scale(1, -1);
      const thread = '#d8a86e',
        shade = '#142238',
        fade = '#c4d5da32',
        denim = look?.jeans ? '#' + look.jeans : ['#395776', '#7194b0', '#44464b', '#ae875e'][kit.denim];
      c.fillStyle = denim;
      c.fillRect(-512, -1748, 1024, 2048);
      function line(col, w, ...a) {
        c.strokeStyle = col;
        c.lineWidth = w;
        c.beginPath();
        for (let i = 0; i < a.length; i += 2) c.lineTo(a[i], a[i + 1]);
        c.stroke();
      }
      function seam(...p) {
        line('#111a2599', 10, ...p);
        c.setLineDash([6, 4]);
        line(thread, 2.6, ...p);
        c.setLineDash([]);
      }
      function rivet(x, y, r = 7) {
        for (const [f, col] of [
          [1, '#35251e'],
          [0.8, '#c78654'],
          [0.48, '#f8c98a'],
        ]) {
          c.fillStyle = col;
          c.beginPath();
          c.arc(x, y, r * f, 0, 7);
          c.fill();
        }
      }
      for (let y = -2800; y < 400; y += 5) line('#ccdde934', 1, -512, y, 512, y + 1024);
      for (let s of [-1, 1]) {
        c.save();
        c.scale(s, 1);
        for (const [x, y, r] of [
          [213, -395, 285],
          [254, -774, 175],
          [243, -130, 160],
        ]) {
          let g = c.createRadialGradient(x, y, 5, x, y, r);
          g.addColorStop(0, fade);
          g.addColorStop(1, '#ffffff00');
          c.fillStyle = g;
          c.fillRect(x - r, y - r, r * 2, r * 2);
        }
        seam(351, 140, 379, -201, 382, -505, 403, -860, 429, -1470);
        for (let j = 0; j < 4; j++) {
          line('#101b293d', 12, 70, -118 - j * 44, 214, -95 - j * 36, 325, -72 - j * 44);
          line(fade, 5, 80, -107 - j * 44, 236, -80 - j * 38);
        }
        if (side) {
          c.fillStyle = '#132436aa';
          c.beginPath();
          c.moveTo(153, 116);
          c.quadraticCurveTo(220, 3, 375, -22);
          c.lineTo(370, 116);
          c.fill();
          for (let v of [0, 12]) seam(144 - v, 120, 177 - v, 64, 215 - v, 23, 282 - v, -11, 371, -38 - v);
          rivet(170, 60);
          rivet(310, -30);
          if (s === 1) {
            seam(232, 39, 324, 54);
            rivet(247, 40);
          }
        } else {
          seam(0, 3, 361, 95);
          c.fillStyle = denim;
          c.beginPath();
          c.moveTo(65, -43);
          c.lineTo(320, -3);
          c.lineTo(322, -237);
          c.lineTo(181, -310);
          c.lineTo(64, -265);
          c.fill();
          seam(65, -43, 320, -3, 322, -237, 181, -310, 64, -265, 65, -43);
          seam(67, -73, 317, -33);
          seam(71, -145, 180, -198, 313, -112);
          rivet(77, -56);
          rivet(308, -20);
        }
        c.restore();
      }
      if (side) {
        seam(-9, 118, -9, -235);
        seam(40, 113, 40, -140, 29, -183, -8, -204);
      } else seam(0, 120, 0, -242);
      c.fillStyle = '#121f3144';
      c.fillRect(-480, 109, 960, 120);
      seam(-470, 115, 470, 115);
      seam(-470, 215, 470, 215);
      c.fillStyle = '#37271f';
      c.fillRect(-452, 135, 904, 60);
      line('#976543', 3, -450, 188, 450, 188);
      line('#835b40', 3, -450, 142, 450, 142);
      for (let x of [-312, -142, 142, 312, ...(side ? [] : [0])]) {
        c.fillStyle = denim;
        c.fillRect(x - 17, 98, 34, 127);
        seam(x - 14, 100, x - 14, 220);
        seam(x + 14, 100, x + 14, 220);
      }
      if (side) {
        line('#cb9a60', 10, -54, 130, -54, 201, 54, 201, 54, 130, -54, 130);
        line('#ebbe87', 7, -50, 165, 13, 165);
        rivet(60, 166);
      }
      for (let y of [-1424, -1459]) seam(-500, y, 500, y);
      c.restore();
    }
    const pixels = c.getImageData(0, 0, 2048, 4096);
    let seed = 74;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const n = (seed >> 24) * 0.106;
      for (let k = 0; k < 3; k++) pixels.data[i + k] += n;
    }
    c.putImageData(pixels, 0, 0);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'gear'), 3);
    gl.activeTexture(gl.TEXTURE0);
  };
  workshop.repaint76();
  gl.activeTexture(gl.TEXTURE3);
  gl.bindTexture(gl.TEXTURE_2D, gearMap);
  gl.activeTexture(gl.TEXTURE0);
  // Relax the hourglass profile between the pelvis and lower ribs.
  for (let i = 0; i < 7425; i++) {
    const p = verts[i],
      [x, y, z] = p;
    if (y < -0.064 || y > 0.31 || Math.abs(x) > 0.338) continue;
    const smooth = (t) => {
      t = clamp(t, 0, 1);
      return t * t * (3 - 2 * t);
    };
    const blend =
      smooth((y + 0.064) / 0.105) * smooth((0.31 - y) / 0.108) * smooth((0.338 - Math.abs(x)) / 0.067);
    const shell = i >= 4802;
    const a = 0.241 + 0.012 * y + (shell ? 0.016 : 0),
      b = 0.173 + 0.012 * y + (shell ? 0.016 : 0);
    const radius = Math.hypot(x / a, z / b);
    if (radius < 0.65) continue;
    const factor = 1 + blend * (1 / radius - 1);
    p[0] *= factor;
    p[2] *= factor;
    const n = norm([x / (a * a), -0.012, z / (b * b)]),
      w = blend * clamp(1 - Math.abs(p[4]) * 0.6, 0, 1);
    const N = norm(n.map((v, k) => lerp(p[3 + k], v, w)));
    for (let k = 0; k < 3; k++) p[3 + k] = N[k];
  }
  delta = new Float32Array(JSON.parse(sculptData));
  if (delta.length !== verts.length * 3) throw Error('Rider sculpt vertex mismatch');
  const adj = verts.map(() => new Set()),
    normals = verts.map((v) => v.slice(3, 6));
  for (const t of tris) for (const a of t) for (const b of t) if (a !== b) adj[a].add(b);
  for (const v of verts) {
    const s = Math.sign(v[0]),
      x = Math.abs(v[0]),
      y = v[1],
      a = (x - y - 0.54) * 0.707;
    if (x < 0.44 || a < -0.051) continue;
    const k = clamp((a + 0.051) / 0.09, 0, 1),
      b = (x + y - 0.76) * 0.707;
    const l = a * (1 - 0.95 * k),
      w = b * (1 - 0.58 * k);
    v[0] = s * (0.65 + 0.707 * (w + l));
    v[1] = 0.11 + 0.707 * (w - l);
    v[2] *= 1 - 0.56 * k;
  }
  const rest = verts.map((v) => v.slice(0, 3));
  const tmp = new Float32Array(6 * verts.length);
  let offset = 0,
    last = '';
  for (const face of tris) {
    const front = face.reduce((v, i) => v + verts[i][5], 0) < 0;
    for (const i of face) {
      const [x, y] = verts[i];
      if (i >= 7425) {
        out[offset + 6] = (front ? 0.75 : 0.25) + ((front ? -1 : 1) * x * 1480) / 2048;
        out[offset + 7] = 1 + (300 - y * 1860) / 2048;
        offset += 8;
        continue;
      }
      out[offset + 6] = (front ? 0.75 : 0.25) + ((front ? -1 : 1) * x * 550) / 2048;
      out[offset + 7] = (i >= 4802 ? 0.75 : 0.25) - (550 * y) / 2048;
      offset += 8;
    }
  }
  const boneData = new Float32Array(160);
  let staticKey = null,
    skinBuffer = null,
    packed = null;
  const stride = 44;
  // Topology and rest geometry never change on impact. Only the dominant
  // attachment of triangles spanning multiple bones needs to be resolved.
  const winners = new Uint8Array(tris.length * 3),
    attachment = new Float32Array(10);
  const mixed = [],
    scores = new Float64Array(10);
  let attachmentBuffer = null;
  function updateAttachments(groups) {
    for (let i = 0; i < 10; i++) attachment[i] = groups.indexOf(groups[i]);
    for (const t of mixed) {
      scores.fill(0);
      let best = 0,
        high = 0;
      for (const i of tris[t]) {
        const v = verts[i];
        for (let j = 6; j < v.length; j += 2) {
          const id = attachment[v[j]],
            score = (scores[id] += v[j + 1]);
          if (score > high) {
            high = score;
            best = id;
          }
        }
      }
      winners.fill(best, 3 * t, 3 * t + 3);
    }
  }
  function packSkin() {
    packed ??= new Float32Array(tris.length * 3 * stride);
    let offset = 0,
      uv = 6;
    const ids = new Float32Array(12),
      weights = new Float32Array(12);
    for (const tri of tris) {
      const first = verts[tri[0]][6];
      let shared = true;
      ids.fill(0);
      weights.fill(0);
      for (let k = 0; k < 3; k++) {
        const v = verts[tri[k]];
        for (let j = 6; j < v.length; j += 2) {
          if (v[j] !== first) shared = false;
          const slot = 4 * k + (j - 6) / 2;
          ids[slot] = v[j];
          weights[slot] = v[j + 1];
        }
      }
      if (!shared) mixed.push(offset / (3 * stride));
      else winners.fill(255, offset / stride, offset / stride + 3);
      // Single-bone triangles keep their face normal under rigid transforms.
      let face = null;
      if (
        weights[0] === 1 &&
        weights[4] === 1 &&
        weights[8] === 1 &&
        ids[0] === ids[4] &&
        ids[4] === ids[8] &&
        tri.every((i) => verts[i].length === 8)
      ) {
        const a = verts[tri[0]],
          b = verts[tri[1]],
          c = verts[tri[2]];
        const x = b[0] - a[0],
          y = b[1] - a[1],
          z = b[2] - a[2],
          u = c[0] - a[0],
          v = c[1] - a[1],
          w = c[2] - a[2];
        const nx = y * w - z * v,
          ny = z * u - x * w,
          nz = x * v - y * u;
        const f = (nx * a[3] + ny * a[4] + nz * a[5] < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
        face = [nx * f, ny * f, nz * f];
      }
      for (let k = 0; k < 3; k++, offset += stride, uv += 8) {
        const v = verts[tri[k]],
          b = (k + 1) % 3,
          c = (k + 2) % 3;
        for (let j = 0; j < 6; j++) packed[offset + j] = v[j];
        packed[offset + 19] = face ? 1 : 0;
        if (face) for (let j = 0; j < 3; j++) packed[offset + 3 + j] = 0.78 * face[j] + 0.22 * v[3 + j];
        packed[offset + 6] = out[uv];
        packed[offset + 7] = out[uv + 1];
        for (let j = 0; j < 4; j++) {
          packed[offset + 8 + j] = ids[k * 4 + j];
          packed[offset + 12 + j] = weights[k * 4 + j];
          packed[offset + 24 + j] = ids[b * 4 + j];
          packed[offset + 28 + j] = weights[b * 4 + j];
          packed[offset + 32 + j] = ids[c * 4 + j];
          packed[offset + 36 + j] = weights[c * 4 + j];
        }
        for (let j = 0; j < 3; j++) {
          packed[offset + 16 + j] = verts[tri[b]][j];
          packed[offset + 20 + j] = verts[tri[c]][j];
          packed[offset + 40 + j] = verts[tri[0]][j + 3];
        }
        packed[offset + 43] = k;
      }
    }
  }
  function drawSkin(bones, split) {
    if (graphics.capture) return false;
    const separated = split && Object.keys(split).length;
    const key = separated ? JSON.stringify(split) : 'whole';
    if (!skinBuffer) {
      skinBuffer = gl.createBuffer();
      attachmentBuffer = gl.createBuffer();
      if (!skinBuffer || !attachmentBuffer) {
        graphics.skinEnabled = false;
        return false;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, skinBuffer);
      graphics.bound = null;
      packSkin();
      gl.bufferData(gl.ARRAY_BUFFER, packed, gl.STATIC_DRAW);
      if (gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) !== packed.byteLength) {
        graphics.skinEnabled = false;
        return false;
      }
      if (graphics.activePass) graphics.activePass.uploadBytes = packed.byteLength;
      packed = null;
      gl.bindBuffer(gl.ARRAY_BUFFER, attachmentBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, winners, gl.DYNAMIC_DRAW);
      if (gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) !== winners.byteLength) {
        graphics.skinEnabled = false;
        return false;
      }
    }
    const u = graphics.shadowPass ? depthSkin : mainSkin;
    gl.bindBuffer(gl.ARRAY_BUFFER, attachmentBuffer);
    graphics.bound = null;
    if (separated && key !== staticKey) {
      const groups = [0, 0];
      for (const root of [3, 6, 9, 12]) groups.push(split[root] || 0, split[root + 1] || split[root] || 0);
      updateAttachments(groups);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, winners);
      if (graphics.activePass) graphics.activePass.attachmentBytes = winners.byteLength;
      staticKey = key;
    }
    gl.uniform1i(u.divided, separated ? 1 : 0);
    if (separated) gl.uniform1fv(u.attachment, attachment);
    gl.enableVertexAttribArray(u.winner);
    gl.vertexAttribPointer(u.winner, 1, gl.UNSIGNED_BYTE, false, 1, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, skinBuffer);
    for (let i = 0; i < 10; i++) {
      const m = bones[i],
        o = i * 16;
      for (let col = 0; col < 4; col++)
        for (let j = 0; j < 3; j++) boneData[o + 4 * col + j] = m[3 * col + j];
      boneData[o + 15] = 1;
    }
    gl.uniform1i(u.on, 1);
    gl.uniformMatrix4fv(u.pose, false, boneData);
    if (graphics.activePass) {
      graphics.activePass.poseBytes = boneData.byteLength;
      graphics.activePass.skinning = 'gpu';
    }
    function attr(loc, n, offset) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, offset * 4);
    }
    attr(ap, 3, 0);
    const slots = graphics.shadowPass ? 2 : 4;
    for (let i = 0; i < slots; i++) attr(instanceSlot + i, 4, 8 + 4 * i);
    if (!graphics.shadowPass) {
      attr(an, 3, 3);
      attr(riderUV, 2, 6);
      for (let i = 0; i < 5; i++) attr(skinExtra[i], 4, 24 + 4 * i);
    }
    // Reuse the normal material, atlas, path and height transforms.
    const saved = mesh74.b;
    mesh74.b = graphics.bound = skinBuffer;
    try {
      draw74();
    } finally {
      mesh74.b = saved;
      graphics.bound = null;
      gl.uniform1i(u.on, 0);
      gl.disableVertexAttribArray(u.winner);
      for (let i = 0; i < slots; i++) gl.disableVertexAttribArray(instanceSlot + i);
      if (!graphics.shadowPass) for (const loc of skinExtra) gl.disableVertexAttribArray(loc);
    }
    return true;
  }
  function draw74() {
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.activeTexture(gl.TEXTURE0);
    draw(mesh74, I, 'ffffff');
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, gearMap);
    gl.activeTexture(gl.TEXTURE0);
  }
  return function (P, h, split) {
    mesh74.n = (kit.jacket === 4 ? 10331 : tris.length) * 3;
    const key = graphics.skinEnabled
      ? null
      : [rev, kit.shoulder, kit.waist, kit.depth, kit.legs, P, JSON.stringify(split)].join(';');
    if (key !== null && key === last) {
      draw74();
      return;
    }
    last = key;
    if (!sculptSurface74) {
      for (let i = 0; i < verts.length; i++) {
        const [x, y, z] = rest[i],
          chest = clamp((y - 0.26) * 4, 0, 1),
          leg = clamp((0.06 - y) * 7, 0, 1),
          side = clamp((Math.abs(x) - 0.22) * 7, 0, 1);
        const dx = (kit.shoulder / 100 - 1) * clamp(x, -0.24, 0.24);
        verts[i][1] = y;
        if (i >= 7425) {
          const f = clamp((0.06 - y) / 0.26, 0, 1),
            center = Math.sign(x) * (0.131 - 0.073 * y);
          verts[i][0] = x + (x - center * f) * (kit.legs / 100 - 1) * f + x * (1 - f) * (kit.waist / 100 - 1);
          verts[i][2] = z * (1 + f * (kit.legs / 100 - 1));
          continue;
        }
        verts[i][0] =
          x +
          leg * (x - Math.sign(x) * 0.16) * (kit.legs / 100 - 1) +
          (1 - leg) * (dx * Math.max(chest, side) + x * (kit.waist / 100 - 1) * (1 - chest) * (1 - side));
        verts[i][2] =
          z * (1 + leg * (kit.legs / 100 - 1) + (1 - leg) * chest * (1 - side) * (kit.depth / 100 - 1));
      }
      for (let i = 0; i < verts.length; i++) {
        for (let k = 0; k < 3; k++) verts[i][k] += delta[3 * i + k];
        const v = verts[i];
        if (i < 4802 && Math.abs(v[0]) < 0.35 && rest[i][1] < 0.16) {
          const tuck = 1 - 0.23 * clamp((0.16 - rest[i][1]) / 0.04, 0, 1);
          v[0] *= tuck;
          v[2] *= tuck;
        }
      }
      for (let i = 0; i < verts.length; i++) {
        const n = normals[i],
          v = verts[i],
          q = n.slice();
        for (const j of adj[i]) {
          const t = verts[j],
            d = [t[0] - v[0], t[1] - v[1], t[2] - v[2]];
          const a =
            (delta[3 * j] - delta[3 * i]) * n[0] +
            (delta[3 * j + 1] - delta[3 * i + 1]) * n[1] +
            (delta[3 * j + 2] - delta[3 * i + 2]) * n[2];
          const f = (2 * a) / (adj[i].size * (dot(d, d) + 0.00001));
          for (let k = 0; k < 3; k++) q[k] -= d[k] * f;
        }
        const N = norm(q);
        for (let k = 0; k < 3; k++) v[3 + k] = N[k];
      }
    }
    const axes = [0, 4, 8].map((i) => Array.from(h.slice(i, i + 3)));
    const diff = (a, b) => a.map((x, k) => x - b[k]);
    const X = norm(diff(P[12], P[6])),
      Z = norm(cross(X, axes[1])),
      pel = [X, cross(Z, X), Z];
    function matrix(R, center, x, y) {
      return [...R.flat(), ...center.map((v, k) => v - x * R[0][k] - y * R[1][k])];
    }
    const bones = [matrix(pel, P[0], 0, 0), matrix(axes, P[1], 0, 0.52)];
    function limb(R, i, x, y, dx, dy) {
      const origin = P[split?.[i] ?? i],
        L = Math.hypot(dx, dy),
        a = R[0].map((v, k) => (dx * v + dy * R[1][k]) / L),
        b = norm(diff(P[i + 1], origin));
      const w = cross(a, b),
        d = dot(a, b);
      const rot = R.map((r) => {
        const t = cross(w, r),
          u = cross(w, t);
        return r.map((v, k) => (d < -0.999 ? 2 * dot(r, R[2]) * R[2][k] - v : v + t[k] + u[k] / (1 + d)));
      });
      bones.push(matrix(rot, origin, x, y));
    }
    for (const s of [-1, 1]) {
      let i = s < 0 ? 3 : 9;
      limb(axes, i, 0.24 * s, 0.52, 0.21 * s, -0.21);
      limb(axes, i + 1, 0.45 * s, 0.31, 0.2 * s, -0.2);
      limb(pel, i + 3, 0.13 * s, 0, 0.03 * s, -0.41);
      limb(pel, i + 4, 0.16 * s, -0.41, 0.03 * s, -0.41);
    }
    if (graphics.skinEnabled && drawSkin(bones, split)) {
      sculptSurface74 = { verts, tris, tmp, bones, adj };
      return;
    }
    const rebuildStart = performance.now();
    if (graphics.activePass) graphics.activePass.skinning = 'cpu';
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i],
        base = 6 * i;
      for (let k = 0; k < 6; k++) tmp[base + k] = 0;
      for (let j = 6; j < v.length; j += 2) {
        const m = bones[v[j]],
          w = v[j + 1];
        for (let k = 0; k < 3; k++) {
          tmp[base + k] += w * (m[k] * v[0] + m[k + 3] * v[1] + m[k + 6] * v[2] + m[k + 9]);
          tmp[base + k + 3] += w * (m[k] * v[3] + m[k + 3] * v[4] + m[k + 6] * v[5]);
        }
      }
    }
    sculptSurface74 = { verts, tris, tmp, bones, adj };
    let o = 0;
    if (split && Object.keys(split).length) {
      const groups = [0, 0];
      for (const root of [3, 6, 9, 12]) groups.push(split[root] || 0, split[root + 1] || split[root] || 0);
      for (const tri of tris) {
        const scores = {};
        let best = 0,
          high = 0;
        for (const i of tri) {
          const v = verts[i];
          for (let j = 6; j < v.length; j += 2) {
            const id = groups[v[j]],
              score = (scores[id] = (scores[id] || 0) + v[j + 1]);
            if (score > high) {
              high = score;
              best = id;
            }
          }
        }
        for (const i of tri) {
          const v = verts[i];
          let total = 0;
          out.fill(0, o, o + 6);
          for (let j = 6; j < v.length; j += 2) {
            if (groups[v[j]] !== best) continue;
            const m = bones[v[j]],
              w = v[j + 1];
            total += w;
            for (let k = 0; k < 3; k++) {
              out[o + k] += w * (m[k] * v[0] + m[k + 3] * v[1] + m[k + 6] * v[2] + m[k + 9]);
              out[o + k + 3] += w * (m[k] * v[3] + m[k + 3] * v[4] + m[k + 6] * v[5]);
            }
          }
          if (!total) {
            const m = bones[groups.indexOf(best)];
            for (let k = 0; k < 3; k++) {
              out[o + k] = m[k] * v[0] + m[k + 3] * v[1] + m[k + 6] * v[2] + m[k + 9];
              out[o + k + 3] = v[k + 3];
            }
          } else for (let k = 0; k < 6; k++) out[o + k] /= total;
          o += 8;
        }
      }
    } else
      for (const tri of tris)
        for (const i of tri) {
          for (let k = 0; k < 6; k++) out[o + k] = tmp[i * 6 + k];
          o += 8;
        }
    for (let t = 0; t < out.length; t += 24) {
      let ax = out[t + 8] - out[t],
        ay = out[t + 9] - out[t + 1],
        az = out[t + 10] - out[t + 2],
        bx = out[t + 16] - out[t],
        by = out[t + 17] - out[t + 1],
        bz = out[t + 18] - out[t + 2];
      let x = ay * bz - az * by,
        y = az * bx - ax * bz,
        z = ax * by - ay * bx;
      const f = (x * out[t + 3] + y * out[t + 4] + z * out[t + 5] < 0 ? -1 : 1) / (Math.hypot(x, y, z) || 1);
      for (let j = t + 3; j < t + 24; j += 8) {
        out[j] = x * f * 0.78 + 0.22 * out[j];
        out[j + 1] = y * f * 0.78 + 0.22 * out[j + 1];
        out[j + 2] = z * f * 0.78 + 0.22 * out[j + 2];
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh74.b);
    graphics.bound = null;
    if (graphics.activePass)
      graphics.activePass.uploadBytes = (graphics.activePass.uploadBytes || 0) + out.byteLength;
    const submitStart = performance.now();
    gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW);
    if (graphics.activePass) {
      graphics.activePass.rebuildMs = submitStart - rebuildStart;
      graphics.activePass.submitMs = performance.now() - submitStart;
    }
    draw74();
  };
})();
const handShapes = new Map();
function handShape(side, closed) {
  const key = side * (closed ? 2 : 1);
  if (handShapes.has(key)) return handShapes.get(key);
  const d = [];
  function loft(rows) {
    let prev;
    for (const [y, x, z, w, h] of rows) {
      const ring = Array.from({ length: 12 }, (_, i) => {
        const a = (i * Math.PI) / 6,
          soft = (v) => Math.sign(v) * Math.pow(Math.abs(v), 0.76);
        return [(-side * x + w * soft(Math.cos(a))) * 0.001, y * 0.001, (z + h * soft(Math.sin(a))) * 0.001];
      });
      if (prev)
        for (let i = 0; i < 12; i++) {
          const j = (i + 1) % 12;
          tri(d, prev[i], prev[j], ring[j]);
          tri(d, prev[i], ring[j], ring[i]);
        }
      prev = ring;
    }
  }
  loft([
    [22, 0, 0, 42, 48],
    [-8, 0, 0, 48, 55],
    [-46, 0, 0, 55, 74],
    [-82, 0, 1, 54, 76],
    ...(closed
      ? [
          [-111, 6, 1, 56, 74],
          [-133, 12, 0, 49, 68],
          [-146, 14, -3, 34, 56],
          [-150, 14, -4, 1, 1],
        ]
      : [
          [-108, 1, 1, 47, 71],
          [-149, 10, 0, 37, 65],
          [-174, 17, -5, 27, 54],
          [-187, 21, -9, 15, 38],
          [-191, 22, -11, 1, 1],
        ]),
  ]);
  loft([
    [-17, 6, -35, 14, 16],
    [-40, 18, -57, 30, 29],
    [-64, 30, -75, 30, 29],
    [-87, 46, -83, 26, 24],
    [-105, closed ? 65 : 54, closed ? -66 : -85, 23, 22],
    [-120, closed ? 68 : 57, closed ? -57 : -81, 13, 14],
    [-124, closed ? 68 : 57, closed ? -56 : -80, 1, 1],
  ]);
  const g = mesh(d);
  handShapes.set(key, g);
  return g;
}
// Hold the rider's gloves to the bars while the bike is being drawn.
let heldBars = null;
function drawGrippedRider(bike, front) {
  const prior = heldBars;
  heldBars = { bike, front, frames: {} };
  try {
    dollDraw(bike.body);
  } finally {
    heldBars = prior;
  }
}
function fitGrips(body, pose) {
  const { bike, front: F, frames } = heldBars;
  if (bike.body !== body || body.preview || bike.debris) return;
  const scale = kit.height / 100;
  for (const side of [-1, 1]) {
    const i = side < 0 ? 5 : 11,
      hand = body.doll.points[i];
    if (
      !hand.pin ||
      hand.island ||
      hand.release ||
      body.separated?.[i - 1] != null ||
      bike.swing?.side === side ||
      bike.chargeSide === side ||
      (side === 1 && (bike.gun || bike.bat || bike.machete))
    )
      continue;
    const lateral = [F[0], F[1], F[2]],
      up = [F[4], F[5], F[6]],
      back = [F[8], F[9], F[10]];
    const grip = lateral.map((v, k) => F[12 + k] + side * 0.364 * v + 0.835 * up[k] + 0.375 * back[k]);
    const bar = norm(lateral.map((v, k) => v + ((side * 0.052) / 0.168) * back[k]));
    const aft = cross(bar, up);
    const arm = pose[i - 1].map((v, k) => v - grip[k]),
      tilt = clamp(Math.atan2(dot(arm, up), dot(arm, aft)), -0.25, 0.52);
    const wrist = aft.map((v, k) => v * Math.cos(tilt) + up[k] * Math.sin(tilt)),
      normal = cross(wrist, bar);
    const origin = grip.map((v, k) => v + 0.084 * wrist[k] + 0.014 * normal[k]);
    origin[1] = pose[0][1] + (origin[1] - pose[0][1]) / scale;
    pose[i] = origin;
    frames[i] = new Float32Array([
      ...normal.map((v) => v * side),
      0,
      ...wrist,
      0,
      ...bar.map((v) => v * side),
      0,
      ...origin,
      1,
    ]);
  }
}
function hands03(P, skin, ride, cuffs = true) {
  for (const s of [-1, 1]) {
    const i = s < 0 ? 5 : 11,
      p = P[i],
      Y = norm(P[i - 1].map((v, j) => v - p[j]));
    const axis = norm(P[9].map((v, j) => v - P[3][j]));
    let Z = cross(axis, Y);
    if (Math.hypot(...Z) < 0.06) Z = cross(Math.abs(Y[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], Y);
    Z = norm(Z);
    const X = cross(Y, Z);
    let H = mul(
      new Float32Array([...X, 0, ...Y, 0, ...Z, 0, ...p, 1]),
      model(0, 0, 0, 1, 1, 1, ride ? 0 : s * 0.56)
    );
    if (heldBars?.frames[i]) {
      H = heldBars.frames[i];
      ride = true;
    }
    if (cuffs) {
      part(cyl, H, '382520', 0, 0.023, 0, 0.079, 0.057, 0.082);
      part(cyl, H, 'ad743a', 0, 0.004, 0, 0.08, 0.011, 0.083);
    }
    draw(handShape(s, ride), H, skin);
  }
}

function drawBiker(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'rider', drawBikerRaw, ...a);
}
function drawBikerRaw(q, P) {
  // Pose matrices and GPU-skinned vertices share race coordinates. Use the
  // pelvis as a single local frame for the entire rider on a drawn bend.
  const bent = track.path3 && race.mode !== 'finished' && !q.preview;
  if (kit.height === 100 && !bent) return drawBikerMeasured(q, P);
  // Keep the soles on the ground and the hips on the saddle. The collision rig stays standard.
  const scale = kit.height / 100;
  const pivot = q.preview ? 0 : race.foot?.body === q && !race.foot.fall ? race.foot.y : P[0][1];
  const stretch = model(0, pivot * (1 - scale), 0, 1, scale, 1);
  graphics.riderStretch = bent
    ? mul(pathMatrix(model(0, 0, P[0][2])), mul(model(0, 0, -P[0][2]), stretch))
    : stretch;
  try {
    return drawBikerMeasured(q, P);
  } finally {
    graphics.riderStretch = null;
  }
}
function drawBikerMeasured(q, P) {
  if (skyeSelected()) return drawSkye(q, P);
  if (hogSelected()) return drawHog(q, P, headAxes(q));
  if (bunnySelected()) {
    const fur = 'eee4d7',
      pink = 'd98d99',
      head = headAxes(q);
    const bone = (a, b, r) => {
      if (P[a] && P[b]) rod(I, fur, P[a], P[b], r);
    };
    bone(0, 1, 0.23);
    ball(I, fur, ...P[1], 0.23, 0.22, 0.22);
    for (const [a, b, c] of [
      [3, 4, 5],
      [9, 10, 11],
      [6, 7, 8],
      [12, 13, 14],
    ]) {
      bone(a, b, 0.095);
      bone(b, c, 0.078);
      ball(I, fur, ...P[c], 0.1, 0.095, 0.12);
    }
    ball(head, fur, 0, 0, 0, 0.22, 0.24, 0.21);
    for (const side of [-1, 1]) {
      ball(head, fur, side * 0.12, 0.34, 0.015, 0.075, 0.27, 0.066, 0, -side * 0.18);
      ball(head, pink, side * 0.12, 0.35, -0.048, 0.039, 0.205, 0.023, 0, -side * 0.18);
      ball(head, '211b24', side * 0.105, 0.035, -0.183, 0.036, 0.049, 0.026);
      ball(head, fur, side * 0.075, -0.09, -0.17, 0.1, 0.083, 0.09);
    }
    ball(head, pink, 0, -0.065, -0.25, 0.043, 0.032, 0.025);
    ball(I, 'fff8ee', P[1][0], P[1][1], P[1][2] + 0.23, 0.13, 0.13, 0.13);
    return;
  }

  const custom = $('characterChoice').value === 'custom';
  let head = headAxes(q),
    skin = ['c57a49', 'efb889', 'ac6c44', '814626', '542d1c'][kit.skin],
    gold = 'efb946',
    leather = '24202a',
    cloth = (!custom && look?.bandana) || ['116e78', 'b32b25', 'e19a25', '211d24', 'fff5d8'][kit.scarf];
  const dye = (!custom && look?.hair) || ['', '64351f', '241b1d', 'bb5521', 'ddd5c9'][kit.hair];

  if (custom)
    profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'customMesh', drawCustomBody, q, P, head, skin);
  else {
    profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'bodyMesh', rider74, P, head, q.separated);
    profilePass(
      (graphics.shadowPass ? 'shadow.' : 'main.') + 'hands',
      hands03,
      P,
      skin,
      !race.foot && !q.separated
    );
    for (const i of [8, 14]) drawLabBoot(q, P, i, head);
  }
  const sc = kit.head / 100;
  head = mul(head, model(0, 0, 0, (sc * kit.width) / 100, sc, sc));
  ball(head, skin, 0, -0.012, 0, 0.184, 0.221, 0.18);
  box(head, skin, 0, -0.113, -0.072, (0.252 * kit.jaw) / 100, 0.153, 0.186);
  const hair = dye || 'e2ab48';
  if (kit.scarf !== 5 && !kit.hat) {
    ball(head, cloth, 0, 0.111, 0, 0.205, 0.14, 0.201);
    part(
      cyl,
      head,
      kit.scarf || (!custom && look?.bandana) ? cloth : '0e535c',
      0,
      0.061,
      0,
      0.21,
      0.066,
      0.206
    );
    ball(head, cloth, 0.105, 0.074, 0.174, 0.067, 0.055, 0.063);
    rod(head, cloth, [0.11, 0.074, 0.18], [0.22, 0.015, 0.307], 0.029);
    rod(head, cloth, [0.11, 0.074, 0.18], [0.15, -0.056, 0.257], 0.023);
  } else if (kit.length !== 2) {
    ball(head, hair, 0, 0.115, 0.02, 0.19, 0.124, 0.187);
    ball(head, hair, 0, 0.048, 0.116, 0.169, 0.145, 0.089);
  }
  if (kit.length === 3 && !kit.hat)
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.42;
      ball(head, hair, 0, 0.07 + 0.195 * Math.cos(a), 0.17 * Math.sin(a), 0.048, 0.104, 0.063, 0, 0, a);
    }
  if (kit.length === 4 && !kit.hat)
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4,
        r = 0.17 * Math.sqrt(i / 18);
      ball(head, hair, r * Math.sin(a), 0.23 - r * 0.48, r * Math.cos(a), 0.077, 0.081, 0.078);
    }
  if (custom) drawRiderAccessories(head, fabrics[kit.hatColour]);
  else if (kit.shades)
    box(head, '191924', 0, 0.005, -0.174, (0.3 * kit.shades) / 100, (0.061 * kit.shades) / 100, 0.037);
  if (kit.tash === 3 || kit.tash === 4)
    ball(head, hair, 0, -0.164, -0.121, kit.tash === 3 ? 0.156 : 0.074, 0.092, 0.089);
  if (kit.tash !== 0) box(head, '693c33', 0, -0.115, -0.169, 0.105, 0.012, 0.012);
  ball(head, skin, 0, -0.04, -0.185, 0.039, 0.045, 0.041);
  for (let s of [-1, 1]) {
    ball(head, skin, s * 0.174, -0.02, 0.012, 0.039, 0.053, 0.033);
    if (kit.length !== 2)
      rod(head, dye || 'e2ab48', [s * 0.158, 0.056, 0.01], [s * 0.154, -0.083, 0.03], 0.033);
    if (kit.tash !== 2) rod(head, dye || 'f6d274', [0, -0.075, -0.193], [s * 0.114, -0.088, -0.174], 0.031);
    if (!kit.tash) rod(head, dye || 'e9ba56', [s * 0.11, -0.088, -0.174], [s * 0.115, -0.204, -0.154], 0.025);
    if (kit.tash === 3) rod(head, hair, [s * 0.143, -0.047, -0.064], [s * 0.103, -0.162, -0.135], 0.053);
    if (kit.shades) box(head, '657989', s * 0.078, 0.012, -0.206, 0.06, 0.007, 0.004);
    else {
      ball(head, 'fff3dc', s * 0.071, 0.008, -0.162, 0.035, 0.022, 0.017);
      ball(head, '221c1c', s * 0.071, 0.008, -0.177, 0.013, 0.016, 0.008);
      box(head, hair, s * 0.073, 0.042, -0.161, 0.078, 0.014, 0.014);
    }
  }
  if (kit.length >= 2) return;
  if (!q.hair) hairStep(q, 0);
  const visualHair = q.hair.map((line) => line.map((n) => ({ ...n, pos: n.pos.slice() })));
  for (const line of visualHair)
    for (let j = 0; j < line.length; j++)
      for (let k = 0; k < 3; k++) {
        const origin = head[12 + k],
          root = line[0].pos[k];
        if (!j) line[j].pos[k] = origin + (root - origin) * sc;
        else line[j].pos[k] = root + ((line[j].pos[k] - origin - (root - origin) / sc) * kit.hairSize) / 100;
      }
  for (let [i, line] of visualHair.entries()) {
    let color = ['b37328', 'eeb957', 'f7d985', 'cd9133', 'f5d377', 'e3b354', 'c68732'][i];
    for (let j = 1; j < (kit.length === 1 ? 3 : line.length); j++)
      rod(I, dye || color, line[j - 1].pos, line[j].pos, 0.048 - j * 0.0046);
  }
}

function drawBloodMarks(q, P) {
  if (graphics.shadowPass || graphics.capture) return;
  let frame = headAxes(q);
  for (let marks of [q.bloodMarks, q.scrapes])
    for (let mark of marks || []) {
      let i = mark.index;
      if (!P[i]) continue;
      let j = i < 3 ? (i === 1 ? 0 : 1) : i % 3 === 0 ? i + 1 : i - 1;
      if (i > 2 && q.separated?.[j] != null) j = q.separated[j];
      if (!P[j]) continue;
      let axis = i < 3 ? Array.from(frame.slice(4, 7)) : norm(P[j].map((v, k) => v - P[i][k]));
      let ref = Array.from(frame.slice(8, 11));
      if (Math.abs(dot(axis, ref)) > 0.96) ref = Array.from(frame.slice(0, 3));
      let side = norm(cross(axis, ref)),
        back = cross(side, axis);
      let angle = mark.scrape && i < 3 ? 0.35 * Math.sin(mark.angle) : mark.angle;
      let n = side.map((v, k) => v * Math.sin(angle) + back[k] * Math.cos(angle)),
        t = cross(axis, n);
      let radius =
        i < 3
          ? q.doll.player
            ? [0.197, 0.21, 0.19][i]
            : [0.197, 0.202, 0.23][i]
          : [0.123, 0.123, 0.101, 0.126, 0.125, 0.105][(i - 3) % 6];
      let along = i < 3 ? [0.012, -0.14, 0][i] : 0.115;
      let pos = P[i].map((v, k) => v + n[k] * radius + axis[k] * along);
      let mat = new Float32Array([...t, 0, ...axis, 0, ...n, 0, ...pos, 1]);
      let g = inks[mark.scrape ? 2 : 0][Math.floor(mark.angle * 7) % 5],
        w = mark.size * (i < 3 ? 1 : 0.59);
      part(
        g,
        mat,
        mark.scrape ? 'b48368' : '871529',
        0,
        0,
        0,
        w,
        mark.size * 1.22,
        1,
        0,
        0.22 * Math.sin(mark.angle)
      );
      if (mark.scrape)
        part(g, mat, '831727', 0.008, 0.006, 0.002, w * 0.75, mark.size, 1, 0, 0.22 * Math.sin(mark.angle));
    }
}
function dollDraw(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'riderPose', dollDrawRaw, ...a);
}
function dollDrawRaw(q) {
  let { points, color, coat } = q.doll,
    P = points.map((n) => n.pos);
  if (q.doll.player) {
    if (heldBars) fitGrips(q, P);
    drawBiker(q, P);
    drawBloodMarks(q, P);
    return;
  }
  function bone(a, b, r, col) {
    let id = q.separated?.[a];
    if (id !== undefined && b === a + 1) {
      ball(I, '772229', ...P[a], r, r, r);
      ball(I, '86212a', ...P[id], r, r, r);
      a = id;
    }
    rod(I, col, P[a], P[b], r);
  }
  if (q.doll.pedestrian) {
    City.drawWalker(q.doll.pedestrian, P, bone);
    drawBloodMarks(q, P);
    return;
  }
  const viper = q.doll.racer === 'VIPER',
    ghost = q.doll.racer === 'GHOST',
    diesel = q.doll.racer === 'DIESEL';
  const hat = headAxes(q),
    torso = new Float32Array(hat);
  torso.set(P[1], 12);
  const leather = '211d2b',
    skin = 'bc7750';
  bone(0, 1, viper ? 0.145 : 0.2, viper || ghost ? leather : coat);
  bone(3, 9, 0.12, coat);
  bone(6, 12, 0.13, '25343c');
  bone(1, 2, 0.1, '20292c');
  if (viper) {
    ball(torso, 'bd174c', 0, -0.08, 0, 0.255, 0.185, 0.18);
    ball(I, leather, ...P[0], 0.255, 0.15, 0.18);
    box(torso, 'f3b94d', 0, -0.275, 0, 0.336, 0.04, 0.31);
    for (const s of [-1, 1]) rod(torso, 'ffafba', [s * 0.18, 0.018, 0.115], [0, -0.17, 0.166], 0.022);
    ball(hat, 'edab81', 0, -0.02, 0, 0.175, 0.209, 0.18);
    ball(hat, '37162b', 0, 0.09, 0.035, 0.194, 0.147, 0.19);
    ball(hat, 'fc346c', 0, 0.125, 0.182, 0.082, 0.071, 0.062);
    box(hat, '27172c', 0, 0.005, -0.168, 0.315, 0.075, 0.035);
    box(hat, 'ce3156', 0, -0.104, -0.158, 0.079, 0.021, 0.028);
    if (!q.hair) hairStep(q, 0);
    for (const [i, line] of q.hair.entries())
      for (let j = 1; j < line.length; j++)
        rod(I, i === 1 ? 'a6334d' : '401829', line[j - 1].pos, line[j].pos, 0.047 - 0.004 * j);
  } else if (ghost) {
    ball(torso, leather, 0, -0.1, 0, 0.334, 0.267, 0.207);
    for (const s of [-1, 1]) {
      ball(torso, skin, 0.274 * s, 0, 0, 0.157, 0.15, 0.157);
      rod(torso, color, [0.19 * s, 0.05, 0.121], [0.12 * s, -0.24, 0.157], 0.033);
      ball(hat, '532b1c', s * 0.137, -0.086, -0.074, 0.077, 0.159, 0.126);
    }
    ball(hat, skin, 0, 0.006, 0, 0.202, 0.229, 0.204);
    ball(hat, '462419', 0, -0.179, -0.118, 0.195, 0.212, 0.156);
    ball(hat, '693621', 0, -0.105, -0.217, 0.16, 0.06, 0.074);
    box(hat, '171926', 0, 0.01, -0.18, 0.365, 0.077, 0.049);
    part(cyl, hat, color, 0, 0.105, 0, 0.207, 0.083, 0.2);
  } else {
    if (diesel) {
      ball(torso, '2b3a4d', 0, -0.22, 0.008, 0.414, 0.387, 0.335);
      ball(torso, coat, 0, -0.088, 0, 0.391, 0.282, 0.314);
      ball(I, '273143', ...P[0], 0.362, 0.202, 0.276);
      box(torso, 'f4ae32', 0, -0.11, 0.308, 0.34, 0.067, 0.044);
      ball(hat, 'b67351', 0, -0.14, -0.05, 0.211, 0.119, 0.179);
    }
    ball(I, color, ...P[2], 0.225, 0.235, 0.225);
    box(hat, '18272f', 0, 0, -0.17, 0.36, 0.125, 0.1);
    box(hat, 'fff2cd', 0, 0.22, 0, 0.055, 0.024, 0.16);
  }
  rod(I, color, P[3], P[9], 0.094);
  for (let i of [3, 9]) {
    bone(i, i + 1, ghost || diesel ? 0.144 : viper ? 0.079 : 0.1, ghost ? skin : coat);
    bone(i + 1, i + 2, diesel || ghost ? 0.114 : 0.08, ghost ? skin : viper ? leather : coat);
    ball(I, '1b2328', ...P[i + 2], 0.105, 0.09, 0.11);
    bone(i + 3, i + 4, diesel ? 0.161 : 0.116, viper ? leather : '25343c');
    bone(i + 4, i + 5, diesel ? 0.13 : 0.095, viper ? '961637' : '26353e');
    ball(I, '171e24', ...P[i + 5], 0.105, 0.11, 0.16);
  }
  drawBloodMarks(q, P);
}

export { dollDraw, drawBiker, drawGrippedRider, drawLabBoot, fit57, hairStep, hands03, headAxes, tailor };
