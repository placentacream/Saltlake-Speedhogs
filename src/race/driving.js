import { island } from '../island/runtime.js';
import { recovery, placeBike, penalizeReset } from '../island/trips.js';
import { parkSpawn, placeParkBike } from '../park/respawn.js';
import { loose } from '../physics/bodywork.js';
import { City } from '../world/city.js';
import { $ } from '../render/context.js';
import { PI, clamp, lerp } from '../math.js';
import { controller, graphics, race, track } from '../state.js';
import { center, grade, hill, roadPitch, slope, yaw } from '../world/terrain.js';
import { stepDoll } from '../physics/ragdoll.js';
import { leaveBikeParts } from '../physics/wrecks.js';
import { carHeight, carVy } from '../render/car.js';
import { keys } from './session.js';
import { haulers } from './haulage.js';
import { noticeText } from '../ui/hud.js';
import { results } from './results.js';
import { contactHeight, resetHeading } from '../physics/suspension.js';
import { solidRider } from '../physics/contact.js';
import { returnToRoad } from './reset.js';
import { carFlight, initCar } from '../physics/car.js';
import {
  bikeDistance,
  canMount,
  cancelStrike,
  changingSeat,
  leaveSaddle,
  poseFoot,
  walkClear,
  walkingUI,
} from './walking.js';
import { clearInputs, syncPistol } from './input.js';

const carStopped = (t) =>
  (!t.tumble || (t === race.driven && t.tumble.rest > 0.65)) &&
  !t.airborne &&
  Math.hypot(t.VX, t.v) < 0.65 &&
  Math.abs(t.spin) < 0.4;
