import { City } from '../world/city.js';
import { clamp } from '../math.js';
import { blastSites, race, track } from '../state.js';
import { beachStart } from '../world/emerald.js';
import { center } from '../world/terrain.js';
import { gl } from '../render/context.js';
import { blastMeshes } from '../render/craters.js';
import { unbrokenGround } from './suspension.js';

// Explosions cut lasting craters into the ground and bites out of buildings.
// Everything that asks for the ground height or a city wall sees the damage.

export function craterEdge(a, p) {
  return (
    0.94 +
    0.19 * Math.sin(2 * a + p) +
    0.128 * Math.cos(3 * a - 2 * p) +
    0.073 * Math.sin(7 * a + p) +
    0.047 * Math.cos(13 * a + 3 * p)
  );
}

// Material numbers index the colours in blastMeshes. Five and below are paved.
export function blastSurface(x, d) {
  if (track.course?.city) return 5;
  if (track.course?.emerald && d >= beachStart) return 9;
  const side = Math.abs(x - center(d));
  if (track.course?.openGround || side < 5.9) return 4;
  if (track.course?.jungle || track.course?.emerald) return 8;
  if (track.course?.wild) return 16;
  return side < 9 ? 6 : 7;
}

// Soft ground gives way further than asphalt or concrete.
function surfaceYield(x, d) {
  const blend = (a, b, t) => {
    t = clamp(t, 0, 1);
    return a + (b - a) * t * t * (3 - 2 * t);
  };
  const side = Math.abs(x - center(d));
  if (track.course?.city) {
    const j = Math.round(d / 150),
      cross = j >= 1 && j <= 25 ? Math.abs(d - 150 * j) - 8 : 99;
    return blend(0.76, 0.5, (Math.min(side - 6.22, cross) + 0.65) / 1.3);
  }
  if (track.course?.openGround) return 0.76;
  const soil = track.course?.emerald || track.course?.jungle ? 1.39 : blend(1.18, 1.46, (side - 8.1) / 1.8);
  const m = blend(0.76, soil, (side - 5.05) / 1.7);
  return track.course?.emerald ? blend(m, 1.62, (d - beachStart + 1) / 2) : m;
}

export function groundCut(x, d, h) {
  let depth = 0,
    rim = 0;
  for (const b of blastSites) {
    if (
      !b.radius ||
      Math.abs(d - b.d) > 1.86 * b.radius ||
      Math.abs(x - b.x) > 1.86 * b.radius ||
      Math.abs(h - b.base) > 3
    )
      continue;
    const dx = (x - b.x) / b.radius,
      dz = (d - b.d) / b.radius,
      p = b.phase,
      a = Math.atan2(dz, dx),
      q = Math.hypot(dx, dz) / craterEdge(a, p);
    if (q >= 1.32) continue;
    const n = Math.sin(8 * dx + p) * Math.sin(6 * dz - p) + 0.45 * Math.cos(15 * dx + 12 * dz + p);
    const basin = Math.max(0, 1 - q * q);
    depth = Math.max(
      depth,
      b.depth *
        (0.35 * b.soil + 0.65 * surfaceYield(x, d)) *
        basin *
        basin *
        (1 + 0.78 * (dx * Math.cos(p) + dz * Math.sin(p)) + 0.105 * n)
    );
    const material = blastSurface(x, d),
      hard = material === 4 || material === 5;
    const lip = Math.max(0, 1 - ((q - 0.89) / 0.25) ** 2) ** 2;
    const buckle = Math.max(0, 1 - ((q - 1.075) / 0.245) ** 2) ** 2;
    rim = Math.max(
      rim,
      Math.min(
        0.19,
        b.depth *
          (lip * 0.104 + buckle * (hard ? 0.055 : 0.085)) *
          (0.91 + 0.23 * n + 0.21 * Math.cos(a * 5 + p))
      )
    );
  }
  return h - depth + rim;
}

// A blast opens a hole in a wall. Closer to its rim, push out of the hole instead.
export function breachWall(x, d, y, radius, bike) {
  const hit = City.solidWall(x, d, y, radius, bike);
  if (!hit) return;
  for (const b of blastSites) {
    const dx = b.x - x,
      dd = b.d - d,
      dy = b.y - y,
      reach = b.size - radius;
    if (reach <= Math.abs(dy)) continue;
    const span = Math.sqrt(reach * reach - dy * dy),
      len = Math.hypot(dx, dd);
    if (len < span) return;
    if (len - span < hit.depth && len > 0)
      Object.assign(hit, { nx: dx / len, nd: dd / len, depth: len - span });
  }
  return hit;
}

export function scar(x, y, d, power) {
  if (!Number.isFinite(x + y + d) || race.mode !== 'race') return;
  const base = unbrokenGround(x, d, y),
    size = Math.min(5.6, power * 0.37),
    radius = Math.sqrt(Math.max(0, size * size - (0.78 * (y - base)) ** 2));
  if (!radius && !track.course?.city) return;
  const b = {
    x,
    y,
    d,
    base,
    size,
    radius,
    phase: Math.random() * 6.283185,
    depth: radius * 0.26,
    soil: surfaceYield(x, d),
    meshes: [],
  };
  let old = blastSites.length >= 24 ? blastSites.shift() : null;
  if (old) for (const [g] of old.meshes) gl.deleteBuffer(g.b);
  blastSites.push(b);
  for (const a of blastSites)
    if (Math.hypot(a.x - x, a.d - d) < 22 || (old && Math.hypot(a.x - old.x, a.d - old.d) < 22))
      blastMeshes(a);
  return b;
}

export function clearCraters() {
  for (const b of blastSites) for (const [g] of b.meshes) gl.deleteBuffer(g.b);
  blastSites.length = 0;
}
