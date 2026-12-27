import { City } from '../world/city.js';
import { clamp, cross, model, mul, norm } from '../math.js';
import { graphics, race, track } from '../state.js';
import { center, yaw } from '../world/terrain.js';
import { releaseRig } from './injuries.js';
import { diag, physicsBreakdown } from './metrics.js';
import { dependents } from './wrecks.js';
import { bike } from '../render/bike.js';
import { noticeText } from '../ui/hud.js';
import { crashAudio, localImpact } from '../race/sound.js';

const componentMass = {
  forkL: 5.5,
  forkR: 5.5,
  swingL: 3.5,
  swingR: 3.5,
  frontwheel: 13,
  rearwheel: 16,
  fork: 11,
  swingarm: 7,
  tank: 11,
  seat: 4,
  exhaust: 5,
  nose: 2,
  tail: 1,
  frontguard: 1,
  rearguard: 1,
  handlebar: 3,
  coverL: 1.15,
  coverR: 1.15,
  pegL: 0.55,
  pegR: 0.55,
  signalL: 0.2,
  signalR: 0.2,
  shield: 0.65,
  lamp: 0.95,
  plate: 0.6,
  frame: 67,
};
function eject(...a) {
  // Some wild events shrug off a fall instead of stopping for it.
  if (a[0] === race.p && race.wild?.steady()) return;
  if (!diag.active) return ejectRaw(...a);
  const t = performance.now();
  try {
    return ejectRaw(...a);
  } finally {
    physicsBreakdown.eject = (physicsBreakdown.eject || 0) + performance.now() - t;
    diag.calls.eject = (diag.calls.eject || 0) + 1;
  }
}
function ejectRaw(r, side, severity = 0) {
  if (r === race.p && track.course?.city) City.spillPassenger(r, severity);
  // Scale horizontal release momentum only on hard spills, preserving travel direction.
  function carry(x, z, gain, cap) {
    let speed = Math.hypot(x, z);
    return 1 + Math.min(gain, cap / Math.max(1, speed)) * clamp((speed - 8) / 22, 0, 1);
  }
  if (r === race.p) crashAudio(0.9);
  else localImpact('car', center(r.d) + r.x, r.d, 0.9);
  graphics.capture = {};
  graphics.group = 'frame';
  bike(r, r === race.p);
  let chunks = { frame: [] };
  const thresholds = {
    forkL: 30,
    forkR: 30,
    swingL: 34,
    swingR: 34,
    coverL: 12,
    coverR: 12,
    pegL: 15,
    pegR: 15,
    signalL: 7,
    signalR: 7,
    shield: 9,
    lamp: 11,
    plate: 8,
    frontguard: 11,
    rearguard: 15,
    tail: 13,
    nose: 18,
    exhaust: 23,
    seat: 35,
    fork: 88,
    swingarm: 104,
    frontwheel: 120,
    rearwheel: 145,
    tank: 62,
    handlebar: 30,
  };
  for (const [name, parts] of Object.entries(graphics.capture)) {
    for (let part of parts) part.mount = name;
    let key = name === 'rider' || severity >= 2.5 * (thresholds[name] ?? Infinity) ? name : 'frame';
    (chunks[key] ??= []).push(...parts);
  }
  for (const key of Object.keys(chunks))
    for (const child of dependents[key] || []) {
      if (!chunks[child] && graphics.capture[child]) {
        chunks[child] = graphics.capture[child];
        chunks.frame = chunks.frame.filter((a) => a.mount !== child);
      }
    }
  graphics.capture = null;
  r.debris = Object.entries(chunks).map(([name, parts]) => {
    let rider = name === 'rider',
      wheel = name.endsWith('wheel'),
      x = 0,
      y = 0,
      z = 0,
      mass = 0;
    // Weight components once, independently of their decorative mesh count.
    let count = {};
    for (let a of parts) count[a.mount] = (count[a.mount] || 0) + 1;
    for (let { m, mount } of parts) {
      let weight = (componentMass[mount] || 1) / count[mount];
      mass += weight;
      x += m[12] * weight;
      y += m[13] * weight;
      z += m[14] * weight;
    }
    x /= mass;
    y /= mass;
    z /= mass;
    for (let part of parts) part.m = mul(model(-x, -y, -z), part.m);
    let frame = name === 'frame',
      heading = r.heading ?? -yaw(r.d);
    let speed = r.contactSpeed ?? Math.max(0, r.speed - severity * (rider ? 0.44 : 0.84)),
      sideV = r.side ?? r.vx;
    let boost = carry(speed, sideV, 0.17, 6);
    speed *= boost;
    sideV *= boost;
    let tyres = {};
    for (let a of parts)
      if (frame && a.col === '222429') {
        let m = a.m;
        tyres[a.mount] = {
          axis: norm([m[4], m[5], m[6]]),
          hub: [m[12], m[13], m[14]],
          omega: (a.mount === 'frontwheel' ? r.frontOmega : r.rearOmega) || 0,
          angle: 0,
        };
      }
    return {
      parts,
      name,
      tyres,
      mass,
      x,
      y,
      z,
      vx: Math.sin(heading) * speed + Math.cos(heading) * sideV,
      vy: r.vy,
      vz: -speed * Math.cos(heading) + Math.sin(heading) * sideV,
      spin: wheel
        ? -Math.min(40, r.speed / 0.43)
        : Math.cos(heading) * (r.pitchRate || 0) - Math.sin(heading) * (r.leanV || 0),
      roll: Math.sin(heading) * (r.pitchRate || 0) + Math.cos(heading) * (r.leanV || 0),
      yawRate: -(r.spinRate || 0),
      rx: 0,
      rz: 0,
      bounce: rider ? 0.17 : wheel ? 0.19 : 0.13,
      drag: wheel ? 0.045 : frame ? 0.24 : 0.31,
    };
  });
  let person = r.body;
  // Release with shared centre-of-mass velocity and only the bike's actual rotation.
  // Do not inject a differential braking impulse or inherit pose-controller kicks.
  let attached = person.doll.points.filter((n) => !n.island),
    mass = 0,
    com = [0, 0, 0],
    vel = [0, 0, 0];
  for (let n of attached) {
    let m = 1 / n.inv;
    mass += m;
    for (let k = 0; k < 3; k++) {
      com[k] += m * n.pos[k];
      vel[k] += m * n.vel[k];
    }
  }
  if (mass) {
    for (let k = 0; k < 3; k++) {
      com[k] /= mass;
      vel[k] /= mass;
    }
  }
  let heading = r.heading ?? -yaw(r.d),
    c = Math.cos(heading),
    s = Math.sin(heading);
  let riderCarry = carry(vel[0], vel[2], 0.19, 7);
  vel[0] *= riderCarry;
  vel[2] *= riderCarry;
  let omega = [
    c * (r.pitchRate || 0) - s * (r.leanV || 0),
    -(r.spinRate || 0),
    s * (r.pitchRate || 0) + c * (r.leanV || 0),
  ];
  // The rider is not rigidly welded to the bike; limit transferred angular speed.
  let rate = Math.hypot(...omega),
    transfer = rate > 0 ? Math.min(1, 8 / rate) : 0;
  omega = omega.map((v) => v * transfer);
  for (let n of person.doll.points) {
    n.pin = false;
    if (n.island) continue;
    let rotational = cross(
      omega,
      n.pos.map((v, k) => v - com[k])
    );
    n.vel = vel.map((v, k) => v + rotational[k] + clamp(n.vel[k] - vel[k], -5, 5) * 0.45);
  }
  r.crashDelta = null;
  person.releaseSpin = omega;
  releaseRig(person);
  person.doll.links = person.doll.links.filter(
    (l) => person.doll.points[l.a].island === person.doll.points[l.b].island
  );
  person.name = 'rider';
  r.debris.push(person);
  r.body = null;
  r.swing = null;
  if (r === race.p) {
    r.charge = 0;
    race.wreck = { time: 0, start: r.d, origin: [center(r.d) + r.x, -r.d] };
    r.speed = 0;
    r.vx = 0;
    race.hitCooldown = 4;
    noticeText(r.debris.length > 2 ? 'HEAVY IMPACT' : 'RIDER DOWN');
    race.notice = 1.35;
  }
}

