import { race, track } from '../state.js';
import { center, hill } from '../world/terrain.js';
import { City } from '../world/city.js';
import { loose } from '../physics/bodywork.js';
import { usingFlow } from '../physics/ride-flow.js';
import { remountDistance } from './throwables.js';
import { haulers } from './haulage.js';
import { silverbacks } from './passengers.js';
import { walkClear } from './walking.js';

// A clear point at the instant of a reset can still be right in the path
// of a car. Reserve space to get moving for the first second after remount.
function crosses(t, x, d, halfWidth, halfLength) {
  const dd = t.d - d,
    dx = t.x - x;
  const endD = dd + (t.v ?? t.vd ?? t.speed ?? 0),
    endX = dx + (t.vx ?? t.VX ?? 0);
  return (
    Math.min(dd, endD) < 7 + halfLength &&
    Math.max(dd, endD) > -2 - halfLength &&
    Math.min(dx, endX) < halfWidth &&
    Math.max(dx, endX) > -halfWidth
  );
}
function clear(x, d) {
  if (remountDistance(d, x) !== d) return false;
  if (
    track.course?.city &&
    (City.rampAt(x, d) || City.crossingBlocked((q) => crosses(q, x, d, q.half + 1, q.width)))
  )
    return false;
  if (
    race.traffic.some((t) => crosses(t, x, d, t.cross ? 3.3 : 2.2, 2.5)) ||
    haulers.some((t) => crosses(t, x, d, 2.6, t.half)) ||
    race.rivals.some((t) => !t.dead && crosses(t, x, d, 1.7, 1.3))
  )
    return false;
  const X = center(d) + x;
  const blocks = (q) => Math.abs(q.z + d + 2) < 5 + (q.bound || 0) && Math.abs(q.x - X) < 1 + (q.bound || 0);
  if (loose.debris.some(blocks) || race.rivals.some((t) => t.debris?.some(blocks))) return false;
  return walkClear(X, d, hill(d));
}

// Try another lane first. If the entire road is blocked, give the rider
// space to steer round it without advancing them towards the finish.
export function roadRemount(d, x) {
  if (usingFlow() && !track.course?.openGround && !track.course?.physicsTest) {
    const lanes = x ? [x, 0, 3.6, -3.6] : [0, 3.6, -3.6];
    for (let back = 0; back <= 96 && d >= back; back += 6) {
      const at = d - back;
      // A charging silverback covers 11 m/s and can cross all lanes.
      // Leave about two seconds to build speed and steer past it.
      if (
        track.course?.jungle &&
        silverbacks.some((g) => !g.rag && !g.riding && g.d > at - 14 && g.d < at + 44)
      )
        continue;
      for (const lane of lanes) {
        if (clear(lane, at)) return { x: lane, d: at };
      }
    }
  }
  return { x, d: remountDistance(d, x) };
}
