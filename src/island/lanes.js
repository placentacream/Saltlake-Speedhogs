import { clamp, lerp } from '../math.js';

// Trips use the same directed road sections as the player's GPS. Each ends
// at its first junction. No road actor turns around at a streaming boundary.
export const routes = {
  lagoon: 'pier bay marsh quarry quay',
  marina: 'pier village free bay',
  commute: 'west pier bay free heights metro',
  crescent: 'port west metro heights reef',
  downtown: 'city west metro heights harbour reef port',
  express:
    'city west metro heights harbour emerald grove estuary beach hills bluff east ranch south custom mine',
  north: 'bay summit grove emerald harbour heights free',
  east: 'quarry marsh strip bluff light east',
  quarry: 'quay quarry east ranch',
  airport: 'strip jet quarry east bluff',
  ridge: 'quay ranch south custom mine lab',
  dunes: 'city pad lab mine dunes',
  depot: 'pier pad lab mine custom quay',
  cove: 'metro village free heights',
  gully: 'heights free bay marsh strip estuary grove emerald harbour',
};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const angle = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
export const cycle = (s, len) => s - Math.floor(s / len) * len;

// Offset both approaches before rounding a junction. Adjacent lanes have
// different radii, and turning traffic stays on its own side of the road.
function approach(map, from, to, lane) {
  const edge = map.connections[from].find((r) => r.a === to || r.b === to);
  const points = edge.a === from ? edge.points : edge.points.slice().reverse();
  const offset = Math.min(edge.width - 2, lane);
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i],
      a = points[Math.max(0, i - 1)],
      b = points[Math.min(points.length - 1, i + 1)];
    const h = angle(a, b);
    out.push([p[0] + offset * Math.cos(h), p[1] - offset * Math.sin(h), p[2]]);
  }
  return { edge, out, offset, to };
}
export function itinerary(map, id, reverse, lane) {
  const stops = routes[id].split(' ');
  if (reverse) stops.splice(1, stops.length - 1, ...stops.slice(1).reverse());
  const legs = stops.map((from, i) => approach(map, from, stops[(i + 1) % stops.length], lane));
  const path = [],
    crossings = [];
  const push = (v, r) => {
    if (!path.length || gap(path.at(-1).v, v) > 0.18) path.push({ v, to: r.to, road: r.edge });
  };
  for (let i = 0; i < legs.length; i++) {
    const r = legs[i],
      prev = legs.at(i - 1),
      a = prev.out,
      b = r.out;
    const start = map.nodes[stops[i]];
    const h1 = angle(a.at(-2), a.at(-1)),
      h2 = angle(b[0], b[1]),
      change = wrap(h2 - h1);
    const cut = clamp(Math.abs(change) * 8, 6, 13);
    r.tight = Math.abs(change) > 1.87;
    let first = 0,
      last = a.length - 1;
    while (first < b.length - 1 && gap(start, b[first]) < cut) first++;
    while (last > 0 && gap(start, a[last]) < cut) last--;
    r.begin = first;
    prev.end = last;
    // Handle very acute turns without extending a lane beyond a junction.
    const dir = h1 + change * 0.5;
    // On a right turn, the inside lane already cuts across the bend.
    // Pull its control point back towards the junction so the vehicle
    // fits even on the six-metre half-width of the trail.
    const inside = change > 0 ? Math.max(0, Math.cos(change)) : 1;
    const offset = ((r.offset + prev.offset) * 0.5 * inside) / Math.max(0.58, Math.cos(change * 0.5));
    r.bend = [start[0] + Math.cos(dir) * offset, start[1] - Math.sin(dir) * offset, start[2]];
  }
  for (let i = 0; i < legs.length; i++) {
    const r = legs[i],
      prev = legs.at(i - 1),
      a = prev.out[prev.end],
      b = r.out[r.begin];
    // The inner and outer paths reach the bend at different distances.
    // Measure the approach from a common line across the incoming road.
    let correction = gap(a, prev.out.at(-1)),
      last = a;
    for (let k = 1; k < 10; k++) {
      const t = k / 10;
      const v = a.map((x, j) => x * (1 - t) ** 2 + 2 * r.bend[j] * t * (1 - t) + b[j] * t * t);
      correction -= gap(last, v);
      last = v;
      if (k === 5)
        crossings.push({
          node: stops[i],
          index: path.length,
          from: prev.edge.id,
          correction,
          tight: r.tight,
        });
      push(v, r);
    }
    for (let k = r.begin; k <= r.end; k++) push(r.out[k], r);
  }
  let length = 0;
  const n = path.length;
  for (let i = 0; i < n; i++) {
    const p = path[i],
      q = path[(i + 1) % n];
    p.at = length;
    p.len = gap(p.v, q.v);
    p.h = angle(p.v, q.v);
    p.dx = (q.v[0] - p.v[0]) / p.len;
    p.dd = (q.v[1] - p.v[1]) / p.len;
    length += p.len;
  }
  for (const turn of crossings) {
    const at = path[turn.index].at;
    for (let j = turn.index; j >= turn.index - n; j--) {
      const p = path[(j + n) % n],
        dist = cycle(at - p.at, length);
      if (dist > 205) break;
      p.turn = turn;
      p.range = dist;
    }
    for (let j = turn.index + 1; j < turn.index + n; j++) {
      const p = path[j % n],
        dist = cycle(p.at - at, length);
      if (dist > 32) break;
      p.turn = turn;
      p.range = -dist;
    }
  }
  for (let i = 0; i < n; i++) {
    const p = path[i],
      prev = path.at(i - 1),
      next = path[(i + 1) % n];
    p.heading = p.h + wrap(prev.h - p.h) * 0.5;
    const curve = Math.abs(wrap(next.h - prev.h)) / (p.len + (next.len + prev.len) * 0.5);
    const grade = (next.v[2] - p.v[2]) / p.len;
    const crest = (((p.v[2] - prev.v[2]) / prev.len - grade) * 2) / (p.len + prev.len);
    p.limit = Math.max(
      4.2,
      Math.min(
        Math.sqrt(5.1 / Math.max(curve, 0.003)),
        Math.sqrt(6 / Math.max(crest, 0.002)),
        p.road.kind === 'trail' ? 17 : 40
      )
    );
  }
  // Work back across the seam as well. 4.2 m/s² leaves reserve grip for
  // steering and a queue beyond the bend.
  for (let i = n * 2 - 1; i >= 0; i--) {
    const p = path[i % n],
      q = path[(i + 1) % n];
    p.limit = Math.min(p.limit, Math.sqrt(q.limit * q.limit + 8.4 * p.len));
  }
  return { path, length, stops, id, reverse, lane };
}
function indexAt(path, s) {
  let l = 0,
    r = path.length;
  while (r - l > 1) {
    const m = (l + r) >>> 1;
    if (path[m].at > s) r = m;
    else l = m;
  }
  return l;
}
export function onLane(route, at, out = {}) {
  const { path, length } = route,
    s = cycle(at, length);
  const i = indexAt(path, s),
    a = path[i],
    b = path[(i + 1) % path.length],
    t = (s - a.at) / a.len;
  out.x = lerp(a.v[0], b.v[0], t);
  out.d = lerp(a.v[1], b.v[1], t);
  out.alt = lerp(a.v[2], b.v[2], t);
  out.heading = a.heading + t * wrap(b.heading - a.heading);
  out.limit = lerp(a.limit, b.limit, t);
  out.turn = a.turn;
  out.range = a.turn ? a.range - (s - a.at) : Infinity;
  out.to = a.to;
  out.road = a.road;
  return out;
}

// Nearest projection local to the last known arc length. Crossing traffic
// cannot make a driver jump to a different leg, even on a loop.
export function project(agent, x, d) {
  const { path, length } = agent.route,
    n = path.length;
  const s = cycle(agent.at, length),
    i = indexAt(path, s);
  let best = Infinity,
    win = s;
  for (let j = i - 6; j <= i + 7; j++) {
    const p = path[(j + n) % n],
      dx = x - p.v[0],
      dd = d - p.v[1];
    const u = clamp(dx * p.dx + dd * p.dd, 0, p.len);
    const dist = (dx - u * p.dx) ** 2 + (dd - u * p.dd) ** 2;
    if (dist < best) {
      best = dist;
      win = p.at + u;
    }
  }
  agent.at += cycle(win - s + length * 0.5, length) - length * 0.5;
  return best;
}
