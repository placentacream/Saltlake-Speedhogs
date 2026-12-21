import { City } from '../world/city.js';
import { race, track } from '../state.js';
import { clamp, model, mul } from '../math.js';
import { center } from '../world/terrain.js';
import { ball, box } from '../render/mesh.js';
import { carHeight } from '../render/car.js';
import { contactHeight } from '../physics/suspension.js';
import { blastSurface } from '../physics/craters.js';
import { detonate, puff } from './explosions.js';
import { gunDirection } from './weapons.js';
import { results } from './results.js';

const liveGrenades = [];
let nextThrow = 0;
export function clearGrenades() {
  liveGrenades.length = nextThrow = 0;
}

// Resolve one contact with bounce, friction and the spin that friction adds.
function grenadeContact(g, x, y, z, depth, bounce, grip, vx = 0, vy = 0, vz = 0) {
  const radius = 0.15;
  g.x += x * depth;
  g.y += y * depth;
  g.d -= z * depth;
  const ax = g.vx - vx,
    ay = g.vy - vy,
    az = -g.vd - vz,
    normal = ax * x + ay * y + az * z;
  if (normal >= 0) return;
  const impulse = -normal * (1 + (bounce * -normal) / (1 - normal));
  const sx = ax - normal * x - radius * (g.wy * z - g.wz * y),
    sy = ay - normal * y - radius * (g.wz * x - g.wx * z),
    sz = az - normal * z - radius * (g.wx * y - g.wy * x);
  const f = Math.min(1 / 3.5, (grip * impulse) / Math.max(1e-8, Math.hypot(sx, sy, sz)));
  g.vx += impulse * x - f * sx;
  g.vy += impulse * y - f * sy;
  g.vd -= impulse * z - f * sz;
  const torque = (2.5 * f) / radius;
  g.wx += torque * (y * sz - z * sy);
  g.wy += torque * (z * sx - x * sz);
  g.wz += torque * (x * sy - y * sx);
}

function grenadeSpin(g, t) {
  const speed = Math.hypot(g.wx, g.wy, g.wz);
  if (speed < 1e-5) return;
  const x = g.wx / speed,
    y = g.wy / speed,
    z = g.wz / speed,
    c = Math.cos(speed * t),
    s = Math.sin(speed * t);
  for (let i = 0; i < 12; i += 4) {
    const a = g.rot[i],
      b = g.rot[i + 1],
      h = g.rot[i + 2],
      q = (1 - c) * (a * x + b * y + h * z);
    g.rot[i] = a * c + s * (y * h - z * b) + q * x;
    g.rot[i + 1] = b * c + s * (z * a - x * h) + q * y;
    g.rot[i + 2] = h * c + s * (x * b - y * a) + q * z;
  }
}

function grenadeCar(g, car) {
  const dx = g.x - car.X,
    dz = g.d - car.d;
  if (Math.abs(dx) > 3 || Math.abs(dz) > 3) return;
  const c = Math.cos(car.az || 0),
    s = Math.sin(car.az || 0),
    localX = c * dx - s * dz,
    localD = s * dx + c * dz,
    localY = g.y - carHeight(car) - 0.83;
  const x = localX - clamp(localX, -1, 1),
    d = localD - clamp(localD, -2.14, 2.14),
    y = localY - clamp(localY, -0.8, 0.8),
    l = Math.hypot(x, d, y);
  if (l >= 0.15 || l < 1e-7) return;
  grenadeContact(
    g,
    (x * c + d * s) / l,
    y / l,
    (x * s - d * c) / l,
    0.15 - l,
    0.47,
    0.36,
    car.VX || 0,
    car.vy || 0,
    -car.v || 0
  );
}

export function tossGrenade() {
  if (
    race.mode !== 'race' ||
    race.driven ||
    race.foot?.fall ||
    (!race.foot && race.wreck) ||
    race.elapsed < nextThrow ||
    race.finishRun
  )
    return;
  const p = race.p,
    f = race.foot,
    h = f ? (f.heading ?? f.angle ?? p.camera) : p.heading,
    si = Math.sin(h),
    co = Math.cos(h);
  const ray = p.gun || p.grenade ? gunDirection() : null,
    dx = ray ? ray[0] : si,
    dz = ray ? -ray[2] : co;
  liveGrenades.push({
    x: (f ? f.x : (p.worldX ?? p.x + center(p.d))) + 0.65 * dx,
    y: (f ? f.y : p.alt) + 1.44,
    d: (f || p).d + 0.65 * dz,
    vx: (f ? f.vx || 0 : p.speed * si + p.side * co) + dx * 19,
    vd: (f ? f.vd || 0 : p.speed * co - p.side * si) + dz * 19,
    vy: (f ? f.vy || 0 : p.vy || 0) + 5.2 + (ray ? ray[1] * 19 : 0),
    rot: model(0, 0, 0),
    wx: -11 * co,
    wy: 3,
    wz: -11 * si,
    fuse: 1.65,
  });
  nextThrow = race.elapsed + 0.58;
}

export function grenadeStep(dt) {
  for (let i = liveGrenades.length - 1; i >= 0; i--) {
    const g = liveGrenades[i];
    g.fuse -= dt;
    const steps = Math.max(1, Math.ceil((Math.hypot(g.vx, g.vd, g.vy) * dt) / 0.12)),
      t = dt / steps;
    for (let k = 0; k < steps; k++) {
      g.vy -= 9.81 * t;
      g.x += g.vx * t;
      g.y += g.vy * t;
      g.d += g.vd * t;
      if (track.course?.city) {
        const wall = City.wall(g.x, g.d, g.y, 0.15);
        if (wall) grenadeContact(g, wall.nx, 0, -wall.nd, wall.depth, 0.51, 0.42);
      }
      for (const car of race.traffic) grenadeCar(g, car);
      const height = contactHeight(g.x, g.d, g.y);
      if (g.y - height < 0.155) {
        const h = (x, d) => contactHeight(g.x + x, g.d + d, g.y),
          nx = (h(-0.09, 0) - h(0.09, 0)) / 0.18,
          nz = (h(0, 0.09) - h(0, -0.09)) / 0.18;
        const inv = 1 / Math.hypot(nx, 1, nz),
          depth = 0.15 - (g.y - height) * inv,
          hard = blastSurface(g.x, g.d) <= 5;
        if (depth > 0) {
          grenadeContact(g, nx * inv, inv, nz * inv, depth, hard ? 0.45 : 0.21, hard ? 0.5 : 0.79);
          const damp = Math.exp(-t * (hard ? 0.45 : 2.6));
          g.wx *= damp;
          g.wy *= damp;
          g.wz *= damp;
        }
      }
      grenadeSpin(g, t);
    }
    if (g.fuse <= 0) {
      liveGrenades.splice(i, 1);
      detonate({ grenade: true, aircraft: true, blastOwner: results.self, x: g.x, y: g.y, d: g.d });
    }
  }
}

export function drawGrenades() {
  for (const g of liveGrenades) {
    const m = mul(model(g.x, g.y, -g.d), g.rot);
    ball(m, '677632', 0, 0, 0, 0.15, 0.16, 0.15);
    box(m, '20251c', 0, 0.145, 0, 0.105, 0.085, 0.105);
    box(m, '404632', 0.115, 0.08, 0, 0.044, 0.21, 0.066, 0, 0.32);
    ball(m, 'fff0a2', 0, 0.195, 0, 0.049, 0.049, 0.049);
    if (Math.sin(g.fuse * 26) > 0) puff(m, 'ff8c24', 0, 0.21, 0, 0.09, 0.09, 0.09);
  }
}
