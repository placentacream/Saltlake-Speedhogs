import { I, clamp, cross, model, norm } from '../math.js';
import { ball, mesh, rod, tri } from '../render/mesh.js';
import { race, track } from '../state.js';
import { center, rand, terrain } from './terrain.js';
import { emitBlood } from '../physics/injuries.js';
import { crashAudio } from '../race/sound.js';

const jungleMeshes = new Map();
let jungleLeafMesh = null;
function jungleLeaf() {
  if (jungleLeafMesh) return jungleLeafMesh;
  const d = [];
  for (let k = 0; k < 5; k++) {
    const t = k / 5,
      u = (k + 1) / 5,
      w = Math.sin(t * Math.PI) * 0.5,
      W = Math.sin(u * Math.PI) * 0.5;
    for (const sign of [-1, 1]) {
      const a = [0, Math.sin(t * 2.6) * 0.55, t],
        b = [sign * w, a[1] - 0.15 * w, t],
        c = [sign * W, Math.sin(u * 2.6) * 0.55 - 0.15 * W, u],
        e = [0, Math.sin(u * 2.6) * 0.55, u];
      tri(d, a, b, c);
      tri(d, a, c, e);
    }
  }
  return (jungleLeafMesh = mesh(d));
}
function jungleTree(kind, seed) {
  const key = kind + ':' + seed;
  if (jungleMeshes.has(key)) return jungleMeshes.get(key);
  let wood = [],
    leaves = [],
    vines = [];
  const R = (k) => rand(seed * 139 + k * 41 + kind * 729);
  function tube(dst, pts, rs, sides = 7) {
    let rings = pts.map((p, j) => {
      const prev = pts[Math.max(0, j - 1)],
        next = pts[Math.min(pts.length - 1, j + 1)],
        axis = norm(next.map((v, k) => v - prev[k])),
        u = norm(cross(axis, Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])),
        v = cross(axis, u);
      return Array.from({ length: sides }, (_, k) => {
        const a = (k * 2 * Math.PI) / sides,
          r = rs[j] * (0.78 + 0.36 * R(k + 30));
        return p.map((n, l) => n + r * (u[l] * Math.cos(a) + v[l] * Math.sin(a)));
      });
    });
    for (let j = 1; j < rings.length; j++)
      for (let k = 0; k < sides; k++) {
        const l = (k + 1) % sides;
        tri(dst, rings[j - 1][k], rings[j - 1][l], rings[j][l]);
        tri(dst, rings[j - 1][k], rings[j][l], rings[j][k]);
      }
  }
  function frond(p, a, len, width) {
    for (let k = 0; k < 7; k++) {
      const t = k / 7,
        u = (k + 1) / 7;
      const point = (q, w) => [
        p[0] + Math.sin(a) * q * len + Math.cos(a) * w,
        p[1] + Math.sin(q * 3.7) * len * 0.28,
        p[2] + Math.cos(a) * q * len - Math.sin(a) * w,
      ];
      for (const side of [-1, 1]) {
        const A = point(t, 0),
          B = point(t, side * Math.sin(t * Math.PI) * width),
          C = point(u, side * Math.sin(u * Math.PI) * width),
          D = point(u, 0);
        tri(leaves, A, B, C);
        tri(leaves, A, C, D);
      }
    }
  }
  const r = kind === 0 ? 0.022 : kind === 1 ? 0.047 : 0.065,
    pts = Array.from({ length: 9 }, (_, j) => {
      const t = j / 8;
      return [
        (R(1) - 0.5) * t * 0.27 + Math.sin(t * 7 + seed) * 0.045 * t,
        t,
        (R(2) - 0.5) * t * 0.22 + Math.sin(t * 5) * 0.04 * t,
      ];
    });
  tube(
    wood,
    pts,
    pts.map((p, j) => r * (1 - j / 10) * (j === 0 ? 1.8 : 1)),
    9
  );
  const top = pts[8];
  if (kind === 0) {
    for (let k = 0; k < 11; k++) frond(top, k * 2.4, 0.29 + R(k + 10) * 0.18, 0.045);
  } else {
    for (let k = 0; k < (kind === 2 ? 8 : 5); k++) {
      const a = k * 2.4 + seed,
        base = pts[3 + (k % 4)],
        reach = 0.18 + R(k + 8) * 0.19,
        end = [base[0] + Math.sin(a) * reach, 0.72 + R(k + 17) * 0.28, base[2] + Math.cos(a) * reach];
      const mid = base.map((v, j) => (v + end[j]) * 0.5 + (j === 1 ? 0.06 : 0));
      tube(wood, [base, mid, end], [r * 0.55, r * 0.28, 0.004]);
      for (let j = 0; j < 5; j++) {
        const aa = a + j * 2.4,
          tip = [end[0] + Math.sin(aa) * 0.12, end[1] + R(j + k + 50) * 0.09, end[2] + Math.cos(aa) * 0.12];
        tube(wood, [mid, end, tip], [r * 0.17, 0.009, 0.002], 5);
        for (let l = 0; l < 6; l++) frond(tip, l * 2.4 + aa, 0.11 + R(l + j * 8) * 0.1, 0.045);
      }
      if (kind === 2) {
        const root = [Math.sin(a) * 0.24, 0, Math.cos(a) * 0.24];
        tube(wood, [pts[2], [Math.sin(a) * 0.1, 0.07, Math.cos(a) * 0.1], root], [r * 0.7, r * 0.5, 0.006]);
        if (k % 2 === 0) {
          const vpts = Array.from({ length: 9 }, (_, j) => [
            end[0] + Math.sin(j * 0.9 + seed) * 0.018,
            end[1] - j * 0.065,
            end[2] + Math.cos(j * 0.7) * 0.02,
          ]);
          tube(
            vines,
            vpts,
            vpts.map(() => 0.003),
            4
          );
        }
      }
    }
  }
  const g = { wood: mesh(wood), leaves: mesh(leaves), vines: mesh(vines) };
  jungleMeshes.set(key, g);
  return g;
}

