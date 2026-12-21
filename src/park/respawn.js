import { clamp } from '../math.js';
import { edge, radius } from './perimeter.js';

// Start the search at the impact, not where the ragdoll ended up five
// seconds later. Leave room to accelerate before reaching a curved wall.
export function parkSpawn(race, heightAt, debris) {
  const origin = race.wreck?.origin;
  const x0 = origin ? origin[0] : (race.foot?.x ?? race.p.x);
  const d0 = origin ? -origin[1] : (race.foot?.d ?? race.p.d);
  const margin = radius + 16;
  const left = edge.left + margin,
    right = edge.right - margin;
  const near = edge.near + margin,
    far = edge.far - margin;
  const cx = clamp(Number.isFinite(x0) ? x0 : 0, left, right);
  const cd = clamp(Number.isFinite(d0) ? d0 : 0, near, far);

  function clear(x, d) {
    if (x < left || x > right || d < near || d > far) return false;
    // Check the full footprint including long forks and the parked bike
    // beside a replacement car. The airpark floor is at zero metres.
    if (heightAt(x, d) !== 0) return false;
    for (let i = -6; i <= 6; i += 2)
      for (let j = -6; j <= 6; j += 2) if (heightAt(x + i, d + j) !== 0) return false;
    return (
      !race.traffic.some((t) => Math.hypot(t.X - x, t.d - d) < 9) &&
      !debris.some((q) => Math.hypot(q.x - x, q.z + d) < 7)
    );
  }

  // Search outwards in eight-metre steps, preferring the centre side.
  const inward = Math.atan2((left + right) / 2 - cx, (near + far) / 2 - cd);
  for (let r = 0; r <= 96; r += 8) {
    const count = Math.max(1, r);
    for (let i = 0; i < count; i++) {
      const angle = inward + (i * 2 * Math.PI) / count;
      const x = cx + r * Math.sin(angle),
        d = cd + r * Math.cos(angle);
      if (clear(x, d)) return { x, d, heading: inward };
    }
  }
  return { x: 0, d: 0, heading: 0 };
}

export function placeParkBike(p, spawn, offset = 0) {
  Object.assign(p, {
    x: spawn.x + offset,
    d: spawn.d,
    alt: 0,
    pitch: 0,
    wallContact: null,
    wallAir: false,
    jump: false,
    frontTravel: 0,
    rearTravel: 0,
    frontTravelV: 0,
    rearTravelV: 0,
    patchF: 1157,
    patchR: 1246,
  });
}
