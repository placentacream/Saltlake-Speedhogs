import { clamp } from '../math.js';
import { itinerary, onLane, project, routes } from './lanes.js';

const paint = [
  '00a4ae',
  'ec663b',
  'dae5ef',
  '425677',
  'ffcc36',
  'd6445d',
  'e2d3ab',
  '658da4',
  '98bb49',
  'cd8871',
  '5c53a9',
  'ffeaca',
];
const hash = (i) => {
  const x = Math.sin(i * 177.13 + 31) * 14214.395;
  return x - Math.floor(x);
};
const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.d - b.d) ** 2;

// Each crew has a time trial of its own. Pace varies across the lap, so
// the lead can change even when no player is watching. Their clocks are
// independent of the player's checkpoint times and camera.
const crews = [
  ['Lagoon Sprint', 'lagoon', false, 53, ['JUNO', 'KITE', 'NOVA']],
  ['Coast Run', 'express', false, 2088, ['SWIFT', 'REED', 'FLINT']],
  ['High Pass', 'north', true, 3200, ['SPARK', 'FROST']],
  ['West End', 'downtown', true, 1290, ['WREN', 'DASH']],
  ['East Ridge', 'ridge', true, 1060, ['EMBER', 'SAGE']],
  ['Port Rush', 'east', false, 2860, ['ZINC', 'CORAL']],
  ['Sand Rally', 'dunes', true, 3000, ['BOLT', 'TOPAZ']],
  ['Marina Cup', 'marina', false, 1810, ['PIXEL', 'RAY']],
];
export function fleet(map) {
  const paths = new Map(),
    drivers = [],
    racers = [],
    teams = [];
  function get(id, reverse, lane) {
    const key = id + (reverse ? '-' : '+') + lane;
    if (!paths.has(key)) paths.set(key, itinerary(map, id, reverse, lane));
    return paths.get(key);
  }
  function add(route, kind, at, pace, style, color, detail = {}) {
    const a = {
      id: drivers.length,
      route,
      at,
      origin: at,
      kind,
      pace,
      style,
      color,
      ...detail,
      body: null,
      mark: {},
      aim: {},
      bias: 0,
      brake: 0,
    };
    poseAt(a, 0, a);
    a.speed = Math.min(a.pace, a.limit);
    drivers.push(a);
    return a;
  }
  for (const [index, [crew, id, rev, at, names]] of crews.entries()) {
    const path = get(id, rev, 2.15);
    const pack = [],
      team = 'crew-' + id;
    teams.push({ id: team, title: crew, route: path, riders: pack, line: at });
    for (const [i, name] of names.entries()) {
      const racer = add(
        path,
        'racer',
        at + 12 * i,
        33.5 + ((i + index) % 3) * 1.25,
        0,
        ['ff3866', '16e4d3', 'ffd528', 'a57bff'][(i + index) % 4],
        { crew, name, team, rank: names.length - i, lap: 1 }
      );
      pack.push(racer);
      racers.push(racer);
    }
  }
  const loop = get('lagoon', false, 4.95),
    opposite = get('lagoon', true, 4.95);
  add(loop, 'car', 44, 13.7, 1, 'febf33');
  add(opposite, 'car', -53, 15.1, 3, '27bbce');
  add(loop, 'bike', 123, 20, 0, '49bde7');
  add(opposite, 'bike', -135, 17, 0, 'f74e37');
  add(loop, 'car', 146, 17, 0, '93c4da');
  add(opposite, 'car', -187, 16.3, 2, 'e84741');
  // Seed the secondary streets as well as the main circuits. Reject any
  // overlap at the shared sections, even if the trip names differ.
  for (const [i, id] of Object.keys(routes).entries())
    for (const rev of [false, true]) {
      const path = get(id, rev, 4.95);
      const n = Math.max(3, Math.round(path.length / 790));
      for (let j = 0; j < n; j++) {
        const seed = 330 * i + (rev ? 100 : 0) + j;
        const at = (path.length * (j + 0.1 + 0.78 * hash(seed))) / n;
        const p = onLane(path, at);
        if (
          drivers.some((b) => d2(b, p) < 32 * 32) ||
          Object.values(map.nodes).some(([x, d]) => (p.x - x) ** 2 + (p.d - d) ** 2 < 22 * 22)
        )
          continue;
        const bike = hash(seed + 42) > 0.79;
        add(
          path,
          bike ? 'bike' : 'car',
          at,
          (bike ? 16 : 11.5) + hash(305 + seed) * 8,
          Math.floor(hash(seed + 92) * 4),
          paint[Math.floor(hash(seed + 32) * paint.length)]
        );
      }
    }
  return {
    drivers,
    racers,
    teams,
    pool: new Map(),
    priority: new Map(),
    queues: new Map(),
    clock: 0,
    last: 0,
  };
}

