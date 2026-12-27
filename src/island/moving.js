import { cyclist, vehicle, silhouette, pip } from './street-mesh.js';
import { poseAt } from './motoring.js';
import { boatMesh, foam, spray } from './harbour.js';
import { vesselAt } from './sea-lanes.js';
import { sea } from './network.js';
import { skyTraffic } from './sky-traffic.js';
import { ringMesh } from './activities.js';

// Reuse the island vertex layout, face shading and camera-relative origin.
// A sector of moving scenery costs one buffer update and one draw per view.
const models = new Map();
function model(key, build) {
  let data = models.get(key);
  if (!data) {
    data = new Float32Array(build().data);
    models.set(key, data);
  }
  return data;
}
let stream = new Float32Array(65536);
let used = 0,
  originX,
  originD;
function stamp(mesh, x, d, y, heading = 0, scale = 1, pitch = 0, bank = 0) {
  if (stream.length < used + mesh.length) {
    const old = stream;
    stream = new Float32Array(Math.max(stream.length * 2, used + mesh.length));
    stream.set(old.subarray(0, used));
  }
  const sn = Math.sin(heading) * scale,
    cs = Math.cos(heading) * scale;
  const sp = Math.sin(pitch),
    cp = Math.cos(pitch),
    sr = Math.sin(bank),
    cr = Math.cos(bank);
  x -= originX;
  d -= originD;
  for (let i = 0; i < mesh.length; i += 10) {
    const a = mesh[i] * cr - mesh[i + 1] * sr,
      b = mesh[i + 1] * cr + mesh[i] * sr,
      f = -mesh[i + 2] * cp - b * sp;
    stream[used] = x + a * cs + f * sn;
    stream[used + 1] = y + (b * cp - mesh[i + 2] * sp) * scale;
    stream[used + 2] = -d + a * sn - f * cs;
    stream[used + 3] = mesh[i + 3];
    stream[used + 4] = mesh[i + 4];
    stream[used + 5] = mesh[i + 5];
    stream[used + 6] = mesh[i + 6];
    stream[used + 7] = mesh[i + 7];
    stream[used + 8] = mesh[i + 8];
    stream[used + 9] = mesh[i + 9];
    used += 10;
  }
}
const distance = (a, b) => (a.x - b.x) ** 2 + (a.d - b.d) ** 2;
function shipping(life, p, depth, clipped) {
  for (const boat of life.boats) {
    const { kind, color } = boat;
    const { x, d, alt, heading, scale, pitch, roll } = vesselAt(boat, life.clock);
    const dist = (x - p.x) ** 2 + (d - p.d) ** 2;
    const r = (kind === 'cargo' ? 34 : kind === 'speed' ? 5 : 15) * scale;
    if (
      dist > (depth ? 108 : kind === 'speed' ? 635 : kind === 'cargo' ? 1730 : 1250) ** 2 ||
      clipped(x, d, alt + r * 0.36, r * 1.35)
    )
      continue;
    const detail = dist < 180 ** 2;
    stamp(
      model(kind + color + detail, () => boatMesh(kind, color, detail)),
      x,
      d,
      alt,
      heading,
      scale,
      pitch,
      roll
    );
    if (!depth && dist < 660 ** 2)
      stamp(
        model('wake' + kind, () => foam(kind)),
        x,
        d,
        sea + 0.017 * Math.cos(life.clock * 6.3),
        heading,
        scale * (0.95 + 0.08 * Math.sin(life.clock * 4.2 + boat.start))
      );
  }
}

export const nearCar = 52,
  nearWalker = 36,
  nearBike = 47;
