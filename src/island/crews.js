import { onLane } from './lanes.js';
import { locationAt } from './trips.js';

export const running = (r) => !r.hidden && !r.body?.dead && !r.body?.debris;
export function nearbyTeam(s, p) {
  if (!s.life || s.life.closed) return null;
  if (s.team) return s.team;
  let best = 140 ** 2,
    team = null;
  for (const t of s.life.teams)
    for (const a of t.riders) {
      if (!running(a)) continue;
      const r = a.body || a;
      const dist = (r.x - p.x) ** 2 + (r.d - p.d) ** 2;
      if (dist < best) {
        best = dist;
        team = t;
      }
    }
  return team;
}
export const standings = (team) =>
  team.riders
    .filter(running)
    .map((r, i) => i + 1 + ' ' + r.name)
    .join('   ');

// Riders keep their progress. Drop in a few seconds up the road, between
// the traffic lanes, with enough space to get moving before they pass.
export function meetTeam(map, life, team) {
  const first = team.riders.find(running) ?? team.riders[0];
  const offset = Math.min(125, Math.max(48, first.speed * 3.1));
  let best = -Infinity,
    spawn;
  // If a long queue fills the first stretch, search further up the road.
  for (let i = 0; i < 79; i++) {
    if (i === 35 && best >= 0) break;
    const step = offset + (i % 2 ? i + 1 : -i) * 4;
    if (step < 34) continue;
    const p = onLane(team.route, first.at + step);
    if (p.range < 25 && p.range > -25) continue;
    const x = p.x - Math.cos(p.heading) * team.route.lane,
      d = p.d + Math.sin(p.heading) * team.route.lane;
    let gap = 24 ** 2;
    for (const a of life.drivers) {
      if (!running(a)) continue;
      const b = a.body || a;
      gap = Math.min(gap, (b.x - x) ** 2 + (b.d - d) ** 2);
    }
    // Prefer at least 18 m of free space. If even the extended search is
    // crowded, choose the biggest gap independently of speed and distance.
    const score = gap < 18 ** 2 ? Math.sqrt(gap) - 18 : Math.sqrt(gap) - 0.12 * i + Math.min(p.limit, 24) / 5;
    if (score > best) {
      best = score;
      spawn = { x, d, heading: p.heading };
    }
    if (gap === 24 ** 2 && p.limit > 19) break;
  }
  const { x, d, heading } = spawn || onLane(team.route, first.at + offset);
  return locationAt(map, x, d, heading);
}

// Show the next half kilometre of the actual circuit and the distance to
// the lead rider. No private checkpoint or AI race state on the player.
export function teamGuide(team, p, map, near) {
  const { path } = team.route;
  let nearest = Infinity,
    start = 0;
  for (let i = 0; i < path.length; i++) {
    const q = path[i].v;
    const d = (q[0] - p.x) ** 2 + (q[1] - p.d) ** 2;
    if (d < nearest) {
      start = i;
      nearest = d;
    }
  }
  if (nearest > 55 ** 2) {
    // Join by road even when the nearest section is across the lagoon.
    near ??= map.nearest(p.x, p.d, 1900);
    if (near) {
      const tree = (team.tree ??= map.pathsTo(team.route.stops));
      const approach = map.route(near, tree);
      return {
        line: approach.line,
        label: 'Join loop',
        point: approach.line.at(-1),
        length: near.dist + approach.length,
        joining: true,
      };
    }
  }
  const line = [];
  let length = 0;
  for (let i = start; length <= 550 && i < path.length + start; i++) {
    const q = path[i % path.length];
    line.push(q.v);
    length += q.len;
  }
  const leader = team.riders.find(running) || team.riders[0],
    r = leader.body || leader;
  return { line, label: leader.name, point: line.at(-1), length: Math.hypot(r.x - p.x, r.d - p.d) };
}
