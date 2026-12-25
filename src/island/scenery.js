import { waterfront } from './harbour.js';
import { addLandmarks } from './landmarks.js';
import { batch } from './geometry.js';
import { sea, airpark, yard } from './network.js';
import { ids, colors, spawnAt, typeFor } from './trips.js';
import { stuntRamps } from './ramps.js';
import { clamp } from '../math.js';

export const sector = 192;
const key = (i, j) => i * 128 + j;
const white = 'fff4d8',
  ink = '22314d',
  red = 'ed4933',
  turquoise = '04cabd',
  lemon = 'ffcb2e';
const random = (n) => {
  const x = Math.sin(n * 12.982 + 133) * 47935.187;
  return x - Math.floor(x);
};

// Static scenery lives in sectors, independently of visual terrain LOD. The
// solid proxies are available even when the renderer has evicted a sector.
export function districts(map) {
  const rotors = [],
    groups = new Map(),
    solids = new Map();
  function group(x, d) {
    const i = Math.floor(x / sector),
      j = Math.floor(d / sector),
      k = key(i, j);
    if (!groups.has(k)) groups.set(k, { i, j, props: [], trees: [] });
    return groups.get(k);
  }
  function prop(x, d, build, range = 1150) {
    group(x, d).props.push({ build, range });
  }
  function solid(x, d, y, w, l, h) {
    const k = key(Math.floor(x / sector), Math.floor(d / sector));
    if (!solids.has(k)) solids.set(k, []);
    solids.get(k).push({ x, d, y, w: w / 2, l: l / 2, h });
  }
  function visit(x, d, check, r = 3) {
    for (let i = Math.floor((x - r - 40) / sector); i <= Math.floor((x + r + 40) / sector); i++) {
      for (let j = Math.floor((d - r - 40) / sector); j <= Math.floor((d + r + 40) / sector); j++) {
        const shapes = solids.get(key(i, j));
        if (!shapes) continue;
        for (const ob of shapes) {
          if (Math.abs(x - ob.x) > ob.w + r + 1 || Math.abs(d - ob.d) > ob.l + r + 1) continue;
          if (!check) return true;
          const radius = Math.min(0.84, ob.w, ob.l);
          const sx = clamp(x, ob.x - ob.w + radius, ob.x + ob.w - radius);
          const sd = clamp(d, ob.d - ob.l + radius, ob.d + ob.l - radius);
          for (let y = ob.y; y < ob.y + Math.min(ob.h, 14); y += radius * 1.4) check([sx, y, -sd, radius]);
        }
      }
    }
  }
  function tree(x, d, y, h, kind) {
    group(x, d).trees.push({ x, d, y, h, kind });
    solid(x, d, y, h * 0.061, h * 0.061, h * 0.7);
  }
  function building(x, d, width, depth, h, c, kind = 7) {
    const y = map.grade(x, d) - 3;
    solid(x, d, y, width, depth, h + 3);
    prop(
      x,
      d,
      ({ box }, detail) => {
        box(x, d, y, width, depth, h + 3, c, kind);
        box(x, d, y + h + 3, width + 1, depth + 1, 1.4, white);
        if (detail && h > 25) {
          box(x, d, y + h + 4.4, width * 0.68, depth * 0.6, h * 0.1, ink, 7);
          box(x + width * 0.3, d, y + h + 4, 0.36, 0.36, 9, 'cc6455');
        }
      },
      h > 60 ? 1880 : 900
    );
  }
  for (let i = 0; i < 158; i++) {
    const d = -2000 + i * 24.5;
    for (const side of [-1, 1]) {
      const w = 14 + random(i * 17 + side) * 18,
        x = -1760 + side * (w * 0.5 + 18 + random(i * 8 + side) * 9);
      if (map.nearest(x, d, 19) || Math.abs(d - 912) < 30) continue;
      const h = 17 + random(i * 6 + side) ** 2 * 105;
      building(x, d, w, 19, h, ['f6c37b', 'f1eee0', '79b8c2', '7d8ca8', 'dc8058'][i % 5]);
      if (i % 3 === 0) tree(-1760 + side * 13, d, map.grade(-1760 + side * 13, d), 11, 0);
      if (random(i + side) > 0.5) {
        const bx = x + 66 * side;
        if (!map.nearest(bx, d, 29)) building(bx, d, 38, 25, h + 39, '5c829c');
      }
    }
  }
  // Bay, villages and freight yards have different silhouettes.
  for (const [X, D] of [
    map.nodes.village,
    map.nodes.port,
    map.nodes.bay,
    map.nodes.harbour,
    map.nodes.ranch,
    map.nodes.lab,
  ]) {
    for (let n = 0; n < 14; n++) {
      const x = X + ((n % 5) - 2) * 39,
        d = D + (Math.floor(n / 5) - 1) * 42;
      if (map.nearest(x, d, 28)) continue;
      building(x, d, 23, 23, 6 + random(x) * 14, ['f1af6d', 'ffd489', 'f8e9cc', '77cab1'][n % 4]);
    }
  }
  for (let a = -1; a <= 1; a += 2)
    for (let i = 0; i < 8; i++) {
      const x = 1350 + 72 * a,
        d = 755 + i * 97;
      if (!map.nearest(x, d, 36)) building(x, d, 56, 52, 12, i % 2 ? 'c8d9d9' : '7fa3ad', 0);
    }
  // Airport control tower, beacon, radio mast, wind turbines and cranes.
  prop(
    1250,
    1090,
    ({ box, mast }) => {
      mast(1250, 1090, -70, 6, 4, 44, white, 10);
      mast(1250, 1090, -26, 7, 12, 8, ink, 10);
      box(1250, 1090, -18, 20, 20, 7, '52bac3', 7);
      box(1250, 1090, -11, 22, 22, 2, white);
      mast(1250, 1090, -9, 0.7, 0.3, 16, red);
    },
    1750
  );
  solid(1250, 1090, -70, 12, 12, 44);
  const beacon = map.grade(2707, 933);
  prop(
    2707,
    933,
    ({ mast }) => {
      for (let i = 0; i < 6; i++)
        mast(2707, 933, beacon + 9 * i - 3, 10 - i, 9 - i, 9, i % 2 ? white : red, 12);
      mast(2707, 933, beacon + 51, 7, 7, 2, ink, 12);
      mast(2707, 933, beacon + 53, 4, 4, 6, lemon, 10);
      mast(2707, 933, beacon + 59, 6, 0, 5, red, 12);
    },
    1850
  );
  solid(2707, 933, beacon, 17, 17, 55);
  for (const [x, d] of [
    [-2450, -420],
    [-2480, -465],
    [-2390, -490],
  ]) {
    const y = map.grade(x, d) - 4;
    prop(x, d, ({ box, beam }) => {
      box(x, d, y, 7, 9, 42, 'f36432');
      box(x - 12, d, y + 38, 72, 5, 5, lemon);
      box(x + 20, d, y + 36, 12, 9, 9, ink);
      beam([x, d, y + 56], [x - 44, d, y + 42], 0.57, red);
      beam([x, d, y + 56], [x + 21, d, y + 42], 0.57, red);
      beam([x - 43, d, y + 38], [x - 43, d, y + 22], 0.19, ink);
      box(x - 43, d, y + 17, 12, 5, 5, turquoise);
    });
    solid(x, d, y, 7, 9, 42);
  }
  for (let n = 0; n < 10; n++) {
    const x = 1300 + 80 * n,
      d = -1250 + Math.sin(n * 0.81) * 250;
    if (map.nearest(x, d, 25)) continue;
    const y = map.grade(x, d);
    prop(
      x,
      d,
      ({ beam, mast }) => {
        mast(x, d, y - 2, 3.6, 1.5, 72, white);
        beam([x, d, y + 70], [x, d - 4, y + 70], 1.34, ink);
      },
      1880
    );
    rotors.push([x, d - 4, y + 70]);
    solid(x, d, y, 6, 6, 74);
  }
  for (const [x, d] of [
    [55, 1620],
    [120, 1660],
    [-3, 1640],
  ]) {
    const y = map.grade(x, d);
    prop(
      x,
      d,
      ({ box, beam }) => {
        for (let i = 0; i < 8; i++) {
          box(x, d, y + 12 * i - 3, 2.5, 2.5, 12, i % 2 ? red : white);
          if (i % 3 === 2) box(x, d, y + 12 * i, 13, 1.8, 2, white);
        }
        beam([x - 16, d, y - 3], [x, d, y + 93], 0.28, ink);
        beam([x + 16, d, y - 3], [x, d, y + 93], 0.28, ink);
      },
      1900
    );
    solid(x, d, y, 2.5, 2.5, 90);
  }
  waterfront(map, prop, solid);
  addLandmarks(map, prop, solid);
  bridge(map, prop, solid, tree);
  for (const id of ids) {
    if (id === 'marina') continue;
    const spawn = spawnAt(map, id);
    const { heading } = spawn;
    const ahead = id === 'pier' ? 85 : 0;
    const x = spawn.x + Math.sin(heading) * ahead,
      d = spawn.d + Math.cos(heading) * ahead,
      alt = map.grade(x, d);
    const kind = typeFor(id),
      col = colors[kind].slice(1);
    const dx = Math.cos(heading),
      dd = -Math.sin(heading);
    const width = id === 'strip' ? 22 : id === 'free' ? 18 : 11.6;
    prop(
      x,
      d,
      (m) => {
        for (const s of [-1, 1]) {
          const a = x + dx * width * s,
            b = d + dd * width * s;
          m.box(a, b, alt - 2, 1.2, 1.2, 10, ink);
          m.box(a, b, alt + 1, 1.3, 1.3, 5.6, col);
          m.box(a, b, alt + 7.5, 1.6, 1.6, 1.3, white);
        }
        if (kind === 'view') return;
        m.beam(
          [x - dx * width, d - dd * width, alt + 7],
          [x + dx * width, d + dd * width, alt + 7],
          0.75,
          ink
        );
        const corner = (a, h) => [
          x + dx * a + Math.sin(heading) * 0.8,
          d + dd * a + Math.cos(heading) * 0.8,
          alt + h,
        ];
        for (const side of [-1, 1]) {
          const u = side * 0.8;
          const a = (l, h) => [
            x + dx * l + Math.sin(heading) * u,
            d + dd * l + Math.cos(heading) * u,
            alt + h,
          ];
          m.quad(
            a(-width, 6.28),
            a(width, 6.28),
            a(width, 7.66),
            a(-width, 7.66),
            col,
            8,
            Math.round(width * 3),
            2
          );
        }
        m.beam(corner(-width, 7.9), corner(width, 7.9), 0.24, col);
      },
      670
    );
  }
  // Speed trap radar gantries (masts stand safely outside road edges).
  for (const trap of map.activities?.traps || []) {
    const { x, d, y, heading, width } = trap;
    const dx = Math.cos(heading),
      dd = -Math.sin(heading);
    const span = width + 2.4;
    prop(
      x,
      d,
      (m) => {
        for (const s of [-1, 1]) {
          const px = x + dx * span * s,
            pd = d + dd * span * s;
          m.box(px, pd, y - 2, 0.9, 0.9, 9.6, ink);
          m.box(px, pd, y + 3.2, 1.15, 1.15, 2.2, lemon, 10);
          m.box(px, pd, y + 7.2, 1.3, 1.3, 0.9, turquoise, 10);
        }
        m.beam([x - dx * span, d - dd * span, y + 7.1], [x + dx * span, d + dd * span, y + 7.1], 0.34, ink);
        m.beam(
          [x - dx * (span - 0.6), d - dd * (span - 0.6), y + 7.6],
          [x + dx * (span - 0.6), d + dd * (span - 0.6), y + 7.6],
          0.22,
          turquoise,
          10
        );
      },
      780
    );
  }
  // Visual launch chevrons along the four off-road stunt kickers.
  for (const r of stuntRamps) {
    const sn = Math.sin(r.heading),
      cs = Math.cos(r.heading);
    const rx = cs,
      rd = -sn;
    prop(
      r.x,
      r.d,
      (m) => {
        for (const s of [-1, 1]) {
          const edge = r.width * 0.52 * s;
          const a = [r.x + rx * edge, r.d + rd * edge, map.grade(r.x + rx * edge, r.d + rd * edge) + 0.2];
          const b = [
            r.x + sn * r.length + rx * edge,
            r.d + cs * r.length + rd * edge,
            map.grade(r.x + sn * r.length + rx * edge, r.d + cs * r.length + rd * edge) + 0.35,
          ];
          m.beam(a, b, 0.28, lemon, 10);
        }
        for (let k = 6; k <= r.length - 2; k += 7) {
          const cx = r.x + sn * k,
            cd = r.d + cs * k;
          const cy = map.grade(cx, cd) + 0.14;
          const w = r.width * 0.34;
          const tip = [cx + sn * 2.2, cd + cs * 2.2, map.grade(cx + sn * 2.2, cd + cs * 2.2) + 0.14];
          const left = [cx - rx * w, cd - rd * w, cy];
          const right = [cx + rx * w, cd + rd * w, cy];
          m.beam(left, tip, 0.26, lemon, 10);
          m.beam(right, tip, 0.26, lemon, 10);
        }
      },
      720
    );
  }
  // Sparse background forest. Road verges and all take-off paths stay clear.
  const clear = (x, d) =>
    (Math.abs(x - airpark[0]) < 245 && d > airpark[1] - 55 && d < airpark[1] + 720) ||
    (Math.abs(x - yard[0]) < 155 && Math.abs(d - yard[1]) < 145) ||
    (Math.abs(x - 1350) < 116 && d > 560 && d < 1825) ||
    stuntRamps.some((r) => Math.hypot(x - r.x, d - r.d) < r.length + 42);
  for (const r of map.roads) {
    if (['bridge', 'runway'].includes(r.kind) || r.name === 'City Circuit') continue;
    for (let n = 3; n < r.points.length - 3; n += 4) {
      const [x, d] = r.points[n],
        [a, b] = r.points[n + 1];
      const spacing = Math.hypot(x - a, d - b),
        seed = r.id * 418 + n;
      for (const s of [-1, 1]) {
        if (random(seed + 7 * s) < 0.37) continue;
        const side = (s * (r.width + 7 + random(seed + 2 * s) * 14)) / spacing;
        const X = x + (b - d) * side,
          D = d + (x - a) * side;
        if (clear(X, D) || map.nearest(X, D, 14)) continue;
        const y = map.grade(X, D);
        if (y < sea + 1) continue;
        tree(X, D, y, 7 + random(seed + 3 * s) * 8, y < -60 ? 0 : D < -1150 ? 2 : 1);
      }
    }
  }
  for (let i = 1; i < 5900; i++) {
    const x = 6100 * (random(i * 11) - 0.5),
      d = 5900 * (random(i * 13) - 0.5);
    if (clear(x, d) || map.nearest(x, d, 32) || Math.hypot(x, d) > 3180) continue;
    const y = map.grade(x, d);
    if (y < sea + 1 || y > 97) continue;
    tree(x, d, y, 6 + random(i * 55) * 13, y < -67 ? 0 : d < -1150 ? 2 : 1);
  }
  return { groups, visit, rotors };
}

