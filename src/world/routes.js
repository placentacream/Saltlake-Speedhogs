import { clamp } from '../math.js';

// Shape of the road and the land beside it for the four open-country courses.
// These are plain functions with no rendering, so physics and tests can use
// them without a browser.
function profile(length, keys) {
  const step = 0.25,
    n = Math.ceil((length + 700) / step),
    values = new Float64Array(n + 2);
  let k = 1;
  for (let i = 0; i <= n + 1; i++) {
    const d = i * step - 200;
    while (k < keys.length - 1 && d > keys[k][0]) k++;
    const [a, x] = keys[k - 1],
      [b, y] = keys[k];
    const t = clamp((d - a) / (b - a), 0, 1);
    values[i] = x + (y - x) * t * t * t * (10 + t * (6 * t - 15));
  }
  return (d) => {
    const f = clamp((d + 200) / step, 0, n),
      i = f | 0;
    return values[i] + (values[i + 1] - values[i]) * (f - i);
  };
}
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Launch crests: distance, height and width in metres.
const crests =
  (list, scale = 1) =>
  (d) => {
    let h = 0;
    for (const [at, height, width] of list) {
      const u = (d - at) / width;
      if (Math.abs(u) < 4) h += scale * height * Math.exp(-u * u * 0.5);
    }
    return h;
  };
const swell = (d, x, k) => Math.sin(d / 37 + x / 19 + k) * 0.6 + Math.sin(d / 83 - x / 31 + k * 2) * 0.4;

const base = { curves: 1, hills: 1, crowd: true, cars: true, rails: false, items: [] };

// Bonneville at dawn: almost flat, very fast, and just as quick off the line.
const saltJumps = crests([
  [620, 2.1, 8],
  [1180, 2.7, 9],
  [1840, 2.3, 8],
  [2520, 3.1, 10],
  [3180, 2.5, 8.5],
  [3900, 3.3, 10],
  [4480, 2.6, 9],
]);
export const salt = {
  ...base,
  name: 'Salt Flats',
  wild: 'salt',
  look: 'salt',
  distance: 5000,
  verge: 0.18,
  loose: 0.22,
  line: profile(5000, [
    [0, 0],
    [380, 0],
    [820, 46],
    [1320, -18],
    [1760, -18],
    [2260, 52],
    [2820, 8],
    [3260, -44],
    [3800, 12],
    [4320, 30],
    [4720, 0],
    [5600, 0],
  ]),
  rise: (d) => saltJumps(d),
  ground: (d, a, side, road) =>
    road * (1 - smooth(9, 26, a)) + 0.05 * swell(d, a * side, 1) * smooth(8, 20, a),
};

// Red sandstone at sunset, with blind crests and long jumps under the arches.
const archJumps = crests(
  [
    [205, 2.7, 8.5],
    [465, 3.4, 9],
    [760, 4.1, 10.5],
    [1130, 3.2, 8.5],
    [1475, 4.4, 11],
    [1790, 3, 8],
    [2145, 4.2, 10.5],
    [2470, 3.3, 9],
    [2860, 4.8, 12],
    [3240, 3.4, 9],
  ],
  0.78
);
const archClimb = profile(3600, [
  [0, 0],
  [160, 0],
  [560, 17],
  [900, 9],
  [1350, 31],
  [1700, 22],
  [2060, 38],
  [2420, 16],
  [2780, 27],
  [3300, 4],
  [4200, 4],
]);
export const arches = {
  ...base,
  name: 'Red Rock Arches',
  wild: 'arches',
  look: 'arches',
  distance: 3600,
  line: profile(3600, [
    [0, 0],
    [120, 0],
    [380, 38],
    [640, -12],
    [880, -46],
    [1140, 14],
    [1400, 44],
    [1640, -4],
    [1880, -40],
    [2160, 6],
    [2420, 48],
    [2700, 2],
    [2960, -34],
    [3260, 4],
    [3480, 0],
    [4300, 0],
  ]),
  rise: (d) => archClimb(d) + archJumps(d),
  ground(d, a, side, road) {
    const dune = 1.5 * swell(d, a * side, side) * smooth(9, 26, a);
    return road + dune + 13 * smooth(38, 95, a) * (0.62 + 0.5 * swell(d * 0.7, a * side, side * 3));
  },
};

