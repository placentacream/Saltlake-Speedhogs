import { tossGrenade } from './grenades.js';
import { wildBlocked } from '../world/wild.js';
import { City } from '../world/city.js';
import { canvas } from '../render/context.js';
import { I, PI, clamp, cross, dot, model, mul, norm } from '../math.js';
import { ball, box } from '../render/mesh.js';
import { controller, graphics, race, track } from '../state.js';
import { center, hill, rand, terrain, yaw } from '../world/terrain.js';
import { groundShots, scorchMarks } from '../world/scenery.js';
import { apeVolumes, hurtApe, silverbacks } from './passengers.js';
import { componentMass, eject } from '../physics/ejection.js';
import { bloodSpray } from '../physics/injuries.js';
import { shed, surfaceNormal } from '../physics/wrecks.js';
import { bike } from '../render/bike.js';
import {
  breakPanel,
  deform,
  dent,
  hubHeight,
  loose,
  scatter,
  wheelDamage,
  wheelKey,
} from '../physics/bodywork.js';
import { carFrame, carHeight, fittings, styleOf } from '../render/car.js';
import { audio, impactVoice, mix, thump } from './sound.js';
import { haulers, truckContact } from './haulage.js';
import { noticeText } from '../ui/hud.js';
import { hit } from './combat.js';
import { creditDown, repairCost, results } from './results.js';
import { contactHeight, flipPivot } from '../physics/suspension.js';
import { initCar, stunCar } from '../physics/car.js';
import { wakePile } from '../physics/fragments.js';
import { cancelStrike, changingSeat, playerBody, walkingUI } from './walking.js';
import { blastWave, explosionAudio, fires } from './explosions.js';
import { clearInputs } from './input.js';

let mouseAim = [0.5, 0.5],
  shotLine = null;
const aimMark = document.createElement('div');
aimMark.style.cssText =
  'position:fixed;z-index:8;pointer-events:none;display:none;box-sizing:border-box;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1px #111b,inset 0 0 0 1px #1119;background:radial-gradient(circle,#fff 0 1.5px,#111b 1.6px 2.4px,transparent 2.5px);transform:translate(-50%,-50%);left:50%;top:50%';