function parkedCar(x, d, style, color) {
  const t = { x, d, v: 0, targetV: 0, style, color, parked: true };
  initCar(t);
  race.traffic.push(t);
  return t;
}
function nearbyCar() {
  if (!race.foot || race.driven || changingSeat()) return null;
  let best = null,
    range = canMount() ? bikeDistance() : 2.35;
  for (const t of race.traffic) {
    if (
      t.exploded ||
      t.damage >= 0.9 ||
      Math.abs(t.d - race.foot.d) > 4 ||
      !carStopped(t) ||
      Math.abs(carHeight(t) - race.foot.y) > 0.85 ||
      Object.keys(t.missing || {}).length >= 2
    )
      continue;
    // Distance to a door, rather than to the middle of a four-metre car.
    const dx = race.foot.x - t.X,
      dd = race.foot.d - t.d,
      c = Math.cos(t.az),
      s = Math.sin(t.az);
    const gap = Math.hypot(Math.abs(dx * c - dd * s) - 0.98, Math.max(0, Math.abs(dx * s + dd * c) - 0.85));
    if (gap < range) {
      best = t;
      range = gap;
    }
  }
  return best;
}
// The car stays in traffic, so it retains its wheels, dents and collision body.
// Keep the parked bike separate from the active race and camera coordinates.
function syncDriver() {
  const t = race.driven,
    c = Math.cos(t.az),
    s = Math.sin(t.az);
  race.p.d = t.d;
  race.p.worldX = t.X;
  race.p.x = t.X - center(t.d);
  race.p.heading = t.az;
  race.p.speed = t.VX * s + t.v * c;
  race.p.side = t.VX * c - t.v * s;
  race.p.vx = t.VX;
  race.p.vy = carVy(t);
  race.p.alt = carHeight(t);
  race.p.grounded = !t.airborne;
  race.p.rearOmega = race.p.speed / 0.39;
  race.p.skid = clamp((Math.abs(race.p.side) - 1) / 6, 0, 1);
  race.p.health = 100 * clamp(1 - t.damage / 0.9, 0, 1);
}
function enterCar(t) {
  clearInputs();
  cancelStrike();
  race.activeFighter = null;
  race.driven = t;
  if (t.driverId != null) {
    // The player now owns this particular chassis, even after parking it.
    island.life.drivers[t.driverId].parked = true;
    t.roadHeading = null;
  }
  race.parkedBike = race.p;
  // Oncoming vehicles use a reversed mesh. Make forward match the bonnet.
  if (t.targetV < 0) t.az += PI;
  t.targetV = 0;
  t.cross = null;
  t.parked = false;
  t.ramming = false;
  t.disabled = false;
  t.spin = t.wheelAngle = t.VX = t.v = t.vx = t.delay = 0;
  t.alt ??= hill(t.d);
  t.vy = 0;
  t.pitch ??= Math.atan(grade(t.d) * Math.cos(t.az));
  race.boosting = false;
  race.p = { ...race.parkedBike, gun: false, camera: t.az, chase: null, throttle: 0, nitro: t.nitro ?? 100 };
  syncDriver();
  walkingUI();
  syncPistol();
  noticeText('DRIVING');
}
function exitCar(forced = false) {
  const t = race.driven;
  if (!forced && !carStopped(t)) {
    noticeText('STOP TO GET OUT');
    return;
  }
  const c = Math.cos(t.az),
    s = Math.sin(t.az);
  let spot = forced ? { x: t.X, d: t.d, y: carHeight(t) + 0.92 } : null;
  if (!forced) {
    for (const [side, along] of [
      [-1, 0],
      [1, 0],
      [-1, -1.3],
      [1, -1.3],
      [0, -3],
      [0, 3],
    ]) {
      const reach = 1.65;
      const x = t.X + side * reach * c + along * s,
        d = t.d - side * reach * s + along * c;
      const y = contactHeight(x, d, carHeight(t));
      if (Math.abs(y - carHeight(t)) > (t.tumble ? 1.7 : 0.75)) continue;
      if (!walkClear(x, d, y)) continue;
      if (Math.hypot(x - race.parkedBike.worldX, d - race.parkedBike.d) < 1.25) continue;
      spot = { x, d, y };
      break;
    }
    if (!spot) {
      noticeText('NO ROOM TO GET OUT');
      return;
    }
    t.v = t.VX = t.vx = t.spin = t.wheelAngle = 0;
  }
  t.parked = !forced;
  t.disabled = true;
  const angle = Math.atan2(s, c);
  Object.assign(race.foot, spot, {
    view: angle,
    heading: angle,
    vx: 0,
    vd: 0,
    vy: 0,
    stride: 0,
    run: 0,
    aimOffset: 0,
    boom: 4.85,
    turn: 0,
    lastDistance: t.d,
  });
  t.nitro = race.p.nitro;
  race.boosting = false;
  race.p = race.parkedBike;
  race.parkedBike = race.driven = null;
  clearInputs();
  cancelStrike();
  race.foot.body.hair = null;
  poseFoot(race.foot, 1 / 120);
  walkingUI();
  syncPistol();
  race.notice = 0;
  $('prompt').classList.remove('show');
}
function ejectDriver(t, hit) {
  const { dv, nx, nz } = hit;
  if (track.course?.city) City.spillPassenger(t, dv);
  exitCar(true);
  const f = race.foot,
    q = f.body;
  // Start above the cabin. Keep the driver's momentum relative to the car.
  const speed = Math.min(29, dv * 0.83),
    lift = Math.min(8, 3 + dv * 0.12);
  for (const n of q.doll.points) {
    const spin = (n.pos[1] - f.y - 1) * 5;
    n.pin = false;
    n.vel = [t.VX - nx * (speed + spin), lift, -t.v + nz * (speed + spin)];
  }
  [q.x, q.y, q.z] = q.doll.points[0].pos;
  q.releaseSpin = [-5 * Math.cos(t.az), clamp(-t.spin, -4, 4), -5 * Math.sin(t.az)];
  q.owner = t;
  q.rig = null;
  q.fallTime = 0;
  f.fall = { rest: 0, fatal: t.ignite || dv >= 43 };
  walkingUI();
  race.crash = 0.4;
  noticeText('THROWN CLEAR');
}
function fallenDriver(f, dt) {
  const fall = f.fall,
    q = f.body,
    pts = q.doll.points;
  if (fall.from) {
    fall.rise = Math.min(1, fall.rise + dt / 0.8);
    poseFoot(f, dt);
    const k = fall.rise ** 2 * (3 - 2 * fall.rise);
    pts.forEach((n, i) => {
      n.pos = n.pos.map((v, j) => lerp(fall.from[i][j], v, k));
      n.vel = [0, 0, 0];
    });
    if (k === 1) {
      f.fall = null;
      clearInputs();
      walkingUI();
      noticeText('BACK UP');
    }
    return;
  }
  if (q.fallTime > 0.4) q.owner = null;
  stepDoll(q, dt);
  solidRider(q);
  if (pts.some((n) => n.island)) fall.fatal = true;
  const hip = pts[0];
  f.x = hip.pos[0];
  f.d = -hip.pos[2];
  const floor = contactHeight(f.x, f.d, hip.pos[1]);
  f.y = Math.max(floor, hip.pos[1] - 0.9);
  const landed =
    hip.pos[1] - floor < 0.7 &&
    pts.some((n) => n.floor) &&
    Math.max(Math.hypot(...hip.vel), Math.hypot(...pts[1].vel)) < 1.7;
  fall.rest = landed ? fall.rest + dt : 0;
  if (fall.rest < 0.55 && q.fallTime < (results.startCar ? 4 : 9)) return;
  if (results.startCar && !race.finishRun) {
    recoverSupercar(f.d);
    return;
  }
  if (fall.fatal || !landed) {
    returnToRoad();
    noticeText(fall.fatal ? 'FATAL CRASH · RESET +3s' : 'RESET +3s');
    return;
  }
  // Find clear footing if the wreck stopped over the rider.
  for (const [x, d] of [
    [0, 0],
    [1.6, 0],
    [-1.6, 0],
    [0, 2.8],
    [0, -2.8],
  ]) {
    const y = contactHeight(f.x + x, f.d + d, floor);
    if (Math.abs(y - floor) > 0.65 || !walkClear(f.x + x, f.d + d, y)) continue;
    f.x += x;
    f.d += d;
    f.y = y;
    f.vx = f.vd = f.vy = 0;
    fall.from = pts.map((n) => n.pos.slice());
    fall.rise = 0;
    q.rig = q.owner = null;
    q.hair = null;
    return;
  }
  if (q.fallTime >= 9) returnToRoad();
}
// Look behind the crash site for a clear lane. Keep the wreck in the world
// so it can finish tumbling while the replacement returns to the race.
function clearLane(distance) {
  const base = clamp(distance, 0, track.length - 5);
  for (const back of [0, 7, 15, 26, 39, 56])
    for (const x of [0, 3.6, -3.6]) {
      const d = Math.max(0, base - back),
        X = center(d) + x;
      if (track.course?.city && City.rampAt(x, d)) continue;
      if (race.traffic.some((t) => Math.abs(t.d - d) < 6 && Math.abs((t.X ?? center(t.d) + t.x) - X) < 3.2))
        continue;
      if (race.rivals.some((r) => !r.dead && Math.abs(r.d - d) < 5 && Math.abs(r.x - x) < 2.3)) continue;
      if (haulers.some((q) => Math.abs(q.d - d) < 12 && Math.abs(q.X - X) < 3.4)) continue;
      if (!walkClear(X, d, hill(d))) continue;
      return { x, d };
    }
  return { x: 0, d: Math.max(0, base - 10) };
}
function recoverSupercar(distance, penalty = 3) {
  if (race.finishRun) return;
  const park = race.park && parkSpawn(race, contactHeight, loose.debris);
  const site = track.course?.island && recovery(island.map, race.p, island.trial);
  const { x, d } = site || park || clearLane(distance);
  if (race.driven) {
    race.driven.disabled = true;
    if (!race.driven.exploded && !race.driven.tumble) race.driven.parked = true;
    race.p = race.parkedBike;
    race.driven = race.parkedBike = null;
  }
  if (race.wreck) {
    leaveBikeParts();
    race.p.debris = null;
    race.wreck = null;
  }
  if (!race.foot || park || site) {
    race.p.x = -3.9;
    race.p.d = d;
    race.p.alt = hill(d);
    race.p.pitch = roadPitch(d);
    race.p.health = 100;
    race.p.grounded = true;
    race.p.wipeout = race.p.susp = race.p.suspV = 0;
    if (park) placeParkBike(race.p, park, -3.9);
    if (site) placeBike(race.p, site, -3.9, 0, island.map);
    resetHeading();
    if (site) race.p.heading = race.p.camera = site.heading;
  }
  leaveSaddle(race.p.worldX, race.p.d, race.p.alt, 1);
  race.foot.blend = 1;
  const t = parkedCar(x, d, 4, 'ffc21c');
  if (site) Object.assign(t, { alt: site.alt, pitch: site.pitch, az: site.heading });
  if (park) Object.assign(t, { alt: 0, pitch: 0, az: park.heading });
  enterCar(t);
  graphics.camX = t.X;
  graphics.camY = hill(d - 8) + 3.5;
  graphics.lookY = hill(d + 6) + 1;
  race.crash = 0;
  race.hitCooldown = 1.7;
  if (site) penalty = penalizeReset(island.trial, penalty);
  else race.elapsed += penalty;
  noticeText(penalty ? 'SUPERCAR RESET +3s' : 'BACK IN THE SUPERCAR');
}