function bridge(map, prop, solid, tree) {
  const x = -600,
    roadY = (d) => map.nearest(x, d, 5).y;
  for (const d of [-515, 0, 515]) {
    const y = roadY(d);
    prop(
      x,
      d,
      ({ box, beam }, detail) => {
        for (const side of [-1, 1]) {
          const X = x + side * 13.7;
          box(X, d, sea - 2, 7.6, 10, y - sea + 5, '646c7a');
          box(X, d, y, 4.8, 6.2, 69, red);
          box(X, d, y + 66, 5.25, 6.8, 2.8, 'fe793d');
          box(X, d, y + 69, 1.8, 2.8, 2.4, white);
          if (detail)
            for (const s of [-1, 1]) box(X + side * 1.82, d + s * 3.24, y + 3, 0.73, 0.64, 63, 'ff6d37');
        }
        for (const h of [16, 37, 59]) {
          box(x, d, y + h, 27, 4.8, 4.2, red);
          box(x, d, y + h + 3.9, 28, 5.1, 0.68, 'ff7338');
          for (const s of [-1, 1]) beam([x + 6 * s, d, y + h], [x + 12 * s, d, y + h - 6], 1.22, red);
        }
      },
      1930
    );
    for (const s of [-1, 1]) solid(x + s * 13.7, d, y, 4.8, 6.2, 68);
  }
  const cable = (d) => {
    const u = Math.abs(d);
    if (u > 515) return lerpHeight(roadY(515) + 66, -75, (u - 515) / 257);
    return -60 + 47 * Math.pow((u - 257.5) / 257.5, 2) + 8 * (1 - u / 515);
  };
  function lerpHeight(a, b, t) {
    return a + (b - a) * t;
  }
  for (let i = -48; i < 48; i++) {
    const d = i * 16,
      y = roadY(d),
      e = d + 16,
      z = roadY(e);
    prop(
      x,
      d,
      ({ beam, box, add, quad }, detail) => {
        if (Math.abs(d + 8) < 688) {
          // Match the full-resolution four-metre wheel samples on the span.
          const sample = (side, v) =>
            add([x + side * 10.8, v, roadY(v) + 0.012], [0.26, 0.29, 0.34], 3, side * 10.8, v + 870, 10);
          for (let v = d; v < e; v += 4) {
            sample(-1, v);
            sample(1, v);
            sample(1, v + 4);
            sample(-1, v);
            sample(1, v + 4);
            sample(-1, v + 4);
          }
          for (const s of [-1, 1]) {
            const a = x + s * 10.8;
            quad([a, d, y], [a, d, y - 1.8], [a, e, z - 1.8], [a, e, z], '374c61');
            beam([a, d, y - 1.75], [a, e, z - 1.75], 0.28, 'de5030');
            beam([a, d, y - 3.4], [a, e, z - 3.4], 0.21, 'b83524');
            for (let k = 0; k < 4; k++) {
              const f = d + k * 4;
              beam(
                [a, f, roadY(f) - (k % 2 ? 1.75 : 3.4)],
                [a, f + 4, roadY(f + 4) - (k % 2 ? 3.4 : 1.75)],
                0.145,
                'c03927'
              );
            }
          }
          quad(
            [x - 10.8, d, y - 1.8],
            [x + 10.8, d, y - 1.8],
            [x + 10.8, e, z - 1.8],
            [x - 10.8, e, z - 1.8],
            '1e2c42'
          );
        }
        for (const s of [-1, 1]) {
          const u = x + s * 13.7;
          beam([u, d, cable(d)], [u, e, cable(e)], 0.46, 'b93529');
          beam([u, d, y], [u, d, cable(d)], 0.19, 'ad382e');
          const X = x + s * 10.6;
          beam([X, d, y + 0.44], [X, e, z + 0.44], 0.48, 'eae1ce');
          if (!detail) continue;
          beam([X, d, y + 1.07], [X, e, z + 1.07], 0.11, ink);
          for (const b of [0, 8]) box(X, d + b, (b ? y + z : y * 2) * 0.5, 0.17, 0.22, 1.07, red);
          if (!(i % 3)) {
            box(X, d, y, 0.2, 0.25, 7.1, ink);
            beam([X, d, y + 7], [X - 1.6 * s, d, y + 7.63], 0.13, ink);
            box(X - s * 2, d, y + 7.4, 1.32, 0.62, 0.27, white);
          }
        }
      },
      1570
    );
    for (const s of [-1, 1]) for (let t = 0; t < 16; t += 2) solid(x + s * 10.6, d + t, y, 1, 2, 1);
  }
  for (const d of [-830, -810, -790, 790, 810, 830]) {
    for (const s of [-1, 1]) tree(x + s * 15, d, map.grade(x + s * 15, d), 12 + random(d + s) * 4, 0);
  }
}

