import { graphics, race, track } from '../state.js';
import { clamp, cross, model, mul, norm } from '../math.js';
import { mesh, part, tri } from './mesh.js';
import { bloodSkids } from '../world/scenery.js';
import { surfaceNormal } from '../physics/wrecks.js';
import { addInstance, instanceExt } from './batching.js';
import { contactHeight } from '../physics/suspension.js';

// Shared decal meshes in local XY. Separate random stream keeps gameplay independent.
let inkSeed = 731;
function ink() {
  inkSeed = (Math.imul(1664525, inkSeed) + 1013904223) >>> 0;
  return inkSeed / 4294967296;
}
function stainMesh(kind) {
  let data = [],
    N = [0, 0, 1];
  function patch(x, y, w, h, count, rough) {
    let ring = [];
    for (let i = 0; i < count; i++) {
      let a = (i * 2 * Math.PI) / count,
        r = 1 + rough * (ink() - 0.5) + 0.12 * Math.sin(3 * a + x * 5) + 0.09 * Math.cos(5 * a + y);
      ring.push([x + w * r * Math.cos(a), y + h * r * Math.sin(a), 0]);
    }
    ring.forEach((v, i) => tri(data, [x, y, 0], v, ring[(i + 1) % count], N));
  }
  if (kind === 2) {
    for (let i = -2; i <= 2; i++)
      patch(i * 0.34, ink() * 0.5 - 0.25, 0.05 + ink() * 0.12, 0.45 + ink() * 0.6, 10, 0.65);
  } else if (kind === 1) {
    patch(0, 0, 0.88, 0.86, 48, 0.16);
    patch(0.54, 0.46, 0.43, 0.34, 24, 0.22);
    patch(-0.68, -0.24, 0.38, 0.29, 22, 0.21);
  } else {
    patch(0, 0, 0.69, 0.68, 26, 0.93);
    for (let i = 0; i < 12; i++) {
      let a = ink() * 6.283,
        r = 0.78 + ink() * 0.72,
        t = 0.027 + ink() * 0.092;
      patch(r * Math.cos(a), r * Math.sin(a), t, t * (1 + ink()), 6, 0.65);
    }
  }
  return mesh(data);
}
const inks = [0, 1, 2].map((k) => Array.from({ length: 5 }, () => stainMesh(k))),
  pools = [];
function stamp(list, m, limit) {
  let N = surfaceNormal(m.x, -m.z, 0.08),
    X = norm(cross(N, [Math.sin(m.a), 0, Math.cos(m.a)])),
    Y = cross(N, X);
  m.mat = new Float32Array([
    ...X,
    0,
    ...Y,
    0,
    ...N,
    0,
    m.x,
    contactHeight(m.x, -m.z) + 0.022 + ink() * 0.004,
    m.z,
    1,
  ]);
  m.variant = Math.floor(ink() * 5);
  list.push(m);
  if (list.length > limit) list.shift();
}
function bloodTrail(q, dt) {
  let resting = null;
  for (let i = 0; i < 15; i++) {
    let n = q.doll.points[i],
      [x, y, z] = n.pos;
    if (!n.floor || y - n.floor.h > n.radius + 0.055) {
      n.bloodTrailLast = null;
      continue;
    }
    let speed = Math.hypot(n.vel[0], n.vel[2]);
    if (n.floor.load && speed > 2.2 && !n.scuffed) {
      n.scuffed = true;
      if (q.scrapes.length >= 24) q.scrapes.shift();
      q.scrapes.push({ index: i, angle: ink() * 6.28, size: 0.074 + ink() * 0.032, scrape: true });
    }
    if (i < 3 && speed < 1.2 && !n.island && (!resting || i === 1)) resting = { x, z };
    if ((!q.bloodMarks.length && !q.scrapes.length) || !n.floor.load || speed < 0.65) continue;
    let last = n.bloodTrailLast,
      dist = last ? Math.hypot(x - last.x, z - last.z) : 0;
    if (!last || dist > 0.19) {
      let dx = last && dist < 1.5 ? x - last.x : n.vel[0] * dt,
        dz = last && dist < 1.5 ? z - last.z : n.vel[2] * dt;
      stamp(
        bloodSkids,
        {
          x: x - dx * 0.35,
          z: z - dz * 0.35,
          a: Math.atan2(dx, dz),
          w: i < 3 ? 0.14 : 0.075,
          l: clamp(Math.hypot(dx, dz) * 0.8, 0.16, 0.85),
        },
        420
      );
      n.bloodTrailLast = { x, z };
    }
  }
  if (!resting) return;
  let { x, z } = resting;
  if (!q.anchor || Math.hypot(x - q.anchor.x, z - q.anchor.z) > 0.45) {
    q.anchor = { x, z, time: 0 };
    q.pool = null;
  }
  q.anchor.time += dt;
  if (q.anchor.time < 0.18) return;
  if (!q.pool) {
    q.pool = { x, z, a: ink() * 6.28, w: 0.61 + ink() * 0.22, l: 0.86 + ink() * 0.32, age: 0 };
    stamp(pools, q.pool, 36);
  }
  q.pool.age += dt;
}
function drawBloodSkids(d) {
  for (let list of [pools, bloodSkids])
    for (let m of list) {
      if (Math.abs(m.z + d) > 100) continue;
      let pool = list === pools,
        k = pool
          ? 1 - 0.9 * Math.exp(-(m.age + (m.released == null ? 0 : race.elapsed - m.released)) * 1.15)
          : 1;
      const g = inks[pool ? 1 : 0][m.variant],
        col = pool ? '540b16' : '791323';
      if (instanceExt && !track.path3 && !graphics.shadowPass) {
        const transform = mul(m.mat, model(0, 0, 0, m.w * k, m.l * k, 1));
        addInstance(g, transform, col, 'ink' + m.variant + col);
      } else part(g, m.mat, col, 0, 0, 0, m.w * k, m.l * k, 1);
    }
}

export { bloodTrail, drawBloodSkids, inks, pools, stamp };
