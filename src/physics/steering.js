import { $ } from '../render/context.js';
import { clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { pathAt } from '../world/path.js';
import { center, slope } from '../world/terrain.js';
import { tyreTrack } from '../render/tracks.js';
import { eject } from './ejection.js';
import { equipNumber } from '../race/controller.js';
import { changingSeat } from '../race/walking.js';
import { noticeText } from '../ui/hud.js';
import { BIKE_MASS, WHEELBASE } from './suspension.js';
import { airLean, airSpin, coolTyres, heldSlide, slides, spinDrag, treadGrip, warmTread } from './slide.js';

function switchHandling() {
  race.leanMode = !race.leanMode;
  race.p.prevFAxle = race.p.prevRAxle = null;
  $('handling').textContent = race.leanMode ? 'LEAN' : 'CLASSIC';
  if (race.mode === 'race') noticeText(race.leanMode ? 'LEAN STEERING' : 'CLASSIC STEERING');
}
$('handling').addEventListener('click', (e) => {
  switchHandling();
  e.currentTarget.blur();
});
function spill(r, side, force) {
  if (!r.body || r.debris || r.dead) return;
  r.contactSpeed = r.speed;
  eject(r, side || 1, force);
  r.contactSpeed = null;
  if (r !== race.p) {
    r.dead = true;
    if (Math.abs(r.d - race.p.d) < 5) noticeText(r.name + ' SPUN OUT');
  }
}
const physicsAB = $('physicsAB'),
  physicsRide = $('physicsRide');
// Slide is the default here. The v0.3.243 handling (1) is only used by the tests.
const HANDLINGS = ['A · Original', '', 'C · Carve', 'S · Slide'];
function togglePhysicsAB() {
  if (race.p) {
    race.p.tyreSound = 0;
    race.p.rearFlex = undefined;
  }
  for (const r of [race.p, ...(race.rivals || [])]) if (r) r.relaxF = r.relaxR = r.forkRate = 0;
  for (const r of [race.p, ...(race.rivals || [])]) if (r) coolTyres(r);
  race.physicsVariant = { 3: 2, 2: 0 }[race.physicsVariant] ?? 3;
  race.legacyPhysics = race.physicsVariant === 0;
  physicsAB.textContent = 'Physics ' + HANDLINGS[race.physicsVariant];
  physicsRide.textContent = 'PHYSICS ' + HANDLINGS[race.physicsVariant][0];
  physicsRide.setAttribute('aria-label', physicsRide.textContent + ' — switch physics');
}
physicsAB.addEventListener('click', togglePhysicsAB);
physicsRide.addEventListener('click', (e) => {
  togglePhysicsAB();
  e.currentTarget.blur();
});
$('grenadeBtn').onclick = (e) => {
  e.stopPropagation();
  if (race.mode === 'race' && !race.driven && !race.foot?.fall && !changingSeat()) equipNumber(4);
  e.currentTarget.blur();
};
function ride(dt, input, grip, brake) {
  steerBike(race.p, dt, input, grip, brake, true);
}
function legacy_steerBike(p, dt, input, grip, brake, player) {
  p.breakaway = Math.max(0, (p.breakaway || 0) - dt * (p.breakaway > 0.85 ? 0.5 : 1.9));
  p.impactLoad = (p.impactLoad || 0) * Math.exp(-dt * 6);

  let v = p.speed,
    u = p.side,
    w = p.spinRate,
    theta = p.heading;
  let raw = input;
  p.balanceDelta = 0;
  const contact = clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1);
  // Progressive arcade cornering assist above 54 km/h.
  let fast = race.leanMode ? clamp((v - 15) / 30, 0, 1) : 0;
  fast = fast * fast * (3 - 2 * fast);
  let walk = clamp((9 - Math.abs(v)) / 5, 0, 1);
  walk = walk * walk * (3 - 2 * walk);
  let blend = race.leanMode ? clamp((v - 4) / 10, 0, 1) : 0;
  let leanScale = clamp((v - 6) / 13, 0, 1);
  leanScale = leanScale * leanScale * (3 - 2 * leanScale);
  let desiredLean = clamp(
    -raw * 0.58 * leanScale +
      (p.chargeSide || 0) * 0.32 * clamp((race.elapsed - (p.chargeStart || 0)) / 0.65, 0, 1) -
      (p.swing?.charge ? p.swing.side * 0.36 * Math.sin(Math.PI * clamp(p.swing.time / 0.265, 0, 1)) : 0),
    -0.85,
    0.85
  );
  let rollDemand = -p.lean - (0.076 + 0.025 * fast) * p.leanV;
  let leanAccel = 9.81 * Math.tan(clamp(rollDemand, -0.97, 0.97));
  p.bar +=
    (input - p.bar) *
    (1 - Math.exp(-dt * (input === 0 ? 30 : input * p.bar < 0 ? 25 + 10 * fast : 14 + 12 * fast)));
  input = p.bar;
  let steerLimit = Math.atan((1.6 * 14) / (v * v + 32)) + (0.105 * v * v) / (v * v + 270);
  // Correct slip angle under load while allowing the tyres to saturate.
  let rateGoal = input * Math.min(1.55, lerp(13, 52, fast) / Math.max(v, 9));

  let correcting = raw === 0 || raw * w < 0;
  let slip = Math.atan2(u, Math.max(4, v));
  input = clamp(input + (0.85 * (rateGoal - w) + 0.55 * slip) * Math.min(1, v / 15), -1, 1);
  if (!raw) input = clamp(-1.45 * w + 0.22 * u, -0.48, 0.48);
  let steering = input * steerLimit;
  if (blend) {
    let targetYaw = p.bar * Math.min(1.55, lerp(28, 52, fast) / Math.max(7, v));
    let geometry = Math.atan2(1.6 * targetYaw, v);
    let slipDemand = ((0.054 + 0.025 * fast) * leanAccel) / 13;
    let feedback = (0.12 + 0.09 * fast) * (targetYaw - w) + 0.009 * u;
    steering = lerp(steering, clamp(geometry + slipDemand + feedback, -0.28, 0.28), blend);
  }
  // At walking pace steer the fork directly. Blend out as tyre slip becomes important.
  const tight = player && p.grounded ? walk * walk : 0;
  let lock = Math.atan((0.81 + 0.24 * walk + 0.32 * tight) / (1 + (0.044 - 0.019 * tight) * v * v));
  steering = lerp(steering, p.bar * lock, walk);
  steering += 0.035 * (p.crush?.forkX || 0);
  p.steer += (steering - p.steer) * (1 - Math.exp(-dt * (correcting ? 24 : 15 + 12 * fast)));
  function available(load, force) {
    let total = grip * (1.48 + 1.45 * fast) * load;
    return Math.sqrt(Math.max(0, total * total - force * force)) / BIKE_MASS;
  }
  let front = available(p.frontLoad, p.frontForce),
    rear = available(p.rearLoad, p.rearForce);
  let a = p.steer - Math.atan2(u + 0.83 * w, Math.max(3, v)),
    b = -Math.atan2(u - 0.77 * w, Math.max(3, v));
  let F = front * Math.tanh(18 * a) * (brake ? 0.82 : 1),
    R = (rear * Math.tanh(19 * b) * (brake ? 0.61 : 1)) / (1 + 0.003 * Math.abs(p.tireSlip));
  if (blend) {
    let camber = -Math.sin(p.lean) * blend;
    F = clamp(F + front * 0.27 * camber, -front, front);
    R = clamp(
      (rear * Math.tanh(23 * b) * (brake ? 0.61 : 1)) / (1 + 0.003 * Math.abs(p.tireSlip)) +
        rear * 0.3 * camber,
      -rear,
      rear
    );
  }
  // Recover balance gradually after a sideways touchdown.
  let uf = u + 0.83 * w - v * Math.tan(p.steer),
    ur = u - 0.77 * w;
  // Caster lets the front contact track the flight vector. Rear grip
  // then turns the chassis under the rider. Broadside, neither tyre tracks.
  let slipSin = Math.abs(u) / Math.max(1, Math.hypot(u, v));
  let tracking = Math.max(0, v) / Math.max(1, Math.hypot(u, v));
  let catchWeight =
    clamp((p.touchTime || 0) / 0.25, 0, 1) *
    clamp((Math.abs(u) - 1.2) / 3.5, 0, 1) *
    (1 - 0.55 * Math.abs(raw));
  p.touchTime = Math.max(0, (p.touchTime || 0) - dt);
  let landingGrace = clamp(((p.touchTime || 0) - 1.05) / 0.6, 0, 1);
  let upset = catchWeight * slipSin ** 3 * (1 - 0.8 * landingGrace);
  if (p.grounded && catchWeight) {
    let trail = tracking * catchWeight * (1 - 0.2 * Math.abs(raw));
    p.steer = lerp(
      p.steer,
      clamp(Math.atan2(u + 0.83 * w, Math.max(v, 1)), -0.57, 0.57),
      trail * (1 - Math.exp(-dt * 42))
    );
    uf = u + 0.83 * w - v * Math.tan(p.steer);
  }
  if (catchWeight && p.grounded) {
    // Combined friction circle with raw suspension loads and slip reversal limit.
    function slide(force, load, drive, slip, arm) {
      let limit = Math.sqrt(Math.max(0, (grip * load) ** 2 - drive ** 2)) / BIKE_MASS;
      limit *= 1 - 0.55 * catchWeight * slipSin;
      if (arm > 0) limit *= 1 - 0.92 * tracking ** 2;
      let dv = slip / (dt * (1 + (arm * arm) / 0.58));
      return lerp(force, -clamp(dv, -limit, limit), catchWeight);
    }
    F = slide(F, p.patchF, p.frontForce, uf, 0.83);
    R = slide(R, p.patchR, p.rearForce, ur, -0.77);
    // Loaded rear contact produces a restoring yaw moment while the front tracks the slide.
    let align = Math.atan2(u, Math.max(0.1, v));
    let authority =
      catchWeight * clamp(tracking / 0.55, 0, 1) * clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1);
    w += dt * authority * clamp((loosens ? 10 : 15) * align - (loosens ? 8 : 4) * w, -9 * grip, 9 * grip);
    // Tyre force below the combined centre of mass produces a roll impulse.
    let kick = (((F + R) * dt * 0.59) / 0.43) * (0.06 * catchWeight + 0.94 * upset);
    p.leanV += kick;
  }
  // Rear slip reduces cornering force and relaxes stability assistance.
  let rearSlip = Math.hypot(ur, Math.min(18, Math.abs(p.tireSlip)));
  // Ordinary cornering slip is not a drift. Require appreciable slip angle
  // or a spinning/locked rear tyre before reducing lateral grip.
  let lateralBreak = clamp((Math.abs(ur) - Math.max(2.5, v * 0.13)) / Math.max(4, v * 0.23), 0, 1);
  let wheelBreak = clamp((Math.abs(p.tireSlip) - 2.2) / 6, 0, 1);
  let slide =
    p.grounded && p.rearLoad > 0 && !catchWeight
      ? Math.max(lateralBreak, wheelBreak * 0.3) * clamp((v - 5) / 9, 0, 1)
      : 0;
  p.slide = lerp(p.slide || 0, slide, 1 - Math.exp(-dt * (slide > p.slide ? 9 : 12)));
  // Feed rear slip in over several frames. Countersteering unloads the skid.
  const turning = player && p.grounded && !catchWeight && p.rearLoad > 140;
  const counter = raw * u > 0 && Math.abs(u) > 1;
  const demand =
    turning && !counter
      ? clamp((v - 8) / 13, 0, 1) *
        clamp((Math.abs(p.bar) - 0.32) / 0.64, 0, 1) *
        clamp(0.35 + 0.4 * (p.throttle || 0) + 0.5 * (brake ? 1 : 0) + 0.3 * (1 - grip), 0, 0.86)
      : 0;
  p.cornerSlip = turning
    ? lerp(
        p.cornerSlip || 0,
        demand,
        1 - Math.exp(-dt * (counter ? 12 : demand > (p.cornerSlip || 0) ? 5 : 6))
      )
    : 0;
  const skidTurn = p.cornerSlip;
  let drift = p.grounded ? Math.max(p.breakaway, catchWeight ? 0 : p.slide, skidTurn) : 0;
  F *= (1 - 0.3 * drift) * (1 - 0.87 * p.breakaway); // Original rear tyre curve. Only measured slip reduces rear traction.
  R *= 1 - 0.72 * (p.grounded && !catchWeight ? p.slide : 0);
  R *= 1 - 0.98 * skidTurn;
  if (skidTurn > 0) {
    const angle = Math.atan2(-u * Math.sign(p.bar), Math.max(4, v));
    const catchGrip = clamp((angle - 0.17) / 0.24, 0, 1);
    R = lerp(R, rear * Math.tanh(16 * b), catchGrip);
    F *= 1 - 0.6 * catchGrip;
  }
  if (player)
    tyreTrack(
      dt,
      Math.max(brake && Math.abs(p.speed) > 9 ? 0.36 : 0, drift, catchWeight * clamp(rearSlip / 7, 0, 1))
    );
  let lat = F + R;
  if (p.grounded) {
    if (skidTurn > 0 && !brake) {
      const desired = skidTurn * 0.31 * Math.sign(p.bar);
      const error = desired + Math.atan2(u, Math.max(4, v));
      w += dt * skidTurn * clamp(55 * error - 2 * w, -7, 7);
    }
    w += dt * ((0.83 * F - 0.77 * R) / 0.58 - 0.42 * w * contact);
    if (race.leanMode && raw) {
      let authority = clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1) * (1 - drift * 0.99) * (1 - catchWeight);
      let yawGoal = p.bar * Math.min(1.55, lerp(28, 52, fast) / Math.max(7, v));
      w += dt * authority * clamp((yawGoal - w) * lerp(18, 30, fast), -17, 17);
    }
    if (v < 4 && !catchWeight) w = lerp(w, (v * Math.tan(p.steer)) / 1.6, 1 - Math.exp(-dt * (4 - v) * 5));
    // Sliding contact retains travel momentum; reduce the component of tyre force opposing travel.
    let ax = -(1 - walk) * F * Math.sin(p.steer),
      ay = lat;
    let speed2 = v * v + u * u;
    if (drift > 0 && speed2 > 25) {
      let drag = Math.min(0, (ax * v + ay * u) / speed2) * drift * 0.85;
      ax -= drag * v;
      ay -= drag * u;
    }
    u += ay * dt;
    if (v < 2 && !catchWeight) u *= Math.exp(-dt * 6);
    v = player && v < 0 ? v + ax * dt : Math.max(0, v + ax * dt);
  }
  // Same yaw momentum receives rider torque as tyre load decreases.
  w += dt * (1 - contact) * clamp(raw * 34 - 5.2 * w, -34, 34);
  if (p.grounded) {
    // Steering damper and rider balance assistance.
    w *= Math.exp(
      -dt *
        (1 - p.breakaway ** 2) *
        (1 - 0.96 * drift) *
        (1 - catchWeight) *
        ((correcting ? 4.8 : 0.65 - 0.35 * fast) +
          Math.min(6, Math.abs(u) * 1.55) * (1 - 0.85 * fast * Math.abs(raw)))
    );
    u *= Math.exp(
      -dt *
        (1 - p.breakaway ** 2) *
        (1 - 0.99 * drift) *
        (1 - catchWeight) *
        (0.55 + Math.max(0, Math.abs(u) - 0.65) * 1.4)
    );
  }
  if (walk && !catchWeight && p.grounded && p.frontLoad > 0 && p.rearLoad > 0) {
    // Foot-assisted pivot with the rear contact as the turning centre.
    let yawRate = (v * Math.tan(p.steer)) / WHEELBASE;
    if (player) {
      const pivot = clamp(1 - Math.abs(v) / 2.6, 0, 1);
      yawRate += pivot * 0.88 * p.bar;
      yawRate = clamp(yawRate, -2.45, 2.45);
    }
    let weight = walk * clamp(grip / 0.85, 0, 1);
    w = lerp(w, yawRate, weight);
    u = lerp(u, 0.77 * yawRate, weight);
  }
  // Extra cornering authority only on loaded, gripping tyres; never during a genuine slide.
  if (p.grounded && race.leanMode && raw && fast && !catchWeight) {
    let authority =
      fast *
      clamp(grip / 0.85, 0, 1) *
      clamp(Math.min(p.frontLoad, p.rearLoad) / 650, 0, 1) *
      (1 - drift) ** 3;
    let slipTarget = 0.77 * w;
    u += clamp((slipTarget - u) * 5, -9, 9) * authority * dt;
  }
  let da = w * dt,
    c = Math.cos(da),
    sn = Math.sin(da);
  p.speed = p.grounded && !(player && v < 0) ? Math.max(0, v * c + u * sn) : v * c + u * sn;
  if (player && walk && p.grounded && !catchWeight) p.speed = lerp(p.speed, v, walk);
  p.side = u * c - v * sn;
  p.heading += da;
  p.spinRate = w;
  let dx = v * Math.sin(theta) + u * Math.cos(theta),
    dd = v * Math.cos(theta) - u * Math.sin(theta);
  if (track.path3) {
    let h = pathAt(p.d).h,
      curv = pathAt(p.d + 0.5).h - pathAt(p.d - 0.5).h;
    dd /= clamp(1 - p.worldX * curv, 0.55, 1.6);
    let delta = pathAt(p.d + dd * dt).h - h;
    p.heading -= delta;
    if (player) p.camera -= delta;
    if (p.chase) for (let sample of p.chase.samples) sample.yaw -= delta;
  }
  p.worldX += dx * dt;
  p.d += dd * dt;
  p.x = p.worldX - center(p.d);
  p.vx = dx - dd * slope(p.d);
  let goal = clamp(-Math.atan2(0.57 * lat + 0.43 * w * v, 9.81), -0.92, 0.92) * (raw ? 1 : 0.42);
  if (p.grounded) {
    let supported = clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1);
    let balance = race.leanMode ? desiredLean * 0.88 + clamp(goal, -0.58, 0.58) * 0.12 * leanScale : goal;
    p.rollTarget = lerp(p.rollTarget || 0, balance, 1 - Math.exp(-dt * 7));
    let rollTorque = (p.rollTarget - p.lean) * 105 - p.leanV * 23;
    p.balanceDelta =
      (1 - upset) *
      (race.leanMode ? clamp(rollTorque, -95, 95) : rollTorque) *
      dt *
      (race.leanMode ? supported : 1);
    p.leanV += p.balanceDelta;
  }
  p.leanV -= dt * (1 - contact) * 2 * p.leanV;
  let tilt = p.lean + p.leanV * dt;
  // When the low side of the frame reaches the road, the tyres can no
  // longer support the bike alone. Hand off to the free rigid body solver.
  const slipRatio = Math.abs(p.side) / Math.max(1, Math.hypot(p.speed, p.side));
  const unstable =
    p.grounded &&
    Math.abs(p.side) > 6 &&
    slipRatio > 0.53 &&
    (p.breakaway > 0.08 || catchWeight > 0.2 || Math.abs(w) > 1.9);
  p.skidTime = clamp((p.skidTime || 0) + (unstable ? dt : -dt * 2), 0, 1);
  if (!player && p.body && p.skidTime > 0.17 && slipRatio > 0.62) {
    spill(p, -Math.sign(p.side), Math.min(16, Math.abs(p.side)));
    return;
  }
  if (
    p.body &&
    p.grounded &&
    ((upset > 0 && landingGrace < 0.15) || (!player && p.breakaway > 0.12)) &&
    tilt * p.leanV > 0
  ) {
    let clearance =
      -0.5 * (p.frontTravel + p.rearTravel) + 0.47 * Math.cos(tilt) - 0.3 * Math.abs(Math.sin(tilt)) - 0.09;
    if (clearance <= 0) {
      p.lean = tilt;
      spill(p, -Math.sign(tilt), 0);
      return;
    }
  }
  p.lean = clamp(tilt, -1, 1);
}
function steerBike(p, dt, input, grip, brake, player) {
  if (race.legacyPhysics && player) return legacy_steerBike(p, dt, input, grip, brake, player);
  // Carve slows the turn-in at speed and lets the rear tyre load up gradually.
  const carve = player && race.physicsVariant >= 2;
  const loosens = slides();
  const flies = loosens && player && !p.wallAir && !p.wallContact;
  p.breakaway = Math.max(0, (p.breakaway || 0) - dt * (p.breakaway > 0.85 ? 0.5 : 1.9));
  p.impactLoad = (p.impactLoad || 0) * Math.exp(-dt * 6);

  let v = p.speed,
    u = p.side,
    w = p.spinRate,
    theta = p.heading;
  let raw = input;
  p.balanceDelta = 0;
  const contact = clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1);
  // Progressive arcade cornering assist above 54 km/h.
  let fast = race.leanMode ? clamp((v - 15) / 30, 0, 1) : 0;
  fast = fast * fast * (3 - 2 * fast);
  const motion = Math.hypot(u, v),
    angleSlip = Math.abs(Math.atan2(u, v));
  const rolling =
    1 -
    clamp((1 - grip) / 0.28, 0, 1) *
      clamp((angleSlip - 0.25) / 0.65, 0, 1) *
      clamp((motion + Math.abs(w) * 1.6 - 2) / 3, 0, 1);
  // Smoothly unload steering assistance without a fixed entry angle.
  const slipPower = angleSlip ** 3;
  const free = (slipPower / (slipPower + 0.26 ** 3)) * Math.max(1 - rolling, clamp((motion - 2) / 5, 0, 1));
  let walk = clamp((9 - motion) / 5, 0, 1);
  walk = walk * walk * (3 - 2 * walk) * rolling;
  let blend = race.leanMode ? clamp((v - 4) / 10, 0, 1) : 0;
  let leanScale = clamp((v - 6) / 13, 0, 1);
  leanScale = leanScale * leanScale * (3 - 2 * leanScale);
  let desiredLean = clamp(
    -raw * 0.58 * leanScale +
      (p.chargeSide || 0) * 0.32 * clamp((race.elapsed - (p.chargeStart || 0)) / 0.65, 0, 1) -
      (p.swing?.charge ? p.swing.side * 0.36 * Math.sin(Math.PI * clamp(p.swing.time / 0.265, 0, 1)) : 0),
    -0.85,
    0.85
  );
  let rollDemand = -p.lean - (0.076 + 0.025 * fast) * p.leanV;
  let leanAccel = 9.81 * Math.tan(clamp(rollDemand, -0.97, 0.97));
  p.bar +=
    (input - p.bar) *
    (1 -
      Math.exp(
        -dt *
          (input === 0 ? 30 : input * p.bar < 0 ? 25 + (carve ? 5 : 10) * fast : 14 + (carve ? 5 : 12) * fast)
      ));
  input = p.bar;
  let steerLimit = Math.atan((1.6 * 14) / (v * v + 32)) + (0.105 * v * v) / (v * v + 270);
  // Correct slip angle under load while allowing the tyres to saturate.
  let rateGoal = input * Math.min(1.55, lerp(13, 52, fast) / Math.max(v, 9));

  let correcting = raw === 0 || raw * w < 0;
  let slip = Math.atan2(u, Math.max(4, v));
  input = clamp(input + (0.85 * (rateGoal - w) + 0.55 * slip) * Math.min(1, v / 15), -1, 1);
  if (!raw) input = clamp(-1.45 * w + 0.22 * u, -0.48, 0.48);
  let steering = input * steerLimit;
  if (blend) {
    let targetYaw =
      p.bar * Math.min(1.55, (lerp(28, 52, fast) * (carve ? 1 - 0.38 * fast : 1)) / Math.max(7, v));
    let geometry = Math.atan2(1.6 * targetYaw, v);
    let slipDemand = ((0.054 + 0.025 * fast) * leanAccel) / 13;
    let feedback = (0.12 + 0.09 * fast) * (targetYaw - w) + 0.009 * u;
    steering = lerp(steering, clamp(geometry + slipDemand + feedback, -0.28, 0.28), blend);
  }
  // At walking pace steer the fork directly. Blend out as tyre slip becomes important.
  const tight = player && p.grounded ? walk * walk : 0;
  let lock = Math.atan((0.81 + 0.24 * walk + 0.32 * tight) / (1 + (0.044 - 0.019 * tight) * v * v));
  steering = lerp(steering, p.bar * lock, walk);
  // Let the fork trail the front contact velocity under opposite lock.
  const frontFlow = Math.atan2(u + 0.83 * w, Math.max(1, v));
  const edge =
    clamp((angleSlip - 0.06) / 0.2, 0, 1) *
    clamp((motion - 3) / 4, 0, 1) *
    clamp((p.bar * u) / 1.1, 0, 1) *
    clamp(v / 3, 0, 1) *
    (p.grounded ? 1 : 0);
  const lockAngle = clamp(frontFlow + p.bar * 0.11, -1.29, 1.29);
  steering = lerp(steering, p.bar * steerLimit, free);
  steering = lerp(steering, lockAngle, edge);
  // Backwards travel reverses the moment from fork deflection. Under
  // opposite lock, steer relative to the moving front contact patch.
  const reverseLock = p.grounded ? clamp(-v / 3, 0, 1) * Math.abs(raw) : 0;
  const reverseTrail = Math.atan2(-u - 0.83 * w, Math.max(0.5, -v));
  steering = lerp(steering, clamp(reverseTrail - 0.12 * raw, -1.25, 1.25), reverseLock);
  steering += 0.035 * (p.crush?.forkX || 0);
  p.steer +=
    (steering - p.steer) *
    (1 - Math.exp(-dt * (reverseLock * 65 + (correcting ? 24 + edge * 46 : 15 + 12 * fast))));
  function available(load, force) {
    let total = grip * (1.48 + 1.45 * fast) * load;
    return Math.sqrt(Math.max(0, total * total - force * force)) / BIKE_MASS;
  }
  let front = available(p.frontLoad, p.frontForce),
    rear = available(p.rearLoad, p.rearForce) * (1 - 0.13 * fast);
  const driveUse = clamp(
    (p.rearForce + clamp((1 - grip) / 0.28, 0, 1) * Math.max(0, p.tireSlip - 3) * 140 * (p.throttle || 0)) /
      Math.max(1, 1.45 * grip * p.rearLoad),
    0,
    1
  );
  const spinSlip = Math.abs(p.tireSlip) / Math.max(5, motion);
  const saturation = clamp((Math.abs(u - 0.77 * w) / Math.max(6, motion) - 0.025) / 0.11, 0, 1);
  const powerLoss = (1 - Math.exp(-4 * spinSlip)) * driveUse;
  const combined = clamp((Math.abs(w) * motion - 11) / 17, 0, 1) * driveUse;
  const rearCapacity = rear;
  rear *= 1 - 0.52 * combined;
  rear *= 1 - 0.48 * powerLoss * saturation;
  let a = Math.atan2(v * Math.sin(p.steer) - (u + 0.83 * w) * Math.cos(p.steer), Math.max(3, Math.abs(v))),
    b = -Math.atan2(u - 0.77 * w, Math.max(3, Math.abs(v)));
  let F = front * Math.tanh(18 * a) * (brake ? 0.82 : 1),
    R = (rear * Math.tanh(19 * b) * (brake ? 0.61 : 1)) / (1 + 0.003 * Math.abs(p.tireSlip));
  if (blend) {
    let camber = -Math.sin(p.lean) * blend;
    F = clamp(F + front * 0.27 * camber, -front, front);
    R = clamp(
      (rear * Math.tanh((27 - (carve ? 23 : 20.5) * fast) * b) * (brake ? 0.61 : 1)) /
        (1 + 0.003 * Math.abs(p.tireSlip)) +
        rear * 0.3 * camber,
      -rear,
      rear
    );
  }
  // Recover balance gradually after a sideways touchdown.
  let uf = u + 0.83 * w - v * Math.tan(p.steer),
    ur = u - 0.77 * w;
  // Caster lets the front contact track the flight vector. Rear grip
  // then turns the chassis under the rider. Broadside, neither tyre tracks.
  let slipSin = Math.abs(u) / Math.max(1, Math.hypot(u, v));
  let tracking = Math.max(0, v) / Math.max(1, Math.hypot(u, v));
  let catchWeight =
    clamp((p.touchTime || 0) / 0.25, 0, 1) *
    clamp((Math.abs(u) - 1.2) / 3.5, 0, 1) *
    (1 - 0.55 * Math.abs(raw));
  p.touchTime = Math.max(0, (p.touchTime || 0) - dt);
  let landingGrace = clamp(((p.touchTime || 0) - 1.05) / 0.6, 0, 1);
  let upset = catchWeight * slipSin ** 3 * (1 - 0.8 * landingGrace);
  if (p.grounded && catchWeight) {
    let trail = tracking * catchWeight * (1 - 0.2 * Math.abs(raw));
    p.steer = lerp(
      p.steer,
      clamp(Math.atan2(u + 0.83 * w, Math.max(v, 1)), -0.57, 0.57),
      trail * (1 - Math.exp(-dt * 42))
    );
    uf = u + 0.83 * w - v * Math.tan(p.steer);
  }
  if (catchWeight && p.grounded) {
    // Combined friction circle with raw suspension loads and slip reversal limit.
    function slide(force, load, drive, slip, arm) {
      let limit = Math.sqrt(Math.max(0, (grip * load) ** 2 - drive ** 2)) / BIKE_MASS;
      limit *= 1 - 0.55 * catchWeight * slipSin;
      if (arm > 0) limit *= 1 - 0.92 * tracking ** 2;
      let dv = slip / (dt * (1 + (arm * arm) / 0.58));
      return lerp(force, -clamp(dv, -limit, limit), catchWeight);
    }
    F = slide(F, p.patchF, p.frontForce, uf, 0.83);
    R = slide(R, p.patchR, p.rearForce, ur, -0.77);
    // Loaded rear contact produces a restoring yaw moment while the front tracks the slide.
    let align = Math.atan2(u, Math.max(0.1, v));
    let authority =
      catchWeight * clamp(tracking / 0.55, 0, 1) * clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1);
    w += dt * authority * clamp((loosens ? 10 : 15) * align - (loosens ? 8 : 4) * w, -9 * grip, 9 * grip);
    // Tyre force below the combined centre of mass produces a roll impulse.
    let kick = (((F + R) * dt * 0.59) / 0.43) * (0.06 * catchWeight + 0.94 * upset);
    p.leanV += kick;
  }
  // Rear slip reduces cornering force and relaxes stability assistance.
  let rearSlip = Math.hypot(ur, Math.min(18, Math.abs(p.tireSlip)));
  // Ordinary cornering slip is not a drift. Require appreciable slip angle
  // or a spinning/locked rear tyre before reducing lateral grip.
  let lateralBreak = clamp((Math.abs(ur) - Math.max(2.5, v * 0.13)) / Math.max(4, v * 0.23), 0, 1);
  let wheelBreak = clamp((Math.abs(p.tireSlip) - 2.2) / 6, 0, 1);
  let slide =
    p.grounded && p.rearLoad > 0 && !catchWeight
      ? Math.max(lateralBreak, wheelBreak * 0.3) * clamp((v - 5) / 9, 0, 1)
      : 0;
  p.slide = lerp(p.slide || 0, slide, 1 - Math.exp(-dt * (slide > p.slide ? 9 : 12)));
  // Feed rear slip in over several frames. Countersteering unloads the skid.
  const greasy = loosens ? warmTread(p, dt, R * ur, motion) : 0;
  const drift = p.grounded
    ? Math.max(p.breakaway, catchWeight ? 0 : p.slide, free, heldSlide(greasy, p.bar))
    : 0;
  F *= 1 - 0.87 * p.breakaway;
  if (!catchWeight) R *= 1 - 0.26 * saturation * driveUse;
  if (player) {
    let squeal = 0;
    if (carve) {
      const lateral = ur * ur;
      const strength =
        p.grounded && p.rearLoad > 0
          ? ((0.74 * lateral) / (lateral + 10)) * clamp(p.rearLoad / 700, 0, 1)
          : 0;
      squeal = p.tyreSound = lerp(
        p.tyreSound || 0,
        strength,
        1 - Math.exp(-dt * (strength > (p.tyreSound || 0) ? 25 : 14))
      );
    }
    tyreTrack(
      dt,
      Math.max(
        brake && Math.abs(p.speed) > 9 ? 0.36 : 0,
        drift,
        catchWeight * clamp(rearSlip / 7, 0, 1),
        squeal
      )
    );
  }
  // Sliding friction falls with slip. Rear grip recovers as drive force falls.
  const loose = clamp((1 - grip) / 0.28, 0, 1);
  const scrub = free * (0.72 + 0.08 * loose);
  const powered = clamp(Math.max(driveUse * 1.9, loose * spinSlip * clamp(p.throttle || 0, 0, 1)), 0, 1);
  F *= 1 - scrub * clamp(Math.abs(a) / 0.28, 0, 1);
  // A freely rolling front wheel trails into the skid on loose ground.
  F *= 1 - 0.78 * loose * free * clamp(-v / 3, 0, 1) * clamp(Math.abs(a) / 0.36, 0, 1);
  // Rear friction follows lateral velocity at the contact patch, including yaw.
  const slipSq = ur * ur;
  // Full road grip is 1. Only the player's road tyre sheds lateral force a little earlier.
  const rearSlipScale = player && grip === 1 ? 0.21 : 0.25;
  const rearScrub = slipSq / (slipSq + 1.4 * 1.4 + rearSlipScale * rearSlipScale * v * v);
  R *= 1 - rearScrub * (0.72 + 0.08 * loose) * (0.38 + 0.62 * powered);
  // Rear contact takes lateral load as the rider changes lean.
  R = lerp(R, rearCapacity * Math.tanh(7 * b) * (0.78 - 0.18 * loose), edge * (catchWeight ? 0 : 1));
  const coast =
    (1 - Math.abs(p.bar)) *
    clamp((motion - 4) / 5, 0, 1) *
    clamp(v / 5, 0, 1) *
    (p.grounded && !catchWeight ? 1 : 0);
  const coasting = lerp(R, rearCapacity * Math.tanh(12 * b) * 0.84, coast);
  if (carve && p.grounded && p.rearLoad > 0 && rearCapacity > 0 && !catchWeight) {
    // The rear tyre carcass takes about 0.6 m of travel to follow a change in demand.
    const demand = R / rearCapacity,
      decay = Math.exp((-dt * (Math.abs(v) + 6)) / 0.6);
    p.rearFlex = demand + ((p.rearFlex ?? demand) - demand) * decay;
    R = lerp(coasting, rearCapacity * p.rearFlex, fast);
  } else {
    p.rearFlex = undefined;
    R = coasting;
  }
  R *= treadGrip(greasy);
  const frontSide = F * lerp(1, Math.cos(p.steer), Math.max(edge, reverseLock));
  let lat = frontSide + R;
  if (p.grounded) {
    w += dt * ((0.83 * frontSide - 0.77 * R) / 0.58 - 0.42 * w * contact * (1 - 0.83 * free * powered));
    if (loosens) w -= dt * contact * spinDrag(p, w, grip, motion);
    if (race.leanMode && raw) {
      let authority = clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1) * (1 - drift * 0.99) * (1 - catchWeight);
      let yawGoal =
        p.bar * Math.min(1.55, (lerp(28, 52, fast) * (carve ? 1 - 0.38 * fast : 1)) / Math.max(7, v));
      w += dt * authority * clamp((yawGoal - w) * lerp(18, 30, fast), -17, 17);
    }
    if (motion < 4 && !catchWeight)
      w = lerp(w, (v * Math.tan(p.steer)) / 1.6, rolling * (1 - Math.exp(-dt * (4 - v) * 5)));
    // Sliding contact retains travel momentum; reduce the component of tyre force opposing travel.
    let ax = -(1 - walk) * F * Math.sin(p.steer),
      ay = lat;
    u += ay * dt;
    v += ax * dt;
  }
  if (flies) w += dt * (1 - contact) * airSpin(p, dt, raw, w);
  else w += dt * (1 - contact) * clamp(raw * 34 - 5.2 * w, -34, 34);
  if (p.grounded) {
    // Steering damper and rider balance assistance.
    w *= Math.exp(
      -dt *
        (1 - free) *
        (1 - p.breakaway ** 2) *
        (1 - 0.96 * drift) *
        (1 - catchWeight) *
        ((correcting ? 4.8 : 0.65 - 0.35 * fast) +
          Math.min(6, Math.abs(u) * 1.55) * (1 - 0.85 * fast * Math.abs(raw)))
    );
    u *= Math.exp(
      -dt *
        (1 - free) *
        (1 - p.breakaway ** 2) *
        (1 - 0.99 * drift) *
        (1 - catchWeight) *
        (0.55 + Math.max(0, Math.abs(u) - 0.65) * 1.4)
    );
  }
  if (walk && !catchWeight && p.grounded && p.frontLoad > 0 && p.rearLoad > 0) {
    // Foot-assisted pivot with the rear contact as the turning centre.
    let yawRate = (v * Math.tan(p.steer)) / WHEELBASE;
    if (player) {
      const pivot = clamp(1 - Math.abs(v) / 2.6, 0, 1);
      yawRate += pivot * 0.88 * p.bar;
      yawRate = clamp(yawRate, -2.45, 2.45);
    }
    // Walking corrections are rate limited and fade with rear contact slip.
    const pivotGrip = 1 / (1 + (ur * ur) / 4);
    let weight = walk * clamp(grip / 0.85, 0, 1) * pivotGrip;
    w += weight * clamp(yawRate - w, -dt * 12, dt * 12);
    // Bound the foot-assisted pivot impulse by surface grip and support load.
    const maxCorrection = (dt * 0.5 * grip * p.rearLoad) / BIKE_MASS;
    u += weight * clamp(0.77 * w - u, -maxCorrection, maxCorrection);
  }
  // Extra cornering authority only on loaded, gripping tyres; never during a genuine slide.
  if (p.grounded && race.leanMode && raw && fast && !catchWeight) {
    let authority =
      0.2 *
      fast *
      clamp(grip / 0.85, 0, 1) *
      clamp(Math.min(p.frontLoad, p.rearLoad) / 650, 0, 1) *
      (1 - drift) ** 3;
    let slipTarget = 0.77 * w;
    u += clamp((slipTarget - u) * 5, -9, 9) * authority * dt;
  }
  let da = w * dt,
    c = Math.cos(da),
    sn = Math.sin(da);
  p.speed = v * c + u * sn;
  p.side = u * c - v * sn;
  p.heading += da;
  p.spinRate = w;
  let dx = v * Math.sin(theta) + u * Math.cos(theta),
    dd = v * Math.cos(theta) - u * Math.sin(theta);
  if (track.path3) {
    let h = pathAt(p.d).h,
      curv = pathAt(p.d + 0.5).h - pathAt(p.d - 0.5).h;
    dd /= clamp(1 - p.worldX * curv, 0.55, 1.6);
    let delta = pathAt(p.d + dd * dt).h - h;
    p.heading -= delta;
    if (player) p.camera -= delta;
    if (p.chase) for (let sample of p.chase.samples) sample.yaw -= delta;
  }
  p.worldX += dx * dt;
  p.d += dd * dt;
  p.x = p.worldX - center(p.d);
  p.vx = dx - dd * slope(p.d);
  let goal = clamp(-Math.atan2(0.57 * lat + 0.43 * w * v, 9.81), -0.92, 0.92) * (raw ? 1 : 0.42);
  if (p.grounded) {
    let supported = clamp((p.frontLoad + p.rearLoad) / 2403, 0, 1);
    let balance = race.leanMode ? desiredLean * 0.88 + clamp(goal, -0.58, 0.58) * 0.12 * leanScale : goal;
    p.rollTarget = lerp(p.rollTarget || 0, balance, 1 - Math.exp(-dt * 7));
    let rollTorque = (p.rollTarget - p.lean) * 105 - p.leanV * 23;
    p.balanceDelta =
      (1 - upset) *
      (race.leanMode ? clamp(rollTorque, -95, 95) : rollTorque) *
      dt *
      (race.leanMode ? supported : 1);
    p.leanV += p.balanceDelta;
  }
  p.leanV += dt * (1 - contact) * (flies ? airLean(p) : -2 * p.leanV);
  let tilt = p.lean + p.leanV * dt;
  // When the low side of the frame reaches the road, the tyres can no
  // longer support the bike alone. Hand off to the free rigid body solver.
  const slipRatio = Math.abs(p.side) / Math.max(1, Math.hypot(p.speed, p.side));
  const unstable =
    p.grounded &&
    Math.abs(p.side) > 6 &&
    slipRatio > 0.53 &&
    (p.breakaway > 0.08 || catchWeight > 0.2 || Math.abs(w) > 1.9);
  p.skidTime = clamp((p.skidTime || 0) + (unstable ? dt : -dt * 2), 0, 1);
  if (!player && p.body && p.skidTime > 0.17 && slipRatio > 0.62) {
    spill(p, -Math.sign(p.side), Math.min(16, Math.abs(p.side)));
    return;
  }
  if (
    p.body &&
    p.grounded &&
    ((upset > 0 && landingGrace < 0.15) || (!player && p.breakaway > 0.12)) &&
    tilt * p.leanV > 0
  ) {
    let clearance =
      -0.5 * (p.frontTravel + p.rearTravel) + 0.47 * Math.cos(tilt) - 0.3 * Math.abs(Math.sin(tilt)) - 0.09;
    if (clearance <= 0) {
      p.lean = tilt;
      spill(p, -Math.sign(tilt), 0);
      return;
    }
  }
  p.lean = clamp(tilt, -1, 1);
}

export { ride, spill, steerBike, switchHandling, togglePhysicsAB };
