import { cycle } from './lanes.js';
import { coastline } from './terrain.js';
import { sea } from './network.js';

// The two basins are separated by the foundation of Saltwater Bridge.
// Oval courses here are parameterised by metres travelled. A fast launch
// can turn without speeding up when it reaches the long side of the loop.
const circuit = (position, count = 240) => {
  const points = [];
  let length = 0;
  for (let i = 0; i <= count; i++) {
    const [x, d] = position((2 * Math.PI * i) / count);
    const a = points[i - 1];
    if (a) length += Math.hypot(a.x - x, a.d - d);
    points.push({ x, d, at: length });
  }
  return { points, length };
};
const seaLane = (cx, cd, rx, rd) => circuit((t) => [cx + rx * Math.cos(t), cd + rd * Math.sin(t)]);
export function sail(route, s, p = {}) {
  const { points, length } = route;
  const pos = cycle(s, length);
  let i = 0,
    j = points.length - 1;
  while (j - i > 1) {
    const k = (i + j) >>> 1;
    if (points[k].at > pos) j = k;
    else i = k;
  }
  const a = points[i],
    b = points[j],
    u = (pos - a.at) / (b.at - a.at);
  p.x = a.x + (b.x - a.x) * u;
  p.d = a.d + (b.d - a.d) * u;
  const v = points[(i + points.length - 2) % (points.length - 1)],
    w = points[(i + 2) % (points.length - 1)];
  p.heading = Math.atan2((b.x - v.x) * (1 - u) + (w.x - a.x) * u, (b.d - v.d) * (1 - u) + (w.d - a.d) * u);
  return p;
}
const red = 'f64f36',
  gold = 'ffb622',
  teal = '12beb7',
  blue = '316bce',
  pink = 'e94e80';
export function shipping() {
  const boats = [];
  function loop(path, kind, color, pace, phase, scale = 1) {
    boats.push({ path, kind, color, pace, start: path.length * phase, scale, pose: {} });
  }
  const ferry = seaLane(-763, 0, 102, 287);
  loop(ferry, 'ferry', teal, 8.5, 0.485);
  loop(ferry, 'ferry', red, 8.5, 0.985);
  const club = seaLane(-754, 0, 76, 186);
  for (let i = 0; i < 4; i++) loop(club, 'sail', [gold, pink, red, blue][i], -4, 0.01 + i * 0.25, 1.18);
  const sprint = seaLane(-766, 0, 118, 338);
  loop(sprint, 'speed', gold, 16.5, 0.501, 1.17);
  loop(sprint, 'speed', blue, 16.5, 0.001);
  const daylight = seaLane(93, 0, 660, 506);
  const crossing = seaLane(74, 0, 531, 375);
  const harbour = seaLane(100, 0, 374, 248);
  for (let i = 0; i < 6; i++) {
    loop(
      daylight,
      i % 3 ? 'speed' : 'ferry',
      [teal, red, gold][i % 3],
      14.5,
      (i + 0.27) / 6,
      i % 3 ? 1.15 : 1.45
    );
    loop(crossing, 'sail', [red, teal, gold, pink, blue, red][i], -5, (i + 0.4) / 6, 1.45);
    loop(harbour, i % 2 ? 'sail' : 'speed', i % 2 ? gold : teal, 7.5, i / 6, 1.2);
  }
  // Coastwise freighters follow the island's actual irregular shoreline.
  const coast = circuit((t) => {
    const r = coastline(Math.cos(t), Math.sin(t)) + 139;
    return [r * Math.cos(t), r * Math.sin(t)];
  }, 640);
  for (let i = 0; i < 18; i++)
    loop(
      coast,
      i % 3 ? 'sail' : 'cargo',
      [blue, red, gold, teal, pink][i % 5],
      8.5,
      i / 18,
      i % 3 ? 1.86 : 1.45
    );
  return boats;
}
export function vesselAt(boat, time, out = boat.pose) {
  const { kind, scale, pace, path, start } = boat;
  sail(path, start + time * pace, out);
  if (pace < 0) out.heading += Math.PI;
  const swell = time * (kind === 'speed' ? 2.7 : 1.6) + start;
  out.alt = sea + 0.058 * Math.sin(swell);
  out.pitch = (kind === 'speed' ? 0.054 : 0.007) + 0.014 * Math.sin(swell * 0.93);
  out.roll = (kind === 'sail' ? 0.085 : 0) + 0.026 * Math.cos(swell * 0.64);
  out.scale = scale;
  return out;
}
