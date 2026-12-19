import { fabric, shade } from '../edition.js';
import { City } from '../world/city.js';
import { pathVertex } from '../world/path.js';
import { gl, program } from './context.js';
import { graphics } from '../state.js';
import { I, PI, cross, dot, lerp, norm } from '../math.js';
import { ball, box, cyl, draw, mesh, part, rod, sphere } from './mesh.js';
import { inks } from './marks.js';
import { drawLabBoot } from '../physics/ragdoll.js';
import { contactHeight } from '../physics/suspension.js';
import { rotateBy } from '../physics/fragments.js';

let look, bandanaShade;
const gearMaps = new Map();
export function setRiderStyle(style) {
  look = style;
  bandanaShade = look?.bandana ? shade(look.bandana, 0.68) : '0e535c';
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE3);
  if (!gearMaps.has(look)) gearMaps.set(look, createGearMap());
  gl.bindTexture(gl.TEXTURE_2D, gearMaps.get(look));
  gl.uniform1i(gl.getUniformLocation(program, 'gear'), 3);
  gl.activeTexture(gl.TEXTURE0);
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

function createGearMap() {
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
      fabric(look?.jacket, ['#504842', '#2e2a2b', '#191923']),
      fabric(look?.jeans, ['#435e79', '#304860', '#1d2b3c']),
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
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  return t;
}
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
function fit57(g, a, b, ref) {
  const diff = b.map((v, k) => v - a[k]),
    y = norm(diff);
  let x = Array.from(ref.slice(0, 3));
  if (Math.abs(dot(x, y)) > 0.97) x = Array.from(ref.slice(8, 11));
  const z = norm(cross(x, y));
  x = cross(y, z);
  draw(g, new Float32Array([...x, 0, ...diff, 0, ...z, 0, ...a, 1]), 'ffffff');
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
const locks57 = mesh([]),
  lockData = new Float32Array(7 * 6 * 8 * 6 * 6);
// Sweep tapered, flattened locks through the simulated hair nodes.
function drawLocks(q, head) {
  let cursor = 0;
  const axis = Array.from(head.slice(0, 3));
  for (let i = 0; i < q.hair.length; i++) {
    const line = q.hair[i];
    let last;
    for (let j = 0; j < line.length; j++) {
      const pos = line[j].pos,
        a = line[Math.max(0, j - 1)].pos,
        b = line[Math.min(j + 1, line.length - 1)].pos;
      const y = norm(b.map((v, k) => v - a[k])),
        z = norm(cross(axis, y)),
        x = cross(y, z);
      const ring = [],
        width = [0.055, 0.056, 0.049, 0.045, 0.039, 0.028, 0.003][j];
      for (let k = 0; k < 8; k++) {
        const ang = (k * PI) / 4,
          co = Math.cos(ang),
          si = Math.sin(ang);
        const n = x.map((v, t) => co * v + si * z[t]);
        ring.push(pathVertex([...pos.map((v, t) => v + width * (co * x[t] + 0.71 * si * z[t])), ...n]));
      }
      if (last)
        for (let k = 0; k < 8; k++) {
          const l = (k + 1) % 8;
          for (const v of [last[k], ring[k], last[l], last[l], ring[k], ring[l]]) {
            lockData.set(v, cursor);
            cursor += 6;
          }
        }
      last = ring;
    }
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, locks57.b);
  graphics.bound = null;
  gl.bufferData(gl.ARRAY_BUFFER, lockData.subarray(0, cursor), gl.DYNAMIC_DRAW);
  locks57.n = cursor / 6;
  draw(locks57, I, look?.hair ?? 'edb64c');
}
// Continuous articulated skin: rings share vertices across the elbow/knee.
const skin58 = Array.from({ length: 4 }, () => {
  let g = mesh([]);
  g.gear = true;
  return g;
});
export const riderBuffers = __TEST__ ? [...skin58.map((g) => g.b), locks57.b] : null;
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
        return pathVertex([
          ...p.map((w, k) => w + r * n[k]),
          ...n,
          j / N,
          (strip + 0.04 + 0.92 * (leg ? i / 9 : (i / 9) * 0.38)) / 4,
        ]);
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
function drawBiker(q, P) {
  let head = headAxes(q),
    skin = 'c57a49',
    cloth = look?.bandana ?? '116e78';
  let body = new Float32Array(head);
  body.set(P[1], 12);
  fit57(vest57, P[0], P[1], head);
  rod(I, skin, P[1], P[2], 0.105);
  let hipX = norm(P[12].map((v, k) => v - P[6][k])),
    spine = P[1].map((v, k) => v - P[0][k]);
  let hipZ = norm(cross(hipX, spine)),
    hipY = cross(hipZ, hipX);
  let pelvis = new Float32Array([...hipX, 0, ...hipY, 0, ...hipZ, 0, ...P[0], 1]);
  draw(seat57, pelvis, 'ffffff');
  ball(pelvis, '201c20', 0, 0.115, 0, 0.237, 0.046, 0.186);
  ball(head, skin, 0, -0.012, 0, 0.184, 0.221, 0.18);
  ball(head, skin, 0, -0.113, -0.068, 0.143, 0.113, 0.123);
  ball(head, cloth, 0, 0.111, 0, 0.205, 0.14, 0.201);
  part(cyl, head, bandanaShade, 0, 0.061, 0, 0.21, 0.066, 0.206);
  ball(head, cloth, 0.105, 0.074, 0.174, 0.067, 0.055, 0.063);
  rod(head, cloth, [0.11, 0.074, 0.18], [0.22, 0.015, 0.307], 0.029);
  rod(head, cloth, [0.11, 0.074, 0.18], [0.15, -0.056, 0.257], 0.023);
  ball(head, '191924', 0, 0.005, -0.174, 0.164, 0.048, 0.033);
  ball(head, skin, 0, -0.04, -0.185, 0.039, 0.045, 0.041);
  for (let s of [-1, 1]) {
    ball(head, skin, s * 0.174, -0.02, 0.012, 0.039, 0.053, 0.033);
    rod(head, look?.hair ?? 'e2ab48', [s * 0.158, 0.056, 0.01], [s * 0.154, -0.083, 0.03], 0.033);
    part(
      sphere,
      head,
      look?.hair ?? 'f6d274',
      s * 0.058,
      -0.08,
      -0.188,
      0.078,
      0.033,
      0.036,
      -s * 0.19,
      -s * 0.12
    );
    part(
      sphere,
      head,
      look?.hair ?? 'e9ba56',
      s * 0.108,
      -0.141,
      -0.171,
      0.031,
      0.085,
      0.035,
      0,
      s * 0.12,
      -0.16
    );
    ball(head, '657989', s * 0.07, 0.014, -0.204, 0.041, 0.005, 0.004);
  }
  for (let i of [3, 9]) {
    let arm = q.separated?.[i] ?? i;
    if (arm !== i || q.separated?.[i + 1] != null) fit57(upper57, P[arm], P[i + 1], head);
    else sweep58(skin58[i === 3 ? 0 : 1], P[i], P[i + 1], P[i + 2], head, false);
    const fore = q.separated?.[i + 1] ?? i + 1;
    if (arm !== i || fore !== i + 1) fit57(fore57, P[fore], P[i + 2], head);
    fit57(glove57, P[fore], P[i + 2], head);
    if (q.separated?.[i + 3] != null || q.separated?.[i + 4] != null) {
      fit57(thigh57, P[q.separated?.[i + 3] ?? i + 3], P[i + 4], pelvis);
      fit57(calf57, P[q.separated?.[i + 4] ?? i + 4], P[i + 5], pelvis);
    } else sweep58(skin58[i === 3 ? 2 : 3], P[i + 3], P[i + 4], P[i + 5], pelvis, true);
    drawLabBoot(q, P, i + 5, head);
  }
  if (!q.hair) hairStep(q, 0);
  drawLocks(q, head);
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
function dollDraw(q) {
  let { points, color, coat } = q.doll,
    P = points.map((n) => n.pos);
  if (q.doll.player) {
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
// Break the mount at the contact point. Preserve world pose and point velocity.

export { dollDraw, hairStep };
