import { City } from '../world/city.js';
import { I, PI, norm } from '../math.js';
import { blastMesh, flame, part } from '../render/mesh.js';
import { race, track } from '../state.js';
import { center, rand } from '../world/terrain.js';
import { scorchMarks } from '../world/scenery.js';
import { eject } from '../physics/ejection.js';
import { shed } from '../physics/wrecks.js';
import { loose } from '../physics/bodywork.js';
import { breakPanel, carHeight, fittings } from '../render/car.js';
import { audio, impactBuffers, noiseBuffer } from './sound.js';
import { noticeText, playerDistance } from '../ui/hud.js';
import { startTumble, stunCar } from '../physics/car.js';
import { wakePile } from '../physics/fragments.js';
import { ejectDriver } from './driving.js';

function explosionAudio(x, z) {
  if (!race.sound || !audio || race.mode !== 'race') return;
  try {
    const b = impactBuffers.blast || noiseBuffer;
    if (!b) return;
    let src = audio.createBufferSource(),
      g = audio.createGain();
    src.buffer = b;
    g.gain.value =
      0.95 / (1 + Math.hypot(x - (race.p.worldX ?? center(race.p.d) + race.p.x), z + race.p.d) / 65);
    src.connect(g).connect(audio.destination);
    src.onended = () => g.disconnect();
    src.start();
    if (b === noiseBuffer) src.stop(audio.currentTime + 0.11);
  } catch (e) {
    console.warn('Explosion audio', e);
  }
}
// World coordinates use negative Z along the road. Apply one impulse per blast,
// independent of frame rate. A ragdoll receives the same kick at every joint.
function blastWave(x, y, z, radius, source) {
  function wave(X, Y, Z, reach = 0) {
    const dx = X - x,
      dz = Z - z,
      dy = Y - y;
    const dist = Math.max(0, Math.hypot(dx, dy, dz) - reach);
    if (dist >= radius) return;
    const flat = Math.hypot(dx, dz);
    const power = (1 - dist / radius) ** 1.35;
    return { x: flat > 0.05 ? dx / flat : 1, z: flat > 0.05 ? dz / flat : 0, power };
  }
  function fling(q) {
    const a = wave(q.x, q.y, q.z);
    if (!a) return;
    wakePile(q);
    const kick = a.power * (q.doll ? 38 : Math.min(41, 360 / Math.sqrt(q.mass || 100)));
    const lift = kick * (q.doll ? 0.78 : 0.61);
    if (q.doll) {
      for (const n of q.doll.points) {
        n.vel[0] += a.x * kick;
        n.vel[1] += lift;
        n.vel[2] += a.z * kick;
      }
    } else {
      q.vx += a.x * kick;
      q.vy += lift;
      q.vz += a.z * kick;
      q.spin += a.z * kick * 0.33;
      q.roll -= a.x * kick * 0.33;
    }
  }
  if (race.foot && !race.driven) {
    const a = wave(race.foot.x, race.foot.y + 1, -race.foot.d);
    if (a) {
      race.foot.vx += a.x * 32 * a.power;
      race.foot.vd -= a.z * 32 * a.power;
      race.foot.vy += 17 * a.power;
    }
  }
  for (const r of [race.p, ...race.rivals]) {
    if (!r.debris && r.body) {
      const a = wave(center(r.d) + r.x, r.alt + 1, -r.d);
      if (!a) continue;
      if (a.power > 0.19) {
        eject(r, Math.sign(a.x) || 1, 55 * a.power);
        if (r !== race.p) r.dead = true;
      } else {
        const dv = 34 * a.power;
        const c = r === race.p ? Math.cos(race.p.heading) : 1,
          s = r === race.p ? Math.sin(race.p.heading) : 0;
        r.speed += dv * (a.x * s - a.z * c);
        r.vx += dv * a.x;
        r.vy += dv * 0.55;
        if (r === race.p) race.p.side += dv * (a.x * c + a.z * s);
      }
    }
    if (r.debris) for (const q of r.debris) fling(q);
  }
  for (const q of loose.debris) fling(q);
  for (const t of race.traffic) {
    if (t === source) continue;
    const a = wave(t.X, carHeight(t) + 0.8, -t.d, 1.2);
    if (!a) continue;
    const j = 28500 * a.power,
      dv = j / t.mass;
    t.VX += a.x * dv;
    t.v -= a.z * dv;
    const side = a.x * Math.cos(t.az) + a.z * Math.sin(t.az);
    t.spin += side * dv * 0.21;
    t.rollV += side * dv * 0.45;
    t.diveV += dv * 0.23;
    stunCar(t, j);
    if (!t.exploded) t.damage = Math.min(1, t.damage + a.power * 0.74);
  }
  if (track.course?.city) City.blast(wave, source);
  const near = wave(race.p.worldX ?? race.p.x, race.p.alt + 1, -race.p.d, radius * 0.55);
  if (near) race.crash = Math.max(race.crash, 0.45 * near.power);
}

