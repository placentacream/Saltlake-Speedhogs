import { PI, clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { center, grade, hill, roadPitch, slope, yaw } from '../world/terrain.js';
import { CrashEngine } from '../vendor/cannon.js';
import { crashNormal } from './wrecks.js';
import { deform, flex, hubHeight, movingPanels, panelImpact, wheelKey } from './bodywork.js';
import { carFrame, carHeight, carVy, styleOf } from '../render/car.js';
import { contactHeight } from './suspension.js';
import { driveCarStep, yieldToWalker } from '../race/driving.js';
import { impactGain, localImpact, thump } from '../race/sound.js';

function initCar(t) {
  if (t.X !== undefined) return;
  if (t.cruiser) {
    t.alt = hill(t.d);
    t.pitch = roadPitch(t.d);
    t.vy = t.v * grade(t.d);
    t.airborne = false;
  }
  t.mass ??= [1210, 1470, 1090, 1630, 1490][t.style ?? 0];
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
function startTumble(t, hit = null) {
  if (t.tumble) return;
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
  const matrix = carFrame(t);
  // Tipping off a ramp transfers the existing rotation without a crash kick.
  let pitch = t.pitchV || 0,
    roll = t.rollV || 0;
  if (hit) {
    const lever = clamp(h - hit.y + 0.33, 0.16, 0.56);
    pitch -= hit.front * hit.dv * lever * t.mass * body.invInertia.x;
    roll += hit.side * hit.dv * lever * t.mass * body.invInertia.z;
    t.vy = Math.max(0, carVy(t)) + Math.min(8, hit.dv * 0.25);
  }
  body.angularVelocity.copy(body.quaternion.vmult(V(pitch, 0, roll)));
  body.angularVelocity.y -= t.spin;
  t.X += matrix[4] * h;
  t.d -= matrix[6] * h;
  t.x = t.X - center(t.d);
  t.alt = matrix[13] + matrix[5] * h;
  t.tumble = { world, ground, body, h, matrix, rest: 0 };
  t.support = null;
  t.pitchV = 0;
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
  // A hard landing can tear parts off the contacting corner, once per bounce.
  const descent = -t.vy,
    steps = Math.ceil(dt * 120);
  for (let i = 0; i < steps; i++) world.step(dt / steps);
  if (descent > 4 && world.contacts.length && !t.exploded) {
    const contact = world.contacts[0],
      arm = contact.bi === body ? contact.ri : contact.rj;
    const point = body.quaternion.conjugate().vmult(arm);
    const impulse = Math.min(12, descent) * t.mass * 0.55;
    panelImpact(t, point.x, point.y + r.h, point.z, [0, 1, 0], impulse);
    t.damage = Math.min(1, t.damage + descent * 0.008);
    localImpact('tumble', t.X, t.d, descent / 13);
  }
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
      if (t === race.driven && !t.exploded) {
        t.parked = false;
        t.disabled = t.damage >= 0.9;
      }
      t.tumble = null;
      t.alt = track.course?.city ? contactHeight(t.X, t.d, t.alt) : undefined;
      t.pitch = track.course?.city ? Math.atan(grade(t.d) * Math.cos(t.az)) : undefined;
      t.collisionPose = null;
    }
  }
}
function carStep(t, dt) {
  initCar(t);
  flex(t, dt);
  movingPanels(t, dt);
  if (t.tumble) return stepTumble(t, dt);
  t.diveV -= (60 * t.dive + 8 * t.diveV) * dt;
  t.dive = clamp(t.dive + t.diveV * dt, -0.23, 0.23);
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
    if (t.alt != null || track.course?.physicsTest || track.course?.name === 'Hill Country') carFlight(t, dt);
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
    if (t.alt != null || track.course?.physicsTest || track.course?.name === 'Hill Country') carFlight(t, dt);
    return;
  }
  // The driver requests steering and throttle. Axle forces change heading.
  if (t === race.driven) return driveCarStep(t, dt, c, s, side, along);
  const direction = t.cross ? 1 : Math.sign(t.targetV || along || 1);
  const pace = Math.abs(along);
  const lateralError = t.cross ? (t.d - t.cross.lane) * t.cross.dir : (t.lane - t.x) * direction;
  const pursuit = t.cruiser && !t.disabled;
  const road = t.cross ? (t.cross.dir * PI) / 2 : -yaw(t.d + direction * pace * 0.25);
  const want =
    t.roadHeading ??
    road +
      clamp(
        Math.atan2(lateralError, 4 + pace * (pursuit ? 0.32 : 0.54)),
        pursuit ? -0.74 : -0.5,
        pursuit ? 0.74 : 0.5
      );
  const err = Math.atan2(Math.sin(want - t.az), Math.cos(want - t.az));
  const slip = Math.atan2(side, Math.max(2, pace));
  const lost = t.delay > 0 || t.disabled || t.airborne;
  const lock = 0.12 + 0.54 / (1 + (pace * pace) / 145);
  const steer = lost ? 0 : clamp(direction * (err * 0.95 - t.spin * 0.22) + slip * 0.54, -lock, lock);
  t.wheelAngle = lerp(t.wheelAngle || 0, steer, 1 - Math.exp(-dt * (lost ? 3 : 10)));
  let acc = lost
    ? -clamp(along * 0.16, -3, 3)
    : clamp(
        (t.targetV * (1 - t.damage * 0.72) - along) * (t.cross ? 2 : pursuit ? 1.8 : 0.87),
        pursuit ? -10 : -7,
        pursuit ? 8 : 3.8
      );
  if (t.disabled) acc = clamp(-along / dt, -5, 5);
  if (race.foot && !race.foot.fall && !race.driven && !lost)
    acc = yieldToWalker(t, c, s, direction, along, acc, dt);
  const skid = clamp(Math.abs(slip) * 0.85 + Math.abs(t.spin) * 0.18 + (t.delay > 0 ? 0.25 : 0), 0, 0.92);
  const mu = (pursuit ? 11 : 9.5) * (1 - 0.32 * skid);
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
    for (const k of front ? [0, 2] : [1, 3])
      if (!t.support || t.support[k].loaded) grip += t.missing?.[k] ? 0 : t.punctures?.[k] ? 0.19 : 0.5;
    const cap = mu * grip * (front ? load : 1 - load) * (front ? 1 : 1 - 0.1 * skid);
    const share = acc * (front ? 0.48 : 0.52);
    const limit = Math.sqrt(Math.max(0, cap * cap - share * share * 0.62));
    const stiffness = 7.4;
    const force = clamp(-sideways * stiffness, -limit, limit) * ca;
    lateral += force;
    torque += arm * force;
    acc -= force * Math.tan(a);
  }
  if (!t.airborne) {
    t.spin += ((torque * t.mass) / t.inertia) * dt;
    t.spin *= Math.exp(-dt * (0.83 + 1.55 * (1 - skid) + 1.4 / (1 + pace)));
    t.rollV += dt * clamp(lateral * direction * 0.55, -6, 6);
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
  carFlight(t, dt);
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
  const lx = M[0] * dx + M[1] * dy - M[2] * dz,
    ly = M[4] * dx + M[5] * dy - M[6] * dz + (t.tumble ? t.tumble.h : 0),
    lz = M[8] * dx + M[9] * dy - M[10] * dz;
  let best = null;
  function contact(n, depth) {
    if (depth <= 0 || (best && depth <= best.depth)) return;
    let [nx, ny, z] = [0, 1, 2].map((i) => M[i] * n[0] + M[4 + i] * n[1] + M[8 + i] * n[2]);
    best = { depth, nx, ny, nz: -z, dx, dz, reach, py };
  }
  if (!t.liveBounds) {
    let list = (t.liveBounds = []);
    // Include the four tyres at both extremes of their suspension travel.
    list.halfWidth = 1.02;
    list.halfLength = 1.63;
    list.bottom = -0.1;
    list.top = 0.89;
    for (let k = 0; k < panels.length; k++) {
      let mount = t.mounts?.[k];
      if (mount?.gone) continue;
      let rot = mount?.rot || deck.get(k),
        b = bounds[k];
      if (!b || b.m !== rot) b = bounds[k] = panelBounds(panels[k], rot);
      b.k = k;
      list.push(b);
      list.halfWidth = Math.max(list.halfWidth, Math.abs(b.x) + b.w);
      list.halfLength = Math.max(list.halfLength, Math.abs(b.z) + b.l);
      list.bottom = Math.min(list.bottom, b.y - b.h);
      list.top = Math.max(list.top, b.y + b.h);
    }
    // Preserve panel order. Each bucket covers a half metre plus the largest
    // eligible sample radius on both sides. Larger samples retain the full scan.
    const bins = (list.bins = new Map());
    for (const b of list) {
      const lo = Math.floor((b.z - b.l - 0.5) * 2),
        hi = Math.floor((b.z + b.l + 0.5) * 2);
      if (!Number.isFinite(lo + hi) || hi - lo > 128) {
        list.bins = null;
        break;
      }
      for (let i = lo; i <= hi; i++) {
        let bin = bins.get(i);
        if (!bin) bins.set(i, (bin = []));
        bin.push(b);
      }
    }
  }
  // The inverse deformation step is local minus an interpolation of the
  // lattice offsets. An expanded box therefore rejects distant cliff samples
  // safely, even with moving panels. Additional point dents use the full path.
  const range = t.liveBounds;
  const pad = radius + (t.shell ? (t.shell.dimples ? Infinity : t.shell.maxOffset) : 0) + 1e-6;
  if (
    Math.abs(lx) > range.halfWidth + pad ||
    Math.abs(lz) > range.halfLength + pad ||
    ly < range.bottom - pad ||
    ly > range.top + pad
  )
    return null;
  const local = [lx, ly, lz],
    pos = local.slice();
  if (t.shell)
    for (let i = 0; i < 3; i++) {
      let v = deform(t.shell, pos, (t.tempPoint ??= [0, 0, 0]));
      for (let j = 0; j < 3; j++) pos[j] += local[j] - v[j];
    }
  const candidates =
    radius <= 0.5 && t.liveBounds.bins ? t.liveBounds.bins.get(Math.floor(pos[2] * 2)) : t.liveBounds;
  if (candidates)
    for (let b of candidates) {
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
          (i) =>
            rot[i] * (pos[0] - rot[12]) + rot[i + 1] * (pos[1] - rot[13]) + rot[i + 2] * (pos[2] - rot[14])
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
        y = local[1] - hubHeight(t, wheelKey(x, z)),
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

// A step taller than the tyre radius hits the side of the wheel. Resolve
// the horizontal contact instead of turning the entire step into lift.
function wheelStep(t, w, X, d, y, floor) {
  if (w.floor == null || floor - y <= 0.39 || floor - w.floor <= 0.39) return floor;
  const dx = X - w.X,
    dd = d - w.d;
  if (floor - w.floor <= Math.hypot(dx, dd)) return floor;
  const across = contactHeight(X, w.d, y, true) > y + 0.39;
  const nx = across ? Math.sign(dx) : 0,
    nd = across ? 0 : Math.sign(dd);
  const arm = (d - t.d) * nx - (X - t.X) * nd;
  const closing = t.VX * nx + t.v * nd + t.spin * arm;
  if (closing > 0) {
    const j = closing / (1 / t.mass + (arm * arm) / t.inertia);
    t.VX -= (nx * j) / t.mass;
    t.v -= (nd * j) / t.mass;
    t.spin -= (arm * j) / t.inertia;
    stunCar(t, j);
  }
  t.X -= nx * Math.abs(dx);
  t.d -= nd * Math.abs(dd);
  t.x = t.X - center(t.d);
  return w.floor;
}

// Vertical suspension forces act at the four tyre patches. The horizontal
// solver has already advanced X and d, so sample the new terrain once.
function carFlight(t, dt) {
  const sign = t.targetV < 0 ? -1 : 1,
    c = Math.cos(t.az) * sign,
    s = Math.sin(t.az) * sign;
  if (!t.support) {
    t.support = Array.from({ length: 4 }, () => ({ loaded: true }));
    const g = grade(t.d);
    t.alt ??= hill(t.d);
    t.vy ??= g * t.v;
    t.pitch ??= Math.atan(g * c);
    t.pitchV = 0;
    t.roll = -Math.atan(g * s);
  }
  const cr = Math.cos(t.roll),
    sr = Math.sin(t.roll),
    cp = Math.cos(t.pitch),
    sp = Math.sin(t.pitch);
  const h = styleOf(t).roof * 0.5;
  const rollI = (t.mass * (0.96 ** 2 + h * h)) / 3,
    pitchI = (t.mass * (2.08 ** 2 + h * h)) / 3;
  let lift = 0,
    rollTorque = 0,
    pitchTorque = 0,
    impact = 0;
  for (let k = 0; k < 4; k++) {
    const w = t.support[k],
      x = k < 2 ? -0.89 : 0.89,
      f = k % 2 ? -1.23 : 1.23;
    const across = x * cr - f * sr * sp,
      along = f * cp;
    const X = t.X + c * across + s * along,
      d = t.d + c * along - s * across;
    const y = t.alt + x * sr + f * cr * sp + (t.missing?.[k] ? 0.18 : 0);
    const floor = wheelStep(t, w, X, d, y, contactHeight(X, d, y, true));
    const rise = w.floor == null ? 0 : floor - w.floor;
    w.floor = floor;
    w.X = t.X + c * across + s * along;
    w.d = t.d + c * along - s * across;
    const gap = y - floor;
    w.loaded = false;
    w.gap = gap;
    const armR = (w.armR = across),
      armP = (w.armP = f * cr * cp);
    const roadV = Math.abs(rise) < 0.65 ? rise / dt : 0;
    // Limit correction of pre-existing overlap, e.g. a car spawned on a slope.
    w.stop = Math.min((-0.1 - gap) / dt, Math.max(0, roadV) + 4);
    const wheelV = t.vy + armR * t.rollV + armP * t.pitchV;
    const closing = roadV - wheelV;
    const compression = -gap - dt * wheelV;
    if (compression < -0.09) continue;
    // Preload supports a quarter of the car at rest. A damper resists
    // compression, but neither spring nor damper can pull a tyre down.
    const force = Math.max(0, (t.mass * 9.81) / 4 + 38000 * Math.min(compression, 0.1) + 5200 * closing);
    if (!force) continue;
    w.loaded = true;
    lift += force;
    rollTorque += armR * force;
    pitchTorque += armP * force;
    impact = Math.max(impact, closing);
  }
  if (t.airborne && lift && impact > 1.5) {
    if (t === race.driven && impact > 14) {
      t.damage = Math.min(1, t.damage + impact * 0.016);
      t.impact = { dv: impact, nx: 0, nz: 0, y: 0, side: 0, front: 0 };
    }
    const gain = impactGain(t.X, t.d);
    if (gain > 0.1) thump(0.45 * gain, 0.18, 160);
  }
  t.airborne = !lift;
  t.vy += (lift / t.mass - 9.81) * dt;
  t.rollV += (rollTorque / rollI) * dt;
  t.pitchV += (pitchTorque / pitchI) * dt;
  if (t.airborne) {
    const damping = Math.pow(1 - 0.32, dt);
    t.rollV *= damping;
    t.pitchV *= damping;
  }
  // At full compression the bump stops take the remaining impulse. Solve
  // all four together so a level landing doesn't favour the first corner.
  for (let pass = 0; pass < 6; pass++) {
    let j = 0,
      jr = 0,
      jp = 0;
    for (const w of t.support) {
      const dv = w.stop - t.vy - w.armR * t.rollV - w.armP * t.pitchV;
      if (dv <= 0) continue;
      const impulse = (0.48 * dv) / (1 / t.mass + (w.armR * w.armR) / rollI + (w.armP * w.armP) / pitchI);
      j += impulse;
      jr += impulse * w.armR;
      jp += impulse * w.armP;
      w.loaded = true;
      t.airborne = false;
    }
    if (!j) break;
    t.vy += j / t.mass;
    t.rollV += jr / rollI;
    t.pitchV += jp / pitchI;
  }
  for (const w of t.support) {
    const travel = -w.gap - dt * (t.vy + w.armR * t.rollV + w.armP * t.pitchV);
    w.travel = clamp(travel, -0.09, 0.1);
  }
  t.alt += t.vy * dt;
  t.roll += t.rollV * dt;
  t.pitch += t.pitchV * dt;
  // Beyond the support polygon the body, not the tyres, needs to collide.
  if (Math.abs(t.roll) > Math.atan2(0.89, h) || Math.abs(t.pitch) > Math.atan2(1.23, h)) startTumble(t);
}

export { carFlight, carStep, carSurface, initCar, startTumble, stunCar };