document.body.appendChild(aimMark);
let spreadRadius = 22;
function updateSight() {
  const r = canvas.getBoundingClientRect();
  spreadRadius = clamp(r.height * 0.032, 18, 38);
  aimMark.style.width = aimMark.style.height = spreadRadius * 2 + 4 + 'px';
  aimMark.style.left = r.left + r.width * mouseAim[0] + 'px';
  aimMark.style.top = r.top + r.height * mouseAim[1] + 'px';
}
function shotDirection() {
  const r = canvas.getBoundingClientRect(),
    angle = Math.random() * 2 * Math.PI,
    radius = spreadRadius * Math.sqrt(Math.random());
  return gunDirection(
    mouseAim[0] + (radius * Math.cos(angle)) / Math.max(1, r.width),
    mouseAim[1] + (radius * Math.sin(angle)) / Math.max(1, r.height)
  );
}
function setAim(e) {
  let b = canvas.getBoundingClientRect();
  mouseAim = [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  aimMark.style.left = e.clientX + 'px';
  aimMark.style.top = e.clientY + 'px';
}
canvas.addEventListener('mousemove', (e) => {
  if (race.foot) race.foot.controllerSight = false;
  setAim(e);
});
function gunDirection(u = mouseAim[0], v = mouseAim[1]) {
  if (!graphics.gunMatrix) return null;
  let m = graphics.gunMatrix,
    x = u * 2 - 1,
    y = 1 - v * 2;
  let right = norm([m[0], m[4], m[8]]),
    up = norm([m[1], m[5], m[9]]),
    forward = norm([m[3], m[7], m[11]]);
  return norm(
    forward.map(
      (v, i) => v + (right[i] * x) / Math.hypot(m[0], m[4], m[8]) + (up[i] * y) / Math.hypot(m[1], m[5], m[9])
    )
  );
}
function gunKick() {
  let t = race.elapsed - (race.p.lastGunKick ?? -100);
  return t >= 0 && t < 0.3 ? Math.exp(-t * 13) : 0;
}
function recoilAim(dir) {
  let k = gunKick();
  return norm([dir[0], dir[1] + 0.42 * k, dir[2]]);
}
function drawPistol(hand, dir) {
  let z = dir,
    x = norm(cross(Math.abs(z[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0], z)),
    y = cross(z, x);
  let m = new Float32Array([...x, 0, ...y, 0, ...z, 0, ...hand, 1]);
  box(m, '292d32', 0, 0.095, 0.115, 0.115, 0.105, 0.35);
  box(m, 'a0a5aa', 0, 0.155, 0.12, 0.12, 0.075, 0.35);
  box(m, '45494d', 0, 0.035, 0.145, 0.085, 0.055, 0.29);
  box(m, '17191d', 0, -0.035, -0.035, 0.1, 0.19, 0.13, 0, 0, -0.22);
  box(m, '777b80', 0, -0.125, -0.035, 0.105, 0.025, 0.14);
  box(m, '17191d', 0, 0.155, 0.298, 0.078, 0.052, 0.012);
  box(m, '08090b', 0, 0.155, 0.306, 0.047, 0.035, 0.008);
  box(m, '22252a', 0, 0.205, 0.25, 0.028, 0.026, 0.035);
  box(m, '22252a', 0, 0.205, -0.035, 0.085, 0.025, 0.035);
  for (let side of [-1, 1]) {
    for (let i = 0; i < 5; i++) box(m, '555b60', side * 0.061, 0.155, -0.02 + i * 0.014, 0.004, 0.049, 0.006);
    box(m, 'd1b06b', side * 0.061, 0.155, 0.14, 0.004, 0.014, 0.065);
  }
  let flashAge = race.elapsed - (race.p.lastGunKick ?? -100);
  if (flashAge >= 0 && flashAge < 0.085) {
    let f = 1 - flashAge / 0.085;
    ball(m, 'fff4b0', 0, 0.155, 0.39, 0.14 * f, 0.14 * f, 0.32 * f);
    ball(m, 'ff9b26', 0, 0.155, 0.48, 0.085 * f, 0.085 * f, 0.45 * f);
    for (let k = 0; k < 4; k++)
      box(m, 'ffd35a', 0, 0.155, 0.34, 0.035 * f, 0.29 * f, 0.09, 0, (k * Math.PI) / 4);
  }
  box(m, '24272b', 0, -0.025, 0.13, 0.025, 0.025, 0.15);
  box(m, '24272b', 0, 0.005, 0.205, 0.025, 0.07, 0.025);
}
function carShotMark(m, h, body) {
  let pos = body ? deform(body, h.pos) : h.pos,
    sz = [0.045, 0.045, 0.045];
  sz[h.axis] = 0.003;
  let at = pos.slice();
  at[h.axis] += h.sign * 0.006;
  ball(m, 'a7a29a', ...at, ...sz);
  at[h.axis] += h.sign * 0.004;
  ball(m, '171719', ...at, ...sz.map((v, i) => (i === h.axis ? v : v * 0.61)));
}
function drawScorches(d) {
  for (const m of scorchMarks) {
    if (Math.abs(m.d - d) > 130) continue;
    for (const q of m.spots) {
      let x = m.x + q.x,
        t = m.d + q.z,
        n = surfaceNormal(x, t, 0.08);
      ball(
        I,
        q.color,
        x,
        contactHeight(x, t) + 0.025,
        -t,
        q.r,
        0.018,
        q.r * 0.78,
        0,
        -Math.atan2(n[0], n[1]),
        Math.atan2(n[2], n[1])
      );
    }
  }
}

function bikeBlast(r) {
  if (r.exploded) return;
  r.blastOwner = results.self;
  if (!r.debris) {
    if (!r.body) return;
    creditDown(r, results.self);
    eject(r, 1, 0);
    if (!r.dead) race.knockouts++;
    r.dead = true;
  }
  let frame = r.debris.find((q) => q.name === 'frame');
  if (!frame) return;
  r.exploded = true;
  let x = frame.x,
    y = frame.y,
    z = frame.z,
    vx = frame.vx,
    vy = frame.vy,
    vz = frame.vz;
  for (let name of [
    'tank',
    'frontwheel',
    'rearwheel',
    'frontguard',
    'rearguard',
    'tail',
    'nose',
    'exhaust',
    'seat',
    'fork',
    'swingarm',
  ])
    shed(r, frame, name, frame.rot || I);
  for (let q of r.debris) {
    if (q.doll) {
      for (let n of q.doll.points) {
        let a = norm([n.pos[0] - x, n.pos[1] - y + 0.4, n.pos[2] - z]);
        for (let k = 0; k < 3; k++) n.vel[k] += a[k] * 5;
      }
      continue;
    }
    let a = norm([
      q.x - x + (Math.random() - 0.5) * 0.6,
      q.y - y + 0.6,
      q.z - z + (Math.random() - 0.5) * 0.6,
    ]);
    q.vx += a[0] * 9;
    q.vy += a[1] * 9 + 2;
    q.vz += a[2] * 9;
    q.spin += 3;
    q.roll -= 2;
  }
  blastWave(x, y, z, 10, r);
  for (let i = 0; i < 58; i++) {
    if (race.particles.length >= 160) race.particles.shift();
    let life = 0.45 + Math.random() * 1.1;
    race.particles.push({
      blast: i < 36 ? 'fire' : 'smoke',
      x,
      y: y + 0.3,
      z,
      dx: vx * 0.45 + (Math.random() - 0.5) * 12,
      dy: vy * 0.3 + Math.random() * 8,
      dz: vz * 0.45 + (Math.random() - 0.5) * 12,
      life,
      max: life,
      size: 0.25 + Math.random() * 0.55,
    });
  }
  let spots = [{ x: 0, z: 0, r: 1.35, color: '211d1a' }];
  for (let i = 0; i < 12; i++) {
    let a = Math.random() * Math.PI * 2,
      l = Math.random() * 1.5;
    spots.push({
      x: Math.cos(a) * l,
      z: Math.sin(a) * l,
      r: 0.25 + Math.random() * 0.6,
      color: i % 2 ? '302820' : '211d1a',
    });
  }
  scorchMarks.push({ x, d: -z, spots });
  if (scorchMarks.length > 24) scorchMarks.shift();
  race.particles.push({
    blast: 'flash',
    x,
    y: y + 0.5,
    z,
    dx: 0,
    dy: 0,
    dz: 0,
    life: 0.18,
    max: 0.18,
    size: 2.1,
  });
  explosionAudio(x, z);
  noticeText(r.name + ' BIKE EXPLODED!');
}
function bikeShot(r) {
  if (!r || r.exploded) return;
  r.bikeHits = (r.bikeHits || 0) + 1;
  if (r.bikeHits >= 6) bikeBlast(r);
}
let pistolBuffer;
function pistolBlast() {
  if (!race.sound || !audio || race.mode !== 'race') return;
  const sr = audio.sampleRate;
  if (!pistolBuffer || pistolBuffer.sampleRate !== sr) {
    // A hard initial crack, a falling pressure thump, slide clack and
    // diffuse reflections. Keep the report on the shared limited mix.
    pistolBuffer = audio.createBuffer(1, Math.ceil(sr * 0.48), sr);
    const data = pistolBuffer.getChannelData(0);
    const bright = 1 - Math.exp((-2 * PI * 5600) / sr),
      dark = 1 - Math.exp((-2 * PI * 780) / sr);
    const reflections = [0.029, 0.061, 0.103, 0.156].map((d) => [
      Math.round(d * sr),
      0.155 * Math.exp(-d * 7),
    ]);
    let hi = 0,
      lo = 0,
      tail = 0,
      peak = 0;
    for (let i = 0; i < data.length; i++) {
      const x = i / sr,
        n = Math.random() * 2 - 1;
      hi += bright * (n - hi);
      lo += dark * (hi - lo);
      tail += dark * 0.23 * (lo - tail);
      const pulse = Math.sin(2 * PI * (106 * x + 0.95 * (1 - Math.exp(-115 * x)))) * Math.exp(-44 * x);
      const crack = (hi - lo) * Math.exp(-x * 88);
      const body = (lo - tail) * Math.exp(-x * 27);
      const slide = x > 0.077 ? (hi - tail) * 0.21 * Math.exp(-180 * (x - 0.077)) : 0;
      const pressure = pulse * 0.85 + crack * 1.45 + body * 2.9 + slide;
      data[i] = Math.tanh(pressure) * Math.min(1, x * 7500);
      for (const [delay, level] of reflections) {
        const j = i - delay;
        if (j > 0) data[i] += (data[j] + data[j - 1]) * level;
      }
      peak = Math.max(peak, Math.abs(data[i]));
    }
    for (let i = 0; i < data.length; i++) data[i] *= 0.98 / peak;
  }
  const src = audio.createBufferSource();
  src.buffer = pistolBuffer;
  src.playbackRate.value = 0.96 + 0.08 * Math.random();
  src.connect(mix);
  src.start();
}

function patrolImpact(f, side) {
  if (f.fall) return;
  const q = f.body;
  for (const n of q.doll.points) {
    n.pin = false;
    n.vel = [side * 7, 6, 12];
  }
  [q.x, q.y, q.z] = q.doll.points[0].pos;
  q.releaseSpin = [-5, 0, side * 3];
  q.owner = q.rig = null;
  q.fallTime = 0;
  f.mounting = false;
  f.blend = 1;
  f.fall = { rest: 0, fatal: false };
  clearInputs();
  cancelStrike();
  walkingUI();
  race.crash = 0.4;
}

// Transform the shot into the part's local axes before clipping it to the box.
function shotBox(origin, dir, frame, c, size, limit) {
  const delta = origin.map((v, k) => v - frame[12 + k]);
  const local = (v) => [0, 4, 8].map((i) => v[0] * frame[i] + v[1] * frame[i + 1] + v[2] * frame[i + 2]);
  const o = local(delta),
    d = local(dir);
  let lo = 0,
    hi = limit,
    axis = 0,
    sign = 1;
  for (let k = 0; k < 3; k++) {
    const a = c[k] - size[k] / 2,
      b = c[k] + size[k] / 2;
    if (Math.abs(d[k]) < 1e-8) {
      if (o[k] < a || o[k] > b) return;
      continue;
    }
    const u = (a - o[k]) / d[k],
      v = (b - o[k]) / d[k];
    if (Math.min(u, v) > lo) {
      lo = Math.min(u, v);
      axis = k;
      sign = d[k] > 0 ? -1 : 1;
    }
    hi = Math.min(hi, Math.max(u, v));
    if (lo > hi) return;
  }
  return { distance: lo, pos: o.map((v, k) => v + d[k] * lo), axis, sign };
}
function traceCarShot(t, origin, dir, limit) {
  const m = carFrame(t),
    { parts, angles } = styleOf(t);
  let target;
  function slab(frame, c, size, index, wheel = false) {
    const h = shotBox(origin, dir, frame, c, size, limit);
    if (!h || h.distance <= 0 || h.distance >= limit) return;
    limit = h.distance;
    let pos = h.pos;
    if (t.shell && !wheel)
      for (let j = 0; j < 3; j++) {
        const q = deform(t.shell, pos);
        pos = pos.map((v, k) => v + (h.pos[k] - q[k]));
      }
    target = {
      kind: 'car',
      obj: t,
      index,
      mark: { pos, axis: h.axis, sign: h.sign },
      wheel,
      distance: limit,
    };
  }
  for (let i = 0; i < parts.length; i++) {
    const b = t.mounts?.[i];
    if (b?.gone) continue;
    const rot = b?.rot || angles.get(i),
      a = parts[i],
      c = a.slice(1, 4);
    slab(rot ? mul(m, rot) : m, t.shell ? deform(t.shell, c) : c, a.slice(4, 7), i);
  }
  for (const x of [-1, 1])
    for (const z of [-1, 1]) {
      const k = wheelKey(x, z);
      if (!t.missing?.[k]) slab(m, [x * 0.89, hubHeight(t, k), z * 1.23], [0.25, 0.78, 0.78], k, true);
    }
  return target;
}
function shotCarPart(target, end, dir) {
  const { obj: t, index } = target;
  if (t.exploded) return;
  const m = carFrame(t),
    engine = t.style === 4 ? 1.42 : -1.42;
  // A shot can pierce the outer panel, but not the entire passenger cabin.
  let wheel = target.wheel ? index : null;
  if (wheel === null)
    for (const x of [-1, 1])
      for (const z of [-1, 1]) {
        const k = wheelKey(x, z);
        if (
          !t.missing?.[k] &&
          shotBox(end, dir, m, [x * 0.89, hubHeight(t, k), z * 1.23], [0.25, 0.78, 0.78], 0.72)
        )
          wheel = k;
      }
  if (wheel !== null) {
    t.punctures ??= {};
    t.punctures[wheel] = true;
    t.hubs ??= [0, 0, 0, 0];
    t.hubs[wheel] = 22000;
    wheelDamage(t, wheel >= 2 ? 0.89 : -0.89, hubHeight(t, wheel), wheel % 2 ? 1.23 : -1.23, dir, 1800);
    const q = loose.debris[loose.debris.length - 1];
    if (q?.owner === t) {
      q.vx += dir[0] * 12;
      q.vy += dir[1] * 12 + 3;
      q.vz += dir[2] * 12;
    }
    return;
  }
  const engineHit = shotBox(end, dir, m, [0, 0.52, engine], [1.22, 0.62, 1.04], 0.72);
  if (engineHit && !t.engineBurnt) {
    t.engineBurnt = true;
    t.damage = 1;
    fires.push({ t, engine, start: race.elapsed, duration: 10, scale: 0.48 });
    thump(0.8, 0.3, 95);
  }
  t.shotMarks ??= [];
  t.shotMarks.push({ ...target.mark, index });
  if (t.shotMarks.length > 65) t.shotMarks.shift();
  const f = fittings.get(index);
  if (!f) {
    if (!engineHit && t.damage >= 0.9)
      dent(t, end[0] - t.X, -end[2] - t.d, end[1] - carHeight(t), dir[0], -dir[2], dir[1], 4200);
    return;
  }
  t.mounts ??= {};
  const b = (t.mounts[index] ??= { work: 0, rate: 0, angle: 0 });
  if (b.gone) return;
  const limit = (f.strength * f.strength) / 2900;
  b.normal = dir;
  b.load = 3000;
  b.shotImpulse = 4200;
  b.torqueX = dir[2] * 3;
  b.torqueY = dir[0] * 4;
  b.torqueZ = -dir[0] * 3;
  b.work +=
    limit *
    (t.damage >= 0.9 || f.type === 'glass' ? 1 : f.type === 'door' || f.type === 'hood' ? 0.55 : 0.72);
  if (b.work >= limit) breakPanel(t, index, b);
  else if (f.type === 'door' || f.type === 'hood') {
    b.rate += 2.2;
    b.open = true;
  }
}
function patrolAim(a) {
  return [a.x, hill(a.d) + a.lift + 0.12, -a.d];
}
function patrolShot(h, a) {
  const origin = [h.x, h.y - 0.6, -h.d + 2],
    aim = patrolAim(a);
  const delta = aim.map((v, i) => v - origin[i]),
    dir = norm(delta),
    limit = Math.hypot(...delta) + 0.4;
  const side = Math.sign(dir[0]) || 1;
  if (race.driven) {
    const target = traceCarShot(race.driven, origin, dir, limit);
    if (!target) return;
    a.impact = origin.map((v, i) => v + dir[i] * target.distance);
    hit(50, 'HELICOPTER FIRE', 0.96, side * 0.7, true);
    shotCarPart(target, a.impact, dir);
    return;
  }
  if (!race.p.body) return;
  const m = model(
    race.p.worldX,
    race.p.alt,
    -race.p.d,
    1,
    1,
    1,
    -race.p.heading,
    race.p.lean || 0,
    race.p.pitch || 0
  );
  flipPivot(m, race.p);
  let part,
    nearest = limit;
  for (const [name, y, z, w, height, length] of [
    ['frontwheel', 0.43 + (race.p.frontTravel || 0), -0.83, 0.26, 0.86, 0.86],
    ['rearwheel', 0.43 + (race.p.rearTravel || 0), 0.77, 0.28, 0.86, 0.86],
    ['fork', 0.87, -0.67, 0.44, 0.65, 0.35],
    ['swingarm', 0.42, 0.42, 0.46, 0.32, 0.7],
    ['tank', 0.91, -0.27, 0.62, 0.54, 1.04],
    ['seat', 0.92, 0.48, 0.46, 0.28, 0.78],
    ['frame', 0.52, 0, 0.52, 0.56, 0.94],
  ]) {
    if (race.p.lost?.[name]) continue;
    const contact = shotBox(origin, dir, m, [0, y, z], [w, height, length], nearest);
    if (contact && contact.distance < nearest) {
      part = name;
      nearest = contact.distance;
    }
  }
  if (!part) return;
  a.impact = origin.map((v, i) => v + dir[i] * nearest);
  hit(50, 'HELICOPTER FIRE', 0.96, side * 0.7, true);
  if (race.p.health > 0) return;
  eject(race.p, side);
  const frame = race.p.debris.find((q) => q.name === 'frame');
  // A frame strike tears out the nearest suspension mount.
  const mount =
    part === 'frame'
      ? dot(
          a.impact.map((v, i) => v - m[12 + i]),
          [m[8], m[9], m[10]]
        ) < 0
        ? 'fork'
        : 'swingarm'
      : part;
  const before = race.p.debris.length;
  shed(race.p, frame, mount, I);
  const parts = race.p.debris.slice(before);
  const mass = parts.reduce((sum, q) => sum + q.mass, 0);
  for (const q of parts) {
    const kick = 95 / mass;
    q.vx += dir[0] * kick;
    q.vy += dir[1] * kick;
    q.vz += dir[2] * kick;
  }
  noticeText('BIKE DISABLED · ' + mount.toUpperCase());
}
function fireGun(e) {
  setAim(e);
  if (race.p.grenade) {
    tossGrenade();
    return;
  }
  if (
    race.wreck ||
    changingSeat() ||
    !playerBody() ||
    playerBody().doll.points[11].island ||
    !graphics.gunEye ||
    race.elapsed < (race.p.nextShot || 0)
  )
    return;
  let dir = shotDirection();
  if (!dir) return;
  race.p.nextShot = race.elapsed + 0.32;
  race.p.lastGunKick = race.elapsed;
  controller.padImpact = Math.max(controller.padImpact, 0.45);
  pistolBlast();
  const shooterD = race.foot?.d ?? race.p.d;
  let origin = graphics.gunEye.slice(),
    best = 100,
    target = null;
  // Start the on-foot ray at the rider's depth, keeping the cursor aligned
  // without hitting objects in the gap between camera and rider.
  if (race.foot) {
    const depth = dot(
      [race.foot.x - origin[0], race.foot.y + 1.4 - origin[1], -race.foot.d - origin[2]],
      dir
    );
    origin = origin.map((v, i) => v + dir[i] * Math.max(0, depth - 0.25));
  }
  function sphere(pos, radius, kind, obj, index) {
    let v = pos.map((x, k) => x - origin[k]),
      t = dot(v, dir),
      gap = dot(v, v) - t * t;
    if (gap > radius * radius) return;
    let entry = t - Math.sqrt(Math.max(0, radius * radius - gap));
    if (entry > 0 && entry < best) {
      best = entry;
      target = { kind, obj, index };
    }
  }
  function body(q, r) {
    if (!q?.doll) return;
    q.doll.points.forEach((n, i) =>
      sphere(n.pos, Math.max(n.radius || 0.12, i < 3 ? 0.25 : 0.13), 'body', { q, r }, i)
    );
  }
  function fragment(q, owner) {
    if (q.doll) return;
    for (let part of q.parts || []) {
      let m = mul(mul(model(q.x, q.y, q.z), q.rot || I), part.m);
      let before = best;
      sphere(
        [m[12], m[13], m[14]],
        Math.max(0.07, Math.hypot(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]) * 0.5),
        'fragment',
        q,
        owner
      );
      if (best < before) target.mount = part.mount;
    }
  }
  for (let r of race.rivals) {
    if (r.debris) {
      for (let q of r.debris) {
        body(q, r);
        fragment(q, r);
      }
      continue;
    }
    body(r.body, r);
    let m = model(
      center(r.d) + r.x,
      r.alt ?? hill(r.d),
      -r.d,
      1,
      1,
      1,
      -(r.heading ?? -yaw(r.d)),
      (r.lean || 0) + (r.fallAngle || 0),
      r.pitch || 0
    );
    for (let [name, x, y, z, rad] of [
      ['frontwheel', 0, 0.43 + (r.frontTravel || 0), -0.83, 0.39],
      ['rearwheel', 0, 0.43 + (r.rearTravel || 0), 0.77, 0.39],
      ['frame', 0, 0.63, 0, 0.4],
      ['frame', 0, 0.49, 0.12, 0.32],
      ['seat', 0, 0.91, 0.48, 0.32],
      ['fork', 0, 0.69, -0.65, 0.23],
      ['swingarm', 0, 0.47, 0.48, 0.25],
      ['tank', 0, 0.91, -0.27, 0.29],
      ['frontguard', 0, 0.76, -0.83, 0.19],
      ['rearguard', 0, 0.72, 0.78, 0.18],
      ['nose', 0, 1.06, -0.6, 0.19],
      ['tail', 0, 0.93, 0.9, 0.16],
      ['exhaust', 0.31, 0.39, 0.46, 0.18],
    ]) {
      if (r.lost?.[name]) continue;
      let n = mul(m, model(x, y, z));
      sphere([n[12], n[13], n[14]], rad, 'bike', r, name);
    }
  }
  for (let t of race.traffic) {
    if (Math.abs(t.d - shooterD) > 115) continue;
    initCar(t);
    const carHit = traceCarShot(t, origin, dir, best);
    if (carHit) {
      target = carHit;
      best = carHit.distance;
    }
  }
  for (let q of loose.debris) fragment(q, race.rivals.includes(q.owner) ? q.owner : null);
  if (track.course?.jungle)
    for (const g of silverbacks)
      if (!g.rag && !g.riding) apeVolumes(g).forEach(([a, r, i]) => sphere(a, r, 'silverback', g, i));
  if (track.course?.city) {
    City.targetWalkers(sphere);
    City.targetHelicopter(sphere);
  } else if (!track.course?.wild)
    for (let i = Math.floor((shooterD - 115) / 22); i <= Math.ceil((shooterD + 115) / 22); i++)
      for (let side of [-1, 1]) {
        let off = side * (13 + rand(i * 17 + side) * 22),
          td = i * 22 + rand(i + side * 22) * 10,
          x = center(td) + off,
          y = terrain(td, off);
        if (rand(i + side * 71) > 0.48) {
          let h = 2.1 + rand(i * 5 + side) * 3.7;
          for (let k = 0.3; k < h; k += 0.5)
            sphere([x, y + k, -td], k > h * 0.55 ? 1 : 0.24, 'scenery', null);
        } else {
          sphere([x, y + 0.6, -td], 1, 'scenery', null);
          sphere([x + 1.1, y + 0.22, -td + 1], 0.45, 'scenery', null);
        }
      }
  for (let t = 0.15; t < best; t += 0.15) {
    let x = origin[0] + dir[0] * t,
      y = origin[1] + dir[1] * t,
      d = -(origin[2] + dir[2] * t);
    if (y <= contactHeight(x, d)) {
      best = t;
      target = { kind: 'ground' };
      break;
    }
    if (haulers.some((q) => truckContact(q, x, d, y, 0))) {
      best = t;
      target = { kind: 'truck', obj: null };
      break;
    }
    if (track.course?.city ? City.shotBlocked(x, y, d) : track.course?.wild && wildBlocked(x, y, d)) {
      best = t;
      target = { kind: 'scenery' };
      break;
    }
  }
  let end = origin.map((v, i) => v + dir[i] * best);
  shotLine = { end, until: performance.now() + 75 };
  if (!target) return;
  let { kind, obj, index } = target,
    J = 95;
  if (kind === 'scenery' && track.course?.city) City.shootBus(end[0], end[1], -end[2]);
  if (kind === 'silverback') {
    hurtApe(obj, index === 2 ? 30 : 15, Math.sign(dir[0]) || 1);
    return;
  }
  if (kind === 'helicopter') City.hitHelicopter(obj, index, dir);
  if (kind === 'pedestrian') {
    City.hitWalker(obj, dir, index);
    impactVoice('body', 0.4, Math.min(0.18, best / 340));
    return;
  }
  let material =
    kind === 'car'
      ? target.wheel
        ? 'rubber'
        : fittings.get(index)?.type === 'glass'
          ? 'glass'
          : 'metal'
      : kind === 'body'
        ? 'body'
        : kind === 'ground' || kind === 'scenery'
          ? 'road'
          : 'metal';
  impactVoice(material, 0.4, Math.min(0.18, best / 340));
  if (kind === 'truck') return;
  if (kind === 'ground') {
    let lo = Math.max(0, best - 0.15),
      hi = best;
    for (let j = 0; j < 10; j++) {
      let t = (lo + hi) / 2,
        x = origin[0] + dir[0] * t,
        d = -(origin[2] + dir[2] * t);
      if (origin[1] + dir[1] * t > contactHeight(x, d)) lo = t;
      else hi = t;
    }
    let x = origin[0] + dir[0] * hi,
      d = -(origin[2] + dir[2] * hi);
    end[0] = x;
    end[1] = contactHeight(x, d) + 0.035;
    end[2] = -d;
    groundShots.push({
      x,
      d,
      road: track.course?.openGround || Math.abs(x - center(d)) < 5.9,
      angle: Math.random() * 6.283,
    });
    if (groundShots.length > 160) groundShots.shift();
  }

  if (kind === 'body') {
    let { q, r } = obj,
      n = q.doll.points[index];
    for (let k = 0; k < 3; k++) n.vel[k] += dir[k] * Math.min(12, J * n.inv);
    bloodSpray(q, index, 15, dir, false, true);
    if (!r.debris && !r.dead) {
      r.health = Math.max(0, r.health - 45);
      r.stun = 0.7;
      r.vx += dir[0] * 1.2;
      if (r.health <= 0) {
        creditDown(r, results.self);
        eject(r, Math.sign(dir[0]) || 1);
        r.dead = true;
        race.knockouts++;
        noticeText(r.name + ' SHOT OFF BIKE!');
      }
    }
  } else {
    if (kind === 'fragment') {
      wakePile(obj);
      let mass = Math.max(1, obj.mass || 10);
      obj.vx += (dir[0] * J) / mass;
      obj.vy += (dir[1] * J) / mass;
      obj.vz += (dir[2] * J) / mass;
      if (index) {
        let mount = target.mount;
        if (mount && mount !== 'frame' && obj.name === 'frame' && index.debris) {
          shed(index, obj, mount, obj.rot || I);
          let part = index.debris.find((q) => q.name === mount);
          if (part) {
            part.vx += dir[0] * 9;
            part.vy += dir[1] * 9 + 2;
            part.vz += dir[2] * 9;
          }
        }
        bikeShot(index);
      }
    }
    if (kind === 'bike') {
      obj.vx += dir[0] * 5.2;
      obj.speed = Math.max(0, obj.speed - dir[2] * 5.2);
      obj.frontOmega = obj.speed / 0.43;
      obj.rearOmega = obj.speed / 0.43;
      obj.stun = Math.max(obj.stun || 0, 0.85);
      obj.leanV = (obj.leanV || 0) + dir[0] * 1.8;
      obj.shotDamage ??= {};
      obj.shotDamage[index] = (obj.shotDamage[index] || 0) + 1;
      if (
        index.endsWith('wheel') ||
        index === 'tank' ||
        index === 'frame' ||
        index === 'seat' ||
        index === 'fork' ||
        index === 'swingarm'
      ) {
        if (obj.shotDamage[index] >= 2 && obj.body && !obj.debris) {
          creditDown(obj, results.self);
          eject(obj, Math.sign(dir[0]) || 1, 0);
          obj.dead = true;
          race.knockouts++;
          let frame = obj.debris.find((q) => q.name === 'frame');
          if (frame && index !== 'frame') {
            shed(obj, frame, index, I);
            let part = obj.debris.find((q) => q.name === index);
            if (part) {
              part.vx += dir[0] * 7;
              part.vy += dir[1] * 7 + 2;
              part.vz += dir[2] * 7;
            }
          }
          noticeText(obj.name + ' BIKE DISABLED!');
        }
      } else if (!obj.lost?.[index]) {
        let pieces;
        graphics.capture = {};
        try {
          bike(obj);
          pieces = graphics.capture[index];
        } finally {
          graphics.capture = null;
          graphics.group = 'frame';
        }
        if (pieces?.length) {
          obj.lost ??= {};
          obj.lost[index] = true;
          scatter(
            pieces,
            obj,
            [obj.vx + dir[0] * 8, dir[1] * 8 + 2, -obj.speed + dir[2] * 8],
            [3, 5, 4],
            componentMass[index] || 2
          );
        }
      }
      bikeShot(obj);
    }
    if (kind === 'car' && Number.isFinite(obj.VX)) {
      obj.VX += (dir[0] * J) / obj.mass;
      obj.v -= (dir[2] * J) / obj.mass;
      obj.spin += (((end[0] - obj.X) * dir[2] - (end[2] + obj.d) * dir[0]) * J) / obj.inertia;
      repairCost(obj, results.self, Math.min(0.16, 1 - obj.damage));
      obj.damage = Math.min(1, obj.damage + 0.16);
      let blast = 3000;
      stunCar(obj, blast * 0.65);
      obj.VX += (dir[0] * blast) / obj.mass;
      obj.v -= (dir[2] * blast) / obj.mass;
      obj.spin += clamp(
        (((end[0] - obj.X) * dir[2] - (end[2] + obj.d) * dir[0]) * blast) / obj.inertia,
        -3.5,
        3.5
      );
      obj.rollV += clamp(((dir[0] * blast) / obj.mass) * 0.35, -3, 3);
      obj.diveV += clamp(((dir[2] * blast) / obj.mass) * 0.25, -2, 2);
      shotCarPart(target, end, dir);
    }
    for (let k = 0; k < 30; k++) {
      if (race.particles.length >= 160) race.particles.shift();
      let life = 0.35 + Math.random() * 0.4;
      race.particles.push({
        x: end[0],
        y: end[1],
        z: end[2],
        dx: -dir[0] * 5 + (Math.random() - 0.5) * 16,
        dy: Math.random() * 9,
        dz: -dir[2] * 5 + (Math.random() - 0.5) * 16,
        life,
        max: life,
        size: 0.035 + Math.random() * 0.075,
        sparks: kind !== 'ground' && kind !== 'scenery',
      });
    }
  }
}

export {
  aimMark,
  carShotMark,
  drawPistol,
  drawScorches,
  fireGun,
  gunDirection,
  gunKick,
  mouseAim,
  patrolAim,
  patrolImpact,
  patrolShot,
  recoilAim,
  setAim,
  shotLine,
  updateSight,
};
