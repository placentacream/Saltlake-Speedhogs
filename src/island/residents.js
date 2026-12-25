import { clamp } from '../math.js';
import { cycle } from './lanes.js';
import { sea } from './network.js';

const clothes = ['fe5551', '27dfbb', 'ffca30', '4678d5', '8c63df', 'ff8a30', 'fff5dc', 'fa658d', '2bbad6'];
const skins = ['e09f70', '9c6041', 'ffbf92', '774332', 'ca8254'];
const hair = ['302532', 'e8b652', '482c20', 'a34832'];
const carPaint = ['df5442', 'a0bdd7', '199da5', 'ffbb3a', 'eae4d1', 'ca6e49'];

// Sample short promenades on the actual verge. Reject a path if it crosses
// another street, a building, a tree, a parking spot or a steep bank.
export function neighbourhoods(map, life) {
  const residents = [],
    bays = [];
  function room(x, d, r) {
    const near = map.nearest(x, d, 28);
    return (
      (!near || near.dist > near.r.width + r) &&
      !map.districts.visit(x, d, null, r) &&
      !bays.some((a) => (a.x - x) ** 2 + (a.d - d) ** 2 < (r + 3) ** 2)
    );
  }
  function park(x, d, h) {
    if (!room(x, d, 2.3)) return false;
    const alt = map.grade(x, d);
    if (alt < sea + 1 || Math.abs(alt - map.grade(x + 2 * Math.sin(h), d + 2 * Math.cos(h))) > 0.45)
      return false;
    const i = bays.length;
    const a = {
      id: life.drivers.length,
      x,
      d,
      alt,
      heading: h,
      kind: 'car',
      style: i % 4,
      color: carPaint[i % carPaint.length],
      parked: true,
      speed: 0,
      body: null,
    };
    bays.push(a);
    life.drivers.push(a);
    return true;
  }
  function person(x, d, heading, length = 0, role = 'watch', offset = 0) {
    const i = residents.length;
    const dx = Math.sin(heading),
      dd = Math.cos(heading);
    let last;
    for (let s = 0; s <= length; s += role === 'cycle' ? 8 : 2) {
      const X = x + dx * s,
        D = d + dd * s;
      if (!room(X, D, 0.37) && role !== 'cycle') return;
      const y = map.grade(X, D);
      if (y < sea + 0.6 || Math.abs(y - last) > (role === 'cycle' ? 4 : 0.75)) return;
      last = y;
    }
    const rate = role === 'cycle' ? 5.3 + (i % 3) : role === 'run' ? 2.8 : 1.12 + (i % 5) * 0.13;
    const w = {
      islander: true,
      sidewalk: true,
      role,
      dx,
      dd,
      x,
      d,
      homeX: x,
      homeD: d,
      h: heading,
      facing: heading,
      vx: 0,
      vd: 0,
      vy: 0,
      length,
      rate,
      phase: offset || i * 7.06,
      alt: map.grade(x, d),
      color: clothes[(i * 5) % clothes.length],
      hair: hair[i % hair.length],
      skin: skins[(i * 7) % skins.length],
      look: ['classic', 'strong', 'glam', 'classic', 'classic'][i % 5],
      stride: 0,
    };
    residents.push(w);
    return w;
  }
  // Lay-bys. An unoccupied road car is the same vehicle as a moving one.
  park(-613.8, -834, 0.22);
  park(-585.8, -817, -0.24);
  const roadStops = [
    'bay',
    'quay',
    'marsh',
    'port',
    'village',
    'harbour',
    'ranch',
    'lab',
    'reef',
    'dunes',
    'strip',
    'beach',
    'east',
    'summit',
    'light',
    'jet',
    'city',
    'heights',
    'quarry',
    'mine',
  ];
  for (const id of roadStops) {
    const [x, d] = map.nodes[id];
    let spots = 0;
    for (let i = 0; i < 18 && spots < 2; i++) {
      const h = (((i * 7) % 18) * Math.PI) / 9;
      if (park(x + Math.cos(h) * 32, d - Math.sin(h) * 32, h)) spots++;
    }
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 4; k++)
      person(-600 + side * (11.28 + 0.38 * (k % 2)), -826 + 2.13 * k, (-side * Math.PI) / 2);
    for (let k = 0; k < 3; k++) person(-600 + side * 12.5, -804 + 2.05 * k, (-side * Math.PI) / 2);
    person(-600 + side * 12.1, -854, 0, 24, 'walk', side < 0 ? 17 : 6);
    person(-600 + side * 11.35, -812, 0, 26, 'run', side > 0 ? 27 : 5);
    person(-600 + side * 8.66, -803, 0, 1600, 'cycle', side > 0 ? 25 : 3102);
    person(-600 + side * 8.66, -803, 0, 1600, 'cycle', side > 0 ? 733 : 2516);
    for (let k = 0; k < 11; k++)
      person(-600 + side * 8.89, -739 + 142 * k, 0, 71, k % 3 === 0 ? 'run' : 'walk');
  }
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) person(-915 + 2.7 * k, 16 + side * 9.2, Math.PI / 2);
    person(-944, 16 + side * 10.5, Math.PI / 2, 31, 'walk', side > 0 ? 18 : 7);
  }
  // City blocks have a continuous pavement about two metres past the kerb.
  for (const edge of map.roads)
    if (edge.name === 'City Circuit') {
      const a = edge.points[0][1],
        b = edge.points.at(-1)[1];
      for (const side of [-1, 1]) {
        const x = -1760 + side * 10.45;
        for (let d = a + 20, j = 0; d < b - 57; d += 53, j++) {
          person(x, d, 0, 42, j % 4 === 2 ? 'run' : 'walk', j * 13.7 + side * 6 + 17);
          if (!(j % 3)) person(x + side * 1.12, d + 20, -side * 1.57);
        }
        person(-1760 + side * 7.22, a + 24, 0, b - a - 49, 'cycle', side < 0 ? 92 : 12);
      }
    }
  // Face the road at trailheads and cafés. Walkers take paths on both
  // sides of the road outside the central city.
  for (const id of roadStops.concat([
    'metro',
    'west',
    'custom',
    'free',
    'pad',
    'grove',
    'hills',
    'emerald',
    'bluff',
    'estuary',
  ])) {
    const [x, d] = map.nodes[id];
    for (const [index, edge] of map.connections[id].entries()) {
      if (edge.kind === 'bridge' || edge.name === 'City Circuit') continue;
      const pt =
        edge.points[
          edge.a === id ? Math.min(5, edge.points.length - 1) : Math.max(0, edge.points.length - 6)
        ];
      const h = Math.atan2(pt[0] - x, pt[1] - d),
        dx = Math.sin(h),
        dd = Math.cos(h);
      for (const side of [-1, 1]) {
        const at = edge.width + 2.04;
        const X = x + dx * 26 + side * dd * at,
          D = d + dd * 26 - side * dx * at;
        if (!index || side < 0) {
          person(X, D, h - side * 1.57);
          person(X + dx * 2, D + dd * 2, h - side * 1.57);
        }
        person(X + dx * 6, D + dd * 6, h, 26, index === 1 ? 'run' : 'walk');
      }
    }
  }
  life.residents = residents;
  life.nearby = [];
  life.bays = bays;
}