// A mountain pass under the northern lights: climb, ice cave, long descent.
export const iceCave = [1490, 1625];
const frostClimb = profile(3800, [
  [0, 0],
  [140, 0],
  [620, 30],
  [900, 27],
  [1420, 74],
  [1680, 76],
  [2050, 41],
  [2320, 47],
  [2900, 2],
  [3150, 8],
  [3560, -12],
  [4400, -12],
]);
const frostJumps = crests(
  [
    [330, 2.6, 8.5],
    [905, 3.6, 10],
    [1240, 2.6, 8.5],
    [1870, 2.4, 8],
    [2325, 3.9, 11],
    [2640, 2.3, 8],
    [3155, 3.9, 11],
  ],
  0.78
);
export const frost = {
  ...base,
  name: 'Frostbite Pass',
  wild: 'frost',
  look: 'frost',
  distance: 3800,
  grip: 0.86,
  line: profile(3800, [
    [0, 0],
    [100, 0],
    [330, -34],
    [560, 16],
    [800, 48],
    [1010, 2],
    [1230, -40],
    [1460, 0],
    [1660, 0],
    [1880, 42],
    [2080, 6],
    [2290, -38],
    [2510, 12],
    [2740, 46],
    [2980, -8],
    [3220, -36],
    [3500, 0],
    [4500, 0],
  ]),
  rise: (d) => frostClimb(d) + frostJumps(d),
  ground(d, a, side, road) {
    const bank = 0.5 * Math.exp(-(((a - 8) / 0.9) ** 2)) * (d < 25 ? smooth(8, 25, d) : 1);
    // Mountain on the left, open valley on the right.
    const slope = side < 0 ? 0.56 * Math.max(0, a - 13) : -0.34 * Math.max(0, a - 15);
    const cap = side < 0 ? Math.min(46, slope) : Math.max(-26, slope);
    return road + bank + cap * smooth(12, 30, a) + 1.5 * swell(d, a * side, 2) * smooth(11, 34, a);
  },
};

// Lava on both sides. The melt follows the road a little way below it.
export const lavaBridge = [1290, 1500];
const infernoClimb = profile(3400, [
  [0, 0],
  [120, 0],
  [480, 12],
  [820, 6],
  [1180, 21],
  [1620, 21],
  [2000, 9],
  [2360, 24],
  [2760, 8],
  [3100, 18],
  [4200, 18],
]);
const infernoJumps = crests(
  [
    [255, 2.9, 8.5],
    [560, 3.5, 9.5],
    [930, 3.2, 9],
    [1180, 2.8, 8.5],
    [1720, 3.9, 10.5],
    [2090, 3.2, 9],
    [2480, 4.3, 11],
    [2890, 3.3, 9],
  ],
  0.78
);
const LAVA_DROP = 1.55;
export function lavaEdge(d) {
  if (d > lavaBridge[0] - 40 && d < lavaBridge[1] + 40) {
    const near = Math.min(
      smooth(lavaBridge[0] - 40, lavaBridge[0], d),
      smooth(lavaBridge[1] + 40, lavaBridge[1], d)
    );
    return 15 - 8 * near + 1.3 * Math.sin(d / 23) * (1 - near);
  }
  return 15 + 3.2 * Math.sin(d / 47) + 1.3 * Math.sin(d / 19);
}
export const lavaWidth = (d) =>
  22 +
  9 * Math.sin(d / 71 + 1) +
  40 * smooth(lavaBridge[0] - 60, lavaBridge[0], d) * smooth(lavaBridge[1] + 60, lavaBridge[1], d);
export const inferno = {
  ...base,
  name: 'Inferno Ridge',
  wild: 'inferno',
  look: 'inferno',
  distance: 3400,
  line: profile(3400, [
    [0, 0],
    [110, 0],
    [360, 36],
    [600, -20],
    [840, -44],
    [1080, 8],
    [1290, 30],
    [1500, 30],
    [1760, -16],
    [2010, -46],
    [2260, 4],
    [2500, 40],
    [2760, 0],
    [3010, -30],
    [3240, 0],
    [4100, 0],
  ]),
  rise: (d) => infernoClimb(d) + infernoJumps(d),
  ground(d, a, side, road) {
    const edge = lavaEdge(d),
      far = edge + lavaWidth(d);
    const channel = smooth(Math.max(6.2, edge - 2.6), edge + 1.8, a) * (1 - smooth(far - 3, far + 7, a));
    const rocky = 0.7 * swell(d, a * side, side * 2) * smooth(8.5, 13, a);
    const wall = 17 * smooth(far + 2, far + 44, a) * (0.75 + 0.4 * swell(d, a * side, 5));
    const bed = infernoClimb(d) - LAVA_DROP - 1.1;
    return (road + rocky + wall) * (1 - channel) + bed * channel;
  },
};
// Molten rock is a hazard, not scenery: true when a wheel is in the channel.
export const lavaLevel = (d) => infernoClimb(d) - LAVA_DROP;
export function inLava(d, a) {
  const edge = lavaEdge(d);
  return a > edge + 0.4 && a < edge + lavaWidth(d) - 1;
}

export const routes = { salt, arches, frost, inferno };
