import { graphics, race, track } from '../state.js';
import { I, clamp, model, mul } from '../math.js';
import { ball, box, rod } from '../render/mesh.js';
import { sceneTime } from '../render/theme.js';
import { plume } from '../render/vapor.js';
import { center, hill, rand, terrain } from './terrain.js';
import { iceCave, lavaBridge, lavaEdge, lavaLevel, lavaWidth } from './routes.js';
import { paint } from './finish.js';

const TAU = Math.PI * 2;
const CHUNKS = 48;
const flagTones = ['ff4c1f', '12c2b0', 'ffc336', 'ff5f9c'];

// Shared pieces -------------------------------------------------------------

function flagpole(b, d, off, tone, h = 3.4) {
  const p = b.at(d, off);
  b.tube(
    paint('e9e4ea'),
    [
      [p[0], p[1] - 0.4, p[2]],
      [p[0], p[1] + h, p[2]],
    ],
    [0.05, 0.04],
    { sides: 5 }
  );
  // Two-sided pennant with a frozen ripple.
  const cloth = paint(tone),
    top = p[1] + h;
  let a = [p[0], top, p[2]],
    e = [p[0], top - 0.9, p[2]];
  for (let k = 1; k <= 3; k++) {
    const x = p[0] + k * 0.5,
      z = p[2] + Math.sin(k * 2 + d) * 0.13;
    const f = [x, top - k * 0.13, z],
      g = [x, top - 0.9 + k * 0.13, z];
    b.quad(cloth, a, e, g, f);
    b.quad(cloth, f, g, e, a);
    a = f;
    e = g;
  }
}
function tent(b, d, off, tone, size = 3.4) {
  const p = b.at(d, off),
    s = size / 2,
    cloth = paint(tone),
    white = paint('fff4e6');
  const corner = (i, y, k = 1) => [
    p[0] + s * k * [-1, 1, 1, -1][i % 4],
    p[1] + y,
    p[2] + s * k * [1, 1, -1, -1][i % 4],
  ];
  for (let i = 0; i < 4; i++) {
    b.tube(paint('c9c5d2'), [corner(i, -0.3), corner(i, 2.3)], [0.06, 0.06], { sides: 5 });
    b.quad(
      i % 2 ? cloth : white,
      corner(i, 2.3, 1.08),
      corner(i + 1, 2.3, 1.08),
      corner(i + 1, 2.75, 0.55),
      corner(i, 2.75, 0.55)
    );
    b.face(i % 2 ? white : cloth, corner(i, 2.75, 0.55), corner(i + 1, 2.75, 0.55), [p[0], p[1] + 4, p[2]]);
    b.quad(
      cloth,
      corner(i, 1.95, 1.08),
      corner(i + 1, 1.95, 1.08),
      corner(i + 1, 2.3, 1.08),
      corner(i, 2.3, 1.08)
    );
    b.quad(
      cloth,
      corner(i + 1, 1.95, 1.08),
      corner(i, 1.95, 1.08),
      corner(i, 2.3, 1.08),
      corner(i + 1, 2.3, 1.08)
    );
  }
  b.box(paint('5a4a58'), [p[0], p[1], p[2]], size * 0.6, 0.9, 0.8);
}
function boulder(b, d, off, size, tone, mat) {
  const p = b.at(d, off, size * 0.28);
  b.lump(
    paint(tone, mat),
    p,
    size * b.random(0.8, 1.35),
    size * b.random(0.6, 0.95),
    size * b.random(0.8, 1.35),
    {
      rough: 0.2,
    }
  );
}

// Salt Flats ----------------------------------------------------------------