function resetCar() {
  const t = race.driven;
  if (t.tumble) {
    t.tumble = null;
    t.parked = false;
    t.disabled = t.exploded || t.damage >= 0.9;
    t.collisionPose = null;
  }
  const site = track.course?.island && recovery(island.map, race.p, island.trial);
  t.d = clamp(t.d, 0, track.length - 5);
  t.X = center(t.d);
  t.x = t.v = t.VX = t.vx = t.spin = t.roll = t.rollV = t.dive = t.diveV = t.wheelAngle = t.delay = 0;
  t.az = race.p.camera = -yaw(t.d);
  t.airborne = false;
  t.support = null;
  t.pitchV = 0;
  race.boosting = false;
  t.alt = hill(t.d);
  t.pitch = roadPitch(t.d);
  if (site) {
    Object.assign(t, site, { X: site.x, az: site.heading, lane: site.x });
    race.p.camera = site.heading;
    race.p.chase = null;
  }
  t.vy = 0;
  syncDriver();
  clearInputs();
  const penalty = site ? penalizeReset(island.trial) : 3;
  if (!site) race.elapsed += penalty;
  noticeText(penalty ? 'RESET +3s' : 'BACK ON ROAD');
}
// Give the rider a chance to approach a door. A car with too little
// stopping distance can still hit the rider. Keep the original lane and goal.
function yieldToWalker(t, c, s, direction, along, acc, dt) {
  const dx = race.foot.x - t.X,
    dd = race.foot.d - t.d;
  const ahead = (dx * s + dd * c) * direction,
    side = Math.abs(dx * c - dd * s);
  if (ahead < -2 || side > 2.6 || Math.abs(carHeight(t) - race.foot.y) > 1.6) return acc;
  if (ahead < 3.2 && Math.abs(along) < 1.6) t.waitUntil = race.elapsed + 1.5;
  if (side > 1.65 && !(race.elapsed < t.waitUntil)) return acc;
  const gap = Math.max(0, ahead - 2.7);
  const speed = Math.sqrt(2 * 7 * gap);
  return direction * Math.min(direction * acc, Math.max(-9, (speed - direction * along) / dt));
}
// Positive steering turns right. The inside front wheel takes the tighter arc.
function roadWheel(t, side) {
  const tangent = Math.tan(t.wheelAngle || 0);
  return Math.atan(tangent / (1 - (side * 0.89 * tangent) / 2.46));
}
// The rear contact patch follows the heading. At the centre of mass this
// corresponds to a sideways speed of yaw rate times the distance to the rear axle.
function driveCarStep(t, dt, c, s, side, along) {
  const pace = Math.abs(along),
    control = t.delay <= 0 && !t.disabled,
    sport = t.style === 4;
  const turn =
    (track.course?.island ? controller.touchSteer ?? (controller.padSteer || null) : null) ??
    (Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft')));
  const nitrous = sport && race.boosting && !race.finishRun;
  const gas = nitrous || keys.has('shift') || keys.has('w') || keys.has('arrowup');
  const demand =
    control && !race.finishRun
      ? controller.padBrake
        ? -controller.padBrake
        : Number(gas) - Number(keys.has(' '))
      : 0;
  const braking =
    t.disabled ||
    !!race.finishRun ||
    (control &&
      (keys.has('s') ||
        keys.has('arrowdown') ||
        (controller.padBrake ? along > 0.08 : demand * along < -0.08)));
  // Progressive rack. At speed a quick tap adjusts a lane, holding the
  // wheel asks for more cornering force than the tyres can sustain.
  const lock = Math.atan((2.46 * (sport ? 24 : 21)) / (pace * pace + 66));
  const steer = control ? turn * lock : 0;
  t.wheelAngle = lerp(t.wheelAngle, steer, 1 - Math.exp(-dt * (steer * t.wheelAngle > 0 ? 12 : 22)));
  race.p.throttle = lerp(race.p.throttle, braking ? 0 : demand, 1 - Math.exp(-dt * 10));
  if (!t.airborne) {
    let tyres = 0;
    for (let k = 0; k < 4; k++)
      if (!t.support || t.support[k].loaded) tyres += t.missing?.[k] ? 0.08 : t.punctures?.[k] ? 0.42 : 1;
    const dirt =
      track.course?.openGround || track.course?.city ? 0 : clamp((Math.abs(t.x) - 5.6) / 1.5, 0, 1);
    const grip = lerp(sport ? 18 : 15.8, 7, dirt) * tyres * 0.25;
    const power =
      race.p.throttle > 0
        ? Math.min(sport ? 9 : 6.3, (sport ? 252 : 112) / Math.max(1, pace)) +
          (nitrous ? 6 * clamp((100 - pace) / 14, 0, 1) : 0)
        : 3.6 * clamp(1 - (pace * pace) / 144, 0, 1);
    const drive =
      braking || !control ? 0 : race.p.throttle * power * (1 - t.damage * 0.55) * Math.sqrt(1400 / t.mass);
    const drag = 0.21 + (sport ? 0.00053 : 0.00069) * pace * pace + (demand ? 0 : 0.55) + dirt * 1.5;
    const slopeForce = -9.81 * Math.sin(t.pitch || 0);
    const resist = drag + (braking ? 11 : 0);
    const acc = clamp(drive + clamp(-along / dt - slopeForce, -resist, resist), -grip * 0.94, grip * 0.94);
    const available = Math.sqrt(Math.max(0, grip * grip - acc * acc));
    // A shared friction circle limits actual acceleration. Let the nose
    // turn a little farther under saturation, then let the tyres catch up.
    const request = (along * Math.tan(t.wheelAngle)) / 2.46;
    const limit = available / Math.max(1, pace);
    const excess = request - clamp(request, -limit, limit);
    const slip = Math.atan2(side * Math.sign(along), Math.max(3, pace));
    const drift = clamp(excess, -0.23, 0.23) * clamp((pace - 9) / 15, 0, 1);
    const yawRate = request - excess + drift * clamp(1 + (Math.sign(drift) * slip) / 0.15, 0, 1);
    const recovery = t.delay > 0 ? 2 : 19;
    t.spin = lerp(t.spin, yawRate, 1 - Math.exp(-dt * recovery * tyres * 0.25));
    const lateral = clamp(along * t.spin + (1.23 * t.spin - side) * recovery, -available, available);
    // Apply tyre forces in world coordinates so yaw alone cannot add energy.
    t.VX += ((acc + slopeForce) * s + lateral * c) * dt;
    t.v += ((acc + slopeForce) * c - lateral * s) * dt;
    // Steering can redirect momentum or scrub speed, but cannot power the car.
    const budget = Math.hypot(along + (acc + slopeForce) * dt, side),
      speed = Math.hypot(t.VX, t.v);
    if (speed > budget) {
      const scale = budget / speed;
      t.VX *= scale;
      t.v *= scale;
    }
    t.rollV += lateral * (sport ? 0.13 : 0.23) * dt;
    t.diveV += acc * 0.21 * dt;
    if (braking && Math.hypot(t.VX, t.v) < 0.18 && Math.abs(t.spin) < 0.18) t.v = t.VX = t.spin = 0;
  }
  t.az += t.spin * dt;
  t.X += t.VX * dt;
  t.d += t.v * dt;
  t.x = t.X - center(t.d);
  t.vx = t.VX - t.v * slope(t.d);
  t.odometer += along * dt;
  carFlight(t, dt);
}

export {
  carStopped,
  driveCarStep,
  ejectDriver,
  enterCar,
  exitCar,
  fallenDriver,
  nearbyCar,
  parkedCar,
  recoverSupercar,
  resetCar,
  roadWheel,
  syncDriver,
  yieldToWalker,
};
