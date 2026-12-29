// One surface sampler for tyre contacts, the renderer and the Airpark workers.
import { blastSites, track } from '../state.js';
import { clamp } from '../math.js';
import { center } from './terrain.js';
import { beachStart } from './profiles.js';

export function craterEdge(a, p, wide) {
  const jag =
    0.19 * Math.sin(2 * a + p) +
    0.128 * Math.cos(3 * a - 2 * p) +
    0.073 * Math.sin(7 * a + p) +
    0.047 * Math.cos(13 * a + 3 * p);
  return 0.94 + (wide ? 0.44 : 1) * jag;
}
export function blastSurface(x, d) {
  if (track.course?.city) return 5;
  if (track.course?.emerald && d >= beachStart) return 9;
  const side = Math.abs(x - center(d));
  if (track.course?.openGround || side < 5.9) return 4;
  if (track.course?.jungle || track.course?.emerald) return 8;
  return side < 9 ? 6 : 7;
}
export function surfaceYield(x, d) {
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
    trench = 0,
    rim = 0;
  for (const b of blastSites) {
    if (
      !b.radius ||
      Math.abs(d - b.d) > 1.86 * b.radius ||
      Math.abs(x - b.x) > 1.86 * b.radius ||
      (track.course?.city && !b.airstrike && Math.abs(h - b.base) > 3)
    )
      continue;
    const dx = (x - b.x) / b.radius,
      dz = (d - b.d) / b.radius,
      p = b.phase,
      a = Math.atan2(dz, dx),
      q = Math.hypot(dx, dz) / craterEdge(a, p, b.wide);
    if (q >= 1.32) continue;
    const n = Math.sin(8 * dx + p) * Math.sin(6 * dz - p) + 0.45 * Math.cos(15 * dx + 12 * dz + p);
    const basin = Math.max(0, 1 - q * q);
    // A wide, nearly flat floor lets both wheels drop. Each charge adds
    // its own excavation, even where a grenade already broke the surface.
    if (b.wide) {
      const profile = 1 - clamp((q - 0.22) / 0.78, 0, 1);
      trench += b.depth * profile * profile * (3 - 2 * profile);
    } else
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
        Math.min(4, b.depth) *
          (lip * 0.104 + buckle * (hard ? 0.055 : 0.085)) *
          (0.91 + 0.23 * n + 0.21 * Math.cos(a * 5 + p))
      )
    );
  }
  return h - depth - trench + rim;
}