function makeDoll(q, r, side) {
  q.bloodMarks = r.stains ??= [];
  q.scrapes = r.scuffs ??= [];
  let points = [],
    links = [],
    heading = r.heading ?? -yaw(r.d),
    c = Math.cos(heading),
    s = Math.sin(heading);
  function node(x, y, z, radius, mass) {
    let pos = [q.x + c * x - s * z, q.y + y, q.z + s * x + c * z];
    points.push({ pos, vel: [q.vx, q.vy, q.vz], radius, inv: 1 / mass });
    return points.length - 1;
  }
  function link(a, b, lo = 1, hi = 1) {
    let l = Math.hypot(...points[a].pos.map((v, i) => v - points[b].pos[i]));
    links.push({ a, b, min: l * lo, max: l * hi });
  }
  node(0, -0.19, 0.13, 0.16, 18);
  node(0, 0.23, -0.06, 0.19, 22);
  node(0, 0.51, -0.13, 0.215, 6);
  link(0, 1);
  link(1, 2);
  link(0, 2, 0.87, 1.04);
  for (let sign of [-1, 1]) {
    let shoulder = node(0.24 * sign, 0.21, -0.06, 0.1, 3),
      elbow = node(0.36 * sign, 0.01, -0.26, 0.09, 2),
      hand = node(0.36 * sign, -0.13, -0.51, 0.095, 1);
    let hip = node(0.15 * sign, -0.19, 0.13, 0.1, 5),
      knee = node(0.25 * sign, -0.46, -0.09, 0.11, 5),
      foot = node(0.25 * sign, -0.7, 0.23, 0.115, 3);
    link(1, shoulder);
    link(0, shoulder);
    link(2, shoulder, 0.9, 1.18);
    link(shoulder, elbow);
    link(elbow, hand);
    link(shoulder, hand, 0.35, 1.02);
    link(0, hip);
    link(1, hip);
    link(hip, knee);
    link(knee, foot);
    link(hip, foot, 0.65, 1.39);
    link(shoulder, hip);
  }
  link(3, 9);
  link(6, 12);
  link(3, 12);
  link(9, 6);
  q.doll = {
    points,
    links,
    player: r === race.p,
    racer: r.name,
    pedestrian: r.pedestrian,
    color: r.color,
    coat: r === race.p ? '27343e' : r.color,
  };
}

export { componentMass, eject, makeDoll };