// A pedestrian turns at each end of the promenade and pauses briefly.
// Walk cycles are tied to distance, so stopped walkers plant their feet.
export function walkTarget(w, time) {
  const length = w.length;
  if (!length) return 0;
  const leg = length + 1.6,
    at = cycle(time * w.rate + w.phase, 2 * leg);
  return clamp(at < leg ? at : leg * 2 - at, 0, length);
}
export function activeResidents(life, group) {
  life.nearby.length = 0;
  for (const w of life.residents) {
    if (!w.points && !w.active) {
      const s = walkTarget(w, life.clock);
      w.x = w.homeX + s * w.dx;
      w.d = w.homeD + s * w.dd;
    }
    w.active = group.some((p) => (w.x - p.x) ** 2 + (w.d - p.d) ** 2 < 146 ** 2);
    if (w.active) life.nearby.push(w);
  }
}
export function walkStreet(w, clock, dt, users, height) {
  if (w.points) return;
  let alert = 0,
    watch = 0;
  for (const p of users) {
    const dx = w.x - p.x,
      dd = w.d - p.d,
      dist = dx * dx + dd * dd;
    if (dist > 35 ** 2 || Math.abs(w.alt - p.alt) > 4) continue;
    if (!w.length && w.role === 'watch') {
      watch = 1;
      w.facing = Math.atan2(-dx, -dd);
    }
    const h = p.heading || 0,
      sn = Math.sin(h),
      cs = Math.cos(h);
    const along = dx * sn + dd * cs,
      side = dx * cs - dd * sn;
    if (Math.abs(side) < 2.1 && along > -0.2 && along < Math.min(17, 1.7 + Math.abs(p.speed || 0) * 0.75)) {
      w.dart = Math.sign(side || 1);
      w.awayX = cs;
      w.awayD = -sn;
      alert = 1;
    }
  }
  w.wave =
    watch && w.role === 'watch' && Math.sin(clock * 1.2 + w.phase) > -0.43
      ? Math.sin(clock * 6 + w.phase) * 0.4 + 1
      : 0;
  w.alert = alert ? 1.05 : Math.max(0, (w.alert || 0) - dt);
  const dodge = (w.dart || 0) * Math.min(1, w.alert * 2) * 1.85;
  const s = walkTarget(w, clock);
  const x = w.homeX + s * w.dx + dodge * (w.awayX || 0),
    d = w.homeD + s * w.dd + dodge * (w.awayD || 0);
  const dx = x - w.x,
    dd = d - w.d;
  const v = Math.hypot(dx, dd);
  const advance = Math.min(v, dt * (w.alert ? 5 : w.rate + 0.3));
  const f = advance / (v || 1);
  w.vx = (dx * f) / dt;
  w.vd = (dd * f) / dt;
  w.x += dx * f;
  w.d += dd * f;
  w.alt = height(w.x, w.d, w.alt);
  if (advance > 0.002) {
    const angle = Math.atan2(dx, dd) - w.facing;
    w.facing += clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -dt * 10, dt * 10);
    w.steps = (w.steps || w.phase) + advance * (w.rate > 2 ? 4 : 5.4);
  } else if (!watch && !w.length) w.facing = w.h;
  w.stride = Math.min(0.82, (advance / dt) * 0.39) * Math.sin(w.steps || 0);
}
