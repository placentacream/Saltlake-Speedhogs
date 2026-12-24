import { blastSites, groundCut } from '../race/throwables.js';
import { City } from '../world/city.js';
import { PI, clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import {
  cableRampHeight,
  center,
  grade,
  hill,
  hillCurve,
  roadPitch,
  roadSurface,
  slope,
  terrain,
  yaw,
} from '../world/terrain.js';
import { scuff } from '../render/tracks.js';
import { eject } from './ejection.js';
import { diag, physicsBreakdown } from './metrics.js';

import { noticeText } from '../ui/hud.js';
import { hit } from '../race/combat.js';
import { emitParticles } from '../render/particles.js';
import { gradient } from './contact.js';
import { BIKE_MASS, WHEELBASE, WHEEL_INERTIA, WHEEL_RADIUS } from './bike.js';
import { thump } from '../race/sound.js';
import { brakeReserve, cornerSqueeze, pitchBike, relaxRider, riderBalances } from './balance.js';

function legacy_tireDrive(r, dt, drive, brake, traction, resistance) {
  let incline = r.wallContact ? 0 : r === race.p ? gradient(race.p) : grade(r.d),
    metric = r === race.p ? 1 : Math.hypot(1, incline, slope(r.d)),
    v = r.speed * metric,
    fo = r.frontOmega,
    ro = r.rearOmega;
  let subs = Math.max(1, Math.ceil(dt / 0.006)),
    h = dt / subs,
    load = r.grounded ? clamp(1 + (r.normalAccel || 0) / 9.81, 0.1, 1.8) * BIKE_MASS * 9.81 : 0,
    frontShare = clamp(0.46 - 0.25 * (r.transfer || 0), 0.2, 0.78),
    friction = 1.45 * traction,
    forceExternal = r.grounded ? resistance + (9.81 * incline) / metric : 0.0011 * v * v,
    torque = brake ? 0 : BIKE_MASS * WHEEL_RADIUS * drive,
    brakeF = brake * 690,
    brakeR = brake * 430;
  if (r !== race.p) {
    r.frontLoad = r.patchF = load * frontShare;
    r.rearLoad = r.patchR = load * (1 - frontShare);
  }
  if (r === race.p) {
    load = r.grounded ? r.frontLoad + r.rearLoad : 0;
    frontShare = load ? r.frontLoad / load : 0.5;
  }
  if (r === race.p && load > 0 && brake) {
    let reserve = 1 - 0.35 * Math.abs(r.bar || 0);
    brakeF = Math.min(brakeF, friction * r.frontLoad * WHEEL_RADIUS * reserve);
    let lock =
      clamp((brake - 0.42) * 1.8, 0, 1) * clamp(Math.abs(r.bar) + Math.abs(r.side || 0) * 0.16, 0, 1);
    brakeR = lerp(Math.min(brakeR, friction * r.rearLoad * WHEEL_RADIUS * reserve), brake * 825, lock);
  }
  let jfTotal = 0,
    jrTotal = 0;
  for (let i = 0; i < subs; i++) {
    v = Math.max(0, v - forceExternal * h);
    fo = Math.max(0, fo - (brakeF * h) / WHEEL_INERTIA);
    let slipSpeed = ro * WHEEL_RADIUS - v;
    let motor = torque * clamp(1 - ((ro * WHEEL_RADIUS) / (r.build?.gearing ?? 1) - 58) / 14, 0, 1);
    if (r === race.p && r.grounded) {
      motor = Math.min(
        motor,
        friction * r.rearLoad * WHEEL_RADIUS * (1.13 - 0.12 * Math.min(1, (Math.abs(r.steer) * v * v) / 20))
      );
    }
    if (r === race.p && r.grounded)
      motor *= clamp(1 - (slipSpeed - 0.8) / (traction < 0.85 ? 5.5 : 3.1), 0, 1);
    let engineDrag = drive === 0 && !brake ? Math.min(65, ro * 1.6) : 0;
    ro = clamp(ro + ((motor - brakeR - engineDrag) * h) / WHEEL_INERTIA, 0, 195);
    let jf = clamp(
      (fo * WHEEL_RADIUS - v) / ((WHEEL_RADIUS * WHEEL_RADIUS) / WHEEL_INERTIA + 1 / BIKE_MASS),
      -friction * load * frontShare * h,
      friction * load * frontShare * h
    );
    v += jf / BIKE_MASS;
    fo = Math.max(0, fo - (jf * WHEEL_RADIUS) / WHEEL_INERTIA);
    let jr = clamp(
      (ro * WHEEL_RADIUS - v) / ((WHEEL_RADIUS * WHEEL_RADIUS) / WHEEL_INERTIA + 1 / BIKE_MASS),
      -friction * load * (1 - frontShare) * h,
      friction * load * (1 - frontShare) * h
    );
    jfTotal += jf;
    jrTotal += jr;
    v = Math.max(0, v + jr / BIKE_MASS);
    ro = Math.max(0, ro - (jr * WHEEL_RADIUS) / WHEEL_INERTIA);
    r.frontSpin = (r.frontSpin - fo * h) % (2 * PI);
    r.rearSpin = (r.rearSpin - ro * h) % (2 * PI);
  }
  r.frontForce = jfTotal / dt;
  r.rearForce = jrTotal / dt;
  let acceleration = (v - r.speed * metric) / dt;
  let loadShift = r.grounded ? clamp((acceleration + (9.81 * incline) / metric) / 10, -1.12, 0.94) : 0;
  r.transferV = (r.transferV || 0) + ((loadShift - (r.transfer || 0)) * 105 - 14 * (r.transferV || 0)) * dt;
  r.transfer = clamp((r.transfer || 0) + r.transferV * dt, -1.15, 1);
  r.frontOmega = fo;
  r.rearOmega = ro;
  r.speed = r === race.p && !r.grounded ? r.speed : v / metric;
  r.tireSlip = ro * WHEEL_RADIUS - v;
}
function tireDrive(r, dt, drive, brake, traction, resistance) {
  if (race.legacyPhysics && r === race.p && drive >= 0 && r.speed >= 0)
    return legacy_tireDrive(r, dt, drive, brake, traction, resistance);
  let incline = r.wallContact ? 0 : r === race.p ? gradient(race.p) : grade(r.d),
    metric = r === race.p ? 1 : Math.hypot(1, incline, slope(r.d)),
    v = r.speed * metric,
    fo = r.frontOmega,
    ro = r.rearOmega;
  let subs = Math.max(1, Math.ceil(dt / 0.006)),
    h = dt / subs,
    load = r.grounded ? clamp(1 + (r.normalAccel || 0) / 9.81, 0.1, 1.8) * BIKE_MASS * 9.81 : 0,
    frontShare = clamp(0.46 - 0.25 * (r.transfer || 0), 0.2, 0.78),
    friction = 1.45 * traction,
    forceExternal = r.grounded ? resistance + (9.81 * incline) / metric : 0.0011 * v * v,
    torque = BIKE_MASS * WHEEL_RADIUS * drive,
    brakeF = brake * 690,
    brakeR = brake * 430;
  if (r !== race.p) {
    r.frontLoad = r.patchF = load * frontShare;
    r.rearLoad = r.patchR = load * (1 - frontShare);
  }
  if (r === race.p) {
    load = r.grounded ? r.frontLoad + r.rearLoad : 0;
    frontShare = load ? r.frontLoad / load : 0.5;
  }
  if (r === race.p && load > 0 && brake) {
    // Fingers on the lever feel for the grip that cornering leaves over.
    let reserve = riderBalances() ? brakeReserve(r, traction) : 1 - 0.35 * Math.abs(r.bar || 0);
    brakeF = Math.min(brakeF, friction * r.frontLoad * WHEEL_RADIUS * reserve);
    let lock =
      (riderBalances() ? 0 : 1) *
      clamp((brake - 0.42) * 1.8, 0, 1) *
      clamp(Math.abs(r.bar) + Math.abs(r.side || 0) * 0.16, 0, 1);
    brakeR = lerp(Math.min(brakeR, friction * r.rearLoad * WHEEL_RADIUS * reserve), brake * 825, lock);
  }
  let jfTotal = 0,
    jrTotal = 0;
  // Loose sand shears under a spinning drive tyre. Use contact slip, including yaw.
  const sand = clamp((1 - traction) / 0.28, 0, 1);
  const rearScrub = Math.abs((r.side || 0) - 0.77 * (r.spinRate || 0));
  const slow = (x, d) => Math.sign(x) * Math.max(0, Math.abs(x) - d);
  for (let i = 0; i < subs; i++) {
    v =
      slow(v, Math.max(0, resistance) * h) -
      (r === race.p && race.leanMode ? 0 : ((9.81 * incline) / metric) * h);
    fo = slow(fo, (brakeF * h) / WHEEL_INERTIA);
    let slipSpeed = ro * WHEEL_RADIUS - v;
    let motor = torque * clamp(1 - ((ro * WHEEL_RADIUS) / (r.build?.gearing ?? 1) - 58) / 14, 0, 1);
    // Roll off torque when a custom engine spins the rear wheel faster
    // than the road. Keep the existing tyre friction and sliding limits.
    if (r.build && r.grounded && motor > 0) motor *= clamp(1 - (slipSpeed - 0.8) / 4, 0, 1);
    let engineDrag = drive === 0 && !brake ? clamp(ro * 1.6, -65, 65) : 0;
    ro = clamp(
      slow(ro + ((motor - engineDrag) * h) / WHEEL_INERTIA, (brakeR * h) / WHEEL_INERTIA),
      -195,
      195
    ); // A sliding contact develops less longitudinal force than a rolling one.
    const kinetic = (spin, side) => 0.64 + 0.36 / (1 + (spin * spin + 0.25 * side * side) / 100);
    const frontLimit =
      friction *
      load *
      frontShare *
      h *
      kinetic(fo * WHEEL_RADIUS - v, (r.side || 0) + 0.83 * (r.spinRate || 0));
    let jf = clamp(
      (fo * WHEEL_RADIUS - v) / ((WHEEL_RADIUS * WHEEL_RADIUS) / WHEEL_INERTIA + 1 / BIKE_MASS),
      -frontLimit,
      frontLimit
    );
    v += jf / BIKE_MASS;
    fo -= (jf * WHEEL_RADIUS) / WHEEL_INERTIA;
    const slipRatio =
      Math.max(0, ro * WHEEL_RADIUS - v) / Math.max(3, Math.abs(v), Math.abs(ro * WHEEL_RADIUS));
    const shear = sand * clamp((slipRatio - 0.15) / 0.75, 0, 1) * clamp((rearScrub - 3) / 6, 0, 1);
    const rearLimit =
      friction * load * (1 - frontShare) * h * (1 - 0.76 * shear) * kinetic(ro * WHEEL_RADIUS - v, rearScrub);
    let jr = clamp(
      (ro * WHEEL_RADIUS - v) / ((WHEEL_RADIUS * WHEEL_RADIUS) / WHEEL_INERTIA + 1 / BIKE_MASS),
      -rearLimit,
      rearLimit
    );
    jfTotal += jf;
    jrTotal += jr;
    v += jr / BIKE_MASS;
    ro -= (jr * WHEEL_RADIUS) / WHEEL_INERTIA;
    r.frontSpin = (r.frontSpin - fo * h) % (2 * PI);
    r.rearSpin = (r.rearSpin - ro * h) % (2 * PI);
  }
  r.frontForce = jfTotal / dt;
  r.rearForce = jrTotal / dt;
  let acceleration = (v - r.speed * metric) / dt;
  let loadShift = r.grounded ? clamp((acceleration + (9.81 * incline) / metric) / 10, -1.12, 0.94) : 0;
  r.transferV = (r.transferV || 0) + ((loadShift - (r.transfer || 0)) * 105 - 14 * (r.transferV || 0)) * dt;
  r.transfer = clamp((r.transfer || 0) + r.transferV * dt, -1.15, 1);
  r.frontOmega = fo;
  r.rearOmega = ro;
  r.speed = r === race.p && !r.grounded ? r.speed : v / metric;
  r.tireSlip = ro * WHEEL_RADIUS - v;
}
function wheelSuspension(...args) {
  const t = performance.now();
  try {
    return wheelSuspensionProfiled(...args);
  } finally {
    physicsBreakdown.wheelSuspension = (physicsBreakdown.wheelSuspension || 0) + performance.now() - t;
    diag.calls.wheelSuspension = (diag.calls.wheelSuspension || 0) + 1;
  }
}
function wheelSuspensionProfiled(r, dt) {
  let frontD = r.d + 0.83,
    rearD = r.d - 0.77,
    grounded = r.grounded;
  for (let [name, dist] of [
    ['front', frontD],
    ['rear', rearD],
  ]) {
    let key = name + 'Travel',
      vel = name + 'TravelV',
      target = grounded ? roadSurface(dist, r.x) - hill(dist) - (0.025 * (r.normalAccel || 0)) / 15 : -0.065;
    target = clamp(target, -0.11, 0.11);
    r[vel] += (target - r[key]) * 105 * dt - r[vel] * 12.5 * dt;
    r[key] = clamp(r[key] + r[vel] * dt, -0.12, 0.14);
  }
}

// Height on the same two triangles used for each rendered lane cell.
// Cache the exact road triangle vertices. Keep the original arithmetic for both edges.
const contactRows = new Array(512);
function roadRow(index) {
  let slot = index & 511,
    row = contactRows[slot];
  if (row?.index === index) return row;
  let d = index * 0.75;
  return (contactRows[slot] = { index, center: center(d), heights: [] });
}
function edgeHeight(row, d, i, x) {
  return (row.heights[i] ??= roadSurface(d, x));
}
function contactHeight(x, d, y, solidRamp = false) {
  const h = unbrokenGround(x, d, y, solidRamp);
  return blastSites.length ? groundCut(x, d, h) : h;
}
export function unbrokenGround(x, d, y, solidRamp = false) {
  if (track.course?.heightAt) return track.course.heightAt(x, d);
  if (track.course?.openGround) return 0;
  const ramp = cableRampHeight(d, x, solidRamp ? null : y);
  if (ramp !== null) return ramp;
  if (track.course?.city) return City.height(x, d, y);
  const index = Math.floor(d / 0.75),
    a = index * 0.75,
    b = a + 0.75,
    u = (d - a) / 0.75;
  const A = roadRow(index),
    B = roadRow(index + 1);
  const lateral = x - lerp(A.center, B.center, u),
    w = 1.18;
  if (Math.abs(lateral) > 5.9) return terrain(d, lateral) - (Math.abs(lateral) < 9 ? 0.025 : 0.09);
  let i = clamp(Math.floor((lateral + 5.9) / w), 0, 9),
    l = i * w - 5.9,
    h = l + w,
    t = (lateral - l) / w,
    k = i * 2;
  return (
    (1 - Math.max(t, u)) * edgeHeight(A, a, k, l) +
    Math.min(t, u) * edgeHeight(B, b, k + 1, h) +
    (t > u ? (t - u) * edgeHeight(A, a, k + 1, h) : (u - t) * edgeHeight(B, b, k, l))
  );
}
// How far the tyres rise under the middle of a leaning or pitching bike.
function leanLift(r) {
  if (!riderBalances()) return 0.94 * (1 - Math.cos(r.pitch) * Math.cos(r.lean));
  return 0.94 * (1 - Math.cos(r.pitch)) + r.sag * Math.cos(r.pitch);
}
function axle(r, key, arm, preload, x, d, dt) {
  const mass = key === 'prevF' ? 14 : 18,
    K = 235000;
  let base = r.alt + arm * Math.sin(r.pitch) + (r === race.p ? leanLift(r) : 0),
    road = contactHeight(x, d, base),
    v = r.vy + arm * Math.cos(r.pitch) * r.pitchRate;
  let w = (r[key + 'Axle'] ??= { y: base - preload / K, v, road, load: preload });
  // Crossing a platform edge changes the support plane, not its velocity.
  if (track.course?.city && Math.abs(w.road - road) > 2) w.road = road;
  let prev = w.road,
    steps = Math.ceil(dt * 900),
    h = dt / steps,
    sum = 0,
    normal = 0,
    rate = 0;
  for (let i = 0; i < steps; i++) {
    let floor = lerp(prev, road, (i + 1) / steps),
      travel = w.y - base + preload / K,
      relative = w.v - v;
    // Progressive hydraulic damping near the bump stop, including on rebound.
    let deep = clamp((travel - 0.038) / 0.105, 0, 1);
    let damping = relative > 0 ? 1080 + deep * 3300 : 650 + deep * 920 + r.rebound * 1450;
    let spring =
      preload -
      mass * 9.81 +
      travel * 13800 +
      relative * damping +
      Math.max(0, travel - 0.112) * 76000 +
      Math.min(0, travel + 0.105) * 95000;
    let tyre = floor > w.y ? Math.max(0, K * (floor - w.y) - 3350 * (w.v - (road - prev) / dt)) : 0;
    rate = Math.max(rate, (road - prev) / dt - w.v);
    w.v += h * ((tyre - spring) / mass - 9.81);
    w.y += h * w.v;
    sum += spring;
    normal += tyre;
  }
  w.road = road;
  let contact = normal / steps;
  w.load = contact ? lerp(w.load, contact, 1 - Math.exp(-dt * 32)) : 0;
  return {
    instant: contact,
    force: sum / steps,
    load: w.load,
    travel: clamp(w.y - base, -0.145, 0.19),
    rate,
  };
}
// Rotate the airborne rider and bike together about the chassis centre.
function flipPivot(m, r) {
  if (r !== race.p) return;
  const k = 0.94;
  m[12] -= k * m[4];
  m[13] += k * (1 - m[5]);
  m[14] -= k * m[6];
}
function legacy_sprungBike(r, dt) {
  r.settle = Math.max(0, (r.settle || 0) - dt);
  if (!r.grounded && r.airtime > 0.16 && r.vy < -1.5) r.settle = 0.48;
  r.rebound = clamp(r.settle / 0.32, 0, 1);
  const sin = Math.sin(r.heading),
    cos = Math.cos(r.heading),
    sp = Math.sin(r.pitch),
    cp = Math.cos(r.pitch);
  function support(arm, prev, preload) {
    if (r.wallAir) return { force: 0, travel: -0.105, rate: 0 };
    if (r.build) arm = arm > 0 ? r.build.frontArm : -r.build.rearArm;
    arm += arm > 0 ? -0.2 * (r.crush?.fork || 0) : 0.16 * (r.crush?.swingarm || 0);
    let reach = arm * cp + (r === race.p ? 0.94 * sp : 0);
    let x = r.worldX + reach * sin,
      d = r.d + reach * cos,
      off = x - center(d);
    if (race.leanMode) return axle(r, prev, arm, preload, x, d, dt);
    let surface = contactHeight(x, d, r.alt + arm * sp);
    if (track.course?.city && Math.abs(surface - r[prev]) > 2) r[prev] = surface;
    let compression = surface - r.alt - arm * sp - (r === race.p ? 0.94 * (1 - cp * Math.cos(r.lean)) : 0);
    let rate = (r[prev] === null ? 0 : (surface - r[prev]) / dt) - r.vy - arm * cp * r.pitchRate;
    r[prev] = surface;
    let force =
      compression < -0.105
        ? 0
        : clamp(
            preload +
              12400 * compression +
              (rate > 0 ? 1200 : 765 + 1550 * r.rebound) * rate +
              Math.max(0, compression - 0.12) * 95000,
            0,
            19000
          );
    return { force, travel: clamp(compression, -0.105, 0.21), rate };
  }
  let f = support(0.83, 'prevF', 1157),
    b = support(-0.77, 'prevR', 1246);
  r.frontLoad = f.load ?? f.force;
  r.rearLoad = b.load ?? b.force;
  let load = r.frontLoad + r.rearLoad;
  r.frontTravel = f.travel;
  r.rearTravel = b.travel;
  r.patchF = f.instant ?? r.frontLoad;
  r.patchR = b.instant ?? r.rearLoad;
  if (
    !r.wallAir &&
    !r.grounded &&
    r.flipActive &&
    r.body &&
    Math.cos(r.pitch - Math.atan(gradient(r))) < 0.45
  ) {
    let head = r.body.doll.points[2].pos;
    if (load > 0 || head[1] <= contactHeight(head[0], -head[2]) + 0.21) {
      r.contactSpeed = r.speed;
      eject(r, Math.sign(r.side) || 1, Math.max(8, Math.abs(r.vy)));
      r.contactSpeed = null;
      return;
    }
  }
  if (load > 0) {
    r.flipActive = false;
    r.pitchHold = 0;
    r.lastPitchKey = 0;
  }
  if (!r.grounded && load > 0 && r.airtime > 0.1) {
    r.touchTime = 1.65;
    if (
      r === race.p &&
      r.body &&
      Math.hypot(r.speed, r.side) > 38 &&
      Math.abs(r.side) > 32 &&
      Math.abs(r.side) / Math.hypot(r.speed, r.side) > 0.97
    ) {
      r.leanV += -Math.sign(r.side) * clamp(Math.abs(r.side) * 0.48, 5, 14);
      r.pitchRate += 2.2;
      r.contactSpeed = r.speed;
      r.grounded = true;
      eject(r, -Math.sign(r.side), 0);
      r.contactSpeed = null;
      return;
    }
  }
  if (!r.grounded && load > 0 && r.airtime > 0.16) {
    r.jump = false;
    let impact = Math.max(f.rate, b.rate);
    if (r === race.p && impact > 4) {
      const arm = r.patchF > r.patchR ? 0.83 : -0.77;
      scuff(
        r.worldX + arm * sin,
        r.alt + arm * sp,
        -r.d - arm * cos,
        r.speed * sin + r.side * cos,
        -r.speed * cos + r.side * sin,
        impact
      );
    }
    thump(clamp(impact / 14, 0.12, 0.67), 0.19, 240);
    noticeText(r.airtime.toFixed(1) + 's AIRTIME');
    race.crash = Math.min(0.2, impact * 0.014);
    emitParticles(r, 5, false);
  }
  r.grounded = load > 0;
  r.airtime = r.grounded ? 0 : r.airtime + dt;
  // Feed cornering force along the leaned suspension, with a short load ramp.
  const cornerSpeed = Math.abs(r.speed),
    bank = Math.abs(Math.sin(r.lean));
  const turning = clamp((Math.abs(r.spinRate) * cornerSpeed) / 12, 0, 1);
  const supported = r.grounded && r.frontLoad > 60 && r.rearLoad > 60;
  const demand = supported ? clamp(bank * 1.45 + 0.45 * turning, 0, 1) * clamp(cornerSpeed / 7, 0, 1) : 0;
  r.cornerLoad = lerp(r.cornerLoad || 0, demand, 1 - Math.exp(-dt * (demand > r.cornerLoad ? 13 : 8)));
  const cornerForce = supported ? 1550 * r.cornerLoad : 0;
  r.normalAccel = (f.force + b.force - cornerForce) / (race.leanMode ? 213 : BIKE_MASS) - 9.81;
  r.vy += dt * r.normalAccel;
  r.alt += r.vy * dt;
  let shift = Math.max(0, r.weightShift || 0),
    angle = r.pitch - Math.atan(gradient(r));
  // Rider moves the combined centre of mass rearwards. Reaction at the rear tyre raises the nose.
  let offset = shift * clamp(0.56 - 1.45 * Math.max(0, angle - 0.42), 0, 0.56);
  let torque =
    ((0.83 + offset) * f.force - (0.77 - offset) * b.force) * cp +
    (0.51 + 0.12 * shift) * (r.frontForce + r.rearForce);
  const contact = clamp(load / 2403, 0, 1),
    free = 1 - contact;
  // Front-biased load at turn-in, settling towards the rear under throttle.
  torque -= cornerForce * (0.16 - 0.22 * (r.throttle || 0));
  torque -= r.pitchRate * shift * 590 * contact;
  if (r.lifting) {
    torque += contact * shift * clamp(4800 * (0.48 - angle) - 1100 * r.pitchRate, -3200, 2200);
    if (angle > 0.6)
      torque -= contact * Math.min(4500, 9500 * (angle - 0.6) + 900 * Math.max(0, r.pitchRate));
  }
  // Continuous rider torque and contact reaction on the same angular state.
  const command = r.airPitch || 0;
  torque += 134 * (free * command * 34 - (0.45 + free * 4.8) * r.pitchRate);
  r.pitchRate += (torque / 134) * dt + (r.rotorKick || 0) * free;
  let next = r.pitch + r.pitchRate * dt;
  r.pitch = Math.atan2(Math.sin(next), Math.cos(next));
  r.flipActive = Math.abs(r.pitch) > 1.35 || (Math.abs(command) > 0 && contact < 0.5);
  r.susp = 0;
}
function sprungBike(r, dt) {
  if (race.legacyPhysics && r === race.p) return legacy_sprungBike(r, dt);
  r.settle = Math.max(0, (r.settle || 0) - dt);
  if (!r.grounded && r.airtime > 0.16 && r.vy < -1.5) r.settle = 0.48;
  r.rebound = clamp(r.settle / 0.32, 0, 1);
  const sin = Math.sin(r.heading),
    cos = Math.cos(r.heading),
    sp = Math.sin(r.pitch),
    cp = Math.cos(r.pitch);
  const balancing = riderBalances();
  // Cornering force runs up through the leaned suspension and squeezes it.
  const squeeze = balancing && r.grounded ? cornerSqueeze(r) : 0;
  function support(arm, prev, preload) {
    preload -= squeeze * 0.5;
    if (r.wallAir) return { force: 0, travel: -0.105, rate: 0 };
    if (r.build) arm = arm > 0 ? r.build.frontArm : -r.build.rearArm;
    arm += arm > 0 ? -0.2 * (r.crush?.fork || 0) : 0.16 * (r.crush?.swingarm || 0);
    let reach = arm * cp + (r === race.p ? 0.94 * sp : 0);
    let x = r.worldX + reach * sin,
      d = r.d + reach * cos,
      off = x - center(d);
    if (race.leanMode) {
      const patch = axle(r, prev, arm, preload, x, d, dt);
      // The vertical component of the normal force has a horizontal
      // counterpart. Sample the same collision surface as the tyre.
      if (patch.instant > 0) {
        const y = r.alt + arm * sp + 0.94 * (1 - cp * Math.cos(r.lean)),
          e = 0.08;
        const mid = contactHeight(x, d, y);
        const slopeAt = (a, b) =>
          Math.abs(a - b) < 0.32
            ? (a - b) / (2 * e)
            : Math.abs(a - mid) < 0.16
              ? (a - mid) / e
              : Math.abs(mid - b) < 0.16
                ? (mid - b) / e
                : 0;
        patch.fx = -patch.instant * slopeAt(contactHeight(x + e, d, y), contactHeight(x - e, d, y));
        patch.fd = -patch.instant * slopeAt(contactHeight(x, d + e, y), contactHeight(x, d - e, y));
      }
      return patch;
    }
    let surface = contactHeight(x, d, r.alt + arm * sp);
    if (track.course?.city && Math.abs(surface - r[prev]) > 2) r[prev] = surface;
    let compression = surface - r.alt - arm * sp - (r === race.p ? 0.94 * (1 - cp * Math.cos(r.lean)) : 0);
    let rate = (r[prev] === null ? 0 : (surface - r[prev]) / dt) - r.vy - arm * cp * r.pitchRate;
    r[prev] = surface;
    let force =
      compression < -0.105
        ? 0
        : clamp(
            preload +
              12400 * compression +
              (rate > 0 ? 1200 : 765 + 1550 * r.rebound) * rate +
              Math.max(0, compression - 0.12) * 95000,
            0,
            19000
          );
    return { force, travel: clamp(compression, -0.105, 0.21), rate };
  }
  let f = support(0.83, 'prevF', 1157),
    b = support(-0.77, 'prevR', 1246);
  r.frontLoad = f.load ?? f.force;
  r.rearLoad = b.load ?? b.force;
  let load = r.frontLoad + r.rearLoad;
  r.frontTravel = f.travel;
  r.rearTravel = b.travel;
  if (race.leanMode && r === race.p) {
    const fx = (f.fx || 0) + (b.fx || 0),
      fd = (f.fd || 0) + (b.fd || 0);
    r.speed += (dt * (fx * sin + fd * cos)) / BIKE_MASS;
    r.side += (dt * (fx * cos - fd * sin)) / BIKE_MASS;
  }
  r.patchF = f.instant ?? r.frontLoad;
  r.patchR = b.instant ?? r.rearLoad;
  if (
    !r.wallAir &&
    !r.grounded &&
    r.flipActive &&
    r.body &&
    Math.cos(r.pitch - Math.atan(gradient(r))) < 0.45
  ) {
    let head = r.body.doll.points[2].pos;
    if (load > 0 || head[1] <= contactHeight(head[0], -head[2]) + 0.21) {
      r.contactSpeed = r.speed;
      eject(r, Math.sign(r.side) || 1, Math.max(8, Math.abs(r.vy)));
      r.contactSpeed = null;
      return;
    }
  }
  if (load > 0) {
    r.flipActive = false;
    r.pitchHold = 0;
    r.lastPitchKey = 0;
  }
  if (!r.grounded && load > 0 && r.airtime > 0.1) {
    r.touchTime = 1.65;
    if (
      r === race.p &&
      r.body &&
      Math.hypot(r.speed, r.side) > 38 &&
      Math.abs(r.side) > 32 &&
      Math.abs(r.side) / Math.hypot(r.speed, r.side) > 0.97
    ) {
      r.leanV += -Math.sign(r.side) * clamp(Math.abs(r.side) * 0.48, 5, 14);
      r.pitchRate += 2.2;
      r.contactSpeed = r.speed;
      r.grounded = true;
      eject(r, -Math.sign(r.side), 0);
      r.contactSpeed = null;
      return;
    }
  }
  if (!r.grounded && load > 0 && r.airtime > 0.16) {
    r.jump = false;
    let impact = Math.max(f.rate, b.rate);
    if (r === race.p && impact > 4) {
      const arm = r.patchF > r.patchR ? 0.83 : -0.77;
      scuff(
        r.worldX + arm * sin,
        r.alt + arm * sp,
        -r.d - arm * cos,
        r.speed * sin + r.side * cos,
        -r.speed * cos + r.side * sin,
        impact
      );
    }
    thump(clamp(impact / 14, 0.12, 0.67), 0.19, 240);
    noticeText(r.airtime.toFixed(1) + 's AIRTIME');
    race.crash = Math.min(0.2, impact * 0.014);
    emitParticles(r, 5, false);
  }
  r.grounded = load > 0;
  r.airtime = r.grounded ? 0 : r.airtime + dt;
  // Feed cornering force along the leaned suspension, with a short load ramp.
  const cornerSpeed = Math.abs(r.speed),
    bank = Math.abs(Math.sin(r.lean));
  const turning = clamp((Math.abs(r.spinRate) * cornerSpeed) / 12, 0, 1);
  const supported = r.grounded && r.frontLoad > 60 && r.rearLoad > 60;
  const demand = supported ? clamp(bank * 1.45 + 0.45 * turning, 0, 1) * clamp(cornerSpeed / 7, 0, 1) : 0;
  r.cornerLoad = lerp(r.cornerLoad || 0, demand, 1 - Math.exp(-dt * (demand > r.cornerLoad ? 13 : 8)));
  const cornerForce = supported && !balancing ? 1550 * r.cornerLoad : 0;
  r.normalAccel = (f.force + b.force - cornerForce) / (race.leanMode ? 213 : BIKE_MASS) - 9.81;
  r.vy += dt * r.normalAccel;
  r.alt += r.vy * dt;
  let shift = Math.max(0, r.weightShift || 0),
    angle = r.pitch - Math.atan(gradient(r));
  if (balancing) {
    pitchBike(r, f, b, load, angle, cp, dt);
    return;
  }
  // Rider moves the combined centre of mass rearwards. Reaction at the rear tyre raises the nose.
  let offset =
    -0.105 * (r.brakePressure || 0) + shift * clamp(0.56 - 1.45 * Math.max(0, angle - 0.42), 0, 0.56);
  let torque =
    ((0.83 + offset) * f.force - (0.77 - offset) * b.force) * cp +
    (0.415 + 0.215 * shift) * (r.frontForce + r.rearForce);
  const contact = clamp(load / 2403, 0, 1),
    free = 1 - contact;
  // Front-biased load at turn-in, settling towards the rear under throttle.
  torque -= cornerForce * (0.16 - 0.22 * (r.throttle || 0));
  torque -= r.pitchRate * (shift * 590 + contact * 340) * contact;
  if (r.lifting) {
    torque += contact * shift * clamp(4800 * (0.48 - angle) - 1100 * r.pitchRate, -3200, 2200);
    if (angle > 0.6)
      torque -= contact * Math.min(4500, 9500 * (angle - 0.6) + 900 * Math.max(0, r.pitchRate));
  }
  // Continuous rider torque and contact reaction on the same angular state.
  const command = r.grounded ? 0 : r.airPitch || 0;
  torque += 134 * (free * command * 34 - (0.45 + free * 4.8) * r.pitchRate);
  r.pitchRate += (torque / 134) * dt + (r.rotorKick || 0) * free;
  let next = r.pitch + r.pitchRate * dt;
  r.pitch = Math.atan2(Math.sin(next), Math.cos(next));
  r.flipActive = Math.abs(r.pitch) > 1.35 || (Math.abs(command) > 0 && contact < 0.5);
  r.susp = 0;
}
// Rivals normally use an inexpensive centreline height. Only switch to
// local terrain near a cut, integrating free fall instead of snapping down.
function crossCrater(bike, dt) {
  const x = center(bike.d) + bike.x,
    d = bike.d;
  if (
    !blastSites.some(
      (b) => b.radius && Math.abs(b.d - d) < b.radius * 1.9 && Math.abs(b.x - x) < b.radius * 1.9
    )
  )
    return false;
  const h = contactHeight(x, d, bike.alt),
    next = bike.alt + bike.vy * dt - 4.905 * dt * dt;
  if (next > h + 0.003) {
    bike.grounded = false;
    bike.alt = next;
    bike.vy -= 9.81 * dt;
    bike.airtime += dt;
  } else {
    const rise = h - next;
    if (rise > 0.08 && bike.speed > 5) {
      bike.speed *= Math.max(0.35, 1 - rise * 0.56);
      bike.stun = Math.max(bike.stun || 0, 0.5);
    }
    bike.vy = clamp((h - bike.alt) / dt, -10, 8);
    bike.alt = h;
    bike.grounded = true;
    bike.airtime = 0;
  }
  bike.pitch = lerp(
    bike.pitch,
    clamp(Math.atan2(bike.vy, Math.max(1, bike.speed)), -0.75, 0.75),
    Math.min(1, dt * 12)
  );
  wheelSuspension(bike, dt);
  return true;
}
function dynamics(r, dt, oldD, oldSpeed, player = false) {
  if (!player && blastSites.length && crossCrater(r, dt)) return;
  if (track.course?.city) {
    if (!player) return City.rivalJump(r, dt);
    const oldY = r.alt;
    sprungBike(r, dt);
    if (!race.wreck) City.bikeSurface(r, oldD, oldY);
    return;
  }
  if (player) return sprungBike(r, dt);
  let h = hill(r.d),
    g0 = hill(oldD),
    oldVy = grade(oldD) * oldSpeed,
    groundVelocity = (h - g0) / dt,
    normalAccel = hillCurve(r.d) * r.speed * r.speed + (grade(r.d) * (r.speed - oldSpeed)) / dt;
  if (player) {
    h = terrain(r.d, r.x);
    g0 = r.oldGround;
    groundVelocity = (h - g0) / dt;
    oldVy = r.verticalRoad;
    normalAccel = clamp((groundVelocity - oldVy) / dt, -60, 60);
    r.verticalRoad = groundVelocity;
    r.oldGround = h;
  }
  let landed = false;
  r.normalAccel = normalAccel;
  if (r.grounded) {
    r.alt = g0;
    r.vy = oldVy;
    if (r.speed > 20 && normalAccel < -10.1 && r.wipeout <= 0) {
      r.grounded = false;
      r.airtime = 0;
      r.maxAir = 0;
    }
  }
  if (!r.grounded) {
    r.alt += r.vy * dt - 4.905 * dt * dt;
    r.vy -= 9.81 * dt;
    r.airtime += dt;
    r.maxAir = Math.max(r.maxAir || 0, r.alt - h);
    if (r.alt <= h && r.vy <= groundVelocity) {
      let impact = Math.max(0, groundVelocity - r.vy);
      r.alt = h;
      r.vy = groundVelocity;
      r.grounded = true;
      landed = true;
      r.susp = clamp(0.03 + impact * 0.023, 0.03, 0.19);
      r.suspV = 0;
      if (player && r.airtime > 0.2) {
        emitParticles(r, 7, false);
        noticeText(impact > 12 ? 'HARD LANDING' : r.airtime.toFixed(1) + 's AIRTIME');
        race.crash = Math.max(race.crash, Math.min(0.17, impact * 0.021));
        if (impact > 12 && race.hitCooldown <= 0)
          hit(Math.min(12, impact * 0.45), 'HARD LANDING', 0.9, 0, false);
      }
      r.airtime = 0;
    }
  }
  if (r.grounded) {
    r.alt = h;
    r.vy = player ? groundVelocity : grade(r.d) * r.speed;
  }
  let pitchGoal = r.grounded
    ? player
      ? Math.atan(gradient(r))
      : roadPitch(r.d)
    : clamp(Math.atan2(r.vy, Math.max(1, r.speed)), -0.6, 0.55);
  r.pitch = lerp(r.pitch, pitchGoal, Math.min(1, dt * (r.grounded ? 15 : 4.8)));
  let fallTarget = (r.dead ? 1.27 : Math.min(1, (r.wipeout || 0) * 2.4) * 1.08) * (r.fallSide || 1);
  r.fallV += (fallTarget - r.fallAngle) * 40 * dt - r.fallV * 8.0 * dt;
  r.fallAngle = clamp(r.fallAngle + r.fallV * dt, -1.42, 1.42);
  let compression = r.grounded ? clamp(normalAccel * 0.004, -0.04, 0.075) : -0.035;
  r.suspV += (compression - r.susp) * 65 * dt - r.suspV * 10 * dt;
  r.susp = clamp(r.susp + r.suspV * dt, -0.045, 0.19);
  wheelSuspension(r, dt);
}

function resetHeading() {
  relaxRider(race.p);
  race.p.tyreSound = 0;
  race.p.relaxF = race.p.relaxR = race.p.forkRate = 0;
  race.p.lastRailContact = -Infinity;
  race.p.settle = race.p.rebound = 0;
  race.p.cornerLoad = 0;
  race.p.balanceDab = 0;
  race.p.crush = {};
  race.p.breakaway = race.p.impactLoad = race.p.skidTime = 0;
  race.p.nextPunch = 0;
  race.p.nextCharge = 0;
  race.p.chargeSide = 0;
  race.p.comboStep = -1;
  race.p.comboTime = -99;
  race.p.vaulted = false;
  race.p.mountWork = {};
  race.p.lost = {};
  race.p.body = null;
  race.p.swing = null;
  race.p.tireSlip = 0;
  race.p.prevFAxle = race.p.prevRAxle = null;
  race.p.throttle = race.p.brakePressure = 0;
  race.p.lifting = false;
  race.p.weightShift = 0;
  race.p.prevFRubber = race.p.prevRRubber = race.p.bar = 0;
  race.p.pitchHold = race.p.lastPitchKey = 0;
  race.p.flipActive = false;
  race.p.airPitch = 0;
  race.p.airRoll = 0;
  race.p.rotorKick = 0;
  Object.assign(race.p, {
    frontLoad: 1157,
    rearLoad: 1246,
    pitchRate: 0,
    frontForce: 0,
    rearForce: 0,
    prevF: null,
    prevR: null,
  });
  race.p.heading = race.p.camera = -yaw(race.p.d);
  race.p.chase = null;
  race.p.cameraSlowView = 1;
  race.p.cornerSlip = 0;
  race.p.print = null;
  race.p.skid = race.p.slide = race.p.touchTime = race.p.side = race.p.spinRate = 0;
  race.p.worldX = center(race.p.d) + race.p.x;
  race.p.vx = 0;
  race.p.oldGround = terrain(race.p.d, race.p.x);
  race.p.verticalRoad = 0;
}

export {
  BIKE_MASS,
  WHEELBASE,
  WHEEL_INERTIA,
  WHEEL_RADIUS,
  contactHeight,
  contactRows,
  dynamics,
  flipPivot,
  resetHeading,
  tireDrive,
  wheelSuspension,
};