function streamliner(b, d, off, tone) {
  // Land-speed cars parked nose towards the road.
  const p = b.at(d, off, 0.62),
    dir = Math.sign(off);
  const shell = [0.12, 0.42, 0.62, 0.68, 0.64, 0.5, 0.28, 0.12];
  b.tube(
    paint(tone, 'gloss'),
    shell.map((_, i) => [p[0] + dir * (i - 3.5) * 0.95, p[1] + 0.02 * i, p[2]]),
    shell,
    { sides: 12 }
  );
  b.lump(paint('1a2233', 'gloss'), [p[0] - dir * 0.2, p[1] + 0.6, p[2]], 0.75, 0.32, 0.36, {
    rough: 0,
    solid: false,
  });
  for (const x of [-2.2, 1.9])
    for (const z of [-0.62, 0.62])
      b.tube(
        paint('17171c'),
        [
          [p[0] + dir * x, p[1] - 0.22, p[2] + z - 0.1],
          [p[0] + dir * x, p[1] - 0.22, p[2] + z + 0.1],
        ],
        [0.4, 0.4],
        { sides: 12, solid: false }
      );
  b.box(paint('fff4e6', 'gloss'), [p[0] + dir * 2.9, p[1] + 0.2, p[2]], 1, 1.15, 0.08, { solid: false });
}
function saltTree(b, d, off) {
  // The roadside sculpture: a tall pole carrying great coloured spheres.
  const p = b.at(d, off);
  b.tube(
    paint('c9b8a4'),
    [
      [p[0], p[1] - 1, p[2]],
      [p[0], p[1] + 19, p[2]],
    ],
    [1.1, 0.7],
    { sides: 10 }
  );
  const tones = ['e85d3a', '37a99b', 'f0b63c', '8c5fc0', '3f86c9', 'd9527f'];
  tones.forEach((tone, i) => {
    const a = (i * TAU) / 6,
      r = 3.6 + (i % 2) * 1.2,
      y = p[1] + 15 + (i % 3) * 3;
    b.tube(
      paint('c9b8a4'),
      [
        [p[0], y - 2, p[2]],
        [p[0] + r * Math.cos(a), y, p[2] + r * Math.sin(a)],
      ],
      [0.3, 0.2],
      {
        sides: 6,
        solid: false,
      }
    );
    b.lump(paint(tone, 'gloss'), [p[0] + r * Math.cos(a), y, p[2] + r * Math.sin(a)], 2.2, 2.2, 2.2, {
      rough: 0,
      rows: 9,
      sides: 14,
      solid: false,
    });
  });
}
function saltFlats(b) {
  const s = b.start;
  for (const side of [-1, 1])
    flagpole(b, s + 10, side * 8.6, flagTones[(b.id + (side > 0 ? 1 : 0) + 40) % 4]);
  // Low pressure ridges of buckled salt.
  for (let k = 0; k < 7; k++) {
    const side = k % 2 ? 1 : -1,
      d = s + b.random(0, 48),
      off = side * (15 + b.random() ** 1.5 * 85);
    let p = b.at(d, off);
    const turn = b.random(0, TAU);
    for (let j = 0; j < 4; j++) {
      const n = [p[0] + Math.cos(turn + j * 0.3) * 2.2, p[1], p[2] + Math.sin(turn + j * 0.3) * 2.2],
        h = 0.1 + 0.18 * b.random();
      const top = [(p[0] + n[0]) / 2, p[1] + h, (p[2] + n[2]) / 2],
        w = [Math.sin(turn) * 0.6, 0, -Math.cos(turn) * 0.6];
      const l = [top[0] + w[0], p[1] - 0.05, top[2] + w[2]],
        r = [top[0] - w[0], p[1] - 0.05, top[2] - w[2]];
      const crust = paint('faf6f8', 'snow');
      b.face(crust, p, top, l);
      b.face(crust, l, top, n);
      b.face(crust, p, r, top);
      b.face(crust, r, n, top);
      p = n;
    }
  }
  const camp = [180, 1010, 2050, 2960, 3650, 4650].find((d) => d >= s - 40 && d < s + 96);
  if (camp !== undefined) {
    const side = camp % 100 === 10 || camp === 3650 ? -1 : 1;
    const i = Math.round((s - camp) / CHUNKS);
    for (let k = 0; k < 2; k++) {
      const d = s + 10 + k * 22;
      tent(b, d, side * (17 + 5 * b.random()), flagTones[(b.id + k + 40) % 4], 4.2);
      streamliner(b, d + 9, side * (18 + 4 * b.random()), flagTones[(b.id + k + 42 + i) % 4]);
      for (let j = 0; j < 3; j++) {
        const p = b.at(d - 4 + j, side * (14.5 + 0.3 * j));
        b.tube(paint(['ff4c1f', '2b2a3a', '12c2b0'][j]), [p, [p[0], p[1] + 0.95, p[2]]], [0.33, 0.33], {
          sides: 10,
        });
      }
    }
  }
  if (b.owns(1420)) saltTree(b, 1420, 34);
  if (b.owns(3420)) saltTree(b, 3420, -38);
  for (const d of [1000, 2500, 4000]) b.gantry(d, 'banner', '12c2b0');
  b.billboard('dust', 420, -18, 11, 5.5);
  b.billboard('fuel', 1610, 17, 11, 5.5);
  b.billboard('oink', 2330, -17, 11, 5.5);
  b.billboard('speedhogs', 3150, 18, 11, 5.5);
  b.billboard('dust', 4420, 17, 11, 5.5);
}

// Red Rock Arches -----------------------------------------------------------