export function poseAt(a, offset, out) {
  onLane(a.route, a.at + offset, out);
  if (a.bias) {
    out.x += Math.cos(out.heading) * a.bias;
    out.d -= Math.sin(out.heading) * a.bias;
  }
  return out;
}
export function readBody(a) {
  const b = a.body;
  a.x = b.x;
  a.d = b.d;
  a.alt = b.alt;
  a.heading = a.kind === 'car' ? b.az : b.heading;
  a.speed = a.kind === 'car' ? Math.hypot(b.v, b.VX) : Math.max(0, b.speed);
}
const bucket = (x, d) => Math.floor(x / 64) * 512 + Math.floor(d / 64);
function index(life, a) {
  const k = bucket(a.x, a.d);
  let list = life.pool.get(k);
  if (!list) life.pool.set(k, (list = []));
  list.push(a);
}
function prepareBuckets(life, users) {
  for (const list of life.pool.values()) list.length = 0;
  for (const a of life.drivers) if (!a.hidden) index(life, a);
  for (const p of users) if (!p.afloat) index(life, p);
}
// Inside the braking distance a whole convoy must clear the crossing
// before the next street gets a turn. Allow a metre or two for reaction.
const committed = (a) => a.range < 24 + (a.speed * a.speed) / 12;
function yieldAtJunctions(life) {
  const { priority, queues } = life;
  queues.clear();
  for (const [node, a] of priority)
    if (
      a.turn?.node !== node ||
      a.range < -22 ||
      a.hidden ||
      a.parked ||
      a.body?.dead ||
      a.body?.disabled ||
      (a.wait > 7 && life.clock - a.grant > 7)
    )
      priority.delete(node);
  for (const a of life.drivers) {
    if (
      !a.turn ||
      a.range < -22 ||
      a.range > Math.max(38, a.speed * 4.6) ||
      a.hidden ||
      a.body?.dead ||
      a.body?.disabled ||
      a.parked
    )
      continue;
    const node = a.turn.node;
    if (a.wait > 3 && a.range > 19 && a.range < 38 && a.wait > (queues.get(node)?.wait || 0))
      queues.set(node, a);
    const time = a.range / Math.max(a.speed, 8) - (a.wait || 0);
    const other = priority.get(node);
    // Once committed, a faster vehicle cannot take priority from its side.
    if (
      !other ||
      (committed(a) && !committed(other)) ||
      (committed(a) === committed(other) &&
        (other.grant === life.clock || other.range > Math.max(32, other.speed * 3.6)) &&
        time < other.range / Math.max(other.speed, 8) - (other.wait || 0))
    ) {
      priority.set(node, a);
      a.grant = life.clock;
    }
  }
}
function safeSpeed(a, pace, life, dt) {
  const sn = Math.sin(a.heading),
    cs = Math.cos(a.heading);
  const k = bucket(a.x, a.d),
    bike = a.kind !== 'car',
    racer = a.kind === 'racer';
  let room = pace,
    passing = false,
    blocked = false,
    beside = false;
  const first = a.turn && life.priority.get(a.turn.node);
  const yieldNow = first && first.turn.from !== a.turn.from;
  // Close the back of a long convoy to give waiting cross traffic a gap.
  const queue = a.turn && life.queues.get(a.turn.node);
  const hold = queue && queue.turn.from !== a.turn.from && first?.range < 11 && !committed(a);
  if ((yieldNow || hold) && a.range > 19) {
    room = Math.min(room, Math.sqrt(10 * Math.max(0, a.range - 27)));
  }

  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const list = life.pool.get(k + i * 512 + j);
      if (!list) continue;
      for (const b of list) {
        if (a === b) continue;
        const dx = b.x - a.x,
          dd = b.d - a.d,
          along = dx * sn + dd * cs;
        if (along > 61 || along < -12) continue;
        // The tail of a sharp turn can double back towards the approach.
        // Compare progress from the same approach, even when drivers
        // choose different exits and their turns have different radii.
        if (
          a.turn &&
          a.turn.node === b.turn?.node &&
          a.turn.from === b.turn.from &&
          (a.turn.tight || b.turn.tight) &&
          Math.min(a.range, b.range) < 20
        ) {
          const delta = a.range + a.turn.correction - (b.range + b.turn.correction);
          if (delta < 0 || (delta === 0 && a.id < b.id)) continue;
          const gap = delta - 14;
          room = Math.min(
            room,
            Math.max(0, b.speed + gap * 0.84),
            Math.sqrt(b.speed * b.speed + 10 * Math.max(0, gap))
          );
        }
        const side = dx * cs - dd * sn;
        const margin = (bike ? 0.48 : 1.12) + (b.kind === 'car' ? 1.18 : 0.65);
        // Stay out for as long as it takes to clear the other bike.
        if (racer && Math.abs(along) < 5.3 && Math.abs(side + a.bias) < margin + 0.34) beside = true;
        if (racer && Math.abs(side + a.bias - 2.68) < margin + 0.15 && along < Math.max(20, a.speed * 1.1))
          blocked = true;
        if (along < 0.3 || Math.abs(side) > margin + 0.2) continue;
        const alignment = Math.cos(b.heading - a.heading);
        if (alignment < 0.5 && b.turn && a.turn?.node === b.turn.node && !yieldNow && b.range > 17) continue;
        const speed = Math.max(0, b.speed * alignment);
        const gap = along - (bike ? 1.8 : 2.9) - (b.kind === 'car' ? 2.4 : 1.6);
        if (
          racer &&
          b.kind !== 'car' &&
          along < Math.max(18, a.speed * 1.35) &&
          a.limit > 20 &&
          pace > speed - 0.5
        )
          passing = true;
        const clearance = Math.max(0, gap - speed * (racer ? 0.26 : 0.6));
        const target = Math.min(Math.max(0, speed + gap * 0.9), Math.sqrt(speed * speed + 10 * clearance));
        room = Math.min(room, target);
      }
    }
  if (racer) {
    a.passUntil = passing && !blocked ? life.clock + 1.6 : a.passUntil || 0;
    const offset = !blocked && life.clock < a.passUntil && a.limit > 17 ? 2.68 : 0;
    if (!beside || offset >= a.bias) a.bias += clamp(offset - a.bias, -dt * 2.6, dt * 2.6);
  }
  return room;
}