// A tapered, curling flame with a bright base and a wind-blown tip.

function puff(parent, col, x, y, z, w, h, l) {
  part(blastMesh, parent, col, x, y, z, w, h, l);
}

const fires = [];
function detonate(t) {
  if (t.exploded) return;
  t.exploded = true;
  const air = t.aircraft,
    x = air ? t.x : t.X,
    y = air ? t.y : carHeight(t) + 0.85,
    z = -t.d;
  if (!air) {
    t.parked = false;
    t.disabled = true;
    t.ramming = false;
    t.damage = 1;
    t.color = '342f2c';
    t.VX *= 0.7;
    t.v *= 0.7;
    t.rollV += 3;
    t.spin += 1.8;
    // Throw the hood and a door clear using the existing detachable panels.
    t.mounts ??= {};
    let door = false;
    for (const [i, f] of fittings) {
      if (f.type !== 'hood' && (f.type !== 'door' || door)) continue;
      const b = (t.mounts[i] ??= {});
      if (b.gone) continue;
      if (f.type === 'door') door = true;
      Object.assign(b, {
        normal: [f.type === 'door' ? -0.55 : 0, 1, 0],
        shotImpulse: 180,
        torqueX: 4,
        torqueY: 2,
        torqueZ: -3,
      });
      breakPanel(t, i, b);
    }
  }
  blastWave(x, y, z, air ? 19 : 14, t);
  if (Math.abs(t.d - playerDistance()) > 175) return;
  explosionAudio(x, z);
  const scale = air ? 1.4 : 1;
  fires.push({ t, start: race.elapsed, duration: air ? 16 : 10, scale, x, y, z });
  if (fires.length > 14) fires.shift();
  for (let i = 0; i < 48; i++) {
    const theta = Math.random() * 2 * PI,
      speed = (4 + Math.random() * 14) * scale;
    const spark = i % 3 === 0,
      life = 0.42 + Math.random() * 0.8;
    if (race.particles.length >= 160) race.particles.shift();
    race.particles.push({
      x,
      y,
      z,
      dx: Math.cos(theta) * speed,
      dy: Math.random() * speed,
      dz: Math.sin(theta) * speed,
      life,
      max: life,
      size: spark ? 0.08 : (0.52 + Math.random() * 0.66) * scale,
      sparks: spark,
      blast: spark ? null : 'fire',
    });
  }
  if (Math.abs(t.d - playerDistance()) < 38)
    noticeText(air ? 'HELICOPTER EXPLODED' : t.cruiser ? 'PATROL CAR EXPLODED' : 'CAR EXPLODED');
}

