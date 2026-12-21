import { graphics, race, track } from '../state.js';
import { PI, clamp, model } from '../math.js';
import { box, cyl, part } from '../render/mesh.js';
import { center, grade, hill, originalCourse, rand, yaw } from '../world/terrain.js';
import { dent } from '../physics/bodywork.js';
import { carHeight } from '../render/car.js';
import { hit } from './combat.js';
import { playerDistance } from './results.js';
import { BIKE_MASS } from '../physics/suspension.js';
import { spill } from '../physics/steering.js';
import { stunCar } from '../physics/car.js';
import { contactCars } from './traffic.js';
import { localImpact } from './sound.js';

// Hill Country road trains. Each body uses its own mass and yaw inertia.
// The positive longitudinal axis points back along the trailers (+distance).
const haulers = [],
  haulStarts = [];
function resetHaulage() {
  haulers.length = haulStarts.length = 0;
  if (track.course !== originalCourse) return;
  const count = Math.random() < 0.5 ? 2 : 3;
  for (let i = 0; i < count; i++)
    haulStarts.push(100 + (i * (track.length - 750)) / (count - 1) + Math.random() * 180);
}
function spawnHauler(d) {
  // Leave space for the whole rig in the oncoming lane.
  while (race.traffic.some((t) => Math.abs(t.x + 3.6) < 2.5 && t.d > d - 16 && t.d < d + 43)) d += 35;
  const speed = 16.5 + Math.random() * 3;
  let prev = null;
  for (let i = 0; i < 3; i++) {
    const cab = i === 0,
      half = cab ? 3.48 : 4.65,
      mass = cab ? 12500 : 22500;
    const az = -yaw(d),
      v = -speed * Math.cos(az),
      x = -3.6;
    const q = {
      cab,
      prev,
      half,
      mass,
      c: Math.cos(az),
      s: Math.sin(az),
      inertia: (mass * (half * half + 1.28 ** 2)) / 3,
      d,
      x,
      X: center(d) + x,
      v,
      VX: -speed * Math.sin(az),
      speed,
      az,
      spin: 0,
    };
    haulers.push(q);
    prev = q;
    d += (half + 5.33) * Math.cos(az);
  }
}
function truckKick(q, nx, nd, j, arm) {
  q.VX += (nx * j) / q.mass;
  q.v += (nd * j) / q.mass;
  q.spin += (arm * j) / q.inertia;
}
// Solve the two velocity constraints at each pin, with a small bias to
// close accumulated positional error. Leave relative yaw unconstrained.
function hitch(a, b) {
  const ax = a.s * a.half,
    ad = a.c * a.half,
    bx = -b.s * 5.33,
    bd = -b.c * 5.33;
  const inv = 1 / a.mass + 1 / b.mass;
  const jx =
    ((a.X + ax - b.X - bx) * 15 + a.VX + a.spin * ad - b.VX - b.spin * bd) /
    (inv + (ad * ad) / a.inertia + (bd * bd) / b.inertia);
  truckKick(a, 1, 0, -jx, ad);
  truckKick(b, 1, 0, jx, bd);
  const jd =
    ((a.d + ad - b.d - bd) * 15 + a.v - a.spin * ax - b.v + b.spin * bx) /
    (inv + (ax * ax) / a.inertia + (bx * bx) / b.inertia);
  truckKick(a, 0, 1, -jd, -ax);
  truckKick(b, 0, 1, jd, -bx);
}
function stepHaulage(dt) {
  const here = playerDistance();
  if (haulStarts.length && here >= haulStarts[0]) {
    haulStarts.shift();
    spawnHauler(here + 335);
  }
  while (haulers.length && haulers[2].d < Math.max(-45, here - 185)) haulers.splice(0, 3);
  if (!haulers.length) return;
  for (const q of haulers) {
    const { c, s } = q;
    const side = c * q.VX - s * q.v;
    if (q.cab) {
      const route = -yaw(q.d - 7) + clamp((q.x + 3.6) * 0.085, -0.3, 0.3);
      const target = clamp((route - q.az) * 2.6, -0.48, 0.48);
      q.spin += clamp((target - q.spin) * 10, -1.6, 1.6) * dt;
      const thrust = clamp((-q.speed - q.v * c - q.VX * s) * 3, -5, 6);
      truckKick(q, s, c, thrust * q.mass * dt, 0);
    }
    // Trailer tyres resist lateral slip behind the pivot, so they follow
    // the tractor through a bend and can swing wide after a side impact.
    const axle = q.cab ? 0 : 2.65;
    const lateral = clamp(-(side + q.spin * axle) * 9, -6, 6);
    truckKick(q, c, -s, lateral * q.mass * dt, axle);
    q.spin *= Math.exp(-dt * 0.8);
  }
  for (let i = 0; i < 4; i++) for (const q of haulers) if (q.prev) hitch(q.prev, q);
  for (const q of haulers) {
    q.az += q.spin * dt;
    q.X += q.VX * dt;
    q.d += q.v * dt;
    q.x = q.X - center(q.d);
    q.c = Math.cos(q.az);
    q.s = Math.sin(q.az);
    if (!race.foot && !race.wreck) truckBike(q, race.p);
    for (const r of race.rivals) if (!r.dead && !r.debris) truckBike(q, r);
    for (const t of contactCars) if (Math.abs(t.d - q.d) < 8) truckCar(q, t);
  }
}
function truckContact(q, x, d, y, r) {
  const dx = x - q.X,
    dd = d - q.d;
  if (Math.abs(dd) > q.half + 2 + r || Math.abs(dx) > q.half + 2 + r) return;
  const side = dx * q.c - dd * q.s,
    along = dx * q.s + dd * q.c;
  const a = 1.29 + r - Math.abs(side),
    b = q.half + r - Math.abs(along);
  if (a <= 0 || b <= 0) return;
  const h = y - hill(d);
  if (h > 3.55 || h < -2 * r) return;
  const sign = Math.sign(a < b ? side : along) || 1;
  const nx = sign * (a < b ? q.c : q.s),
    nd = sign * (a < b ? -q.s : q.c);
  return { nx, nd, depth: Math.min(a, b), arm: dd * nx - dx * nd };
}
function truckImpulse(q, h, vx, vd, mass, rot = 0) {
  const { nx, nd, arm } = h;
  const closing = (q.VX - vx) * nx + (q.v - vd) * nd + q.spin * arm;
  if (closing <= 0) return 0;
  const j = (1.07 * closing) / (1 / mass + rot + 1 / q.mass + (arm * arm) / q.inertia);
  truckKick(q, nx, nd, -j, arm);
  h.closing = closing;
  return j;
}
function truckCar(q, t) {
  const c = Math.cos(t.az),
    s = Math.sin(t.az);
  for (const offset of [-1.14, 0, 1.14]) {
    const x = s * offset,
      d = c * offset;
    const h = truckContact(q, t.X + x, t.d + d, carHeight(t), 0.98);
    if (!h) continue;
    const { nx, nd, depth } = h,
      arm = d * nx - x * nd;
    const j = truckImpulse(q, h, t.VX + t.spin * d, t.v - t.spin * x, t.mass, (arm * arm) / t.inertia);
    t.X += nx * depth;
    t.d += nd * depth;
    t.x = t.X - center(t.d);
    if (!j) continue;
    t.VX += (nx * j) / t.mass;
    t.v += (nd * j) / t.mass;
    t.spin += (arm * j) / t.inertia;
    stunCar(t, j);
    if (j > 680) {
      dent(t, x - nx, d - nd, 0.77, nx, nd, 0, j, h.closing);
      localImpact('car', t.X, t.d, clamp(h.closing * 0.08, 0.2, 1));
    }
  }
}
function truckBike(q, r) {
  if (!r.body || Math.abs(r.d - q.d) > 8) return;
  const c = Math.cos(r.heading),
    s = Math.sin(r.heading);
  const h =
    truckContact(q, r.worldX + 0.66 * s, r.d + 0.66 * c, r.alt, 0.52) ||
    truckContact(q, r.worldX - 0.58 * s, r.d - 0.58 * c, r.alt, 0.52);
  if (!h) return;
  const { nx, nd, depth } = h;
  const dv = truckImpulse(q, h, r.speed * s + r.side * c, r.speed * c - r.side * s, BIKE_MASS) / BIKE_MASS;
  r.d += nd * depth;
  r.worldX += nx * depth;
  r.x = r.worldX - center(r.d);
  if (dv > 16) {
    spill(r, Math.sign(nx), dv);
    return;
  }
  r.side += dv * (nx * c - nd * s);
  r.speed += dv * (nx * s + nd * c);
  if (r === race.p && dv > 2) hit(Math.min(40, dv * 1.6), 'ROAD TRAIN IMPACT');
}
function drawHauler(q, near) {
  const pitch = -Math.atan(grade(q.d) * q.c);
  const m = model(q.X, hill(q.d), -q.d, 1, 1, 1, PI - q.az, 0, pitch);
  const steel = 'bdc7c9',
    black = '20252b',
    red = 'b62e22',
    glass = '233d50',
    amber = 'ffac33';
  box(m, black, 0, 0.85, 0, 2.24, 0.36, q.half * 2);
  for (const z of q.cab ? [-2.29, 1.39, 2.59] : [-3.64, 2.04, 3.2]) {
    for (const k of [-1, 1]) {
      part(cyl, m, '1b1b20', k * 1.04, 0.54, z, 0.54, 0.45, 0.54, 0, PI / 2);
      if (near && !graphics.shadowPass)
        part(cyl, m, steel, k * 1.275, 0.54, z, 0.319, 0.055, 0.319, 0, PI / 2);
    }
  }
  if (q.cab) {
    box(m, red, 0, 1.52, -0.61, 2.43, 1.13, 2.82);
    box(m, glass, 0, 2.57, -0.63, 2.35, 0.96, 2.64);
    box(m, red, 0, 3.18, -0.61, 2.49, 0.28, 2.92);
    box(m, red, 0, 2.29, 0.43, 2.44, 2.16, 0.93);
    box(m, red, 0, 1.49, -2.62, 1.64, 0.97, 1.52);
    box(m, steel, 0, 1.44, -3.36, 1.44, 1.23, 0.125);
    box(m, black, 0, 1.45, -3.436, 1.26, 1.03, 0.048);
    box(m, steel, 0, 0.62, -3.49, 2.63, 0.35, 0.2);
    box(m, 'ffd43e', 0, 0.842, -3.61, 1.45, 0.282, 0.08);
    for (const k of [-1, 1]) {
      box(m, red, k * 0.988, 1.244, -2.685, 0.52, 0.42, 1.43);
      box(m, 'fff6d6', k * 0.993, 1.16, -3.42, 0.4, 0.237, 0.08);
      box(m, steel, k * 0.814, 1.079, -3.585, 0.088, 1.13, 0.088);
      part(cyl, m, steel, k * 1.174, 2.23, 0.985, 0.116, 2.72, 0.116);
      if (near) {
        box(m, red, k * 1.161, 2.56, -1.92, 0.09, 1.04, 0.112);
        box(m, black, k * 1.363, 2.48, -1.78, 0.42, 0.062, 0.06);
        box(m, steel, k * 1.537, 2.55, -1.79, 0.137, 0.52, 0.238);
        box(m, 'fff6d6', k * 1.22, 1.73, -0.59, 0.035, 0.125, 2.82);
        part(cyl, m, steel, k * 1.12, 0.727, -0.502, 0.299, 1.927, 0.299, 0, 0, PI / 2);
      }
    }
    box(m, steel, 0, 1.497, -3.555, 2.53, 0.078, 0.075);
    if (near) {
      for (let i = -3; i <= 3; i++) box(m, steel, i * 0.159, 1.51, -3.482, 0.039, 0.88, 0.055);
      for (let i = -2; i <= 2; i++) box(m, amber, i * 0.452, 3.351, -1.88, 0.182, 0.13, 0.221);
      box(m, red, 0, 2.58, -1.97, 0.078, 1.01, 0.066);
    }
    return;
  }
  box(m, black, 0, 0.784, -4.99, 0.42, 0.222, 1.32);
  box(m, red, 0, 1.07, 0, 2.54, 0.21, 9.2);
  // Round timber in staggered rows, held between steel stakes.
  for (let row = 0; row < 4; row++)
    for (let i = 0; i < 4 - (row % 2); i++) {
      const x = (i - 1.5 + (row % 2) * 0.5) * 0.566,
        y = 1.45 + 0.495 * row;
      const len = 8.65 + 0.46 * rand(17 * i + row);
      part(cyl, m, ['74422a', '875331', '563325'][(row + i) % 3], x, y, 0, 0.284, len, 0.284, 0, 0, PI / 2);
      if (near && !graphics.shadowPass)
        for (const k of [-1, 1])
          part(cyl, m, 'd59d59', x, y, (k * len) / 2, 0.243, 0.02, 0.243, 0, 0, PI / 2);
    }
  for (const z of [-3.63, 0, 3.63]) {
    for (const k of [-1, 1]) box(m, steel, k * 1.192, 2.161, z, 0.112, 2.29, 0.16);
    if (near) box(m, amber, 0, 3.236, z, 2.46, 0.055, 0.139);
  }
  for (const k of [-1, 1]) box(m, 'ff3321', k * 0.93, 0.896, 4.679, 0.319, 0.165, 0.093);
}

export { drawHauler, haulers, resetHaulage, stepHaulage, truckContact, truckKick };