const jungleMonkeys = new Map();
function monkeyAt(i) {
  if (!jungleMonkeys.has(i)) {
    const d = i * 53 + rand(i * 91) * 22,
      x = (rand(i * 17) > 0.5 ? 1 : -1) * (2 + rand(i * 31) * 5);
    jungleMonkeys.set(i, {
      d,
      x,
      y: terrain(d, x),
      vx: 0,
      vy: 0,
      vd: 0,
      angle: 0,
      spin: 0,
      hit: false,
      phase: rand(i * 73) * 6,
    });
  }
  return jungleMonkeys.get(i);
}
function monkeyImpact(m, dx) {
  const pts = [],
    links = [],
    dir = m.vx > 0 ? 1 : -1,
    v = race.p.speed;
  function add(x, y, z, r, w = 1) {
    const a = [center(m.d) + m.x + dir * z, m.y + y, -m.d - dir * x];
    return (
      pts.push({
        a,
        r,
        w,
        u: [
          m.vx * 0.45 + dx * v * 0.16 + z * 6,
          Math.min(7, 2 + v * 0.13) + x * 9,
          -v * (0.38 + y * 0.29) + x * 5,
        ],
      }) - 1
    );
  }
  function link(i, j, min = 1) {
    const a = pts[i].a,
      b = pts[j].a;
    links.push([i, j, Math.hypot(...a.map((x, k) => x - b[k])), min]);
  }
  for (const z of [-0.17, 0.17]) for (const x of [-0.13, 0.13]) add(x, 0.41, z, 0.135, 0.32);
  for (let i = 0; i < 4; i++) for (let j = 0; j < i; j++) link(i, j);
  add(0, 0.6, 0.23, 0.15, 0.65);
  for (let j = 0; j < 4; j++) link(4, j, j < 2 ? 0.77 : 1);
  const stride = Math.sin(race.elapsed * 10 + m.phase) * Math.min(0.18, Math.abs(m.vx) * 0.12);
  for (let i = 0; i < 4; i++) {
    const s = i % 2 ? 1 : -1,
      f = i < 2 ? -1 : 1,
      z = f * 0.17,
      b = stride * s * f;
    const j = add(s * 0.17, 0.22, z + b, 0.06);
    add(s * 0.17, 0.085, z + 1.5 * b, 0.05);
    link(i, j);
    link(j, j + 1);
    link(i, j + 1, 0.38);
  }
  for (let i = 1; i <= 6; i++) {
    const j = add(Math.sin(i * 0.6) * 0.12, 0.42 + Math.sin(i * 0.4) * 0.23, -0.23 - i * 0.09, 0.03, 2);
    if (i === 1) {
      link(0, j);
      link(1, j);
    } else link(j - 1, j);
    if (i > 2) link(j - 2, j, 0.68);
  }
  m.hit = true;
  m.rag = { pts, links, age: 0 };
  for (const sign of [-1, 1])
    emitBlood(
      [center(m.d) + m.x, m.y + 0.48, -m.d],
      [dx * 3, 2, -v * 0.48],
      v,
      [sign * 1.5, 1.5, -0.55],
      true
    );
  crashAudio(0.25);
}
function stepMonkeyRag(m, dt) {
  const g = m.rag;
  if (g.age > 6) return;
  g.age += dt;
  const n = Math.ceil(dt * 120),
    h = dt / n;
  for (let t = 0; t < n; t++) {
    for (const q of g.pts) {
      q.old = q.a.slice();
      q.u[1] -= 9.81 * h;
      for (let k = 0; k < 3; k++) q.a[k] += q.u[k] * h;
      q.touch = false;
    }
    for (let pass = 0; pass < 6; pass++) {
      for (const [i, j, L, min] of g.links) {
        const A = g.pts[i],
          B = g.pts[j],
          a = A.a,
          b = B.a;
        const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) || 1e-7;
        const e = (d - clamp(d, L * min, L)) / (d * (A.w + B.w));
        for (let k = 0; k < 3; k++) {
          const f = (b[k] - a[k]) * e;
          a[k] += f * A.w;
          b[k] -= f * B.w;
        }
      }
      for (const q of g.pts) {
        const a = q.a,
          y = terrain(-a[2], a[0] - center(-a[2])) + q.r;
        if (a[1] < y) {
          a[1] = y;
          q.touch = true;
        }
      }
    }
    for (const q of g.pts)
      for (let k = 0; k < 3; k++) {
        const u = (q.a[k] - q.old[k]) / h;
        q.u[k] = q.touch
          ? k === 1
            ? Math.max(u, q.u[k] < -1 ? -0.22 * q.u[k] : 0)
            : u * Math.exp(-10 * h)
          : u * Math.exp(-0.22 * h);
      }
  }
  m.d = -g.pts[0].a[2];
}
function drawMonkeyRag(m) {
  const a = m.rag.pts.map((q) => q.a),
    fur = '514034';
  const mid = (i, j) => a[i].map((x, k) => (x + a[j][k]) * 0.5);
  const hip = mid(0, 1),
    neck = mid(2, 3),
    head = a[4];
  rod(I, fur, hip, neck, 0.18);
  for (const pt of [hip, neck, head]) ball(I, fur, ...pt, 0.16, 0.16, 0.16);
  rod(I, fur, neck, head, 0.11);
  const forward = norm(neck.map((x, k) => x - hip[k]));
  ball(I, 'a38a6d', ...head.map((x, k) => x + 0.11 * forward[k]), 0.105, 0.09, 0.09);
  for (let i = 0; i < 4; i++) {
    const j = 5 + 2 * i;
    rod(I, fur, a[i], a[j], 0.065);
    rod(I, fur, a[j], a[j + 1], 0.048);
    ball(I, fur, ...a[j + 1], 0.055, 0.05, 0.055);
  }
  for (let i = 13; i < a.length; i++) rod(I, fur, i === 13 ? hip : a[i - 1], a[i], 0.034 - (i - 13) * 0.003);
}
function monkeyStep(dt) {
  if (!track.course?.jungle) return;
  const base = Math.floor(race.p.d / 53);
  for (let i = base - 3; i <= base + 4; i++) {
    if (i < 12) continue;
    const m = monkeyAt(i);
    if (m.hit) {
      stepMonkeyRag(m, dt);
      continue;
    }
    const gap = m.d - race.p.d,
      dx = m.x - race.p.x;
    const near = Math.abs(gap) < 12;
    const target = near ? (dx >= 0 ? 8 : -8) : Math.sin(race.elapsed * 0.38 + m.phase) * 6;
    m.vx = clamp((target - m.x) * 1.6, -(near ? 3.5 : 1.1), near ? 3.5 : 1.1);
    m.x += m.vx * dt;
    m.y = terrain(m.d, m.x);
    if (
      !race.wreck &&
      !race.foot &&
      Math.abs(gap) < 1.15 &&
      Math.abs(dx) < 0.85 &&
      race.p.speed > 3 &&
      Math.abs(race.p.alt - m.y) < 1.4
    ) {
      monkeyImpact(m, dx);
    }
  }
}
function drawMonkeys(d) {
  if (!track.course?.jungle) return;
  const base = Math.floor(d / 53);
  for (let i = base - 3; i <= base + 4; i++) {
    if (i < 12) continue;
    const m = monkeyAt(i);
    if (Math.abs(m.d - d) > 155) continue;
    if (m.hit) {
      drawMonkeyRag(m);
      continue;
    }
    const a = m.vx > 0 ? Math.PI / 2 : -Math.PI / 2,
      root = model(center(m.d) + m.x, m.y + (m.hit ? 0 : 0.03), -m.d, 1, 1, 1, a, m.hit ? m.angle : 0),
      fur = '514034',
      face = 'a38a6d',
      step = m.hit ? 0 : Math.sin(race.elapsed * 10 + m.phase) * Math.min(0.18, Math.abs(m.vx) * 0.12);
    ball(root, fur, 0, 0.39, 0, 0.19, 0.23, 0.28);
    ball(root, fur, 0, 0.57, 0.23, 0.16, 0.16, 0.15);
    ball(root, face, 0, 0.54, 0.34, 0.115, 0.1, 0.07);
    for (const side of [-1, 1]) {
      ball(root, fur, side * 0.15, 0.59, 0.23, 0.06, 0.075, 0.055);
      ball(root, '25221f', side * 0.05, 0.59, 0.365, 0.022, 0.023, 0.018);
      for (const front of [-1, 1]) {
        const z = front * 0.17,
          sw = step * side * front;
        rod(root, fur, [side * 0.13, 0.38, z], [side * 0.17, 0.19, z + sw], 0.065);
        rod(root, fur, [side * 0.17, 0.19, z + sw], [side * 0.17, 0.055, z + sw * 1.5], 0.048);
      }
    }
    let last = [0, 0.39, -0.23];
    for (let k = 1; k <= 6; k++) {
      const q = [Math.sin(k * 0.6) * 0.12, 0.39 + Math.sin(k * 0.4) * 0.23, -0.23 - k * 0.09];
      rod(root, fur, last, q, 0.035 * (1 - k * 0.09));
      last = q;
    }
  }
}

export { drawMonkeys, jungleLeaf, jungleMonkeys, jungleTree, monkeyStep, stepMonkeyRag };
