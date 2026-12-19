import { City } from '../world/city.js';
import { PI, clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { center, roadPitch, slope, yaw } from '../world/terrain.js';
import { CrashEngine } from '../vendor/cannon.js';
import { crashNormal } from './wrecks.js';
import { deform, flex } from './bodywork.js';
import { carFrame, carHeight, carVy, movingPanels, styleOf, wheelKey } from '../render/car.js';
import { contactHeight } from './suspension.js';
import { driveInputs, yieldToWalker } from '../race/driving.js';

function initCar(t) {
  if (t.X !== undefined) return;
  if (t.cruiser) {
    t.alt = t.pitch = t.vy = 0;
    t.airborne = false;
  }
  t.mass ??= [1210, 1470, 1090, 1630][t.style ?? 0];
  t.inertia = t.mass * 1.69;
  t.roll = t.rollV = t.dive = t.diveV = 0;
  t.damage = 0;
  t.X = center(t.d) + t.x;
  t.lane = t.x;
  t.az = -yaw(t.d);
  t.spin = 0;
  t.VX = t.v * slope(t.d) + (t.vx || 0);
  t.delay = 0;
  t.odometer = t.odometer || 0;
}
function stunCar(t, impulse) {
  // Ignore glancing taps. Scale loss of steering with change in velocity.
  const dv = Math.abs(impulse) / t.mass;
  if (dv > 1.45) t.delay = Math.max(t.delay || 0, clamp((dv - 1.45) * 0.19, 0, 1.5));
}
// Transfer the chassis to a free rigid body only while it is rolling.
function startTumble(t, hit) {
  const C = CrashEngine,
    V = (...a) => new C.Vec3(...a),
    h = styleOf(t).roof * 0.5;
  const world = new C.World({ gravity: V(0, -9.81, 0) });
  world.defaultContactMaterial.friction = 0.58;
  world.defaultContactMaterial.restitution = 0.16;
  const ground = new C.Body({ mass: 0, shape: new C.Plane() });
  const body = new C.Body({
    mass: t.mass,
    shape: new C.Box(V(0.96, h, 2.08)),
    angularDamping: 0.32,
    linearDamping: 0.09,
  });
  world.addBody(ground);
  world.addBody(body);
  const angle = -t.az + (t.targetV < 0 ? PI : 0);
  body.quaternion.setFromEuler((t.pitch ?? roadPitch(t.d)) + t.dive, angle, t.roll, 'YZX');
  const { side, front, dv } = hit;
  // Low hits trip the wheels. Scale the angular impulse by the chassis inertia.
  const lever = clamp(h - hit.y + 0.24, 0.08, 0.48);
  const pitch = -front * dv * lever * t.mass * body.invInertia.x;
  const roll = side * dv * lever * t.mass * body.invInertia.z;
  body.angularVelocity.copy(body.quaternion.vmult(V(pitch, -t.spin, roll)));
  t.vy = Math.max(0, carVy(t)) + Math.min(8, dv * 0.25);
  t.alt = carHeight(t) + h;
  t.tumble = { world, ground, body, h, matrix: carFrame(t), rest: 0 };
  t.disabled = true;
  t.parked = false;
  t.ramming = false;
  t.cross = null;
  t.roll = t.dive = t.rollV = t.diveV = 0;
}
function stepTumble(t, dt) {
  const r = t.tumble,
    { body, ground, world, matrix: m } = r,
    C = CrashEngine;
  if (r.rest > 0.65 && Math.hypot(t.v, t.VX, t.spin) < 0.05) return;
  // Reapply impulses from traffic and walls before solving ground contacts.
  body.position.set(t.X, t.alt, -t.d);
  body.velocity.set(t.VX, t.vy, -t.v);
  body.angularVelocity.y = -t.spin;
  ground.position.set(t.X, contactHeight(t.X, t.d, t.alt), -t.d);
  ground.quaternion.setFromVectors(new C.Vec3(0, 0, 1), new C.Vec3(...crashNormal(t.X, t.d, t.alt, 0.8)));
  ground.aabbNeedsUpdate = body.aabbNeedsUpdate = true;
  const steps = Math.ceil(dt * 120);
  for (let i = 0; i < steps; i++) world.step(dt / steps);
  const q = body.quaternion;
  for (let i = 0; i < 3; i++) {
    const axis = new C.Vec3(+(i === 0), +(i === 1), +(i === 2));
    m.set(q.vmult(axis).toArray(), 4 * i);
  }
  t.collisionPose = null;
  t.X = body.position.x;
  t.d = -body.position.z;
  t.alt = body.position.y;
  t.x = t.X - center(t.d);
  t.VX = body.velocity.x;
  t.v = -body.velocity.z;
  t.vy = body.velocity.y;
  t.spin = -body.angularVelocity.y;
  t.az = Math.atan2(-m[8], m[10]) + (t.targetV < 0 ? PI : 0);
  t.airborne = !world.contacts.length;
  r.rest =
    !t.airborne && body.velocity.length() < 0.35 && body.angularVelocity.length() < 0.25 ? r.rest + dt : 0;
  if (r.rest > 0.65) {
    t.VX = t.v = t.vy = t.spin = 0;
    t.parked = true;
    if (m[5] > 0.9) {
      t.tumble = null;
      t.alt = track.course?.city ? contactHeight(t.X, t.d, t.alt) : undefined;
      t.pitch = track.course?.city ? 0 : undefined;
      t.collisionPose = null;
    }
  }
}
function carStep(t, dt) {
  initCar(t);
  flex(t, dt);
  movingPanels(t, dt);
  if (t.tumble) return stepTumble(t, dt);
  for (let k of ['roll', 'dive']) {
    let v = k + 'V';
    t[v] -= (60 * t[k] + 8 * t[v]) * dt;
    t[k] = clamp(t[k] + t[v] * dt, -0.23, 0.23);
  }
  t.delay = Math.max(0, t.delay - dt);
  let c = Math.cos(t.az),
    s = Math.sin(t.az),
    side = t.VX * c - t.v * s,
    along = t.VX * s + t.v * c;
  if (t.parked && !t.exploded) {
    // A parked car has a parking brake but can still be shunted by impacts.
    const drag = Math.exp(-5 * dt);
    t.VX *= drag;
    t.v *= drag;
    t.spin *= drag;
    t.az += t.spin * dt;
    t.X += t.VX * dt;
    t.d += t.v * dt;
    t.x = t.X - center(t.d);
    t.vx = t.VX - t.v * slope(t.d);
    return;
  }
  if (t.exploded) {
    // A wreck coasts to rest without steering back into traffic.
    const drag = Math.exp(-dt * 1.15);
    t.VX *= drag;
    t.v *= drag;
    t.spin *= drag;
    t.az += t.spin * dt;
    t.X += t.VX * dt;
    t.d += t.v * dt;
    t.x = t.X - center(t.d);
    t.vx = t.VX - t.v * slope(t.d);
    if (track.course?.city && t.alt != null) City.cruiserJump(t, dt);
    return;
  }
  // The driver requests steering and throttle. Axle forces change heading.
  const direction = t === race.driven || t.cross ? 1 : Math.sign(t.targetV || along || 1);
  const pace = Math.abs(along);
  const lateralError = t.cross ? (t.d - t.cross.lane) * t.cross.dir : (t.lane - t.x) * direction;
  const manual = t === race.driven,
    pursuit = t.cruiser && !t.disabled && !manual;
  const road = t.cross ? (t.cross.dir * PI) / 2 : -yaw(t.d + direction * pace * 0.25);
  const want =
    road +
    clamp(
      Math.atan2(lateralError, 4 + pace * (pursuit ? 0.32 : 0.54)),
      pursuit ? -0.74 : -0.5,
      pursuit ? 0.74 : 0.5
    );
  const err = Math.atan2(Math.sin(want - t.az), Math.cos(want - t.az));
  const slip = Math.atan2(side, Math.max(2, pace));
  const lost = t.delay > 0 || t.disabled || t.airborne;
  const lock = manual ? 0.035 + 0.56 / (1 + (pace * pace) / 95) : 0.12 + 0.54 / (1 + (pace * pace) / 145);
  const inputs = manual ? driveInputs(t, along, lock, dt) : null;
  const steer = lost
    ? 0
    : manual
      ? inputs.steer
      : clamp(direction * (err * 0.95 - t.spin * 0.22) + slip * 0.54, -lock, lock);
  t.wheelAngle = lerp(t.wheelAngle || 0, steer, 1 - Math.exp(-dt * (lost ? 3 : 10)));
  let acc = lost
    ? -clamp(along * 0.16, -3, 3)
    : manual
      ? inputs.acc
      : clamp(
          (t.targetV * (1 - t.damage * 0.72) - along) * (t.cross ? 2 : pursuit ? 1.8 : 0.87),
          pursuit ? -10 : -7,
          pursuit ? 8 : 3.8
        );
  if (t.disabled) acc = clamp(-along / dt, -5, 5);
  if (race.foot && !race.driven && !lost) acc = yieldToWalker(t, c, s, direction, along, acc, dt);
  const skid = clamp(Math.abs(slip) * 0.85 + Math.abs(t.spin) * 0.18 + (t.delay > 0 ? 0.25 : 0), 0, 0.92);
  const mu = (manual ? 11.8 : pursuit ? 11 : 9.5) * (1 - 0.32 * skid);
  const load = clamp(0.51 - 0.016 * acc, 0.32, 0.72);
  let lateral = 0,
    torque = 0;
  for (const front of [true, false]) {
    const arm = direction * (front ? 1.23 : -1.28),
      a = front ? t.wheelAngle : 0;
    const ca = Math.cos(a),
      sa = Math.sin(a);
    const sideways = (side + t.spin * arm) * ca - along * sa;
    let grip = 0;
    for (const k of front ? [0, 2] : [1, 3]) grip += t.missing?.[k] ? 0 : t.punctures?.[k] ? 0.19 : 0.5;
    const cap = mu * grip * (front ? load : 1 - load) * (front ? 1 : 1 - 0.1 * skid);
    const share = acc * (front ? 0.48 : 0.52);
    const limit = Math.sqrt(Math.max(0, cap * cap - share * share * 0.62));
    const stiffness = manual ? (front ? 10 : 13) : 7.4;
    const force = clamp(-sideways * stiffness, -limit, limit) * ca;
    lateral += force;
    torque += arm * force;
    acc -= force * Math.tan(a);
  }
  if (!t.airborne) {
    t.spin += ((torque * t.mass) / t.inertia) * dt;
    t.spin *= Math.exp(-dt * (0.83 + 1.55 * (1 - skid) + 1.4 / (1 + pace)));
    t.rollV += dt * clamp(-lateral * 0.55, -6, 6);
    t.diveV += dt * clamp(-acc * 0.35, -4, 4);
  }
  if (t.punctures) {
    let count = Object.keys(t.punctures).length;
    lateral *= 1 - count * 0.12;
    acc -= Math.sign(along) * Math.min(Math.abs(along) / Math.max(dt, 0.001), count * 0.65);
    for (let k of Object.keys(t.punctures)) t.spin += (+k >= 2 ? 1 : -1) * 0.12 * dt;
  }
  if (t.missing) {
    // An exposed hub slides on the road under its share of normal load.
    let lost = Object.keys(t.missing),
      fraction = 1 - lost.length / 4;
    lateral *= fraction;
    acc *= fraction;
    for (let k of lost) {
      let arm = (+k >= 2 ? 0.89 : -0.89) * Math.sign(t.targetV || 1);
      let drag = clamp((along - t.spin * arm) / dt, -0.58 * 9.81, 0.58 * 9.81) / 4;
      acc -= drag;
      t.spin += (dt * drag * arm * t.mass) / t.inertia;
    }
  }
  t.az += t.spin * dt;
  if (!t.airborne) {
    t.VX += (lateral * c + acc * s) * dt;
    t.v += (acc * c - lateral * s) * dt;
  }
  t.X += t.VX * dt;
  t.d += t.v * dt;
  t.x = t.X - center(t.d);
  t.vx = t.VX - t.v * slope(t.d);
  t.odometer += along * dt;
  if (t.cruiser || (manual && track.course?.city)) City.cruiserJump(t, dt);
}
// Panel bounds in the undeformed car's coordinate system. Moving hinges
// receive a new matrix each step, so only their own bounds need refreshing.
function panelBounds(part, m) {
  let x = part[1],
    y = part[2],
    z = part[3],
    w = part[4] * 0.5,
    h = part[5] * 0.5,
    l = part[6] * 0.5;
  if (!m) return { m, x, y, z, w, h, l };
  const mid = (i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12];
  const extent = (i) => Math.abs(m[i]) * w + Math.abs(m[i + 4]) * h + Math.abs(m[i + 8]) * l + 0.0001;
  return { m, x: mid(0), y: mid(1), z: mid(2), w: extent(0), h: extent(1), l: extent(2) };
}
function carSurface(t, dx, dz, py, radius, reach = 0) {
  let { parts: panels, angles: deck } = styleOf(t);
  let sign = t.targetV < 0 ? -1 : 1,
    pose = t.collisionPose;
  if (
    !pose ||
    pose.d !== t.d ||
    pose.az !== t.az ||
    pose.roll !== t.roll ||
    pose.dive !== t.dive ||
    pose.sign !== sign ||
    pose.alt !== t.alt ||
    pose.pitch !== t.pitch
  ) {
    pose = t.collisionPose = {
      d: t.d,
      az: t.az,
      roll: t.roll,
      dive: t.dive,
      sign,
      M: carFrame(t),
      y: carHeight(t),
      alt: t.alt,
      pitch: t.pitch,
    };
  }
  const M = pose.M,
    dy = py - pose.y,
    bounds = (t.panelBounds ??= []);
  let local = [
      M[0] * dx + M[1] * dy - M[2] * dz,
      M[4] * dx + M[5] * dy - M[6] * dz,
      M[8] * dx + M[9] * dy - M[10] * dz,
    ],
    best = null;
  if (t.tumble) local[1] += t.tumble.h;
  function contact(n, depth) {
    if (depth <= 0 || (best && depth <= best.depth)) return;
    let [nx, ny, z] = [0, 1, 2].map((i) => M[i] * n[0] + M[4 + i] * n[1] + M[8 + i] * n[2]);
    best = { depth, nx, ny, nz: -z, dx, dz, reach, py };
  }
  let pos = local.slice();
  if (t.shell)
    for (let i = 0; i < 3; i++) {
      let v = deform(t.shell, pos, (t.tempPoint ??= [0, 0, 0]));
      for (let j = 0; j < 3; j++) pos[j] += local[j] - v[j];
    }
  if (!t.liveBounds) {
    let list = (t.liveBounds = []);
    for (let k = 0; k < panels.length; k++) {
      let mount = t.mounts?.[k];
      if (mount?.gone) continue;
      let rot = mount?.rot || deck.get(k),
        b = bounds[k];
      if (!b || b.m !== rot) b = bounds[k] = panelBounds(panels[k], rot);
      b.k = k;
      list.push(b);
    }
  }
  for (let b of t.liveBounds) {
    let k = b.k,
      rot = b.m,
      point = pos;
    if (
      Math.abs(pos[2] - b.z) > b.l + radius ||
      Math.abs(pos[0] - b.x) > b.w + radius ||
      Math.abs(pos[1] - b.y) > b.h + radius
    )
      continue;
    if (rot)
      point = [0, 4, 8].map(
        (i) => rot[i] * (pos[0] - rot[12]) + rot[i + 1] * (pos[1] - rot[13]) + rot[i + 2] * (pos[2] - rot[14])
      );
    let part = panels[k],
      v = [],
      edge = -Infinity,
      axis = 0,
      sign = 1,
      len = 0;
    for (let j = 0; j < 3; j++) {
      let off = point[j] - part[j + 1],
        gap = Math.abs(off) - part[j + 4] * 0.5;
      if (gap > edge) {
        edge = gap;
        axis = j;
        sign = Math.sign(off) || 1;
      }
      v[j] = Math.sign(off) * Math.max(0, gap);
      len += v[j] * v[j];
    }
    if (len >= radius * radius) continue;
    let inside = len < 1e-10;
    if (inside) v[axis] = sign;
    else {
      len = Math.sqrt(len);
      v = v.map((x) => x / len);
    }
    if (rot) v = [0, 1, 2].map((j) => rot[j] * v[0] + rot[4 + j] * v[1] + rot[8 + j] * v[2]);
    contact(v, inside ? radius - edge : radius - len);
  }
  for (let x of [-0.89, 0.89])
    for (let z of [-1.23, 1.23]) {
      if (t.missing?.[wheelKey(x, z)]) continue;
      let u = local[0] - x,
        y = local[1] - 0.39,
        w = local[2] - z;
      if (Math.abs(u) > 0.125 + radius || Math.abs(y) > 0.39 + radius || Math.abs(w) > 0.39 + radius)
        continue;
      let l = Math.hypot(y, w) || 0.001,
        ax = Math.abs(u) - 0.125,
        rad = l - 0.39;
      let A = Math.max(0, ax),
        B = Math.max(0, rad),
        dist = Math.hypot(A, B);
      if (dist >= radius) continue;
      if (!dist) {
        A = +(ax > rad);
        B = 1 - A;
      }
      contact(
        [(Math.sign(u) * A) / (dist || 1), ((y / l) * B) / (dist || 1), ((w / l) * B) / (dist || 1)],
        radius - (dist || Math.max(ax, rad))
      );
    }
  return best;
}

export { carStep, carSurface, initCar, startTumble, stunCar };