const red = ['c8693c', 'd98350', 'b95a36', 'd8925f'];
// Distance, half width, height, thickness and lean of each natural arch.
export const archList = [
  [330, 11.5, 13, 2.6, 0.6],
  [640, 13, 17, 3.2, -0.8],
  [1000, 12.5, 13, 2.4, 0.5],
  [1310, 14, 19, 3.6, 0.9],
  [1348, 11.5, 13, 2.6, -0.7],
  [1650, 12, 14, 2.7, 0.4],
  [2000, 13.5, 18, 3.3, -0.9],
  [2620, 12, 15, 2.8, 0.7],
  [2990, 14.5, 21, 3.9, -0.5],
  [3400, 11.5, 14, 2.7, 0.6],
];
function arch(b, d, half, h, r, lean) {
  const x = center(d),
    points = [],
    radii = [];
  const n = 22;
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = Math.PI * (1 - t),
      foot = 1 - Math.sin(a);
    const off = Math.cos(a) * half * (1 + 0.16 * foot);
    const ground = terrain(d, clamp(off, -half, half));
    points.push([
      x + off,
      i === 0 || i === n ? ground - 2 : hill(d) * (1 - foot) + ground * foot + h * Math.sin(a) ** 0.72,
      -d + lean * 3 * Math.sin(a),
    ]);
    radii.push(r * (0.72 + 0.62 * foot ** 1.4 + 0.1 * wobble(i, d)));
  }
  b.tube(paint(red[Math.round(d) % 4], 'stone'), points, radii, { sides: 15, rough: 0.13 });
}
const wobble = (i, k) => Math.sin(i * 2.4 + k) * 0.6 + Math.sin(i * 5.1 + k * 0.3) * 0.4;
function hoodoo(b, d, off, h, r, tone) {
  const p = b.at(d, off),
    n = 15,
    points = [],
    radii = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    points.push([
      p[0] + 0.3 * r * Math.sin(i / 2 + d),
      p[1] - 1 + (h + 1) * t,
      p[2] + 0.3 * r * Math.cos(i * 0.7 + d),
    ]);
    const neck = 1.25 - 0.75 * t + 0.2 * Math.sin(i * 1.4 + d);
    radii.push(r * (i >= n - 2 ? 1.15 - (i === n ? 0.35 : 0) : neck));
  }
  b.tube(paint(tone, 'stone'), points, radii, { sides: 12, rough: 0.15 });
}
function mesa(b, d, off, h, r, tone) {
  const p = b.at(d, off);
  const steps = [
    [-6, 1.6],
    [h * 0.16, 1.32],
    [h * 0.3, 1.08],
    [h * 0.34, 0.98],
    [h * 0.62, 0.94],
    [h * 0.65, 0.86],
    [h * 0.96, 0.82],
    [h, 0.74],
  ];
  b.tube(
    paint(tone, 'stone'),
    steps.map(([y]) => [p[0], p[1] + y, p[2]]),
    steps.map(([, k]) => k * r),
    { sides: 17, rough: 0.12, solid: Math.abs(off) - 1.7 * r < 70 }
  );
}
function cactus(b, d, off, h) {
  const p = b.at(d, off),
    green = paint('5c7a4a', 'leaf');
  b.tube(
    green,
    [
      [p[0], p[1] - 0.3, p[2]],
      [p[0], p[1] + h, p[2]],
      [p[0], p[1] + h + 0.2, p[2]],
    ],
    [0.24, 0.23, 0.06],
    { sides: 9 }
  );
  for (const side of [-1, 1]) {
    const y = p[1] + h * (side > 0 ? 0.45 : 0.58),
      x = p[0] + side * 0.7;
    b.tube(
      green,
      [
        [p[0], y, p[2]],
        [x, y + 0.08, p[2]],
        [x, y + h * 0.3, p[2]],
        [x, y + h * 0.3 + 0.13, p[2]],
      ],
      [0.14, 0.16, 0.15, 0.04],
      {
        sides: 7,
        solid: false,
      }
    );
  }
}
// Slot canyon: walls close in on both sides between these distances.
const narrows = [2185, 2405];
function canyonWall(b, side) {
  const step = 8;
  for (let d = b.start; d < b.start + CHUNKS; d += step) {
    if (d < narrows[0] || d >= narrows[1]) continue;
    const open = (t) => clamp(Math.min(t - narrows[0], narrows[1] - t) / 46, 0, 1);
    const off = (t, k) => side * (11.6 + 9 * (1 - open(t)) + k + 1.3 * wobble(t / 9, side));
    const top = (t) => 5 + 14 * open(t) + 2.2 * wobble(t / 13, side * 3);
    // Lower face leans out over the verge, as slot canyons do.
    const profile = [
      [0, -2],
      [0.4, 0.2],
      [-0.5, 0.45],
      [0.7, 0.7],
      [2.4, 1],
      [14, 1.04],
    ];
    const pt = (t, [k, y]) => {
      const o = off(t, k);
      return [center(t) + o, hill(t) + (y < 0 ? y : y * top(t)), -t];
    };
    for (let e = d; e < d + step; e += 2)
      for (let i = 1; i < profile.length; i++) {
        const q = [
          pt(e, profile[i - 1]),
          pt(e, profile[i]),
          pt(e + 2, profile[i]),
          pt(e + 2, profile[i - 1]),
        ];
        b.quad(paint(red[(i + 1) % 2], 'stone'), ...(side > 0 ? q : q.reverse()));
      }
    for (const y of [0.5, 2.6, 5]) {
      const w = (t) => [center(t) + off(t, 1.7), hill(t) + y, -t];
      b.capsule(w(d), w(d + step), 1.5);
    }
  }
}
function redRock(b) {
  const s = b.start,
    inside = s + 48 > narrows[0] - 12 && s < narrows[1] + 12;
  for (const a of archList) if (b.owns(a[0])) arch(b, ...a);
  for (const side of [-1, 1]) {
    canyonWall(b, side);
    for (let k = 0; k < 3; k++) {
      const d = s + b.random(0, 48),
        off = side * (17 + b.random() * 30),
        h = b.random(4, 13),
        r = b.random(0.9, 2);
      if (b.random() < 0.55 && !inside) hoodoo(b, d, off, h, r, red[k]);
    }
    for (let k = 0; k < 4; k++) {
      const d = s + b.random(0, 48),
        off = side * (12 + b.random() * 34),
        kind = b.random(),
        size = b.random(0.5, 1.7);
      if (inside) continue;
      if (kind < 0.42) boulder(b, d, off, size, red[(k + 1) % 4], 'stone');
      else if (kind < 0.62) cactus(b, d, off, 2 + size);
      else {
        const p = b.at(d, off, size * 0.24);
        b.lump(paint(kind > 0.8 ? '7c8a52' : '98905a', 'leaf'), p, size * 0.8, size * 0.5, size * 0.8, {
          solid: false,
          rough: 0.3,
        });
      }
    }
    if ((b.id + (side > 0 ? 1 : 0)) % 2 === 0)
      mesa(
        b,
        s + b.random(10, 38),
        side * b.random(85, 150),
        b.random(26, 58),
        b.random(16, 30),
        red[(b.id + 40) % 4]
      );
  }
  // One rock that should have fallen over a long time ago.
  if (b.owns(1880)) {
    hoodoo(b, 1880, 21, 9, 1.5, red[2]);
    b.lump(paint(red[0], 'stone'), b.at(1880, 21, 12.4), 4.2, 3.7, 4.6, { rough: 0.12, rows: 9, sides: 13 });
  }
  b.billboard('dust', 175, 16);
  b.billboard('oink', 1210, -16);
  b.billboard('fuel', 1735, 16);
  b.billboard('speedhogs', 2790, -16.5);
  b.chevrons();
}

// Frostbite Pass ------------------------------------------------------------

