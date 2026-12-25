import { clamp } from '../math.js';
import { yard } from './network.js';

// Off-road stunt kickers placed cleanly away from every road, lane and water channel.
// Pure math so the terrain Web Worker can import it without DOM or audio dependencies.
export const stuntRamps = [
  { id: 'ramp-pad', name: 'Drift Pad Kicker', x: yard[0] - 88, d: yard[1] - 10, heading: 0, length: 30, width: 12, height: 7.5 },
  { id: 'ramp-apron', name: 'Runway Apron Jump', x: 1455, d: 655, heading: 0.08, length: 34, width: 13, height: 8.5 },
  { id: 'ramp-dunes', name: 'Dunes Launch', x: -575, d: -2655, heading: -0.25, length: 34, width: 13, height: 8.5 },
  { id: 'ramp-beach', name: 'Sunrise Sand Kicker', x: 1735, d: 2375, heading: 0.65, length: 32, width: 12, height: 7.5 },
];

export function rampLift(x, d) {
  let lift = 0;
  for (const r of stuntRamps) {
    const dx = x - r.x,
      dd = d - r.d;
    if (Math.abs(dx) > r.length + 14 || Math.abs(dd) > r.length + 14) continue;
    const sn = Math.sin(r.heading),
      cs = Math.cos(r.heading);
    const along = dx * sn + dd * cs;
    const across = Math.abs(dx * cs - dd * sn);
    const hw = r.width * 0.5;
    if (along < -2 || along > r.length + 4 || across > hw + 4) continue;
    const side = across <= hw ? 1 : clamp(1 - (across - hw) / 4, 0, 1);
    const sideSmooth = side * side * (3 - 2 * side);
    let profile = 0;
    if (along <= r.length) {
      const t = clamp(along / r.length, 0, 1);
      profile = t * t * (1.35 - 0.35 * t);
    } else {
      const back = clamp(1 - (along - r.length) / 4, 0, 1);
      profile = back * back;
    }
    lift = Math.max(lift, r.height * profile * sideSmooth);
  }
  return lift;
}
