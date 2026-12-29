import { batch, tint } from './geometry.js';
import { sea } from './network.js';

const navy = '162e4a',
  teal = '04b8bc',
  cream = 'fff6dc',
  red = 'f64b33',
  gold = 'ffbd1f',
  wood = 'ad6137',
  glass = '295976';
function umbrella({ beam, triangle, quad }, x, d, y, r, c) {
  beam([x, d, y - 0.23], [x, d, y + 2.95], 0.054, wood);
  const top = [x, d, y + 3.2],
    edge = (a) => [x + r * Math.cos(a), d + r * Math.sin(a), y + 2.55];
  let p = edge(0);
  for (let i = 1; i <= 12; i++) {
    const q = edge((Math.PI * i) / 6),
      color = i % 2 ? c : cream;
    triangle(p, q, top, color);
    quad(p, q, [q[0], q[1], q[2] - 0.17], [p[0], p[1], p[2] - 0.17], tint(color, 0.75));
    p = q;
  }
}
function drinks(m, x, d, y, col) {
  const { box, beam } = m;
  box(x, d, y - 0.3, 2.2, 3.2, 1.33, col);
  box(x, d, y + 1.03, 2.42, 3.56, 0.13, cream);
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) box(x + s, d + t * 1.41, y + 1.13, 0.117, 0.117, 1.56, cream);
    for (let i = 0; i < 5; i++)
      box(x + s * 0.87, d + i * 0.29 - 0.55, y + 1.17, 0.17, 0.15, 0.3, [red, gold, teal][i % 3]);
  }
  for (let i = 0; i < 9; i++) {
    box(x, d + (i - 4) * 0.442, y + 2.66, 3.06, 0.447, 0.24, i % 2 ? cream : col);
    for (const s of [-1, 1])
      box(x + s * 1.5, d + (i - 4) * 0.442, y + 2.42, 0.07, 0.44, 0.25, i % 2 ? cream : col);
  }
  beam([x, d, y + 2.87], [x, d, y + 5.17], 0.04, navy);
  m.triangle([x, d, y + 5.16], [x, d, y + 4.42], [x + 0.35, d - 1.4, y + 4.8], col);
}
// Structures live in ordinary scenery sectors and share their collisions.
export function waterfront(map, prop, solid) {
  const deck = sea + 1.8;
  prop(
    -928,
    16,
    (m) => {
      const { box, beam, mast } = m;
      for (const side of [-1, 1]) {
        const d = 16 + side * 15.6;
        box(-928, d, sea - 2, 49, 0.52, 3.91, wood);
        for (let i = 0; i <= 6; i++) {
          const x = -952 + 8 * i;
          mast(x, d, sea - 3, 0.32, 0.32, 6.1, navy);
          mast(x, d, sea + 3.1, 0.35, 0.35, 0.18, cream);
          box(x, d, sea + 1.88, 0.72, 0.72, 0.22, gold);
          if (i) beam([x - 8, d, deck + 0.86], [x, d, deck + 0.86], 0.062, cream);
        }
        const D = 16 + side * 13.2;
        umbrella(m, -920, D, deck, 2.35, side === 1 ? red : teal);
        umbrella(m, -927, D, deck, 2.35, side === 1 ? gold : red);
        drinks(m, -939, D, deck, side === 1 ? teal : red);
        for (const x of [-919, -926]) {
          box(x, D, deck + 0.66, 2, 0.88, 0.12, cream);
          box(x, D, deck, 0.23, 0.29, 0.66, navy);
          for (const s of [-1, 1]) box(x, D + s * 0.85, deck + 0.35, 2, 0.32, 0.11, wood);
        }
      }
      for (let i = 0; i < 9; i++) {
        const d = i * 4;
        mast(-904.3, d, sea - 3, 0.29, 0.29, 5.85, navy);
        mast(-904.3, d, sea + 2.85, 0.33, 0.33, 0.12, cream);
        box(-904.1, d, sea + 1.93, 0.56, 0.6, 0.25, red);
        if (i) beam([-904.3, d - 4, deck + 0.69], [-904.3, d, deck + 0.69], 0.065, cream);
      }
      box(-904.2, 16, sea - 0.65, 0.44, 32, 2.58, wood);
      for (let i = 0; i < 7; i++)
        box(-904.25, 4.5 + i * 3.9, sea + 1.83, 0.64, 1.2, 0.22, i % 2 ? cream : gold);
      // Tall twin pennants flank the view of the shipping channel.
      for (const side of [-1, 1]) {
        const d = 16 + side * 8;
        mast(-908, d, deck, 0.12, 0.085, 7.8, navy);
        mast(-908, d, deck + 7.66, 0.17, 0.12, 0.33, gold);
        const flag = (u, h) => [-908 + 0.65 * u, d + side * u, deck + h - 0.14 * u];
        for (let i = 0; i < 4; i++)
          m.quad(
            flag(i * 0.76, 7.44),
            flag(i * 0.76, 6),
            flag(i * 0.76 + 0.76, 6),
            flag(i * 0.76 + 0.76, 7.44),
            i % 2 ? cream : side === 1 ? teal : red
          );
        for (const x of [-898, -892, -876, -850, -844]) {
          const D = 16 + side * 25;
          mast(x, D, sea - 0.3, 0.66, 0.3, 1.24, red);
          mast(x, D, sea + 0.5, 0.52, 0.43, 0.22, cream);
        }
      }
    },
    920
  );
  solid(-904.2, 16, deck, 0.44, 32, 0.9);
  for (const s of [-1, 1]) {
    solid(-928, 16 + s * 15.6, deck, 49, 0.55, 1);
    solid(-908, 16 + s * 8, deck, 0.34, 0.34, 7.8);
    solid(-939, 16 + s * 13.2, deck, 2.2, 3.2, 1.28);
    for (const x of [-919, -926]) solid(x, 16 + s * 13.2, deck, 2, 1.5, 0.8);
  }
  for (const [x, d, col] of [
    [-618, -823, red],
    [-582, -803, teal],
    [-618, 818, gold],
    [-581, 808, red],
    [-1038, 92, gold],
    [-1050, 44, teal],
  ]) {
    const y = map.grade(x, d);
    if (map.nearest(x, d, 12)) continue;
    solid(x, d, y, 2.2, 3.2, 1.1);
    prop(
      x,
      d,
      (m) => {
        drinks(m, x, d, y, col);
        umbrella(m, x, d - 5, map.grade(x, d - 5), 2.6, col);
        m.box(x, d - 5, y + 0.46, 2.6, 0.5, 0.22, cream);
      },
      410
    );
  }
}