const snow = paint('eef5ff', 'snow');
function pine(b, d, off, h) {
  const p = b.at(d, off),
    lean = 0.02 * h * Math.sin(d);
  b.tube(
    paint('4b3a35'),
    [
      [p[0], p[1] - 0.5, p[2]],
      [p[0], p[1] + h * 0.3, p[2]],
    ],
    [0.045 * h, 0.035 * h],
    { sides: 6 }
  );
  if (b.solidsOnly) return;
  const tone = paint(['2b5a50', '356557', '24504b'][Math.round(d * 7) % 3], 'leaf'),
    sides = 9;
  for (let t = 0; t < 4; t++) {
    const y = p[1] + h * (0.14 + t * 0.2),
      r = h * (0.27 - t * 0.052),
      top = h * (0.33 - t * 0.02),
      x = p[0] + lean * t;
    const ring = (k, scale, up) => {
      const a = (k * TAU) / sides + t * 0.7,
        q = r * scale * (k % 2 ? 1 : 0.82);
      return [x + q * Math.cos(a), y + up - (k % 2 ? 0.035 * h * scale : 0), p[2] - q * Math.sin(a)];
    };
    for (let k = 0; k < sides; k++) {
      b.face(tone, ring(k, 1, 0), ring(k + 1, 1, 0), [x, y + top, p[2]]);
      b.face(tone, ring(k + 1, 1, 0), ring(k, 1, 0), [x, y + 0.02 * h, p[2]]);
      // Snow lies on the outer half of every other bough.
      if ((k + t) % 2)
        b.quad(
          snow,
          ring(k, 0.93, 0.045 * h),
          ring(k + 1, 0.93, 0.045 * h),
          ring(k + 1, 0.42, top * 0.66),
          ring(k, 0.42, top * 0.66)
        );
    }
  }
}
function chalet(b, d, off, tone) {
  const p = b.at(d, off),
    w = 8,
    l = 9,
    h = 4.4,
    y = Math.max(p[1], terrain(d, off - 4), terrain(d, off + 4)) - 0.3;
  const wood = paint(tone),
    stone = paint('77727c'),
    warm = paint('ffad4f', 'neon');
  b.box(stone, [p[0], y - 4, p[2]], w + 0.5, 4.8, l + 0.5);
  b.box(wood, [p[0], y + 0.8, p[2]], w, h, l);
  const ridge = y + h + 4.4,
    eave = y + h + 0.3;
  for (const s of [-1, 1]) {
    const a = [p[0] + s * 5.4, eave, p[2] + 5.4],
      c = [p[0] + s * 5.4, eave, p[2] - 5.4],
      e = [p[0], ridge, p[2] - 5.4],
      f = [p[0], ridge, p[2] + 5.4];
    const lift = (q) => [q[0], q[1] + 0.45, q[2]];
    const q = [a, c, e, f];
    b.quad(snow, ...(s > 0 ? q.map(lift) : q.map(lift).reverse()));
    b.quad(wood, ...(s > 0 ? q.reverse() : q));
    for (const [u, v] of [
      [a, c],
      [a, f],
      [c, e],
    ]) {
      b.quad(snow, u, v, lift(v), lift(u));
      b.quad(snow, lift(u), lift(v), v, u);
    }
    b.face(
      wood,
      [p[0] - 4, eave + 0.8, p[2] + s * 4.5],
      [p[0] + 4, eave + 0.8, p[2] + s * 4.5],
      [p[0], ridge - 0.4, p[2] + s * 4.5]
    );
    b.face(
      wood,
      [p[0] + 4, eave + 0.8, p[2] + s * 4.5],
      [p[0] - 4, eave + 0.8, p[2] + s * 4.5],
      [p[0], ridge - 0.4, p[2] + s * 4.5]
    );
  }
  for (const [x, z, a, c] of [
    [-2.2, 4.52, 1.3, 0.06],
    [2.2, 4.52, 1.3, 0.06],
    [-Math.sign(off) * 4.02, 2, 0.06, 1.4],
    [-Math.sign(off) * 4.02, -2, 0.06, 1.4],
  ])
    b.box(warm, [p[0] + x, y + 2.4, p[2] + z], a, 1.35, c, { solid: false });
  b.box(warm, [p[0], y + 6, p[2] + 4.53], 0.9, 1, 0.06, { solid: false });
  b.box(stone, [p[0] + 2.4, y + 5, p[2] - 2], 1, 4.6, 1, { solid: false });
  b.box(snow, [p[0] + 2.4, y + 9.6, p[2] - 2], 1.2, 0.3, 1.2, { solid: false });
}
function snowman(b, d, off) {
  const p = b.at(d, off);
  for (const [y, r] of [
    [0.55, 0.75],
    [1.5, 0.55],
    [2.25, 0.4],
  ])
    b.lump(snow, [p[0], p[1] + y, p[2]], r, r, r, { rough: 0.03, rows: 8, sides: 12 });
  // Pink snout and ears: the locals build them to look like Salty.
  b.tube(
    paint('ff8fae'),
    [
      [p[0], p[1] + 2.2, p[2] + 0.34],
      [p[0], p[1] + 2.18, p[2] + 0.56],
    ],
    [0.17, 0.15],
    { sides: 10, solid: false }
  );
  for (const s of [-1, 1]) {
    b.tube(
      paint('ff8fae'),
      [
        [p[0] + s * 0.22, p[1] + 2.5, p[2]],
        [p[0] + s * 0.36, p[1] + 2.88, p[2] + 0.08],
      ],
      [0.14, 0.02],
      { sides: 5, solid: false }
    );
    b.lump(paint('1b1a22'), [p[0] + s * 0.16, p[1] + 2.38, p[2] + 0.35], 0.055, 0.07, 0.04, {
      rough: 0,
      solid: false,
    });
  }
  b.tube(
    paint('12c2b0'),
    [
      [p[0], p[1] + 1.88, p[2]],
      [p[0], p[1] + 2.0, p[2]],
    ],
    [0.42, 0.42],
    { sides: 12, solid: false }
  );
}
function crystal(b, p, h, r, tone, mat = 'gloss', tilt = [0, 0]) {
  const tip = [p[0] + tilt[0] * h, p[1] + h, p[2] + tilt[1] * h],
    mid = p.map((v, i) => v + (tip[i] - v) * 0.72);
  b.tube(paint(tone, mat), [p, mid, tip], [r * 0.8, r, 0.02], { sides: 6 });
}
function cave(b) {
  const [from, to] = iceCave;
  const ice = [paint('8cc4ee', 'gloss'), paint('6fa9dc', 'gloss')];
  const rib = (t) => {
    const x = center(t),
      y = hill(t),
      open = 1 + 0.16 * Math.exp(-Math.min(t - from, to - t) / 7);
    return Array.from({ length: 13 }, (_, i) => {
      const a = (Math.PI * i) / 12,
        r = open * (1 + 0.05 * wobble(i * 1.7, t / 3));
      return [x + 11.4 * r * Math.cos(a), y - 1.2 + 10.4 * r * Math.sin(a) ** 0.8, -t];
    });
  };
  for (let d = Math.max(from, b.start); d < Math.min(to, b.start + CHUNKS); d += 3) {
    const a = rib(d),
      c = rib(Math.min(to, d + 3));
    for (let i = 0; i < 12; i++) {
      b.quad(ice[(i + Math.round(d / 3)) % 2], a[i], c[i], c[i + 1], a[i + 1]);
      // The mountain over the cave, seen from outside.
      const out = (p, t) => [
        center(t) + (p[0] - center(t)) * 1.5,
        hill(t) - 1.2 + (p[1] - hill(t) + 1.2) * 1.5,
        p[2],
      ];
      b.quad(
        snow,
        out(a[i + 1], d),
        out(c[i + 1], Math.min(to, d + 3)),
        out(c[i], Math.min(to, d + 3)),
        out(a[i], d)
      );
    }
    for (const side of [-1, 1])
      for (const [off, y, r] of [
        [11.7, 1, 1.5],
        [11.3, 4.4, 1.5],
      ]) {
        const q = (t) => [center(t) + side * off, hill(t) + y, -t];
        b.capsule(q(d), q(Math.min(to, d + 3)), r);
      }
    // Icicles, and glowing crystals along the walls.
    const x = b.random(-7, 7),
      len = b.random(0.7, 2.4);
    const top = hill(d) - 1.6 + 10.4 * Math.sqrt(Math.max(0.1, 1 - (x / 11.4) ** 2));
    b.tube(
      paint('cfe9ff', 'gloss'),
      [
        [center(d) + x, top, -d],
        [center(d) + x, top - len, -d],
      ],
      [0.28, 0.02],
      { sides: 6, solid: false }
    );
    const side = b.random() < 0.5 ? -1 : 1,
      p = [center(d) + side * 9.9, hill(d) - 0.2, -d];
    const tone = b.random() < 0.6 ? '39d6ff' : '9a7bff';
    if (Math.round(d) % 2) crystal(b, p, b.random(0.9, 2.3), 0.3, tone, 'neon', [-side * 0.25, 0.1]);
  }
  // Snowy brow around each mouth.
  for (const [t, way] of [
    [from, 1],
    [to, -1],
  ]) {
    if (!b.owns(t)) continue;
    const inner = rib(t);
    for (let i = 0; i < 12; i++) {
      const grow = (p, k, z) => [
        center(t) + (p[0] - center(t)) * k,
        hill(t) - 1.2 + (p[1] - hill(t) + 1.2) * k,
        p[2] - way * z,
      ];
      const q = [
        grow(inner[i], 1, 0),
        grow(inner[i + 1], 1, 0),
        grow(inner[i + 1], 1.5, 4),
        grow(inner[i], 1.5, 4),
      ];
      b.quad(snow, ...q);
      b.quad(snow, ...q.reverse());
    }
  }
}
// The chairlift climbs beside the first half of the course.
const lift = { from: 130, to: 1390, gap: 60, off: 19 };
const liftTop = (d) => hill(d) + 9.5;
function frostbite(b) {
  const s = b.start,
    [from, to] = iceCave;
  cave(b);
  const inCave = (d) => d > from - 6 && d < to + 6;
  for (const side of [-1, 1])
    for (let k = 0; k < 10; k++) {
      const d = s + b.random(0, 48),
        near = k < 4,
        off = side * (near ? 13.5 + b.random() * 14 : 28 + b.random() * 62),
        h = b.random(5, 12),
        kind = b.random();
      const lane = side > 0 && d > lift.from - 10 && d < lift.to + 10 && Math.abs(off - lift.off) < 4;
      const house = chalets.some(
        ([t, o]) => Math.abs(d - t) < 11 && Math.sign(o) === side && Math.abs(off) < 40
      );
      if (lane || house || inCave(d) || d < 30) continue;
      if (kind < 0.88) pine(b, d, off, h);
      else boulder(b, d, off, 1.4, '77809a', 'stone');
    }
  for (const [d, off, tone] of chalets) if (b.owns(d)) chalet(b, d, off, tone);
  for (const [d, off] of [
    [70, -11.5],
    [842, 12],
    [1705, -11.5],
    [2420, 11.5],
    [3440, -11.5],
  ])
    if (b.owns(d)) snowman(b, d, off);
  for (let d = lift.from; d <= lift.to; d += lift.gap) {
    if (!b.owns(d)) continue;
    const p = b.at(d, lift.off),
      top = liftTop(d),
      steel = paint('4d5a70', 'gloss');
    b.tube(
      steel,
      [
        [p[0], p[1] - 1, p[2]],
        [p[0], top, p[2]],
      ],
      [0.3, 0.22],
      { sides: 8 }
    );
    b.box(steel, [p[0], top - 0.1, p[2]], 4.6, 0.25, 0.3);
  }
  // Marker poles show the edge of the road in the snow.
  for (const side of [-1, 1])
    for (let k = 0; k < 2; k++) {
      const d = s + 4 + k * 24;
      if (inCave(d)) continue;
      const p = b.at(d, side * 7.4);
      b.box(paint('ff5a2a'), [p[0], p[1], p[2]], 0.09, 1.35, 0.09, { solid: false });
      b.box(paint('ffd23a', 'neon'), [p[0], p[1] + 1.35, p[2]], 0.12, 0.2, 0.12, { solid: false });
    }
  b.billboard('oink', 455, -15.5);
  b.billboard('fuel', 1120, -16);
  b.billboard('dust', 2140, 15.5);
  b.billboard('speedhogs', 3040, 15.5);
  b.chevrons();
}
const chalets = [
  [100, -24, '8a4f37'],
  [205, -22, '6f4634'],
  [742, -25, '94573a'],
  [1012, -24, '6f4634'],
  [1985, -24, '8a4f37'],
  [2465, 22, '94573a'],
  [2930, -23, '6f4634'],
  [3480, 21, '8a4f37'],
  [3560, -23, '94573a'],
];

