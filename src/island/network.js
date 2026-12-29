// Metres east, metres north and elevation. Every junction belongs to both
// the renderer and the navigation graph. Some routes have intermediate
// junctions, so their entire length is accessible without entering a race.
import { clamp, lerp } from '../math.js';
import { makePath } from '../world/path.js';
import { baseHill, countryCenter, originalCourse } from '../world/terrain.js';
import { elevation, passX, passY } from '../world/profiles.js';

export const sea = -96;
export const launch = 'pier';
export const airpark = [-1220, 912, -57];
export const strip = [1350, 1200, -66];
export const yard = [-1070, -1450, -32];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const square = (v) => v * v;
const cell = 80,
  key = (i, j) => i * 128 + j;
const bumps = (items, m) => {
  let height = 0;
  for (const item of items)
    if (item.kind === 'jump') {
      const u = (m - item.d) / item.width;
      if (Math.abs(u) < 4) height += item.height * Math.exp(-0.5 * u * u);
    }
  return height;
};
function curve(path) {
  const result = [path[0]];
  for (let i = 1; i < path.length; i++) {
    const b = path[i - 1],
      c = path[i],
      a = path[i - 2] || b,
      d = path[i + 1] || c;
    const steps = Math.ceil(distance(b, c) / 10);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      result.push(
        b.map(
          (y, n) =>
            y +
            0.5 *
              t *
              (c[n] - a[n] + t * (2 * a[n] - 5 * y + 4 * c[n] - d[n] + t * (3 * (y - c[n]) + d[n] - a[n])))
        )
      );
    }
    result.push(c);
  }
  return result;
}

