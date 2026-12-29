import { clamp } from '../math.js';
import { strip, yard } from './network.js';

// Put the crest on a terrain grid line. The run-up, face and landing need
// level ground too. The mesh adds the profile to the existing hillside.
const east = Math.PI / 2;
export const stuntRamps = [
  {
    id: 'ramp-pad',
    name: 'Drift Pad Kicker',
    x: yard[0],
    d: -1496,
    heading: east,
    length: 30,
    width: 12,
    height: 7.5,
    runup: 8,
  },
  {
    id: 'ramp-apron',
    name: 'Runway Apron Jump',
    x: strip[0] + 34,
    d: 730,
    heading: 0,
    length: 34,
    width: 13,
    height: 8.5,
    runup: 16,
  },
  {
    id: 'ramp-dunes',
    name: 'Dunes Launch',
    x: -498,
    d: -2732,
    heading: east,
    length: 34,
    width: 13,
    height: 8.5,
    runup: 16,
  },
  {
    id: 'ramp-beach',
    name: 'Sunrise Sand Kicker',
    x: 1820,
    d: 2408,
    heading: east,
    length: 32,
    width: 12,
    height: 7.5,
    runup: 16,
  },
];

// All painted markings, starts and targets use the same frame as the surface.
export function rampPoint(r, along, across = 0) {
  const sn = Math.sin(r.heading),
    cs = Math.cos(r.heading);
  return [r.x + sn * along + cs * across, r.d + cs * along - sn * across];
}

function local(r, dx, dd) {
  const sn = Math.sin(r.heading),
    cs = Math.cos(r.heading);
  return { along: dx * sn + dd * cs, across: Math.abs(dx * cs - dd * sn) };
}
export function onRamp(r, x, d) {
  const { along, across } = local(r, x - r.x, d - r.d);
  return along >= 0 && along <= r.length && across <= r.width / 2;
}

export function rampLift(x, d) {
  let lift = 0;
  for (const r of stuntRamps) {
    const dx = x - r.x,
      dd = d - r.d;
    if (Math.abs(dx) > r.length + 14 || Math.abs(dd) > r.length + 14) continue;
    const { along, across } = local(r, dx, dd);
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