// Waterline, chine, gunwale and tapered bow. All vessels share this hull
// generator, changing beam and freeboard with the job of each boat.
function hull(m, width, long, top, paint) {
  const rows = [
    [-0.5, 0.84],
    [-0.3, 1],
    [0.21, 1],
    [0.37, 0.75],
    [0.5, 0.08],
  ];
  const edge = (i, s, t) => [rows[i][1] * width * 0.5 * s * t, rows[i][0] * long, top];
  for (let i = 1; i < rows.length; i++) {
    m.quad(edge(i - 1, -1, 1), edge(i - 1, 1, 1), edge(i, 1, 1), edge(i, -1, 1), cream);
    for (const s of [-1, 1]) {
      const at = (j, u, y) => {
        const p = edge(j, s, u);
        p[2] = y;
        return p;
      };
      m.quad(
        at(i - 1, 0.63, -0.95),
        at(i, 0.63, -0.95),
        at(i, 0.98, top * 0.7),
        at(i - 1, 0.98, top * 0.7),
        tint(paint, s === -1 ? 0.8 : 1)
      );
      m.quad(at(i - 1, 0.98, top * 0.7), at(i, 0.98, top * 0.7), edge(i, s, 1), edge(i - 1, s, 1), cream);
      m.beam(edge(i - 1, s, 1), edge(i, s, 1), 0.086, navy);
    }
  }
  m.box(0, -long * 0.494, -0.82, width * 0.78, 0.1, 0.82 + top, paint);
}
export function boatMesh(kind, color, detail) {
  const m = batch(),
    { box, beam, mast, triangle, quad } = m;
  if (kind === 'sail') {
    hull(m, 3.3, 10.7, 1.09, navy);
    box(0, -1, 1.1, 2.2, 4, 0.6, wood);
    box(0, -1, 1.7, 2.35, 4.2, 0.2, cream);
    mast(0, 0, 1, 0.085, 0.064, 13, navy);
    for (const dir of [-1, 1]) {
      const tip = dir === 1 ? 12.4 : 13.76;
      const sail = (v, t) => [
        0.1 + Math.sin(Math.PI * t) * 1.03 * v,
        (0.14 + 4.5 * v * t) * dir,
        tip - (tip - 2.35) * v,
      ];
      for (let k = 0; k < 4; k++)
        for (let j = 0; j < 4; j++)
          quad(
            sail(k / 4, j / 4),
            sail((k + 1) / 4, j / 4),
            sail((k + 1) / 4, (j + 1) / 4),
            sail(k / 4, (j + 1) / 4),
            tint(k === 2 || (dir === -1 && k === 0) ? color : cream, 0.81 + j * 0.06)
          );
    }
    triangle([0, 0, 14], [0, 0, 13.3], [0.1, -2, 13.7], red);
  } else if (kind === 'speed') {
    hull(m, 2.64, 7.4, 0.92, color);
    box(0, -1, 0.91, 2.07, 3.8, 0.12, navy);
    box(0, 1, 1.02, 2.2, 0.3, 0.72, glass);
    box(0, -3.69, 0.44, 0.96, 0.85, 0.85, navy);
    box(0, 2.29, 0.94, 0.75, 2.1, 0.06, color);
    if (detail) {
      // Twin bucket seats, two different life jackets and a trimmed outboard.
      box(0, -3.07, 0.92, 2.1, 0.47, 0.2, cream);
      box(0, -3.67, 1.21, 0.89, 0.76, 0.17, '38465c');
      box(0, -4.123, 0.96, 0.97, 0.03, 0.14, 'e94836');
      box(0, -4.125, 0.81, 0.98, 0.03, 0.074, cream);
      box(0, -1.87, 0.96, 1.94, 1.64, 0.08, wood);
      for (let i = -4; i <= 4; i++) box(i * 0.205, -1.87, 1.04, 0.015, 1.63, 0.018, '7d492e');
      for (const s of [-1, 1]) {
        const X = s * 0.53,
          shade = s === 1 ? teal : gold,
          skin = s === 1 ? '9c583c' : 'd88b57';
        box(X, -0.39, 0.96, 0.76, 0.22, 0.61, cream);
        box(X, -0.51, 1.37, 0.77, 0.07, 0.08, color);
        box(X, 0.07, 1.12, 0.53, 0.44, 0.76, shade);
        box(X, 0.07, 1.68, 0.54, 0.45, 0.07, cream);
        mast(X, 0.08, 1.86, 0.19, 0.21, 0.36, skin);
        mast(X, 0.06, 2.1, 0.224, 0.236, 0.15, s === 1 ? '252337' : '6c3423');
        if (s < 0) {
          box(X, 0.17, 2.22, 0.49, 0.58, 0.08, red);
          mast(X, 0.06, 2.26, 0.24, 0.17, 0.15, red);
          box(X, -0.158, 2.31, 0.22, 0.05, 0.05, cream);
        } else {
          mast(X, -0.09, 2.23, 0.135, 0.155, 0.19, '252337');
          box(X, 0.05, 2.07, 0.46, 0.49, 0.07, teal);
        }
        for (const u of [-1, 1]) beam([X + u * 0.26, 0, 1.78], [X + u * 0.3, 0.47, 1.42], 0.09, skin);
        beam([s * 1.03, -2.7, 1.19], [s * 1.13, -1, 1.19], 0.037, cream);
        for (const D of [-2.7, -1])
          beam([s * 1.04, D, 0.95], [s * (D === -1 ? 1.13 : 1.03), D, 1.19], 0.04, cream);
      }
    }
  } else if (kind === 'cargo') {
    hull(m, 14, 61, 4.5, 'ac4533');
    box(0, -18, 4.5, 12, 11, 8.4, cream);
    box(0, -17, 12.8, 13, 8, 2, glass);
    box(0, -17, 14.8, 14, 9, 0.77, cream);
    box(0, -25, 4, 5, 5.2, 12, navy);
    box(0, -25, 15, 5.08, 5.27, 2, color);
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 4; j++)
        box(
          (j - 1.5) * 3,
          -8 + i * 6.7,
          4.51,
          2.83,
          6.27,
          i === 3 ? 3 : 6,
          [navy, color, gold, 'c44234', teal][(i + 2 * j) % 5]
        );
  } else {
    hull(m, 6.6, 19, 1.85, color);
    box(0, -1, 1.85, 5.36, 13.2, 1.06, cream);
    box(0, -1, 2.91, 5.3, 13.1, 1.56, glass);
    box(0, -1, 4.43, 6.3, 14.1, 0.5, cream);
    box(0, -1, 4.92, 6.2, 14.1, 0.22, color);
    box(0, 3, 5, 4.45, 3.7, 1.32, cream);
    box(0, 3.15, 6.31, 4.59, 3.66, 1.12, glass);
    box(0, 3, 7.45, 5.26, 4.3, 0.32, color);
    box(0, -5, 5.12, 1.75, 2.33, 2.28, navy);
    box(0, -5, 6.2, 1.78, 2.37, 0.61, red);
    mast(0, 3, 7.68, 0.076, 0.059, 2.69, navy);
    triangle([0, 3, 10.38], [0, 3, 9.49], [0, 0.63, 9.9], red);
    for (const side of [-1, 1]) {
      const x = side * 2.67;
      for (let i = 0; i < 7; i++) {
        box(x, -7.32 + i * 2.06, 2.86, 0.17, 0.2, 1.65, cream);
        if (detail) {
          box(x, -7.32 + i * 2.06, 5.08, 0.1, 0.11, 0.99, navy);
          if (i > 0 && i < 4) {
            box(x * 0.7, i * 1.34 - 5.34, 5.13, 0.46, 0.32, 1.23, [red, gold, teal, cream][i]);
            mast(x * 0.7, i * 1.34 - 5.34, 6.4, 0.19, 0.19, 0.39, 'b16e4b');
          }
        }
      }
      if (detail) beam([x, -7.3, 6.1], [x, 5.2, 6.1], 0.063, navy);
      box(x, -1, 2.28, 0.24, 13.27, 0.45, color);
    }
  }
  return m;
}
export function foam(kind) {
  const m = batch(),
    { quad } = m;
  const width = { speed: 1.2, sail: 1.48, ferry: 3, cargo: 6.5 }[kind];
  const length = { speed: 19, sail: 9, ferry: 24, cargo: 42 }[kind];
  for (const side of [-1, 1]) {
    const at = (t, w) => [
      side * (width * 0.82 + length * t * 0.315 + w * (width * 0.86 + length * t * 0.068)),
      0.42 - t * length,
      0.105,
    ];
    quad(at(0, -0.5), at(0, 0.51), at(1, 0.51), at(1, -0.5), 'eaffff', 11);
  }
  const y = 0.12,
    stern = -width * 1.55;
  quad(
    [-width * 0.48, stern, y],
    [width * 0.48, stern, y],
    [width * 1.65, stern - length, y],
    [-width * 1.65, stern - length, y],
    '98eff5',
    11
  );
  return m;
}

export function spray(phase) {
  const m = batch();
  for (let i = 0; i < 65; i++) {
    const s = i % 2 ? 1 : -1,
      t = (i * 0.38197 + phase / 16) % 1;
    const centre = i % 3 === 0;
    const y = 0.12 + 4 * t * (1 - t) * (0.26 + 0.41 * Math.sin(i) ** 2);
    const x = s * (centre ? 0.36 * t + 0.06 * Math.sin(i) : 1.29 + t * (0.77 + Math.abs(Math.sin(i))));
    const d = (centre ? -4.06 : 1.41 - Math.sin(i * 32) ** 2 * 3) - t * 4.9;
    const w = 0.05 + 0.085 * (1 - t);
    m.triangle(
      [x - w, d, y],
      [x + w, d, y + 0.065],
      [x + s * w, d - 0.21, y - 0.078],
      i % 3 ? 'eefffe' : 'a5eeff'
    );
  }
  return m;
}
