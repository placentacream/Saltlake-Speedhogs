import { City } from '../world/city.js';
import { $ } from '../render/context.js';
import { PI, clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { center, yaw } from '../world/terrain.js';
import { stepDoll } from '../physics/ragdoll.js';
import { carHeight, carVy } from '../render/car.js';
import { keys } from './session.js';
import { noticeText } from '../ui/hud.js';
import { contactHeight } from '../physics/suspension.js';
import { solidRider } from '../physics/contact.js';
import { returnToRoad } from './reset.js';
import { initCar } from '../physics/car.js';
import {
  bikeDistance,
  canMount,
  cancelStrike,
  changingSeat,
  poseFoot,
  walkClear,
  walkingUI,
} from './walking.js';
import { clearInputs, syncPistol } from './input.js';

const carStopped = (t) => !t.tumble && !t.airborne && Math.hypot(t.VX, t.v) < 0.65 && Math.abs(t.spin) < 0.4;
function parkedCar(x, d, style, color) {
  const t = { x, d, v: 0, targetV: 0, style, color, parked: true };
  initCar(t);
  race.traffic.push(t);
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
  race.parkedBike = race.p;
  // Oncoming vehicles use a reversed mesh. Make forward match the bonnet.
  if (t.targetV < 0) t.az += PI;
  t.targetV = 0;
  t.cross = null;
  t.parked = false;
  t.ramming = false;
  t.disabled = false;
  t.spin = t.wheelAngle = t.VX = t.v = t.vx = t.delay = 0;
  if (track.course?.city) {
    t.alt ??= 0;
    t.vy ??= 0;
    t.pitch ??= 0;
  }
  race.p = { ...race.parkedBike, gun: false, camera: t.az, chase: null, throttle: 0 };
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
      if (Math.abs(y - carHeight(t)) > 0.75) continue;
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
    aimOffset: 0,
    boom: 4.85,
    turn: 0,
    lastDistance: t.d,
  });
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
  q.owner = t;
  q.rig = null;
  q.fallTime = 0;
  f.fall = { rest: 0, fatal: t.ignite || dv >= 43 };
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
    if (k === 1) f.fall = null;
    return;
  }
  stepDoll(q, dt);
  solidRider(q);
  if (pts.some((n) => n.island)) fall.fatal = true;
  const hip = pts[0];
  f.x = hip.pos[0];
  f.d = -hip.pos[2];
  const floor = contactHeight(f.x, f.d, hip.pos[1]);
  f.y = Math.max(floor, hip.pos[1] - 0.9);
  const landed = hip.pos[1] - floor < 0.7 && Math.hypot(...hip.vel) < 1.7;
  fall.rest = landed ? fall.rest + dt : 0;
  if (fall.rest < 0.55 && q.fallTime < 9) return;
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
function resetCar() {
  const t = race.driven;
  t.d = clamp(t.d, 0, track.length - 5);
  t.X = center(t.d);
  t.x = t.v = t.VX = t.vx = t.spin = t.roll = t.rollV = t.dive = t.diveV = t.wheelAngle = t.delay = 0;
  t.az = race.p.camera = -yaw(t.d);
  t.airborne = false;
  if (track.course?.city) t.alt = t.pitch = t.vy = 0;
  syncDriver();
  clearInputs();
  race.elapsed += 3;
  noticeText('RESET +3s');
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
function driveInputs(t, along, lock, dt) {
  const turn =
    Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
  const brake = keys.has('s') || keys.has('arrowdown');
  const gas = keys.has('shift') || keys.has('w') || keys.has('arrowup');
  const reverse = keys.has(' ');
  const demand = brake ? 0 : Number(gas) - Number(reverse);
  race.p.throttle = lerp(race.p.throttle, Math.abs(demand), 1 - Math.exp(-dt * 10));
  const braking = brake || demand * along < 0;
  let acc;
  if (braking) acc = clamp(-along / dt, -12, 12);
  else if (demand) {
    const limit = demand > 0 ? 55 : 12;
    acc = demand * (demand > 0 ? 8 : 5) * (1 - t.damage * 0.55) * (1 - (along / limit) ** 2);
  } else acc = clamp(-along / dt, -1.5, 1.5);
  return { steer: turn * lock, acc };
}

export {
  carStopped,
  driveInputs,
  ejectDriver,
  enterCar,
  exitCar,
  fallenDriver,
  nearbyCar,
  parkedCar,
  resetCar,
  syncDriver,
  yieldToWalker,
};