// At distance, integrate longitudinal travel and lane choice at 10 Hz.
// Close to a rider this only supplies targets to the ordinary chassis.
export function schedule(life, users, dt) {
  const { drivers } = life;
  life.last = life.clock;
  for (const a of drivers) {
    if (a.body) {
      readBody(a);
      if (a.parked || a.body.dead) continue;
      a.error = project(a, a.x, a.d);
      onLane(a.route, a.at, a.mark);
      a.turn = a.mark.turn;
      a.range = a.mark.range;
      a.limit = a.mark.limit;
      a.to = a.mark.to;
      a.road = a.mark.road;
    } else if (!a.parked) poseAt(a, 0, a);
  }
  prepareBuckets(life, users);
  yieldAtJunctions(life);
  for (const a of drivers) {
    if (a.parked || a.body?.dead) continue;
    const racer = a.kind === 'racer';
    const cruise = racer ? a.pace + Math.sin(a.at * 0.004 + a.id * 2) * 3.1 : a.pace;
    let pace = Math.min(a.limit, cruise);
    if (a.road.name === 'City Circuit' && !racer) pace = Math.min(pace, 15);
    const target = safeSpeed(a, pace, life, dt);
    a.wait = a.speed < 0.9 ? (a.wait || 0) + dt : 0;
    a.brake = a.speed - target > 1.7;
    if (!a.body) {
      a.speed += clamp(target - a.speed, -dt * 7, dt * (racer ? 8 : 3.75));
      a.at += a.speed * dt;
      poseAt(a, 0, a);
    } else {
      const range = a.kind === 'car' ? clamp(a.speed * 0.69, 5, 18) : clamp(a.speed * 0.67, 4.5, 26);
      const aim = poseAt(a, range, a.aim);
      const heading = Math.atan2(aim.x - a.x, aim.d - a.d);
      const angle = wrap(heading - a.heading);
      a.target = Math.min(target, Math.max(4, 42 - 54 * Math.abs(angle)));
      a.bearing = heading;
      if (a.kind === 'car') {
        a.body.roadHeading = heading;
        a.body.targetV = a.target;
      }
    }
  }
  // Compare only after everybody has advanced the same tick.
  for (const { riders, route, line } of life.teams) {
    riders.sort((a, b) => b.at - a.at || a.id - b.id);
    for (const [i, a] of riders.entries()) {
      a.rank = i + 1;
      a.lap = 1 + Math.max(0, Math.floor((a.at - line) / route.length));
    }
  }
}
