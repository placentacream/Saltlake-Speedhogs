import { PI, clamp, dot, model } from '../math.js';
import { center, grade, slope } from '../world/terrain.js';
import { race } from '../state.js';
import { eject } from './ejection.js';
import { hit, strikeLoad } from '../race/combat.js';
import { bloodSpray, riderImpact, separateForearm, separateLimb } from './injuries.js';
import { bikeImpact, dent, lattice } from './bodywork.js';
import { carHeight, carVy, styleOf } from '../render/car.js';
import { noticeText } from '../ui/hud.js';
import { creditDown, results } from '../race/results.js';
import { contactHeight } from './suspension.js';
import { spill } from './steering.js';
import { carSurface, stunCar } from './car.js';
import { crashAudio, impactVoice, localImpact } from '../race/sound.js';

const segments = [
  [0, 1, 0.175],
  [1, 2, 0.12],
  [3, 9, 0.11],
  [3, 4, 0.1],
  [4, 5, 0.085],
  [9, 10, 0.1],
  [10, 11, 0.085],
  [6, 7, 0.115],
  [7, 8, 0.1],
  [12, 13, 0.115],
  [13, 14, 0.1],
];
function bodyCar(q, t, r, pass = 0) {
  let nodes = q.doll.points;
  if (!nodes.some((n) => Math.abs(n.pos[0] - t.X) < 4.5 && Math.abs(n.pos[2] + t.d) < 4.5)) return;
  let peak = 0,
    side = 0,
    spot = 0,
    tear = null;
  function test(a, b, radius, index) {
    let x = (a.pos[0] + b.pos[0]) * 0.5,
      y = (a.pos[1] + b.pos[1]) * 0.5,
      z = (a.pos[2] + b.pos[2]) * 0.5;
    let h = carSurface(t, x - t.X, -z - t.d, y, radius);
    if (!h) return;
    let { nx, ny, nz, depth, dx, dz } = h,
      N = [nx, ny, -nz],
      arm = dz * nx - dx * nz;
    let v = [t.VX + t.spin * dz, carVy(t), -t.v + t.spin * dx];
    let closing = 0;
    for (let k = 0; k < 3; k++) closing += (v[k] - (a.vel[k] + b.vel[k]) * 0.5) * N[k];
    let inv = a === b ? a.inv : (a.inv + b.inv) * 0.25;
    let J = pass ? 0 : (Math.max(0, closing) * 1.06) / (inv + 1 / t.mass + (arm * arm) / t.inertia);
    if (!pass && J > 0 && Math.abs(nx) > 0.3 && closing > 4) {
      let root = [3, 4, 5].includes(index)
        ? 3
        : [9, 10, 11].includes(index)
          ? 9
          : [6, 7, 8].includes(index)
            ? 6
            : [12, 13, 14].includes(index)
              ? 12
              : -1;
      if (root >= 0 && !q.separated?.[root] && !q.separated?.[root + 1] && J > 7 && (!tear || J > tear.J))
        tear = { root, J, closing, N };
    }
    if (!r && J > 0 && a === b && index < 15) riderImpact(q, index, closing, N);
    if (!r && J > 0) q.carImpulse = (q.carImpulse || 0) + J;
    for (let n of a === b ? [a] : [a, b]) {
      let weight = a === b ? 1 : (0.5 * n.inv) / inv;
      for (let k = 0; k < 3; k++) {
        n.pos[k] += N[k] * depth * weight;
        n.vel[k] += N[k] * J * n.inv * (a === b ? 1 : 0.5);
      }
      if (!r && J > 0) {
        let slip = n.vel.map((a, k) => a - v[k]),
          vn = dot(slip, N);
        let friction = Math.min(0.7, (0.52 * closing) / (Math.hypot(...slip) || 1));
        for (let k = 0; k < 3; k++) n.vel[k] -= friction * (slip[k] - vn * N[k]);
        n.contact = n.vel.slice();
      }
    }
    t.VX -= (J * nx) / t.mass;
    t.v -= (J * nz) / t.mass;
    t.spin -= (J * arm) / t.inertia;
    if (J > 100) {
      stunCar(t, J);
      dent(t, dx, dz, y - carHeight(t), -nx, -nz, -ny, J);
    }
    if (r?.swing && !r.swing.blade && index === (r.swing.side === 1 ? 11 : 5) && r.swing.time < 0.17) {
      if (!r.swing.hit && closing > 1.2) {
        r.swing.hit = true;
        let punch = Math.min(55, closing * 2.6);
        let sign = t.targetV < 0 ? -1 : 1,
          c = Math.cos(t.az),
          s = Math.sin(t.az),
          body = (t.shell ??= lattice());
        let origin = [
          sign * (dx * c - dz * s - nodes[index].radius * (nx * c - nz * s)),
          y - carHeight(t) - grade(t.d) * dz - ny * nodes[index].radius,
          -sign * (dx * s + dz * c - nodes[index].radius * (nx * s + nz * c)),
        ];
        let dir = [-sign * (nx * c - nz * s), -ny, sign * (nx * s + nz * c)];
        let dents = (body.dimples ??= []);
        if (dents.length >= 12) dents.shift();
        dents.push({ origin, dir, depth: clamp(punch * 0.004, 0.035, 0.19) });
        body.rev++;
        body.time = 0.48;
        t.damage = Math.min(1, t.damage + punch * (t.cruiser ? 0.004 : 0.00045));
        if (r === race.p) {
          noticeText('PANEL HIT');
          race.crash = Math.max(race.crash, 0.042);
        }
      }
      return;
    }
    if (J > 12 && closing > 1.8) localImpact('car', x, -z, clamp(closing * 0.15, 0.3, 1));
    if (closing > peak) {
      peak = closing;
      side = nx;
      spot = index;
    }
  }
  nodes.forEach((n, i) => test(n, n, n.radius, i));
  for (let [i, j, radius] of segments)
    test(nodes[j].island === i ? q.doll.points[q.separated[i]] : nodes[i], nodes[j], radius, i);
  if (tear) {
    let { root, closing, N } = tear;
    if (root === 3 || root === 9) separateForearm(q, root);
    else separateLimb(q, root);
    for (let g of q.joints || []) if (g.index === root + 2) g.disabled = true;
    if (r) {
      r.swing = null;
      r.flinch = 0.6;
    }
    let detached = q.doll.points.filter((n) => n.island === root || n.island === root + 1);
    for (let n of detached)
      for (let k = 0; k < 3; k++) {
        n.pos[k] += N[k] * 0.16;
        n.vel[k] += N[k] * 3;
      }
    bloodSpray(q, root + 1, closing, N, true);
    localImpact('car', t.X, t.d, 1);
  }
  if (!r || peak < 2 || r.bodyCooldown > race.elapsed) return;
  if (peak > 4) {
    bloodSpray(q, Math.min(14, spot), peak, [side, 0, Math.sqrt(Math.max(0, 1 - side * side))], false);
    localImpact('car', t.X, t.d, Math.min(1, peak * 0.055));
  }
  r.bodyCooldown = race.elapsed + 0.42;
  r.flinch = 0.48;
  r.kickRate = (Math.sign(side) || 1) * Math.min(9, peak * 0.85);
  r.looseHand = side > 0 ? 5 : 11;
  let stress = strikeLoad(
    r,
    spot,
    Math.min(54, peak * 3.8),
    [side, 0, Math.sqrt(Math.max(0, 1 - side * side))],
    Math.sign(side) || 1
  );
  let hard = stress.fall || peak > (spot === 2 ? 8 : 14);
  if (r === race.p) hit(Math.min(32, peak * 0.95), 'BODY CONTACT', 1, side * Math.min(4, peak * 0.35));
  else {
    r.vx += side * Math.min(4, peak * 0.35);
    if (hard) {
      if (t === race.driven) creditDown(r, results.self);
      eject(r, Math.sign(side) || 1, 0);
      r.dead = true;
    }
  }
}
// Resolve an actual vehicle contact before the regular crash impulse.
// Use the bike's forward axis so a car's direction of travel doesn't gate the vault.
function wheelieAssist(t, h) {
  if (race.p.vaulted || !race.p.lifting) return false;
  let C = Math.cos(race.p.heading),
    S = Math.sin(race.p.heading);
  let ahead = (t.X - race.p.worldX) * S + (t.d - race.p.d) * C;
  let closing = race.p.speed - (t.VX * S + t.v * C);
  if (ahead < 0.35 || closing <= 0) return false;
  let boost = Math.max(0, 10 - closing);
  let rise = styleOf(t).roof + 0.55 - (race.p.alt - contactHeight(race.p.worldX, race.p.d));
  let lift = Math.sqrt(19.62 * Math.max(2.1, rise + 1.15));
  let kick = Math.max(0, grade(race.p.d) * ((race.p.speed + boost) * C - race.p.side * S) + lift - race.p.vy);
  race.p.vy += kick;
  race.p.speed += boost;
  race.p.vaulted = t;
  for (let a of [race.p.prevFAxle, race.p.prevRAxle]) if (a) a.v += kick;
  if (race.p.body)
    for (let n of race.p.body.doll.points) {
      n.vel[0] += boost * S;
      n.vel[1] += kick;
      n.vel[2] -= boost * C;
    }
  t.diveV += t.targetV < 0 ? -0.35 : 0.35;
  noticeText('WHEELIE VAULT');
  return true;
}
function bikeCar(t) {
  if (race.wreck || Math.abs(t.d - race.p.d) > 4 || Math.abs(t.X - race.p.worldX) > 4) return;
  let c = Math.cos(t.az),
    s = Math.sin(t.az),
    C = Math.cos(race.p.heading),
    S = Math.sin(race.p.heading),
    cp = Math.cos(race.p.pitch),
    sp = Math.sin(race.p.pitch);
  let best = null;

  let M = model(0, 0, 0, 1, 1, 1, -race.p.heading, race.p.lean, race.p.pitch);
  function probe(x, y, z, r, wheel) {
    let X = M[0] * x + M[4] * y + M[8] * z,
      Y = M[1] * x + M[5] * y + M[9] * z,
      D = -M[2] * x - M[6] * y - M[10] * z;
    let h = carSurface(t, race.p.worldX + X - t.X, race.p.d + D - t.d, race.p.alt + Y, r, X * S + D * C);
    if (h && (!best || h.depth > best.depth)) best = { ...h, bx: x, by: y, bz: z, wheel, radius: r };
  }
  for (let front of [true, false]) {
    let angle = front ? race.p.steer : 0,
      z = front ? -0.83 : 0.77,
      y = 0.43 + (front ? race.p.frontTravel : race.p.rearTravel);
    // Full rolling radius in the longitudinal plane. Narrow tread for side impacts.
    let axisX = M[0] * Math.cos(angle) + M[8] * Math.sin(angle),
      axisD = -M[2] * Math.cos(angle) - M[10] * Math.sin(angle);
    if (
      Math.abs((race.p.worldX - t.X) * axisX + (race.p.d - t.d) * axisD) < 0.7 &&
      Math.abs(S * c - C * s) < 0.18
    ) {
      probe(0, y, z, 0.43, front ? 'front' : 'rear');
      continue;
    }
    // Rounded tyre tread swept around the axle.
    for (let i = 0; i < 28; i++) {
      let a = (i * 2 * PI) / 28,
        off = 0.315 * Math.sin(a);
      probe(
        -Math.sin(angle) * off,
        y + 0.315 * Math.cos(a),
        z + Math.cos(angle) * off,
        0.118,
        front ? 'front' : 'rear'
      );
    }
  }
  for (let z of [-0.15, 0.13]) probe(0, 0.63, z, 0.225);
  for (let z of [-0.52, -0.28, -0.04]) probe(0, 0.91, z, 0.275);
  for (let z of [0.27, 0.54, 0.77]) probe(0, 0.89, z, 0.17);
  for (let side of [-1, 1]) {
    probe(0.34 * side, 1.16, -0.54, 0.065);
    probe(0.18 * side, 0.71, -0.65, 0.085);
  }
  if (!race.p.lost?.exhaust) probe(0.31, 0.39, 0.46, 0.1);
  if (!race.p.lost?.nose) probe(0, 1, -0.68, 0.15);
  if (!race.p.lost?.tail) probe(0, 0.9, 0.9, 0.11);
  if (!best) return;
  wheelieAssist(t, best);
  if (race.p.vaulted === t && race.p.vy > grade(race.p.d) * race.p.speed) {
    // Redirect the remaining contact correction upwards along this car's bodywork.
    // Carry the axles and rider by the same distance to avoid a spurious impact.
    let lo = 0,
      hi = 0.08;
    let overlaps = (y) => carSurface(t, best.dx, best.dz, best.py + y, best.radius, best.reach);
    while (hi < 2 && overlaps(hi)) {
      lo = hi;
      hi *= 2;
    }
    for (let k = 0; k < 7; k++) {
      let y = (lo + hi) / 2;
      if (overlaps(y)) lo = y;
      else hi = y;
    }
    race.p.alt += hi;
    for (let a of [race.p.prevFAxle, race.p.prevRAxle]) if (a) a.y += hi;
    if (race.p.body) {
      race.p.body.anchor[1] += hi;
      for (let n of race.p.body.doll.points) {
        n.pos[1] += hi;
        if (n.mount && n.mount !== race.p.body.anchor) n.mount[1] += hi;
      }
    }
    return;
  }
  let { depth, nx, nz, ny, dx, dz, reach } = best;
  let vx = race.p.speed * S + race.p.side * C,
    vd = race.p.speed * C - race.p.side * S;
  let lever = dz * nx - dx * nz,
    bikeLever = reach * (C * nx - S * nz);
  let vertical = best.py - race.p.alt - 0.62;
  let pitchArm = reach * ny - vertical * (S * nx + C * nz);
  let closing = -(
    pitchArm * race.p.pitchRate +
    (vx - t.VX) * nx +
    (vd - t.v) * nz +
    (race.p.vy - carVy(t)) * ny +
    race.p.spinRate * bikeLever -
    t.spin * lever
  );
  let mass = t.mass,
    inertia = t.inertia,
    inv =
      1 / 245 +
      (1 - ny * ny) / mass +
      (lever * lever) / inertia +
      (bikeLever * bikeLever) / 145 +
      (pitchArm * pitchArm) / 134;
  let correction = Math.max(0, depth - 0.001) * 0.85;
  race.p.worldX += nx * correction;
  race.p.d += nz * correction;
  race.p.alt += ny * correction;
  race.p.x = race.p.worldX - center(race.p.d);
  if (closing <= 0) return;
  let J = ((best.wheel ? 1 : 1.08) * closing) / inv,
    dv = J / 245;
  t.VX -= (nx * J) / mass;
  t.v -= (nz * J) / mass;
  t.spin -= (J * lever) / inertia;
  stunCar(t, J);
  bikeImpact(best.bx, best.by, best.bz, J, nx, ny, nz);
  dent(t, dx, dz, best.py - carHeight(t), -nx, -nz, -ny, J, 0, results.self);
  let tangentX = -nz,
    tangentZ = nx,
    slide = (vx - t.VX) * tangentX + (vd - t.v) * tangentZ;
  let friction = clamp(-slide / (1 / 245 + 1 / mass), -0.38 * J, 0.38 * J);
  vx += (tangentX * friction) / 245;
  vd += (tangentZ * friction) / 245;
  t.VX -= (tangentX * friction) / mass;
  t.v -= (tangentZ * friction) / mass;
  race.p.leanV += clamp((C * nx - S * nz) * dv * (0.74 - (best.py - race.p.alt)), -3, 3);
  vx += dv * nx;
  vd += dv * nz;
  race.p.vy += dv * ny;
  race.p.spinRate += (J * bikeLever) / 145;
  race.p.pitchRate += (J * pitchArm) / 134;
  race.p.speed = vx * S + vd * C;
  race.p.side = vx * C - vd * S;
  race.p.vx = vx - slope(race.p.d) * vd;
  if (best.wheel && ny > 0) {
    let axle = race.p[best.wheel === 'front' ? 'prevFAxle' : 'prevRAxle'];
    if (axle) {
      axle.y += ny * correction;
      axle.v += dv * ny + (reach * J * pitchArm) / 134;
    }
  }
  if (ny > 0.65 && dv < 10) return;
  race.p.breakaway = clamp(
    (race.p.breakaway || 0) + Math.abs(dv * (C * nx - S * nz) - (0.77 * J * bikeLever) / 145) * 0.3,
    0,
    1
  );
  if (dv > 18 && race.p.body) {
    spill(race.p, Math.sign(nx), dv);
    return;
  }
  if (dv > 0.35) {
    crashAudio(clamp(dv * 0.14, 0.35, 1.5));
    if (Math.abs(slide) > 3) impactVoice('scrape', Math.min(1, Math.abs(slide) / 12));
    if (dv > 6 && race.p.body?.doll?.points) bloodSpray(race.p.body, 1, dv, [nx, ny, -nz], false);
  }
  if (dv > 1.6 && race.hitCooldown <= 0) {
    hit(Math.min(40, 0.63 * dv), 'TRAFFIC IMPACT');
  }
  race.p.speed = Math.max(0, race.p.speed);
}
function carPair(a, b) {
  if (Math.abs(a.d - b.d) > 4.6 || Math.abs(a.X - b.X) > 4.6) return;
  if (a.alt != null || b.alt != null) {
    const dy = carHeight(a) - carHeight(b);
    if (dy > styleOf(b).roof || -dy > styleOf(a).roof) return;
  }
  let dx = b.X - a.X,
    dz = b.d - a.d,
    depth = Infinity,
    nx,
    nz;
  for (let angle of [a.az, b.az])
    for (let offset of [0, PI / 2]) {
      let x = Math.cos(angle + offset),
        z = -Math.sin(angle + offset);
      let extent = (t) =>
        0.96 * Math.abs(x * Math.cos(t.az) - z * Math.sin(t.az)) +
        Math.max(-styleOf(t).front, styleOf(t).rear) * Math.abs(x * Math.sin(t.az) + z * Math.cos(t.az));
      let dot = x * dx + z * dz,
        overlap = extent(a) + extent(b) - Math.abs(dot);
      if (overlap <= 0) return;
      if (overlap < depth) {
        depth = overlap;
        nx = x * Math.sign(dot || 1);
        nz = z * Math.sign(dot || 1);
      }
    }
  let la = (dz * nx - dx * nz) * 0.5,
    closing = (a.VX - b.VX) * nx + (a.v - b.v) * nz + (a.spin + b.spin) * la;
  let j = Math.max(
    0,
    (1.08 * closing) / (1 / a.mass + 1 / b.mass + la * la * (1 / a.inertia + 1 / b.inertia))
  );
  if (j > 350 && closing > 1.1)
    localImpact('car', (a.X + b.X) * 0.5, (a.d + b.d) * 0.5, clamp(closing * 0.09, 0.25, 1));
  const owner = a === race.driven || b === race.driven ? results.self : null;
  dent(a, dx * 0.5, dz * 0.5, 0.67, -nx, -nz, 0, j, closing, owner);
  dent(b, -dx * 0.5, -dz * 0.5, 0.67, nx, nz, 0, j, closing, owner);
  for (let [t, k] of [
    [a, -1],
    [b, 1],
  ]) {
    t.X += k * nx * depth * 0.5;
    t.d += k * nz * depth * 0.5;
    t.x = t.X - center(t.d);
    t.VX += (k * nx * j) / t.mass;
    t.v += (k * nz * j) / t.mass;
    t.spin -= (la * j) / t.inertia;
    stunCar(t, j);
  }
}

export { bikeCar, bodyCar, carPair };
