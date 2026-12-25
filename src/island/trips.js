// The routes here are sequences of connected junctions, not second copies
// of road geometry. They stay rideable when no challenge is running.
export const places = {
  pier: ['Saltwater Bridge', 'Bridge Dash', 'pier bay'],
  bay: ['North Bay', 'Summit Climb', 'bay summit'],
  free: ['Skyline Airpark', 'Free mode'],
  city: ['City Circuit', 'Street race', 'city west metro heights harbour'],
  emerald: ['Emerald Pass', 'Coast race', 'emerald grove estuary beach'],
  hills: ['Hill Country', 'Country race', 'hills bluff east ranch south'],
  custom: ['Copper Pass', 'Mountain race', 'custom mine'],
  strip: ['Saltlake Airport', 'Runway Sprint', 'strip jet'],
  quay: ['South Quay', 'Lagoon Loop', 'quay pier bay marsh quarry quay'],
  dunes: ['Sunset Dunes', 'Dust Trail', 'dunes mine lab'],
  port: ['Port Salt', 'West Coast Run', 'port reef harbour'],
  light: ['Cape Light', 'Beacon Chase', 'light east quarry'],
  summit: ['Mount Aurora', 'Downhill', 'summit grove'],
  pad: ['Drift Pad', 'Practice'],
  lab: ['The Workshop', 'Physics Test'],
  jet: ['South Runway', '100 km Straight'],
  village: ['Palm Cove'],
  marina: ['Palm Cove Marina'],
  reef: ['Coral Reef'],
  south: ['South Bluff'],
  metro: [
    'Midtown',
    'Island Grand Tour',
    'metro heights harbour emerald grove estuary beach hills bluff east ranch south custom mine city west metro',
  ],
  ranch: ['Wind Farm'],
  grove: ['Fern Gully'],
  marsh: ['The Wetlands'],
  mine: ['Old Copper Mine'],
  harbour: ['North Harbour'],
  beach: ['Sunrise Beach'],
  quarry: ['The Quarry'],
};
export const stock = {
  city: 'harbour',
  emerald: 'beach',
  hills: 'south',
  custom: 'mine',
  pad: 'pad',
  free: 'free',
  lab: 'lab',
  jet: 'jet',
};
export const courseIds = { custom: 'copper', lab: 'physics', jet: 'long' };
export const ids = Object.keys(places);
export const typeFor = (id) =>
  id in stock
    ? ['pad', 'lab', 'free', 'jet'].includes(id)
      ? 'park'
      : 'race'
    : places[id][1]
      ? 'trial'
      : 'view';
