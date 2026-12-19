// Park dynamics are independent of the racing AI, damage and finish line.
// Heading is the orientation of the bike. Yaw in the park session is the
// direction of travel, which stays independent of mid-air rotations.
import { clamp, lerp, PI } from '../math.js';
import { airYawRate, pitchStep, wrapAngle } from '../physics/rotation.js';
import { bankSlope, edge, moonshot, parkHeight, hoops } from './layout.js';
import { observeTricks, startTricks } from './tricks.js';
import { AirControls } from './controls.js';

const gravity = 9.81;
const decay = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
const down = (keys, a, b) => keys.has(a) || keys.has(b);

export function newSession(best = 0) {
  return {
    yaw: 0,
    steer: 0,
    air: null,
    last: null,
    best,
    timer: 0,
    kick: 0,
    boost: false,
    hop: false,
    landing: false,
    event: null,
    camera: 0,
    sweep: 0,
    tilt: -0.095,
  };
}

export function spawn(p, session) {
  Object.assign(session, newSession(session.best));
  Object.assign(p, {
    x: 0,
    d: 0,
    worldX: 0,
    alt: 0,
    speed: 0,
    side: 0,
    heading: 0,
    camera: 0,
    vx: 0,
    vy: 0,
    pitch: 0,
    pitchRate: 0,
    spinRate: 0,
    airPitch: 0,
    rotorKick: 0,
    lean: 0,
    steer: 0,
    susp: 0,
    weightShift: 0,
    transfer: 0,
    frontTravel: 0,
    rearTravel: 0,
    frontSpin: 0,
    rearSpin: 0,
    frontOmega: 0,
    rearOmega: 0,
    body: null,
    grounded: true,
    airtime: 0,
    throttle: 0,
    brakePressure: 0,
    skid: 0,
    noHands: 0,
  });
}

// The bike rotates about its centre, .94 m above the tyre contact patches.
// Measure the lower wheel relative to the slope when landing nose/tail first.
function support(slope, pitch, lean) {
  const relative = pitch - Math.atan(slope);
  const axle = 0.8 * Math.abs(Math.sin(relative)) + 0.51 * Math.cos(relative) * Math.cos(lean);
  const head = -0.88 * Math.cos(relative) * Math.cos(lean) + 0.22;
  return Math.max(axle + 0.43, head) * Math.hypot(1, slope) - 0.94;
}

function launch(p, s, angle, hop) {
  p.grounded = false;
  p.airtime = 0;
  p.vy = p.speed * Math.sin(angle) + (hop ? 7.35 : 0);
  p.speed *= Math.cos(angle);
  if (Math.abs(p.side) > 0.01) {
    s.yaw = wrapAngle(p.heading + Math.atan2(p.side, p.speed));
    p.speed = Math.hypot(p.speed, p.side);
    p.side = 0;
  }
  s.air = { peak: p.alt, meters: 0, gates: 0, time: 0, controls: new AirControls(), tricks: startTricks(p) };
  s.event = 'launch';
  s.timer = 0;
}

function ground(p, s, keys, dt, gas, brake, hop) {
  const speed = Math.abs(p.speed);
  const sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw);
  const slope = bankSlope(p.x, p.d, sin, cos);
  const angle = Math.atan(slope),
    cp = Math.cos(angle);
  const strip = p.d >= 0 && p.d < moonshot.lip && Math.abs(p.x) < moonshot.halfWidth && cos > 0.64;
  s.boost = gas && !brake && (strip || keys.has('n'));
  const top = strip ? 58 : s.boost ? 54 : 43;
  const drive = (s.boost ? 30 : 16) * (1 - (Math.max(0, p.speed) / top) ** 2);
  let accel = brake ? (p.speed > 0.35 ? -26 : p.speed > -10 ? -7 : 0) : gas ? drive : 0;
  accel -= gravity * Math.sin(angle);
  p.speed = clamp(p.speed + accel * dt, -64, 64);
  const loss = (gas || brake ? 0.55 : 3.9) * dt;
  p.speed = Math.sign(p.speed) * Math.max(0, Math.abs(p.speed) - loss);

  // Tyres absorb side-slip and angular momentum only after contact.
  const turn = s.steer * (p.speed < -0.4 ? -1 : 1) * lerp(2.28, 0.78, clamp(speed / 48, 0, 1));
  p.spinRate = decay(p.spinRate, turn, 15, dt);
  p.side = decay(p.side, 0, 5, dt);
  p.heading = s.yaw = wrapAngle(p.heading + p.spinRate * dt);
  p.lean = decay(p.lean, -s.steer * clamp(speed * 0.033, 0, 0.82), 8, dt);
  p.steer = decay(p.steer, s.steer * 0.35, 12, dt);
  p.skid = Math.max(brake && speed > 5 ? 0.32 : 0, clamp(Math.abs(p.side) / 22, 0, 1));
  p.noHands = decay(p.noHands, 0, 20, dt);
  if (s.landing) {
    const error = wrapAngle(angle - p.pitch);
    pitchStep(p, dt, 134 * (error * 148 - p.pitchRate * 20), 0);
    if (Math.abs(error) < 0.015 && Math.abs(p.pitchRate) < 0.22) s.landing = false;
  } else {
    p.pitchRate = decay(p.pitchRate, wrapAngle(angle - p.pitch) / dt, 13, dt);
    p.pitch = angle;
  }
  p.vy = p.speed * Math.sin(angle);
  const dir = p.speed < 0 ? -1 : 1;
  const ahead = bankSlope(p.x + sin * dir, p.d + cos * dir, sin, cos);
  // Release when a convex crest falls away faster than gravity can keep
  // the wheels in contact. No scripted launch trajectory.
  const drop = dir * (slope - ahead);
  if (hop || (drop > 0.012 && drop * (speed * cp) ** 2 > gravity * 1.12)) {
    launch(p, s, angle, hop);
    return;
  }
  p.x += (Math.sin(s.yaw) * p.speed * cp + Math.cos(s.yaw) * p.side) * dt;
  p.d += (Math.cos(s.yaw) * p.speed * cp - Math.sin(s.yaw) * p.side) * dt;
  p.alt = parkHeight(p.x, p.d) + support(slope, p.pitch, p.lean);
}