function updateExplosions() {
  // Resolve all ejections before any blast changes the surrounding traffic.
  let pending;
  for (const t of race.traffic) {
    if (t.impact) {
      const hit = t.impact;
      t.impact = null;
      if (t === race.driven) ejectDriver(t, hit);
      if (Math.abs(hit.side) * hit.dv > 12 || Math.abs(hit.front) * hit.dv > 18) startTumble(t, hit);
    }
    if (t.ignite && !t.exploded) (pending ??= []).push(t);
    if (t.damage >= 0.9 && !t.disabled) {
      t.disabled = true;
      if (t === race.driven) noticeText('CAR DISABLED · STOP TO GET OUT');
    }
  }
  if (pending) for (const t of pending) detonate(t);
  for (let i = fires.length - 1; i >= 0; i--) {
    const f = fires[i];
    if (race.elapsed - f.start >= f.duration) {
      fires.splice(i, 1);
      continue;
    }
    if (!f.marked && (!f.t.aircraft || f.t.y < 1.65)) {
      f.marked = true;
      const spots = [{ x: 0, z: 0, r: 2.6 * f.scale, color: '211d1a' }];
      for (let j = 0; j < 8; j++)
        spots.push({
          x: Math.sin(j * 2.4) * 2 * f.scale,
          z: Math.cos(j * 2.4) * 2 * f.scale,
          r: 0.6 + rand(j),
          color: '302820',
        });
      scorchMarks.push({ x: f.t.aircraft ? f.t.x : f.t.X, d: f.t.d, spots });
      if (scorchMarks.length > 24) scorchMarks.shift();
    }
  }
}

function drawFires() {
  for (const f of fires) {
    const { t, scale } = f,
      age = race.elapsed - f.start;
    if (Math.abs(t.d - playerDistance()) > 135) continue;
    if (age < 0.36) {
      const flash = scale * (1 - age / 0.36) ** 0.6;
      puff(I, 'fff0a2', f.x, f.y, f.z, 3.6 * flash, 3.3 * flash, 3.6 * flash);
    }
    // Follow the wreck as it bounces. Offset the flame tongues so the fire
    // surrounds the hull and stays visible even when the camera is behind it.
    const x = t.aircraft ? t.x : t.X,
      z = -t.d,
      y = (t.aircraft ? t.y - 1.15 : carHeight(t)) + 0.12;
    const fade = Math.min(1, (f.duration - age) / 2);
    const count = Math.abs(t.d - playerDistance()) < 50 ? (fires.length > 2 ? 5 : 8) : 3;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4,
        r = (0.42 + rand(i + 13) * 1.07) * scale;
      const dx = x + Math.sin(a) * r,
        dz = z + Math.cos(a) * r;
      const u = (age * (1.4 + rand(i) * 0.6) + rand(i * 7)) % 1;
      const h = scale * fade * (1.1 + 0.6 * Math.sin(PI * u) + 0.38 * Math.sin(age * 14 + a));
      const lean = 0.2 * Math.cos(age * 6 + a);
      const width = 0.62 * scale * fade;
      part(flame, I, i % 2 ? 'fb4815' : 'ff811a', dx, y, dz, width, h * 1.89, width, a + u, -lean);
      part(
        flame,
        I,
        i % 3 ? 'ffcb30' : 'fff195',
        dx,
        y,
        dz,
        width * 1.09,
        h * 1.07,
        width * 1.1,
        a - u,
        lean
      );
      if (count > 5)
        part(
          flame,
          I,
          'ffbe39',
          dx + lean,
          y + (1 + u * 2.1) * scale,
          dz,
          0.05 * fade,
          0.24 * (1 - u),
          0.05 * fade
        );
      const rise = (age * 0.28 + rand(i + 8)) % 1;
      if (rise > age * 0.28) continue;
      const size = scale * (0.52 + rise * 0.9) * Math.min(1, (1 - rise) * 5) * fade;
      puff(
        I,
        i % 2 ? '423d3c' : '595555',
        dx + rise * 2,
        y + scale * (2 + rise * 6),
        dz,
        size,
        size * 1.3,
        size
      );
    }
  }
}

function bikeBlast(r) {
  if (r.exploded) return;
  if (!r.debris) {
    if (!r.body) return;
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

export { bikeShot, detonate, drawFires, fires, puff, updateExplosions };