// Inferno Ridge -------------------------------------------------------------

const ash = ['40363d', '4b4046', '352d34'];
const falls = [
  [420, 1],
  [760, -1],
  [1100, 1],
  [1610, -1],
  [1930, 1],
  [2300, -1],
  [2640, 1],
  [3060, -1],
];
const melt = paint('ff6a1a', 'lava');
function infernoRidge(b) {
  const s = b.start;
  for (const side of [-1, 1]) {
    // The river of lava.
    for (let d = s; d < s + CHUNKS; d += 4) {
      const pt = (t, k) => {
        const e = lavaEdge(t) - 0.8,
          off = side * (e + (lavaWidth(t) + 4) * k);
        return [center(t) + off, lavaLevel(t), -t];
      };
      for (let j = 0; j < 4; j++) {
        const q = [pt(d, j / 4), pt(d, (j + 1) / 4), pt(d + 4, (j + 1) / 4), pt(d + 4, j / 4)];
        b.quad(melt, ...(side > 0 ? q : q.reverse()));
      }
    }
    // Basalt columns stand on the far shore, with shards beside the road.
    for (let k = 0; k < 5; k++) {
      const d = s + b.random(0, 48),
        far = lavaEdge(d) + lavaWidth(d) + 6 + b.random() * 26,
        h = b.random(5, 17);
      const p = b.at(d, side * far);
      for (let j = 0; j < 3; j++) {
        const a = j * 2.1 + d,
          r = 1.5 + 0.5 * Math.sin(j + d);
        b.tube(
          paint(ash[j], 'basalt'),
          [
            [p[0] + 2.4 * Math.cos(a), p[1] - 2, p[2] + 2.4 * Math.sin(a)],
            [p[0] + 2.4 * Math.cos(a), p[1] + h * (1 - 0.24 * j), p[2] + 2.4 * Math.sin(a)],
          ],
          [r, r],
          { sides: 6, solid: j === 0 }
        );
      }
    }
    for (let k = 0; k < 3; k++) {
      const d = s + b.random(0, 48),
        room = lavaEdge(d) - 11.5,
        off = side * (10.2 + b.random() * Math.max(0, room)),
        h = b.random(1, 3.4),
        kind = b.random();
      if (room < 0.8 || d < 40) continue;
      if (kind < 0.45) {
        for (let j = 0; j < 3; j++) {
          const p = b.at(d + j * 0.7, off + side * 0.35 * j, -0.3);
          crystal(b, p, h * (1 - 0.2 * j), 0.34, '1a1722', 'gloss', [side * (0.1 + 0.14 * j), 0.2 - 0.2 * j]);
        }
      } else if (kind < 0.8) boulder(b, d, off, 0.55 + h * 0.18, ash[k], 'basalt');
      else deadTree(b, d, off, 2.6 + h);
    }
  }
  for (const [d, side] of falls) if (b.owns(d)) lavaFall(b, d, side);
  for (const [d, half, h] of [
    [300, 10.4, 12],
    [1060, 10.6, 13],
    [1860, 10.6, 13],
    [2400, 10.4, 12],
    [2960, 10.6, 14],
  ])
    if (b.owns(d)) ribs(b, d, half, h);
  // Iron posts and chains guard the crossing.
  const [from, to] = lavaBridge;
  for (let d = Math.max(from, s - (s % 6)); d <= to; d += 6) {
    if (!b.owns(d)) continue;
    for (const side of [-1, 1]) {
      const post = (t) => [center(t) + side * 6.5, hill(t), -t];
      const p = post(d),
        iron = paint('2a2731', 'gloss');
      b.box(iron, [p[0], p[1] - 1, p[2]], 0.34, 2.15, 0.34);
      b.box(paint('ff8a2a', 'neon'), [p[0], p[1] + 1.15, p[2]], 0.24, 0.2, 0.24, { solid: false });
      if (d + 6 > to) continue;
      const q = post(d + 6);
      for (const [a, c] of [
        [0, 0.5],
        [0.5, 1],
      ]) {
        const chain = (t) => [
          p[0] + (q[0] - p[0]) * t,
          p[1] + (q[1] - p[1]) * t + 0.95 - 0.34 * Math.sin(Math.PI * t),
          p[2] + (q[2] - p[2]) * t,
        ];
        b.tube(iron, [chain(a), chain(c)], [0.055, 0.055], { sides: 5 });
      }
    }
  }
  b.billboard('fuel', 200, 11.6, 6.4, 3.2);
  b.billboard('oink', 1235, -11.4, 5.6, 2.8);
  b.billboard('dust', 2200, 11.4, 6, 3);
  b.chevrons();
}
function deadTree(b, d, off, h) {
  const p = b.at(d, off),
    char = paint('1d181d');
  b.tube(
    char,
    [
      [p[0], p[1] - 0.4, p[2]],
      [p[0] + 0.14 * h, p[1] + h, p[2]],
    ],
    [0.17, 0.04],
    { sides: 6 }
  );
  for (let k = 0; k < 4; k++) {
    const t = 0.4 + k * 0.15,
      a = k * 2.3 + d,
      l = h * 0.34;
    const q = [p[0] + 0.14 * h * t, p[1] + h * t, p[2]];
    b.tube(char, [q, [q[0] + l * Math.cos(a), q[1] + l * 0.7, q[2] + l * Math.sin(a)]], [0.07, 0.015], {
      sides: 4,
      solid: false,
    });
  }
}
function lavaFall(b, d, side) {
  const far = lavaEdge(d) + lavaWidth(d) + 3,
    x = center(d),
    base = lavaLevel(d);
  const top = 21;
  // A shoulder of rock with the melt pouring over its lip.
  for (const [k, w] of [
    [-9, 6],
    [0, 7],
    [9, 6],
  ]) {
    const p = [x + side * (far + 8), base - 2, -d + k];
    b.tube(
      paint(ash[Math.abs(k) % 3], 'basalt'),
      [p, [p[0], base + top * 0.6, p[2]], [p[0] + side, base + top + (k ? 4 : -0.6), p[2]]],
      [w + 1.5, w, w * 0.8],
      {
        sides: 9,
        rough: 0.13,
      }
    );
  }
  const lip = [
    [9, top],
    [2.4, top - 0.6],
    [0.6, top - 3],
    [-0.4, 0],
    [-1.6, -0.6],
  ];
  for (let i = 1; i < lip.length; i++)
    for (let j = 0; j < 4; j++) {
      const pt = ([o, y], k) => [
        x + side * (far + o),
        base + y,
        -d + (k - 2) * (1.7 + 0.12 * (top - y) * 0.4),
      ];
      const q = [pt(lip[i - 1], j), pt(lip[i - 1], j + 1), pt(lip[i], j + 1), pt(lip[i], j)];
      b.quad(melt, ...q);
      b.quad(melt, ...q.reverse());
    }
}
function ribs(b, d, half, h) {
  // Black glass tusks that almost meet over the road.
  for (const side of [-1, 1])
    for (let j = 0; j < 2; j++) {
      const t = d + j * 9,
        points = [],
        radii = [];
      for (let i = 0; i <= 7; i++) {
        const a = (i / 7) * 1.36;
        points.push([
          center(t) + side * (half * Math.cos(a) + 0.6),
          terrain(t, side * half) - 1 + h * Math.sin(a),
          -t,
        ]);
        radii.push(1.25 * (1 - i / 7) ** 0.8 + 0.03);
      }
      b.tube(paint('1c1924', 'gloss'), points, radii, { sides: 7, rough: 0.05 });
    }
}