export const colors = { race: '#ff693c', park: '#ffc535', trial: '#67edec', view: '#fffbdd' };
export const distance = (p, point) => Math.hypot(p.x - point[0], p.d - point[1]);
export const direction = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
export function timeLabel(seconds) {
  const cs = Math.round(seconds * 100);
  return (
    Math.floor(cs / 6000) +
    ':' +
    String(Math.floor(cs / 100) % 60).padStart(2, '0') +
    '.' +
    String(cs % 100).padStart(2, '0')
  );
}
export const metres = (m) => (m < 999.5 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km');

export function eventCourse(map, id) {
  const route = places[id][2];
  if (!route) return null;
  const sequence = route.split(' '),
    line = [map.nodes[id]],
    stages = [0],
    gates = [];
  let length = 0,
    last = 0;
  for (let i = 1; i < sequence.length; i++) {
    const a = sequence[i - 1],
      b = sequence[i];
    const edge = map.connections[a].find((r) => r.a === b || r.b === b);
    const points = edge.a === a ? edge.points : edge.points.slice().reverse();
    const spacing = Math.min(180, edge.length / Math.max(1, Math.round(edge.length / 140)));
    for (let j = 1; j < points.length; j++) {
      const p = points[j],
        q = points[j - 1];
      length += Math.hypot(p[0] - q[0], p[1] - q[1]);
      line.push(p);
      stages.push(length);
      const end = j === points.length - 1;
      if (
        end ||
        (length - last > spacing &&
          j < points.length - 4 &&
          Math.hypot(p[0] - points.at(-1)[0], p[1] - points.at(-1)[1]) > 60)
      ) {
        gates.push({ point: p, heading: direction(q, p), at: line.length - 1, length });
        last = length;
      }
    }
  }
  return { id, line, stages, gates, length, heading: direction(line[0], line[1]) };
}

export function spawnAt(map, id) {
  const [x, d] = map.nodes[id];
  const point = map.connections[id][0];
  const next = point.points[point.a === id ? 1 : point.points.length - 2];
  const heading =
    id === 'marina'
      ? Math.PI / 2
      : id === 'free' || id === 'pad'
        ? 0
        : (map.courses[id]?.heading ?? direction([x, d], next));
  return locationAt(map, x, d, heading);
}
// Free riders start beyond the conflict area of a junction. The event
// is still in reach, and its timed start stays on the original grid.
export function departure(map, id) {
  const start = spawnAt(map, id);
  if (id === 'marina') return locationAt(map, -928, 16, Math.PI / 2);
  if (id === 'free' || id === 'pad') return locationAt(map, start.x, start.d + (id === 'free' ? 10 : 29), 0);
  const road = map.connections[id].find((r) => {
    const next = r.points[r.a === id ? 1 : r.points.length - 2];
    return Math.cos(direction(map.nodes[id], next) - start.heading) > 0.999;
  });
  if (!road) return start;
  const points = road.a === id ? road.points : road.points.slice().reverse();
  let left = 30;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len >= left)
      return locationAt(
        map,
        a[0] + ((b[0] - a[0]) * left) / len,
        a[1] + ((b[1] - a[1]) * left) / len,
        direction(a, b)
      );
    left -= len;
  }
  return start;
}
export function locationAt(map, x, d, heading) {
  const dx = Math.sin(heading),
    dd = Math.cos(heading);
  const pitch = Math.atan((map.heightAt(x + dx, d + dd) - map.heightAt(x - dx, d - dd)) / 2);
  return { x, d, alt: map.heightAt(x, d), heading, pitch };
}
export function recovery(map, p, trial = null) {
  // A junction can be closer to a different road after a missed turn.
  // A timed rider always restarts on their own last completed gate,
  // pointing down the outgoing leg. No reset can skip a checkpoint.
  if (trial && !trial.done) {
    const { gates, line } = trial.course;
    const at = trial.index ? gates[trial.index - 1].at : 0;
    const [x, d] = line[at];
    return locationAt(map, x, d, direction(line[at], line[at + 1]));
  }
  const near = map.nearest(p.x, p.d, 170) || map.nearest(p.x, p.d, 1800);
  if (!near) return spawnAt(map, 'pier');
  const angle = near.heading + (Math.cos(p.heading - near.heading) < 0 ? Math.PI : 0);
  return locationAt(map, near.x, near.d, angle);
}
export function placeBike(p, spawn, offset = 0, back = 0, map) {
  const { heading } = spawn;
  const x = spawn.x + offset * Math.cos(heading) - back * Math.sin(heading);
  const d = spawn.d - offset * Math.sin(heading) - back * Math.cos(heading);
  Object.assign(p, spawn, {
    standingStart: !!spawn.standingStart,
    x,
    worldX: x,
    d,
    camera: heading,
    alt: map.heightAt(x, d),
    chase: null,
    cameraSlowView: 1,
    oldGround: map.heightAt(x, d),
    flow: null,
  });
}
export function nearPlace(map, p, radius = 38) {
  let win = null;
  for (const id of ids) {
    const dist = distance(p, map.nodes[id]);
    if (dist < radius) {
      radius = dist;
      win = id;
    }
  }
  return win;
}

export function trialAt(course) {
  return { course, index: 0, start: null, elapsed: 0, penalty: 0, done: false };
}
// Keep the race clock shared. Only the rider who used reset pays for it.
export function penalizeReset(trial, seconds = 3) {
  if (trial?.start == null || trial.done) return 0;
  trial.penalty += seconds;
  return seconds;
}

export function tickTrial(r, p, time) {
  if (r.done) return;
  if (r.start === null) {
    const [x, d] = r.course.line[0];
    if ((p.x - x) * Math.sin(r.course.heading) + (p.d - d) * Math.cos(r.course.heading) < 1) return;
    r.start = time;
  }
  r.elapsed = time - r.start + r.penalty;
  const gate = r.course.gates[r.index];
  // A wide checkpoint admits both lines through a bend and jump landings.
  if (distance(p, gate.point) > 20) return;
  r.index++;
  r.done = r.index === r.course.gates.length;
  return true;
}

// Save only durable progress. A reload can never strand a rider out at sea.
const slot = 'speedhogs.island.v1';
export function loadProgress() {
  const progress = { visited: {}, best: {}, wins: {}, traps: {}, rings: {}, crews: {}, bestCombo: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(slot));
    for (const id of ids) {
      if (saved?.visited?.[id]) progress.visited[id] = true;
      if (saved?.wins?.[id]) progress.wins[id] = true;
      if (Number.isFinite(saved?.best?.[id]) && saved.best[id] > 0) progress.best[id] = saved.best[id];
    }
    if (saved?.traps && typeof saved.traps === 'object') {
      for (const [k, v] of Object.entries(saved.traps))
        if (Number.isFinite(v) && v > 0) progress.traps[k] = v;
    }
    if (saved?.rings && typeof saved.rings === 'object') {
      for (const [k, v] of Object.entries(saved.rings)) if (v) progress.rings[k] = true;
    }
    if (saved?.crews && typeof saved.crews === 'object') {
      for (const [k, v] of Object.entries(saved.crews)) if (v) progress.crews[k] = true;
    }
    if (Number.isFinite(saved?.bestCombo) && saved.bestCombo > 0) progress.bestCombo = saved.bestCombo;
  } catch {}
  return progress;
}
export function saveProgress(data) {
  try {
    localStorage.setItem(slot, JSON.stringify(data));
  } catch {}
}
