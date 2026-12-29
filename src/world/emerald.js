import { beachStart, passCover, passX, passY, seaLevel, shoreWidth } from './profiles.js';
import { gl } from '../render/context.js';
import { graphics, track } from '../state.js';
import { I, PI, clamp, cross, norm } from '../math.js';
import { draw, mesh, tri } from '../render/mesh.js';
import { bend, center, hill, roadSurface, terrain } from './terrain.js';
import { drawApes } from '../race/passengers.js';
import { drawMonkeys } from './jungle.js';

const passCache = new Map(),
  passCollision = new Map();
let passCollisionReady = false;
function passPrepare() {
  if (passCollisionReady) return;
  for (let k = -3; k <= Math.ceil(track.length / 48) + 3; k++) passChunk(k, true);
  passCollisionReady = true;
}
function passNearby(x, d, r, visit) {
  const z = -d;
  for (let k = Math.floor((d - r - 16) / 48); k <= Math.floor((d + r + 16) / 48); k++) {
    const bin = passCollision.get(k)?.get(Math.floor(x / 8));
    if (!bin) continue;
    for (const a of bin)
      if (x + r >= a.minX && x - r <= a.maxX && z + r >= a.minZ && z - r <= a.maxZ) visit(a);
  }
}
// Exact sphere versus box or tapered capsule contact, with outward normal.
function passHit(a, x, y, z, r) {
  let dx, dy, dz, dist, depth;
  if (a.box) {
    const X = clamp(x, a.minX, a.maxX),
      Y = clamp(y, a.minY, a.maxY),
      Z = clamp(z, a.minZ, a.maxZ);
    dx = x - X;
    dy = y - Y;
    dz = z - Z;
    dist = Math.hypot(dx, dy, dz);
    if (dist > 0) {
      depth = r - dist;
      if (depth <= 0) return;
      return { depth, N: [dx / dist, dy / dist, dz / dist] };
    }
    const ds = [x - a.minX, a.maxX - x, y - a.minY, a.maxY - y, z - a.minZ, a.maxZ - z];
    let i = 0;
    for (let j = 1; j < 6; j++) if (ds[j] < ds[i]) i = j;
    const N = [0, 0, 0];
    N[i >> 1] = i % 2 ? 1 : -1;
    return { depth: r + ds[i], N };
  }
  const t = clamp(((x - a.x) * a.u + (y - a.y) * a.v + (z - a.z) * a.w) / a.ll, 0, 1);
  dx = x - a.x - a.u * t;
  dy = y - a.y - a.v * t;
  dz = z - a.z - a.w * t;
  dist = Math.hypot(dx, dy, dz);
  depth = r + a.r + (a.s - a.r) * t - dist;
  if (depth <= 0) return;
  return { depth, N: dist > 1e-7 ? [dx / dist, dy / dist, dz / dist] : [1, 0, 0] };
}
function passRoadside(x, d, visit, radius = 3) {
  // Legacy sphere visitor is not used for Emerald solid contacts.
}
function passChunk(id, collisionOnly = false) {
  const groups = new Map(),
    start = id * 48,
    solids = [];
  const collect = collisionOnly && !passCollision.has(id);
  let seed = (id + 300) * 6719;
  const R = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function face(c, a, b, d) {
    if (collisionOnly) return;
    let buf = groups.get(c);
    if (!buf) {
      buf = [];
      groups.set(c, buf);
    }
    tri(buf, a, b, d);
  }
  const quad = (c, a, b, d, e) => {
    face(c, a, b, d);
    face(c, a, d, e);
  };
  function block(c, x, y, z, w, h, l) {
    if (collect && Math.min(w, h, l) >= 0.1 && c !== 'e9ac50')
      solids.push({
        box: true,
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: y,
        maxY: y + h,
        minZ: z - l / 2,
        maxZ: z + l / 2,
      });
    if (collisionOnly) return;
    const a = [x - w / 2, y, z + l / 2],
      b = [x + w / 2, y, z + l / 2],
      d = [b[0], y, z - l / 2],
      e = [a[0], y, d[2]],
      up = (p) => [p[0], p[1] + h, p[2]];
    for (const [p, q] of [
      [a, b],
      [b, d],
      [d, e],
      [e, a],
    ])
      quad(c, p, q, up(q), up(p));
    quad(c, up(a), up(b), up(d), up(e));
    quad(c, e, d, b, a);
  }
  function stem(c, a, b, r, s = r, N = 5) {
    if (collect && ['66543a', '475861', '364952', '596969'].includes(c) && r >= 0.12) {
      const [x, y, z] = a,
        u = b[0] - x,
        v = b[1] - y,
        w = b[2] - z,
        ll = u * u + v * v + w * w,
        R = Math.max(r, s);
      if (ll > 1e-8)
        solids.push({
          x,
          y,
          z,
          u,
          v,
          w,
          ll,
          r,
          s,
          minX: Math.min(x, b[0]) - R,
          maxX: Math.max(x, b[0]) + R,
          minZ: Math.min(z, b[2]) - R,
          maxZ: Math.max(z, b[2]) + R,
        });
    }
    if (collisionOnly) return;
    const v = norm(b.map((x, i) => x - a[i])),
      u = norm(cross(v, Math.abs(v[2]) > 0.93 ? [1, 0, 0] : [0, 0, 1])),
      w = cross(v, u);
    const pt = (p, h, k) =>
      p.map((x, i) => x + h * (u[i] * Math.cos((k * 6.283185) / N) + w[i] * Math.sin((k * 6.283185) / N)));
    for (let k = 0; k < N; k++) quad(c, pt(a, r, k), pt(a, r, k + 1), pt(b, s, k + 1), pt(b, s, k));
  }
  function crown(p, size, palm, low = false) {
    for (let j = 0; j < (palm ? 11 : 7); j++) {
      const a = j * 2.4 + p[0],
        sn = Math.sin(a),
        cs = Math.cos(a),
        L = size * (0.63 + 0.45 * R()),
        rise = low ? 0.91 + 0.61 * R() : 0.28 + 0.72 * R();
      const q = (t, u) => [
        p[0] + L * (sn * t + cs * u),
        p[1] + L * (rise * t - 0.76 * t * t - 0.4 * Math.abs(u)),
        p[2] + L * (cs * t - sn * u),
      ];
      for (let k = 0; k < 5; k++) {
        const f = k / 5,
          b = f + 0.2,
          w = (palm ? 0.092 : 0.205) * Math.sin(Math.PI * (f + 0.1));
        for (const side of [-1, 1]) {
          const c = side < 0 ? '244d30' : j % 3 ? '47723c' : '85a849';
          quad(c, q(f, 0), q(f + 0.09, side * w), q(b + 0.08, side * w * 0.76), q(b, 0));
        }
      }
    }
  }
  if (start >= beachStart) {
    // Bake the beach and resting spectators into the existing scenery cache.
    // The entire group leaves memory with its section of the course.
    const white = 'fff4d5',
      red = 'f04a38',
      aqua = '009fa7',
      gold = 'ffc34a',
      navy = '20334b';
    const colors = [red, aqua, gold, navy],
      pick = (i) => colors[i % 4];
    function shore(d) {
      const x = center(d),
        w = shoreWidth(d),
        y = seaLevel(d);
      const foam = 0.33 + 0.14 * Math.sin(d * 0.81) + 0.13 * Math.sin(d * 1.33);
      return [
        [-230, y],
        [-w - 13, y],
        [-w - 4, y],
        [-w - 3.86, y],
        [-w - foam, y],
        [-w + 0.19, y + 0.024],
        [-9, -0.075],
        [-5.9, -0.025],
        [5.9, -0.025],
        [13, -0.075],
        [230, -0.075],
      ].map(([u, h]) => [x + u, h, -d]);
    }
    const bands = [
      '218f9a',
      '57aeb0',
      '7fc5bc',
      '57aeb0',
      'e6e9d4',
      'bd965e',
      'e5cc91',
      null,
      'e5cc91',
      'e5cc91',
    ];
    let prev = shore(start);
    for (let d = start + 1; d <= start + 48; d++) {
      const row = shore(d);
      for (let j = 0; j < bands.length; j++)
        if (bands[j]) quad(bands[j], prev[j], prev[j + 1], row[j + 1], row[j]);
      // Faint tyre paths across the packed sand.
      for (const k of [-1, 1])
        for (const u of [1.04, 2.69]) {
          const pt = (t, h) => [center(t) + k * u + h, roadSurface(t, k * u) + 0.018, -t];
          quad('c29960', pt(d - 1, -0.068), pt(d - 1, 0.068), pt(d, 0.068), pt(d, -0.068));
        }
      prev = row;
    }
    for (const side of [-1, 1])
      for (const offset of [3, 27]) {
        const d = start + offset,
          x = center(d) + side * 5.79;
        stem(white, [x, 0, -d], [x, 1.41, -d], 0.036, 0.03);
        const a = [x, 1.44, -d],
          b = [x, 0.91, -d],
          tip = [x + side * 0.68, 1.23, 0.13 - d];
        face(side < 0 ? red : aqua, a, b, tip);
        face(side < 0 ? red : aqua, tip, b, a);
      }
    function parasol(x, d, color) {
      const top = [x, 2.32, -d];
      // A patch of shade on the dry sand, also visible without shadow maps.
      const shade = (j) => {
        const X = x + 0.56 + 1.18 * Math.cos((j * PI) / 6),
          D = d + 0.29 + 0.86 * Math.sin((j * PI) / 6);
        return [X, terrain(D, X - center(D)) + 0.012, -D];
      };
      const mid = [x + 0.56, terrain(d + 0.29, x + 0.56 - center(d + 0.29)) + 0.016, -d - 0.29];
      for (let j = 0; j < 12; j++) face('af8854', mid, shade(j + 1), shade(j));
      stem(white, [x, terrain(d, x - center(d)) - 0.04, -d], top, 0.042, 0.036);
      const rim = (j, h) => [x + 1.39 * Math.cos((PI * j) / 6), h, -d + 1.39 * Math.sin((PI * j) / 6)];
      for (let j = 0; j < 12; j++) {
        const c = j % 2 ? color : white,
          a = rim(j, 1.82),
          b = rim(j + 1, 1.82);
        face(c, top, b, a);
        face(c, top, a, b);
        quad(c, a, b, rim(j + 1, 1.67), rim(j, 1.67));
      }
    }
    function sunbather(d, offset, i) {
      const x = center(d) + offset,
        y = terrain(d, offset) + 0.035,
        angle = (R() - 0.5) * 0.91 + (i % 2 ? PI : 0);
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const at = (u, h, v) => [x + c * u + s * v, y + h, -d + c * v - s * u];
      const skin = ['e8a979', 'a25d3c', 'c08055'][i % 3],
        suit = pick(i + 1);
      const towel = (a, b, h, col) => {
        if (a > b) [a, b] = [b, a];
        quad(col, at(-0.53, h, b), at(0.53, h, b), at(0.53, h, a), at(-0.53, h, a));
      };
      towel(-1.17, 1.17, 0, pick(i));
      for (const k of [-1, 1]) {
        towel(k * 0.93, k * 1.02, 0.008, white);
        towel(k * 0.82, k * 0.85, 0.008, white);
      }
      const limb = (a, b, r, t = r, col = skin) => stem(col, at(...a), at(...b), r, t, 7);
      function oval(col, u, h, v, rx, ry, rz) {
        let last;
        for (let j = 0; j <= 4; j++) {
          const lat = ((j - 2) * PI) / 4,
            r = Math.cos(lat);
          const ring = Array.from({ length: 8 }, (_, k) =>
            at(
              u + rx * r * Math.sin((k * PI) / 4),
              h + ry * Math.sin(lat),
              v + rz * r * Math.cos((k * PI) / 4)
            )
          );
          if (last)
            for (let k = 0; k < 8; k++) {
              const n = (k + 1) % 8;
              if (j > 1) face(col, last[k], last[n], ring[k]);
              if (j < 4) face(col, ring[k], last[n], ring[n]);
            }
          last = ring;
        }
      }
      // Supine figures, with one arm resting above the head or a raised knee.
      limb([0, 0.15, -0.56], [0, 0.15, -0.18], 0.177, 0.139, i % 2 ? suit : skin);
      limb([0, 0.15, -0.18], [0, 0.15, 0.015], 0.14, 0.167);
      limb([0, 0.15, -0.02], [0, 0.15, 0.205], 0.161, 0.183, suit);
      limb([0, 0.15, -0.49], [0, 0.153, -0.7], 0.08);
      oval(i % 2 ? navy : '784331', 0, 0.148, -0.736, 0.143, 0.135, 0.169);
      oval(skin, 0, 0.214, -0.708, 0.129, 0.111, 0.139);
      limb([-0.105, 0.312, -0.731], [0.105, 0.312, -0.731], 0.024, 0.024, navy);
      oval(suit, 0, 0.17, -0.418, 0.178, 0.126, 0.182);
      oval(suit, 0, 0.137, 0.115, 0.19, 0.128, 0.14);
      for (const k of [-1, 1]) {
        const shoulder = [k * 0.139, 0.153, -0.493],
          elbow = [k * 0.316, 0.09, -0.27];
        const bent = i % 3 !== 1 && k === 1;
        if (bent) elbow[2] = -0.72;
        oval(skin, ...shoulder, 0.073, 0.073, 0.073);
        limb(shoulder, elbow, 0.069, 0.055);
        limb(elbow, bent ? [k * 0.125, 0.091, -0.85] : [k * 0.346, 0.075, 0.046], 0.058, 0.04);
        const knee = [k * 0.134, i % 3 === 2 && k < 0 ? 0.353 : 0.095, 0.534];
        limb([k * 0.087, 0.143, 0.144], knee, 0.094, 0.071);
        oval(skin, ...knee, 0.074, 0.073, 0.076);
        limb(knee, [k * 0.192, 0.069, 0.951], 0.074, 0.042);
        limb([k * 0.192, 0.062, 0.934], [k * 0.201, 0.174, 1.02], 0.047, 0.037);
      }
    }
    if (start < 3200) {
      for (let j = 0; j < 2; j++) {
        const d = start + 10 + 24 * j + R() * 3;
        const i = id * 2 + j,
          side = i % 3 === 0 ? 1 : -1;
        if (Math.abs(d - 3170) < 7) continue;
        sunbather(d, side * 7.85, i);
        if (i % 4 !== 1) {
          sunbather(d + 2.84, side * 8.16, i + 1);
          parasol(center(d) + side * 9.86, d + 1.36, pick(i));
        }
        if (i % 2 === 0) {
          const u = center(d) - side * 8.78;
          parasol(u, d + 5, pick(i + 2));
          sunbather(d + 7, -side * 7.76, i + 3);
          block(aqua, u, -0.07, 1 - d, 0.63, 0.35, 0.39);
          block(white, u, 0.28, 1 - d, 0.66, 0.07, 0.41);
        }
      }
    }
  }

  const stone = '475861',
    moss = '47723c',
    wood = '66543a',
    jade = '244d30',
    gold = 'e9ac50';
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const t = start + j * 6 + R() * 3,
        f = passCover(t),
        palm = f < 0.55,
        ravine = t > 910 && t < 1450,
        ruins = t > 1920 && t < 2350;
      if (start >= beachStart) {
        // Leave the ocean side clear and cluster palms behind the towels.
        if (side > 0 && j % 2 === 0) {
          const x = center(t) + 15 + R() * 7,
            h = 6 + R() * 5;
          const base = [x, -0.28, -t],
            mid = [x - 0.8, h * 0.52, -t - 0.2],
            top = [x - 2 - R() * 1.6, h, -t + 0.7];
          stem(wood, base, mid, 0.31, 0.22);
          stem(wood, mid, top, 0.22, 0.13);
          crown(top, 4.8, true);
          crown(base, 1.9, false, true);
        }
        continue;
      }
      const at = (o, h) => [center(t) + side * o, terrain(t, side * o) + h, -t];
      if (!palm || side > 0 || j % 3 === 0) {
        const base = at(10 + R() * 6, -0.42),
          h = palm ? 7 + R() * 7 : 12 + R() * 12;
        const mid = [base[0] - side * 1.1, base[1] + h * 0.56, -t + 0.7],
          top = [base[0] - side * (palm ? 3 : 5 + R() * 5), base[1] + h, -t - 1];
        stem(wood, base, mid, palm ? 0.32 : 0.86, palm ? 0.22 : 0.52);
        stem(wood, mid, top, palm ? 0.22 : 0.52, 0.14);
        crown(top, palm ? 4.9 : 8, palm);
        if (!palm) {
          for (let k = 0; k < 4; k++)
            stem(
              wood,
              [base[0], base[1] + 2.7, -t],
              [base[0] + Math.sin(k * 1.57) * 2.4, base[1] - 0.65, -t + Math.cos(k * 1.57) * 2.4],
              0.47,
              0.09
            );
          const limb = [mid[0] - side * 4, mid[1] + 2, -t + 3];
          stem(wood, mid, limb, 0.32, 0.09);
          crown(limb, 5, false);
          let v = limb;
          for (let k = 1; k <= 6; k++) {
            const u = [limb[0] + 0.38 * Math.sin(k), limb[1] - k * 0.96, limb[2] + 0.32 * Math.cos(k)];
            stem(jade, v, u, 0.065, 0.052, 3);
            v = u;
          }
        }
      }
      const p = at(7.2 + R() * 2, -0.16);
      crown(p, 1.25 + R() * 0.65, false, true);
      if (j % 3 === 1)
        for (let k = 0; k < 5; k++) {
          let a = [p[0] + 0.24 * Math.sin(k * 2), p[1] + 1 + R() * 0.6, p[2] + 0.24 * Math.cos(k * 2)];
          stem(jade, p, a, 0.025, 0.02, 3);
          stem('ee5934', a, [a[0] + side * 0.13, a[1] + 0.45, a[2]], 0.115, 0.01, 4);
        }
      if (!palm) {
        const b = at(ravine ? 21 : 32, -3),
          H = ravine ? 22 + R() * 16 : 9 + R() * 15;
        const summit = [b[0] + side * 2, b[1] + H, b[2]];
        stem(stone, b, summit, 9, 6, 7);
        stem(moss, summit, [summit[0], summit[1] + 1, summit[2]], 6.45, 5.6, 7);
        for (let k = 0; k < 3; k++) {
          const toe = [b[0] - side * (ravine ? 7 : 6), b[1], b[2] + 2 * k - 2];
          const lip = [toe[0] + side * 1.6, toe[1] + H * (0.25 + 0.19 * k), toe[2]];
          stem(k === 1 ? '364952' : '596969', toe, lip, 2.6, 1.5, 5);
          crown(lip, 3.4, false);
        }
        if (ravine && j % 4 === 0) {
          const x = b[0] - side * 9.7;
          stem(stone, [x + side * 2, b[1], -t + 1], [x + side * 2, b[1] + H, -t + 1], 2.45, 2.1, 6);
          for (let k = 0; k < 6; k++)
            block(
              k % 2 ? '8ec6c1' : 'c0e0d4',
              x - side * (0.58 + R() * 0.35),
              b[1],
              -t + k * 0.52,
              0.24,
              H + 0.45,
              0.57
            );
        }
      }
      if (ruins && j % 2 === 0) {
        const b = at(12, -0.6);
        for (let k = 0; k < 5; k++)
          block(k === 4 ? moss : '817961', b[0], b[1] + 1.2 * k, -t, 6 - k * 0.92, 1.22, 5 - k * 0.72);
      }
      if (j % 3 === 0 && Math.abs(bend(t)) > 0.002 && side * bend(t) < 0) {
        const [x, y, z] = at(6.9, -0.2);
        block(wood, x, y, z, 0.12, 1.6, 0.12);
        block('202c30', x, y + 1, z, 1.16, 1.06, 0.13);
        for (let k of [-1, 1])
          stem(
            gold,
            [x + side * 0.3, y + 1.54 + k * 0.4, z + 0.09],
            [x - side * 0.28, y + 1.54, z + 0.09],
            0.105,
            0.105,
            4
          );
      }
    }
  }
  // Corbelled stone portals, carved sun discs and suspended teeth.
  for (const d of [585, 1060, 1940, 2040, 2140, 2330, 3170]) {
    if (Math.floor(d / 48) !== id) continue;
    const x = center(d),
      y = hill(d),
      z = -d;
    for (const sign of [-1, 1]) {
      for (let k = 0; k < 8; k++)
        block(
          k % 2 ? '817961' : stone,
          x + sign * (8.85 - Math.max(0, k - 4) * 0.71),
          y - 0.55 + k * 1.34,
          z,
          k === 0 ? 4 : 2.95,
          1.36,
          3.3
        );
      for (let k = 0; k < 6; k++) block(gold, x + sign * 8.85, y + 1 + k * 1.02, z + 1.7, 0.32, 0.65, 0.12);
    }
    block(stone, x, y + 10, z, 19, 1.65, 3.7);
    block(moss, x, y + 11.65, z, 20, 0.54, 4);
    for (let k = -6; k <= 6; k++) block('817961', x + k, y + 9.35 + (k % 2) * 0.2, z, 0.71, 0.95, 2);
    for (const [r, c, h] of [
      [2.35, stone, 2],
      [1.84, gold, 2.2],
      [1.37, '263f40', 2.4],
      [0.79, gold, 2.6],
    ]) {
      const o = [x, y + 11, z + h];
      for (let k = 0; k < 12; k++) {
        const pt = (i) => [
          x + r * Math.cos((i * Math.PI) / 6),
          y + 11 + r * Math.sin((i * Math.PI) / 6),
          z + h,
        ];
        face(c, o, pt(k), pt(k + 1));
      }
    }
  }
  if (collect) {
    const bins = new Map();
    for (const a of solids) {
      for (let j = Math.floor((a.minX - 8) / 8); j <= Math.floor((a.maxX + 8) / 8); j++) {
        if (!bins.has(j)) bins.set(j, []);
        bins.get(j).push(a);
      }
    }
    passCollision.set(id, bins);
  }
  if (collisionOnly) return [];
  return [...groups].map(([c, buf]) => [mesh(buf), c]);
}
function emeraldScene(d, reverse) {
  const id = Math.floor(d / 48);

  for (const [key, group] of passCache)
    if (
      Math.abs(key - id) > 7 &&
      !graphics.splitViews?.some((slot) => Math.abs(key - Math.floor(slot.p.d / 48)) <= 7)
    ) {
      for (const [g] of group) gl.deleteBuffer(g.b);
      passCache.delete(key);
    }
  for (let i = -2; i <= (graphics.shadowPass ? 2 : 5); i++) {
    const k = id + (reverse ? -i : i);
    if (!passCache.has(k)) passCache.set(k, passChunk(k));
    for (const [g, c] of passCache.get(k)) draw(g, I, c);
  }
  drawMonkeys(d);
  drawApes(d);
}

export {
  beachStart,
  emeraldScene,
  passCover,
  passHit,
  passNearby,
  passPrepare,
  passRoadside,
  passX,
  passY,
  seaLevel,
  shoreWidth,
};