function touchdown(p, s, contact, slope, closing) {
  const air = s.air;
  p.grounded = true;
  p.alt = contact;
  s.landing = true;
  // Resolve the existing flight vector along and across the wheels. Never
  // turn the bike to its take-off heading to make a landing look clean.
  const angle = Math.atan(slope);
  const headingError = p.heading - s.yaw;
  p.side = -p.speed * Math.sin(headingError);
  p.speed = clamp(p.speed * Math.cos(headingError) * Math.cos(angle) + p.vy * Math.sin(angle), -64, 64);
  p.vy = p.speed * Math.sin(angle);
  s.yaw = wrapAngle(p.heading);
  s.kick = clamp(closing * 0.012, 0, 0.19);
  if (p.airtime > 0.35) {
    s.last = air;
    s.timer = 3.2;
    s.best = Math.max(s.best, air.meters);
    s.event = 'land';
  }
  s.air = null;
  p.airtime = 0;
}

function flight(p, s, keys, dt, steer) {
  s.boost = false;
  const sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw);
  const dx = sin * p.speed,
    dd = cos * p.speed;
  p.airtime += dt;
  p.x += dx * dt;
  p.d += dd * dt;
  p.alt += p.vy * dt - gravity * dt * dt * 0.5;
  p.vy -= gravity * dt;
  const air = s.air;
  air.peak = Math.max(air.peak, p.alt);
  air.time = p.airtime;
  air.meters += Math.abs(p.speed) * dt;
  for (const gate of hoops) {
    if (p.d - dd * dt < gate.d && p.d >= gate.d && Math.hypot(p.x, p.alt + 1 - gate.y) < gate.r - 0.55) {
      air.gates++;
      s.event = 'gate';
    }
  }

  p.airPitch = air.controls.pitch;
  pitchStep(p, dt, 0, 1);
  p.spinRate = airYawRate(p.spinRate, steer, 0, dt);
  p.heading += p.spinRate * dt;
  p.lean = decay(p.lean, -s.steer * 0.16, 6, dt);
  p.steer = decay(p.steer, -s.steer * 0.2, 6, dt);
  p.noHands = decay(p.noHands, Number(keys.has(' ')), 10, dt);
  p.skid = 0;
  const count = air.tricks.count;
  observeTricks(air.tricks, p);
  if (air.tricks.count > count) s.event = 'trick';

  const slope = bankSlope(p.x, p.d, Math.sin(p.heading), Math.cos(p.heading));
  const contact = parkHeight(p.x, p.d) + support(slope, p.pitch, p.lean);
  const closing = p.speed * bankSlope(p.x, p.d, sin, cos) - p.vy;
  if (p.alt <= contact && closing > 0 && p.airtime > 0.04) touchdown(p, s, contact, slope, closing);
}

function keepInside(p, s) {
  const x = clamp(p.x, edge.left + 1, edge.right - 1),
    d = clamp(p.d, edge.near + 1, edge.far - 1);
  if (p.x === x && p.d === d) return;
  if (p.x !== x) s.yaw = -s.yaw;
  if (p.d !== d) s.yaw = PI - s.yaw;
  if (p.speed < 0) s.yaw += PI;
  s.yaw = wrapAngle(s.yaw);
  if (p.grounded) p.heading = s.yaw;
  p.x = x;
  p.d = d;
  p.speed = Math.max(4, Math.abs(p.speed) * 0.73);
  s.steer = 0;
}

export function ridePark(p, s, keys, dt) {
  s.event = null;
  s.timer = Math.max(0, s.timer - dt);
  const gas = keys.has('shift') || down(keys, 'w', 'arrowup') || keys.has('n');
  const brake = down(keys, 's', 'arrowdown');
  s.air?.controls.sample(keys, dt);
  const steer = s.air
    ? s.air.controls.steer
    : Number(down(keys, 'd', 'arrowright')) - Number(down(keys, 'a', 'arrowleft'));
  s.steer = decay(s.steer, steer, 10, dt);
  p.throttle = decay(p.throttle, +gas, 10, dt);
  p.brakePressure = +brake;
  if (p.grounded) ground(p, s, keys, dt, gas, brake, keys.has(' ') && !s.hop);
  else flight(p, s, keys, dt, steer);
  s.hop = keys.has(' ');
  keepInside(p, s);
  p.worldX = p.x;
  p.vx = p.speed * Math.sin(s.yaw) + p.side * Math.cos(s.yaw);
  // The wheels keep their take-off speed while the chassis rotates.
  if (p.grounded) p.frontOmega = p.rearOmega = p.speed / 0.43;
  p.frontSpin = (p.frontSpin - p.frontOmega * dt) % (2 * PI);
  p.rearSpin = (p.rearSpin - p.rearOmega * dt) % (2 * PI);
  s.kick *= Math.exp(-dt * 8);
  p.susp = decay(p.susp, s.kick + (s.boost ? 0.06 : 0), 21, dt);
  p.frontTravel = p.rearTravel = decay(p.frontTravel, p.grounded ? s.kick * 0.55 : -0.045, 16, dt);
  p.weightShift = decay(p.weightShift, p.grounded ? (s.boost ? -0.4 : 0.05) : 0.62 * p.airPitch, 10, dt);
}