export function roadNetwork(copper) {
  const nodes = {},
    roads = [],
    buckets = new Map(),
    connections = {};
  function road(a, b, points, name, width = 8, kind = 'road') {
    const r = { id: roads.length, a, b, name, points, width, kind, length: 0, stages: [0] };
    roads.push(r);
    nodes[a] = points[0];
    nodes[b] = points.at(-1);
    (connections[a] ??= []).push(r);
    (connections[b] ??= []).push(r);
    for (let i = 1; i < points.length; i++) {
      const [x, d, y] = points[i - 1],
        [X, D, Y] = points[i],
        len = distance(points[i], points[i - 1]);
      const seg = { r, i, x, d, y, dx: X - x, dd: D - d, dy: Y - y, len, at: r.length };
      r.length += len;
      r.stages.push(r.length);
      const ix = Math.floor((x + X) / 2 / cell),
        iz = Math.floor((d + D) / 2 / cell);
      const k = key(ix, iz);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(seg);
    }
  }
  function stock(stops, sample, name) {
    for (let i = 1; i < stops.length; i++) {
      const [a, start] = stops[i - 1],
        [b, end] = stops[i],
        points = [];
      for (let t = start; t < end; t += 6) points.push(sample(t));
      points.push(sample(end));
      road(a, b, points, name, 8.6, 'race');
    }
  }
  stock(
    [
      ['city', 0],
      ['west', 1200],
      ['metro', 2080],
      ['heights', 2912],
      ['harbour', 4000],
    ],
    (m) => [-1760, m - 2000, elevation(m)],
    'City Circuit'
  );
  stock(
    [
      ['emerald', 0],
      ['grove', 1380],
      ['estuary', 2730],
      ['beach', 3200],
    ],
    (m) => [m - 1380, 2290 - passX(m), -86 + passY(m)],
    'Emerald Pass'
  );
  stock(
    [
      ['hills', 0],
      ['bluff', 690],
      ['east', 1890],
      ['ranch', 2740],
      ['south', 4000],
    ],
    (m) => [2100 - countryCenter(m), 1890 - m, -45 + baseHill(m) + bumps(originalCourse.items, m)],
    'Hill Country'
  );
  const length = copper.distance;
  const path = makePath(copper.path, length);
  const end = path?.table.at(-1);
  const theta = end ? Math.atan2(-end.z, end.x) : Math.PI / 2;
  stock(
    [
      ['custom', 0],
      ['mine', length],
    ],
    (m) => {
      const a = path?.table[m] || { x: 0, z: -m };
      const scale = Math.min(1, 1150 / length);
      return [
        940 - scale * (a.x * Math.cos(theta) - a.z * Math.sin(theta)),
        -2000 + scale * (a.x * Math.sin(theta) + a.z * Math.cos(theta)),
        -14 + copper.hills * baseHill(m) + bumps(copper.items, m),
      ];
    },
    copper.name
  );
  Object.assign(nodes, {
    pier: [-600, -870, -82],
    bay: [-600, 870, -82],
    marsh: [620, 850, -82],
    quarry: [1170, 0, -65],
    quay: [570, -870, -82],
    free: airpark,
    strip,
    pad: yard,
    summit: [35, 1580, 70],
    port: [-2390, -410, -86],
    light: [2660, 898, -77],
    dunes: [-500, -2570, -86],
    lab: [-100, -1420, -23],
    village: [-1100, 70, -75],
    marina: [-920, 16, sea + 1.8],
    jet: [1350, 610, -66],
    reef: [-2380, 1100, -85],
  });
  function link(a, b, via, name, width = 8, kind) {
    const points = curve([nodes[a], ...via, nodes[b]]);
    // Meet the avenue at its own grade and introduce the side road's
    // slope beyond the junction, keeping the centre of every lane level.
    const avenue = [nodes[a], nodes[b]].find((p) => p[0] === nodes.city[0]);
    if (avenue) {
      for (const p of points) {
        const t = clamp((distance(p, avenue) - 26) / 86, 0, 1);
        if (t < 1) p[2] = lerp(elevation(p[1] - nodes.city[1]), p[2], t * t * (3 - 2 * t));
      }
    }
    // Leave a flat apron where all three approach roads meet the jump.
    if (a === 'free' || b === 'free')
      for (const p of points) {
        const t = clamp((distance(p, airpark) - 83) / 110, 0, 1);
        p[2] = lerp(airpark[2], p[2], t * t * (3 - 2 * t));
      }
    if (kind === 'dock') for (const p of points) if (p[0] > -961) p[2] = sea + 1.8;
    road(a, b, points, name, width, kind);
  }
  link(
    'city',
    'port',
    [
      [-2130, -2040, -40],
      [-2440, -1680, -78],
      [-2660, -1150, -86],
      [-2640, -705, -86],
    ],
    'West Coast Drive'
  );
  link(
    'port',
    'reef',
    [
      [-2460, 0, -84],
      [-2570, 380, -84],
      [-2440, 860, -83],
    ],
    'West Coast Drive'
  );
  link(
    'reef',
    'harbour',
    [
      [-2400, 1470, -83],
      [-2150, 1830, -85],
    ],
    'West Coast Drive'
  );
  link('harbour', 'emerald', [[-1670, 2200, -87]], 'Port Avenue', 10);
  link('beach', 'hills', [[2050, 2200, -74]], 'Cape Road');
  link(
    'south',
    'custom',
    [
      [1840, -2340, -43],
      [1570, -2300, -40],
      [1280, -2070, -26],
    ],
    'Foundry Way'
  );
  link(
    'mine',
    'city',
    [
      [-285, -2020, -8],
      [-860, -2190, 9],
      [-1260, -2020, 5],
    ],
    'Foundry Way'
  );
  link('mine', 'dunes', [[-202, -2310, -47]], 'Dune Road', 7, 'trail');
  link(
    'dunes',
    'city',
    [
      [-945, -2520, -68],
      [-1470, -2300, -32],
    ],
    'Dune Road',
    7,
    'trail'
  );
  link(
    'pier',
    'bay',
    [
      [-600, -530, -80],
      [-600, 0, -72],
      [-600, 560, -80],
    ],
    'Saltwater Bridge',
    10,
    'bridge'
  );
  link(
    'bay',
    'marsh',
    [
      [-330, 990, -80],
      [100, 993, -80],
      [460, 928, -83],
    ],
    'Lagoon Road',
    9
  );
  link(
    'marsh',
    'quarry',
    [
      [882, 704, -74],
      [1030, 511, -77],
      [1110, 220, -72],
    ],
    'Lagoon Road',
    9
  );
  link(
    'quarry',
    'quay',
    [
      [1100, -285, -78],
      [850, -615, -80],
    ],
    'Lagoon Road',
    9
  );
  link(
    'quay',
    'pier',
    [
      [255, -960, -79],
      [-220, -950, -78],
    ],
    'Lagoon Road',
    9
  );
  link(
    'pier',
    'village',
    [
      [-845, -672, -81],
      [-1012, -410, -82],
      [-1060, -225, -76],
    ],
    'Marina Way'
  );
  link('village', 'free', [[-1120, 470, -72]], 'Hangar Road');
  link('free', 'bay', [[-941, 875, -68]], 'Hangar Road');
  link(
    'bay',
    'summit',
    [
      [-418, 1200, -39],
      [-156, 1240, -6],
      [-95, 1400, 18],
      [-294, 1570, 42],
      [-162, 1744, 57],
    ],
    'Volcano Run',
    7.5
  );
  link(
    'summit',
    'grove',
    [
      [215, 1690, 43],
      [411, 1820, 20],
      [204, 2020, -20],
    ],
    'Volcano Run',
    7.5
  );
  link('strip', 'marsh', [[980, 1080, -75]], 'Runway Road');
  link('strip', 'jet', [], 'North Runway', 21, 'runway');
  link('jet', 'quarry', [[1394, 360, -60]], 'Runway Road');
  link(
    'strip',
    'estuary',
    [
      [1350, 1830, -66],
      [1290, 2110, -79],
    ],
    'Runway Road'
  );
  link(
    'strip',
    'bluff',
    [
      [1640, 1250, -37],
      [1910, 1310, -12],
    ],
    'Airport Drive'
  );
  link(
    'light',
    'bluff',
    [
      [2490, 1050, -55],
      [2380, 1250, -25],
    ],
    'Beacon Lane',
    7
  );
  link(
    'light',
    'east',
    [
      [2810, 642, -79],
      [2730, 308, -81],
      [2530, 182, -72],
    ],
    'Pelican Coast',
    7
  );
  link(
    'quarry',
    'east',
    [
      [1390, -38, -50],
      [1810, -160, -12],
    ],
    'Quarry Road'
  );
  link(
    'quay',
    'ranch',
    [
      [1090, -1100, -63],
      [1410, -850, -25],
      [1670, -732, -27],
    ],
    'Wind Farm Road'
  );
  link(
    'quay',
    'custom',
    [
      [701, -1180, -51],
      [928, -1610, -18],
    ],
    'Red Ridge'
  );
  link('pier', 'pad', [[-901, -1026, -55]], 'Speedway');
  link('pad', 'city', [[-1440, -1614, -22]], 'Speedway');
  link('pad', 'lab', [[-531, -1325, -20]], 'Workshop Lane', 7);
  link('lab', 'mine', [[109, -1700, 4]], 'Prospect Trail', 6, 'trail');
  link('lab', 'quay', [[224, -1205, -48]], 'Workshop Lane', 7);
  link(
    'west',
    'pier',
    [
      [-1380, -750, -44],
      [-1106, -851, -65],
    ],
    'Boulevard',
    10
  );
  link('metro', 'village', [[-1520, 57, -26]], 'Boulevard', 10);
  link(
    'free',
    'heights',
    [
      [-1340, 912, -57],
      [-1560, 912, -35],
    ],
    'Depot Drive'
  );
  link('port', 'west', [[-2160, -464, -64]], 'Sunset Boulevard', 10);
  link('reef', 'heights', [[-2080, 1112, -56]], 'Sunset Boulevard', 10);
  link(
    'village',
    'marina',
    [
      [-1055, 69, -76],
      [-1001, 39, -85],
      [-961, 16, -94.2],
      [-942, 16, -94.2],
    ],
    'Marina Walk',
    7,
    'dock'
  );
  // A reusable scratch pad records one projection per nearby road when
  // building a tile. Weights can then blend cuttings between two roads.
  const samples = roads.map((r) => ({ r, y: 0, dist: 0, stamp: 0 }));
  let stamp = 0;
  function nearest(x, d, range = 130, neighbors = null) {
    if (neighbors) {
      neighbors.length = 0;
      stamp++;
    }
    let best = range * range,
      win = null,
      at;
    const x0 = Math.floor((x - range - 10) / cell),
      x1 = Math.floor((x + range + 10) / cell);
    const z0 = Math.floor((d - range - 10) / cell),
      z1 = Math.floor((d + range + 10) / cell);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const list = buckets.get(key(i, j));
        if (!list) continue;
        for (const s of list) {
          const t = clamp(((x - s.x) * s.dx + (d - s.d) * s.dd) / (s.len * s.len), 0, 1);
          const dist = square(x - s.x - s.dx * t) + square(d - s.d - s.dd * t);
          if (neighbors && dist < range * range) {
            const sample = samples[s.r.id];
            if (sample.stamp !== stamp) {
              sample.stamp = stamp;
              sample.dist = dist;
              sample.y = s.y + s.dy * t;
              neighbors.push(sample);
            } else if (dist < sample.dist) {
              sample.dist = dist;
              sample.y = s.y + s.dy * t;
            }
          }
          if (dist < best) {
            best = dist;
            win = s;
            at = t;
          }
        }
      }
    if (!win) return null;
    const { r, i, len, dx, dd, x: X, d: D, y, dy } = win;
    return {
      r,
      i,
      dist: Math.sqrt(best),
      side: ((x - X) * dd - (d - D) * dx) / len,
      x: X + dx * at,
      d: D + dd * at,
      y: y + dy * at,
      heading: Math.atan2(dx, dd),
      along: win.at + len * at,
    };
  }
  // Shortest paths only run on a destination change or a missed junction.
  function pathsTo(to) {
    // A traced racing loop can be joined at any of its junctions.
    const costs = Object.fromEntries((Array.isArray(to) ? to : [to]).map((id) => [id, 0])),
      next = {},
      todo = new Set(Object.keys(nodes));
    while (todo.size) {
      let node,
        cost = Infinity;
      for (const k of todo)
        if (costs[k] < cost) {
          node = k;
          cost = costs[k];
        }
      if (!node) throw Error('Disconnected island road network');
      todo.delete(node);
      for (const r of connections[node]) {
        const other = r.a === node ? r.b : r.a;
        if (cost + r.length < (costs[other] ?? Infinity)) {
          costs[other] = cost + r.length;
          next[other] = r;
        }
      }
    }
    return { costs, next };
  }
  function route(here, tree) {
    const { r, i, along } = here;
    const forward = r.length - along + tree.costs[r.b] <= along + tree.costs[r.a];
    let node = forward ? r.b : r.a;
    const line = [
      [here.x, here.d, here.y],
      ...(forward ? r.points.slice(i) : r.points.slice(0, i).reverse()),
    ];
    const length = (forward ? r.length - along : along) + tree.costs[node];
    while (tree.next[node]) {
      const edge = tree.next[node],
        dir = edge.a === node;
      line.push(...(dir ? edge.points.slice(1) : edge.points.slice(0, -1).reverse()));
      node = dir ? edge.b : edge.a;
    }
    return { line, length, forward };
  }
  return { nodes, roads, connections, nearest, route, pathsTo };
}
