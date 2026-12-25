import { City } from '../world/city.js';
import { graphics, race, track } from '../state.js';
import { contactHeight } from '../physics/suspension.js';
import { blastSites, blastSurface, craterEdge, scar } from './throwables.js';
import { brokenSlab } from '../render/rubble.js';
import { clearVapor, plume } from '../render/vapor.js';
import { I, PI, clamp, model } from '../math.js';
import { flame, part, sphereMesh } from '../render/mesh.js';
import { center, hill, rand } from '../world/terrain.js';
import { scorchMarks } from '../world/scenery.js';
import { eject } from '../physics/ejection.js';
import { breakPanel, loose, scatter } from '../physics/bodywork.js';
import { carFrame, carHeight, fittings } from '../render/car.js';
import { audio, impactBuffers, impactGain, noiseBuffer } from './sound.js';
import { haulers, truckKick } from './haulage.js';
import { noticeText } from '../ui/hud.js';
import { creditDown, playerDistance, repairCost } from './results.js';
import { startTumble, stunCar } from '../physics/car.js';
import { wakePile } from '../physics/fragments.js';
import { ejectDriver } from './driving.js';
import { profilePass } from '../render/profiling.js';

function explosionAudio(x, z) {
  if (!race.sound || !audio || race.mode !== 'race') return;
  const gain = impactGain(x, -z, 110);
  if (!gain) return;
  try {
    const b = impactBuffers.blast || noiseBuffer;
    if (!b) return;
    let src = audio.createBufferSource(),
      g = audio.createGain();
    src.buffer = b;
    g.gain.value = 0.95 * gain;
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
  if (track.course?.city) City.damageTowers(x, y, -z, radius, source);
  const crater = scar(x, y, -z, radius, source?.dynamite || source?.airstrike, source?.airstrike);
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
  if (race.foot?.fall) {
    if (!race.foot.fall.from) fling(race.foot.body);
  } else if (race.foot && !race.driven) {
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
        creditDown(r, source?.blastOwner);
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
    if (t === source || !Number.isFinite(t.X) || !t.mass) continue;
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
    if (!t.exploded) {
      repairCost(t, source?.blastOwner, Math.min(1 - t.damage, a.power * 0.74));
      t.damage = Math.min(1, t.damage + a.power * 0.74);
    }
    if (!t.exploded && !t.tumble && dv >= 12 && (!t.impact || dv > t.impact.dv)) {
      t.impact = { dv, nx: a.x, nz: -a.z, y: 0.28, side, front: a.z * Math.cos(t.az) - a.x * Math.sin(t.az) };
    }
  }
  for (const q of haulers) {
    const along = clamp((x - q.X) * q.s - (z + q.d) * q.c, -q.half, q.half);
    const a = wave(q.X + q.s * along, hill(q.d) + 1.5, -q.d - q.c * along, 1.29);
    if (a) truckKick(q, a.x, -a.z, 28500 * a.power, along * (q.c * a.x + q.s * a.z));
  }
  if (track.course?.city) City.blast(wave, source);
  const near = wave(race.p.worldX ?? race.p.x, race.p.alt + 1, -race.p.d, radius * 0.55);
  if (near) race.crash = Math.max(race.crash, 0.45 * near.power);
  if (crater) throwRubble(crater, x, y, z, source?.dynamite);
}
// Throw slabs of whatever the blast broke: road, footpath, soil or masonry.
function throwRubble(crater, x, y, z, dynamite) {
  const wall = track.course?.city && City.solidWall(x, -z, y, crater.size * 0.6);
  if (crater.radius < 0.45 && !wall) return;
  const chunks = crater.airstrike ? 38 : dynamite ? 28 : 16;
  for (let j = 0; j < chunks; j++) {
    const theta = crater.phase + ((j + Math.random() * 0.65) * 2 * Math.PI) / chunks,
      dx = Math.cos(theta),
      dd = Math.sin(theta);
    const masonry = wall && (j % 3 === 0 || crater.radius < 0.45);
    const reach = masonry
      ? 0
      : crater.radius * craterEdge(theta, crater.phase, crater.wide) * (0.38 + 0.54 * Math.random());
    const X = x + dx * reach,
      D = -z + dd * reach;
    const size =
      (j % 3 === 0 ? 0.51 + 0.31 * Math.random() : 0.19 + 0.26 * Math.random()) *
      Math.min(1.15, crater.size / 4);
    const Y = masonry ? y + Math.random() * 0.7 : contactHeight(X, D, crater.base) + size * 0.5 + 0.14;
    const material = blastSurface(X, D);
    const col = masonry ? '9a9fa5' : material === 4 ? '484c52' : material === 5 ? '85898e' : '686c71';
    const thick = size * (0.27 + 0.26 * Math.random()),
      wide = size * (0.58 + 0.29 * Math.random());
    const mass = 110 * size * wide * thick;
    const speed = ((5.2 + Math.random() * 6.6) * Math.sqrt(crater.size / 4)) / (1 + 0.035 * mass);
    const lift = speed * (0.53 + Math.random() * 0.55);
    const spin = () => (Math.random() - 0.5) * 19;
    const g = brokenSlab((j + Math.floor(crater.phase * 7)) % 18);
    scatter(
      [{ g, col, m: model(X, Y, -D, size, thick, wide, theta) }],
      null,
      [dx * speed, lift, -dd * speed],
      [spin(), spin(), spin()],
      mass
    );
    const chunk = loose.debris[loose.debris.length - 1];
    chunk.bounce = 0.24 + Math.random() * 0.14;
    chunk.blastChunk = true;
  }
}

// A tapered, curling flame with a bright base and a wind-blown tip.
const blastMesh = sphereMesh(4, 7);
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
    repairCost(t, t.blastOwner, 1);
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
  blastWave(x, y, z, t.airstrike ? 46 : t.dynamite ? 22 : t.grenade ? 12 : air ? 19 : 14, t);
  if (Math.abs(t.d - playerDistance()) > 175) return;
  explosionAudio(x, z);
  const scale = t.airstrike ? 3.7 : t.dynamite ? 1.65 : t.grenade ? 0.87 : air ? 1.4 : 1;
  const duration = t.airstrike ? 3.2 : t.dynamite ? 2.1 : t.grenade ? 1.3 : air ? 16 : 10;
  // A crater already shows the scorched ground, so skip the flat scorch mark.
  const cratered = blastSites.some((b) => b.x === x && b.d === -z && b.radius > 0);
  fires.push({ t, start: race.elapsed, marked: !!t.grenade || cratered, duration, scale, x, y, z });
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
  if (!t.airstrike && !t.grenade && Math.abs(t.d - playerDistance()) < 38)
    noticeText(air ? 'HELICOPTER EXPLODED' : t.cruiser ? 'PATROL CAR EXPLODED' : 'CAR EXPLODED');
}