const point = {};
function street(life, p, depth, clipped, map) {
  for (const w of life.nearby) {
    const dist = distance(w, p);
    if (w.points || dist > (depth ? 52 : 139) ** 2 || clipped(w.x, w.d, w.alt + 0.98, 1.7)) continue;
    if (w.role === 'cycle') {
      const k = Math.floor((w.steps || 0) * 0.31) % 12;
      stamp(
        model('pedal' + w.color + k, () => cyclist(w, k)),
        w.x,
        w.d,
        w.alt,
        w.facing
      );
    } else if (dist >= nearWalker ** 2 && !depth) {
      stamp(
        model('walk' + w.color + w.look, () => silhouette(w)),
        w.x,
        w.d,
        w.alt,
        w.facing
      );
    }
  }
  if (life.closed || depth) return;
  for (const a of life.drivers) {
    if (a.hidden || a.body?.dead || a.body?.debris || a.body?.tumble) continue;
    const b = a.body;
    if (!b && distance(a, p) > 420 ** 2) continue;
    const u = b || (a.parked ? a : poseAt(a, (life.clock - life.last) * a.speed, point));
    const r = distance(u, p);
    if (r > 407 ** 2 || clipped(u.x, u.d, u.alt + 1.25, 3.4)) continue;
    if (!b && !a.parked) {
      // Crossfall at a junction can put the lane more than a metre away
      // from the centre-line survey. Sample only visible proxy vehicles.
      const sn = Math.sin(u.heading),
        cs = Math.cos(u.heading);
      u.alt = map.grade(u.x, u.d);
      u.pitch = Math.atan((map.grade(u.x + sn * 1.5, u.d + cs * 1.5) - u.alt) / 1.5);
    }
    if (a.kind === 'racer' && r < 163 ** 2) {
      stamp(
        model('pip', pip),
        u.x,
        u.d,
        u.alt + 2.79,
        life.clock * 2,
        Math.min(3.1, 0.8 + Math.sqrt(r) * 0.014)
      );
    }
    if (b && r < (a.kind === 'car' ? nearCar : nearBike) ** 2) continue;
    stamp(
      model(a.kind + a.color + a.style, () => vehicle(a)),
      u.x,
      u.d,
      u.alt,
      b && a.kind === 'car' ? u.az : u.heading,
      1,
      u.pitch || 0,
      u.lean || u.roll || 0
    );
  }
}
export function moving(life, p, depth, clipped, map, boat, collectedRings) {
  originX = p.x;
  originD = p.d;
  used = 0;
  shipping(life, p, depth, clipped);
  if (!depth && map?.activities?.rings) {
    for (const ring of map.activities.rings) {
      if (collectedRings?.[ring.id]) continue;
      const dist2 = (ring.x - p.x) ** 2 + (ring.d - p.d) ** 2;
      if (dist2 > 980 ** 2 || clipped(ring.x, ring.d, ring.y, 6)) continue;
      const bob = Math.sin(life.clock * 2.6 + ring.x * 0.05) * 0.45;
      // Spin jump targets around the approach axis so the opening stays visible.
      const spin = life.clock * 1.45 + ring.d * 0.01;
      stamp(
        model('ring' + (ring.kind === 'water' ? 'w' : 'g'), () => ringMesh(ring.kind === 'water')),
        ring.x,
        ring.d,
        ring.y + bob,
        ring.heading ?? spin,
        1,
        0,
        ring.kind === 'jump' ? spin : 0
      );
    }
  }
  if (boat) {
    const { x, d, alt, heading, speed, pitch, roll } = boat;
    stamp(
      model('launch', () => boatMesh('speed', 'fc682e', true)),
      x,
      d,
      alt,
      heading,
      1,
      pitch,
      roll
    );
    if (!depth && speed > 0.7) {
      const phase = Math.floor(life.clock * 32) % 16;
      stamp(
        model('wakespeed', () => foam('speed')),
        x,
        d,
        sea + 0.022,
        heading,
        Math.min(1.08, speed * 0.115)
      );
      if (speed > 6)
        stamp(
          model('spray' + phase, () => spray(phase)),
          x,
          d,
          sea,
          heading,
          Math.min(1, speed * 0.096)
        );
    }
  } else if ((p.x + 896) ** 2 + (p.d - 16) ** 2 < 300 ** 2 && !clipped(-896, 16, sea + 1, 5)) {
    stamp(
      model('rental', () => boatMesh('speed', 'fc682e', false)),
      -896,
      16,
      sea,
      1.31,
      1,
      0,
      0.022 * Math.sin(life.clock)
    );
  }
  if (!depth) skyTraffic(map, p, life.clock, clipped, model, stamp);
  street(life, p, depth, clipped, map);
  return { x: originX, d: originD, data: stream.subarray(0, used) };
}