export function treeMesh(kind) {
  const m = batch();
  const palm = kind === 0,
    cactus = kind === 2;
  m.mast(0, 0, -0.09, 0.035, 0.018, palm ? 0.91 : 0.88, cactus ? '45835b' : '755036', 6);
  if (palm) {
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI * 2) / 9,
        s = Math.sin(a),
        c = Math.cos(a);
      const p = [0, 0, 0.79],
        q = [s * 0.34, c * 0.34, 0.6 + random(i) * 0.24];
      const z = 0.88 + random(i * 3) * 0.11;
      const mid = (u, h) => [s * 0.158 + c * u, c * 0.158 - s * u, h];
      const co = i % 2 ? '66b532' : '128960';
      for (const side of [-1, 1])
        m.quad(p, mid(side * 0.064, z - 0.05), q, mid(0, z), side > 0 ? co : '37984e');
    }
  } else if (cactus) {
    for (const s of [-1, 1]) {
      const y = 0.25 + 0.1 * s;
      m.beam([0, 0, y], [0.125 * s, 0, y + 0.06], 0.043, '468955');
      m.mast(0.125 * s, 0, y + 0.04, 0.044, 0.041, 0.22 + 0.1 * s, '468951');
    }
  } else {
    for (let i = 0; i < 3; i++)
      m.mast(0, 0, 0.25 + i * 0.205, 0.27 - i * 0.043, 0, 0.53, ['236e50', '348444', '6d9f40'][i], 7);
  }
  return m;
}