function updateExplosions() {
  // Resolve all ejections before any blast changes the surrounding traffic.
  let pending;
  for (const t of race.traffic) {
    if (t.impact) {
      const hit = t.impact;
      t.impact = null;
      if (t === race.driven) {
        // The driver proxy still holds the horizontal velocity from the last
        // physics tick. A spin, side swipe or hard vertical landing is not a stop.
        const before = Math.hypot(race.p.speed, race.p.side),
          after = Math.hypot(t.VX, t.v);
        if (
          before >= 120 / 3.6 &&
          after <= Math.min(10, before * 0.3) &&
          hit.dv >= before * 0.7 &&
          (hit.nx || hit.nz)
        )
          ejectDriver(t, hit);
      }
      if (Math.abs(hit.side) * hit.dv > 11 || Math.abs(hit.front) * hit.dv > 17) startTumble(t, hit);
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
    if (f.engine) {
      if (f.t.exploded) fires.splice(i, 1);
      continue;
    }
    if (!f.marked && (!f.t.aircraft || f.t.y < hill(f.t.d) + 1.65)) {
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

function drawFires(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'fires', drawFiresRaw, ...a);
}
function drawFiresRaw() {
  clearVapor();
  for (const f of fires) {
    const { t, scale } = f,
      age = race.elapsed - f.start;
    if (Math.abs(t.d - playerDistance()) > 135) continue;
    if (f.engine) {
      const m = carFrame(t);
      [f.x, f.y, f.z] = [0, 1, 2].map((i) => m[12 + i] + m[4 + i] * 0.7 + m[8 + i] * f.engine);
    }
    if (t.airstrike && age < 1.6) {
      const u = age / 1.6,
        radius = 32 * Math.sqrt(u);
      for (let j = 0; j < 24; j++) {
        const a = (j * PI) / 12,
          x = f.x + radius * Math.sin(a),
          z = f.z + radius * Math.cos(a);
        plume(
          x,
          Math.max(f.y, contactHeight(x, -z, f.y)) + 1,
          z,
          5 + u * 6,
          4 + u * 10,
          u,
          0.85 * (1 - u) ** 4,
          0.91 * (1 - u * u),
          j + 7
        );
      }
    }
    if (age < 0.36) {
      const flash = scale * (1 - age / 0.36) ** 0.6;
      plume(f.x, f.y, f.z, 4 * flash, 3.8 * flash, age / 0.36, 1, 0.96, 2.2);
    }
    // Follow the wreck as it bounces. Offset the flame tongues so the fire
    // surrounds the hull and stays visible even when the camera is behind it.
    const x = f.engine ? f.x : t.aircraft ? t.x : t.X,
      z = f.engine ? f.z : -t.d;
    const y = f.engine ? f.y : (t.aircraft ? t.y - 1.15 : carHeight(t)) + 0.12;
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
      plume(
        dx + rise * 2,
        y + scale * (2 + rise * 6),
        dz,
        size * 1.68,
        size * 2,
        rise,
        0.58 * (1 - rise) ** 4,
        0.84 * (1 - rise) * fade,
        i * 5.35
      );
    }
  }
}

export { blastWave, detonate, drawFires, explosionAudio, fires, puff, updateExplosions };
