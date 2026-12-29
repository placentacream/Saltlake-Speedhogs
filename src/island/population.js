import { shipping } from './sea-lanes.js';
import { City } from '../world/city.js';
import { contactHeight } from '../physics/suspension.js';
import { neighbourhoods, activeResidents, walkStreet } from './residents.js';
import { race } from '../state.js';
import { clamp } from '../math.js';
import { gl } from '../render/context.js';
import { initCar } from '../physics/car.js';
import { initSuspension } from '../race/rivals.js';
import { resetHeading } from '../physics/suspension.js';
import { modeDStepGame } from '../physics/chassis.js';
import { island } from './runtime.js';
import { fleet, readBody, schedule } from './motoring.js';
import { project } from './lanes.js';

function users() {
  if (island.boat) return [island.boat];
  const group = [race.p];
  if (race.foot && !race.driven) group.push({ ...race.foot, heading: race.foot.view, speed: 0 });
  for (const r of race.rivals) if (r.local) group.push(r);
  return group;
}
function range(a, group) {
  let best = Infinity;
  for (const u of group) best = Math.min(best, (u.x - a.x) ** 2 + (u.d - a.d) ** 2);
  return best;
}
function promote(a) {
  const { x, d, heading: h, speed, color, id } = a;
  const sn = Math.sin(h),
    cs = Math.cos(h);
  const floor = island.map.heightAt;
  const alt = floor(x, d),
    slope = floor(x + sn * 0.5, d + cs * 0.5) - floor(x - sn * 0.5, d - cs * 0.5);
  const pitch = Math.atan(slope);
  const common = { x, d, color, driverId: id };
  if (a.kind === 'car') {
    const t = { ...common, style: a.style, v: speed * cs, targetV: speed, parked: !!a.parked };
    initCar(t);
    Object.assign(t, {
      alt,
      pitch,
      az: h,
      vy: slope * speed,
      roadHeading: a.parked ? null : h,
      vx: speed * sn,
      VX: speed * sn,
      odometer: a.odometer ?? a.at ?? 0,
      damage: a.damage ?? 0,
      missing: a.missing,
    });
    race.traffic.push(t);
    a.body = t;
  } else {
    const b = {
      ...common,
      name: a.name || 'RIDER',
      speed,
      lean: 0,
      health: 100,
      attackTimer: 0,
      attackSide: 0,
      dead: false,
      phase: id,
    };
    initSuspension(b);
    resetHeading(b);
    Object.assign(b, {
      heading: h,
      camera: h,
      alt,
      pitch,
      vy: slope * speed,
      vx: sn * speed,
      frontOmega: speed / 0.43,
      rearOmega: speed / 0.43,
    });
    race.rivals.push(b);
    a.body = b;
  }
  a.bearing = h;
  a.target = speed;
}
function release(a, detach) {
  const b = a.body;
  if (!b) return;
  readBody(a);
  if (!a.parked) project(a, a.x, a.d);
  if (a.kind === 'car') {
    a.damage = b.damage;
    a.missing = b.missing;
    if (a.parked) {
      a.speed = 0;
      a.odometer = b.odometer;
    }
  }
  if (detach) {
    const list = a.kind === 'car' ? race.traffic : race.rivals;
    const idx = list.indexOf(b);
    if (idx >= 0) list.splice(idx, 1);
    if (b.shell) for (const panel of b.shell.panels) if (panel) gl.deleteBuffer(panel.b);
  }
  if (
    b.debris ||
    (b.disabled && !b.parked) ||
    b.exploded ||
    b.tumble ||
    !Number.isFinite(a.speed + a.x + a.d)
  ) {
    a.hidden = true;
    if (!a.parked) {
      a.damage = 0;
      a.missing = null;
    }
  }
  a.body = null;
}
// Promotion uses the union of the camera neighbourhoods. Different entry
// and exit radii keep the same car alive while two local riders pass it.
function refresh(life, group, first) {
  const closed = !!island.trial || group.some((p) => p.local && p.trial && !p.trial.done);
  if (closed) {
    life.closed = true;
    return;
  }
  for (const a of life.drivers) {
    const dist = range(a, group);
    if (a.body) {
      if (a.body === race.driven) {
        a.parked = true;
        a.body.roadHeading = null;
        continue;
      }
      if (dist > 118 ** 2) release(a, true);
      continue;
    }
    // End an event without dropping traffic in front of anyone. The next
    // vehicles enter normally from outside the visible stretch.
    if (life.closed && !a.parked && dist < 245 ** 2) a.hidden = true;
    if (first && dist < (a.parked ? 5 : 12) ** 2) a.hidden = true;
    if (a.hidden) {
      if (dist < 245 ** 2) continue;
      a.hidden = false;
    }
    if (dist < 73 ** 2) promote(a);
  }
  life.closed = false;
}
export function populate() {
  const life = (island.life ??= fleet(island.map));
  life.boats ??= shipping();
  if (!life.residents) neighbourhoods(island.map, life);
  for (const a of life.drivers) if (a.body) release(a, false);
  life.next = life.clock + 0.1;
  life.closed = false;
  const group = users();
  refresh(life, group, true);
  life.users = group;
  activeResidents(life, group);
  for (const w of life.nearby) walkStreet(w, life.clock, 1 / 30, group, contactHeight);
  life.nextWalk = life.clock + 1 / 30;
  if (!life.closed) schedule(life, group, 0);
}
export function activityStep(dt) {
  const life = island.life;
  life.clock += dt;
  if (life.clock + 1e-7 >= life.next) {
    life.next = life.clock + 0.1;
    const group = (life.users = users());
    refresh(life, group, false);
    activeResidents(life, group);
    if (!life.closed) schedule(life, group, 0.1);
  }
  const step = life.clock + 1e-7 >= life.nextWalk;
  if (step) life.nextWalk = life.clock + 1 / 30;
  const bikes = race.foot || island.boat ? race.rivals : [race.p, ...race.rivals];
  for (const w of life.nearby) {
    if (step) walkStreet(w, life.clock, 1 / 30, life.users, contactHeight);
    if (w.points || range(w, life.users) < 78 ** 2) City.stepResident(w, dt, bikes);
  }
}
// Route following requests throttle, braking and bar torque, just like
// a human. A collision can throw a rider off line or end their ride.
export function rideIslandBike(b, dt) {
  const a = island.life.drivers[b.driverId];
  const error = Math.atan2(Math.sin(a.bearing - b.heading), Math.cos(a.bearing - b.heading));
  const command = b.grounded ? clamp(error * 5.1 - b.spinRate * 0.53 - b.side * 0.034, -1, 1) : 0;
  const target = b.stun > 0 ? 0 : a.target;
  const resistance = 0.62 + 0.00205 * b.speed * b.speed;
  const drive = clamp((target - b.speed) * 1.75 + resistance + 9.81 * Math.sin(b.pitch), 0, 12.6);
  const brake = clamp((b.speed - target - 0.2) * 0.245, 0, 0.93);
  b.throttle = drive / 12.6;
  b.brakePressure = brake;
  modeDStepGame(b, dt, drive, brake, a.error > 12 ? 0.78 : 1, resistance, command);
  b.lastVx = b.vx;
}