const recipes = { salt: saltFlats, arches: redRock, frost: frostbite, inferno: infernoRidge };
export function decorate(b) {
  if (b.start > -100) recipes[track.course.wild](b);
  b.gantry(26);
  b.gantry(track.length);
}

// Moving scenery ------------------------------------------------------------

function pigBalloon(x, y, z, size, turn, tone) {
  // Salty, forty feet tall and full of hot air.
  const m = mul(model(x, y, z, 1, 1, 1, turn), model(0, 0, 0, size, size, size));
  ball(m, tone, 0, 0, 0, 1, 1.08, 1);
  ball(m, tone, 0, -0.55, 0, 0.72, 0.72, 0.72);
  ball(m, 'ff9dbb', 0, -0.08, 0.93, 0.36, 0.27, 0.24);
  for (const s of [-1, 1]) {
    ball(m, 'b3456f', s * 0.13, -0.08, 1.15, 0.055, 0.09, 0.04);
    ball(m, '2b2233', s * 0.33, 0.28, 0.84, 0.25, 0.23, 0.14);
    ball(m, 'ffb02e', s * 0.33, 0.28, 0.9, 0.19, 0.17, 0.12);
    ball(m, tone, s * 0.62, 0.88, 0.1, 0.24, 0.36, 0.1, 0, -s * 0.6);
    ball(m, 'fff4e0', s * 0.3, -0.33, 0.86, 0.06, 0.17, 0.06, 0, s * 0.3);
    rod(m, '5b4a44', [s * 0.2, -1.2, 0.2], [s * 0.13, -1.75, 0.13], 0.012);
    rod(m, '5b4a44', [s * 0.2, -1.2, -0.2], [s * 0.13, -1.75, -0.13], 0.012);
  }
  ball(m, '3a2a2c', 0, 0.62, 0, 0.93, 0.6, 0.93);
  box(m, '3a2a2c', 0, 0.62, 0.86, 1, 0.07, 0.45, 0, 0, 0.18);
  box(m, '8a5a3a', 0, -1.86, 0, 0.32, 0.26, 0.32);
}
const balloons = [
  [330, 62, 34, 10],
  [900, -85, 46, 12],
  [1330, 40, 27, 8],
  [1900, 92, 52, 13],
  [2480, -58, 33, 10],
  [3080, 75, 44, 12],
  [3700, -70, 36, 11],
  [4300, 55, 31, 9],
  [4950, -48, 28, 9],
];
const show = (at, d, reverse, ahead = 440, back = 60) => {
  const gap = (at - d) * (reverse ? -1 : 1);
  return gap > -back && gap < ahead;
};
export function actors(d, reverse) {
  const time = sceneTime(),
    kind = track.course.wild,
    shadow = graphics.shadowPass;
  if (kind === 'salt' && !shadow)
    balloons.forEach(([at, off, up, size], i) => {
      if (show(at, d, reverse))
        pigBalloon(
          center(at) + off + 5 * Math.sin(time * 0.07 + i),
          up + 1.4 * Math.sin(time * 0.4 + i),
          -at,
          size,
          -Math.sign(off) * 0.55 + 0.2 * Math.sin(time * 0.13 + i),
          ['ff8fb3', 'ff7a5c', 'ffb14a'][i % 3]
        );
    });
  if (kind === 'arches')
    for (let i = Math.floor(d / 70) - 1; i < Math.floor(d / 70) + 5; i++) {
      // Tumbleweed crosses the road in the evening wind.
      if (rand(i) > 0.55) continue;
      const t = i * 70 + rand(i + 9) * 40,
        run = ((time * (2.4 + rand(i + 3)) + rand(i + 5) * 60) % 60) - 30,
        size = 0.42 + 0.2 * rand(i + 7);
      const hop = Math.abs(Math.sin(time * 3 + i)) * 0.4;
      ball(I, '8f7444', center(t) + run, terrain(t, run) + size + hop, -t, size, size, size, 0, -time * 5);
    }
  if (kind === 'frost') {
    const gap = 21,
      first = Math.max(lift.from, d - (shadow ? 40 : 70)),
      last = Math.min(lift.to, d + (shadow ? 90 : 330));
    if (last > first) {
      const on = (t, k) => [
        center(t) + lift.off + k * 2.1,
        liftTop(t) + 0.1 - 0.5 * Math.sin((Math.PI * ((t - lift.from) % lift.gap)) / lift.gap),
        -t,
      ];
      if (!shadow)
        for (let t = Math.floor((first - lift.from) / 20) * 20 + lift.from; t < last; t += 20)
          for (const k of [-1, 1]) if (t + 20 <= lift.to) rod(I, '39435a', on(t, k), on(t + 20, k), 0.035);
      for (const k of [-1, 1]) {
        const move = (((time * 2.6 * k) % gap) + gap) % gap;
        for (let t = Math.floor((first - move) / gap) * gap + move; t < last; t += gap) {
          if (t < first || t > last) continue;
          const [x, y, z] = on(t, k),
            m = model(x, y, z, 1, 1, 1, 0, 0.05 * Math.sin(time * 1.3 + t));
          const tone = Math.round((t - move) / gap) % 2 ? 'ff5a3a' : '16b8a8';
          box(m, '39435a', 0, -0.95, 0, 0.07, 1.9, 0.07);
          box(m, tone, 0, -2.45, 0, 1.6, 0.12, 0.55);
          box(m, tone, 0, -2.1, k * 0.27, 1.6, 0.65, 0.08);
          if (Math.round((t - move) / gap) % 3 === 0) {
            // Off-duty hog enjoying the view.
            ball(m, '2f7f8c', 0.2, -2.02, -k * 0.02, 0.26, 0.36, 0.22);
            ball(m, 'ff9dbb', 0.2, -1.52, 0, 0.21, 0.21, 0.21);
            ball(m, 'ff7ea3', 0.2, -1.56, -k * 0.2, 0.09, 0.07, 0.06);
          }
        }
      }
    }
  }
  if (kind === 'inferno' && !shadow && race.p?.cooking > 0) {
    const p = race.p;
    for (let j = 0; j < 7; j++) {
      const age = (time * 1.7 + j / 7) % 1;
      plume(
        center(p.d) + p.x + Math.sin(j * 4) * 0.7,
        p.alt + 0.2,
        -p.d + Math.cos(j * 3) * 0.8,
        1.1,
        2,
        age,
        1 - age,
        0.75,
        j
      );
    }
  }
  if (kind === 'inferno' && !shadow)
    for (let i = Math.floor(d / 85) - 1; i < Math.floor(d / 85) + 5; i++) {
      // Lava fountains burst out of the river on their own clocks.
      const t = i * 85 + rand(i + 60) * 50;
      if (t < 60 || !show(t, d, reverse, 380, 30)) continue;
      const side = rand(i + 61) < 0.5 ? -1 : 1,
        off = side * (lavaEdge(t) + 5 + rand(i + 62) * 7),
        x = center(t) + off,
        y = lavaLevel(t);
      const phase = (time * 0.42 + rand(i + 63)) % 1;
      if (phase > 0.72) continue;
      for (let j = 0; j < 16; j++) {
        const age = phase * 3.2 - (j % 8) * 0.13;
        if (age < 0 || age > 1.75) continue;
        const a = j * 2.4 + i,
          v = 1.1 + 1.7 * rand(j + i * 3),
          up = 7.6 + 3 * rand(j * 7 + i);
        const h = up * age - 5.4 * age * age;
        if (h < -0.3) continue;
        const size = 0.4 * (1 - age * 0.35);
        ball(
          I,
          j % 3 ? 'ff8c24' : 'fff0a2',
          x + v * age * Math.cos(a),
          y + h,
          -t + v * age * Math.sin(a),
          size,
          size * 1.3,
          size
        );
      }
    }
}
