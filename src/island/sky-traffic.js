import { batch, tint } from './geometry.js';
import { sea } from './network.js';

const cream = 'fff7de',
  ink = '233957',
  red = 'f54e32';
function balloon(color) {
  const m = batch(),
    { quad, beam, box } = m;
  const ring = [
    [0, 1.3],
    [3, 2.4],
    [7, 6.4],
    [11, 8.1],
    [15, 7.85],
    [18, 6.35],
    [20, 4],
    [21, 0.1],
  ];
  for (let i = 0; i < 16; i++) {
    const point = (j, k) => [
      Math.cos((j * Math.PI) / 8) * ring[k][1],
      Math.sin((j * Math.PI) / 8) * ring[k][1],
      ring[k][0],
    ];
    const shade = 0.88 - 0.24 * Math.cos((i * Math.PI) / 8);
    for (let k = 1; k < ring.length; k++)
      quad(
        point(i, k - 1),
        point(i + 1, k - 1),
        point(i + 1, k),
        point(i, k),
        tint(k === 1 ? ink : k === 3 ? color : i % 2 ? cream : color, shade * (0.85 + k * 0.04))
      );
    if (i % 4 === 0) beam(point(i, 0), [0, 0, -2.2], 0.074, ink);
  }
  box(0, 0, -3.25, 2.4, 2.4, 1.71, '855632');
  return m;
}
function aircraft() {
  const m = batch(),
    { box, quad, beam } = m;
  box(0, 0, 0, 2.22, 9, 1.92, cream);
  box(0, 2.94, 1.29, 2.33, 2.27, 0.94, '16466e');
  box(0, 4.64, 0.43, 1.86, 0.88, 1.28, red);
  box(0, 1.02, 2.22, 19.2, 2.55, 0.36, red);
  box(0, 1.02, 2.44, 13.1, 2.56, 0.26, cream);
  box(0, -5.89, 1.36, 7.3, 1.6, 0.31, cream);
  for (const s of [-1, 1]) {
    box(s * 1.29, 0.76, -1.65, 0.83, 7.26, 0.93, 'e0e4de');
    beam([s * 1.29, 0.76, -1.3], [s * 0.6, 0.75, 0.2], 0.108, ink);
    beam([s * 6, 1.23, 2.29], [s, 1.3, 0.12], 0.095, ink);
    beam([s * 0.8, -3.6, 0.74], [0, -6, 1.55], 0.59, cream);
    for (let i = 0; i < 3; i++) box(s * 1.11, 1.43 - i * 1.44, 1.21, 0.13, 0.96, 0.78, '24384d');
  }
  quad([0, -6.7, 1.49], [0, -6.7, 4.31], [0, -5.53, 4.31], [0, -3.7, 1.49], red);
  return m;
}
function gull(f) {
  const m = batch();
  for (const s of [-1, 1]) {
    const joint = [s * 0.45, 0, 0.24 + f * 0.22],
      tip = [s * 1.06, -0.33, 0.07 + 0.74 * f];
    m.triangle([0, -0.33, 0], [0, 0.26, 0.05], joint, cream);
    m.triangle([0, -0.33, 0], joint, tip, cream);
    m.triangle([s * 0.7, -0.28, 0.1 + 0.43 * f], tip, joint, ink);
  }
  return m;
}
function turbine() {
  const m = batch();
  for (let i = 0; i < 3; i++) {
    const t = (2 * Math.PI * i) / 3;
    const at = (r, x) => [Math.sin(t) * r + Math.cos(t) * x, 0, Math.cos(t) * r - Math.sin(t) * x];
    m.quad(at(1, -0.7), at(6, 1.56), at(32, 0.51), at(32, -0.32), cream);
    m.quad(at(28, -0.4), at(28, 0.72), at(31, 0.56), at(31, -0.34), red);
  }
  m.box(0, 0, -1.55, 3.25, 3.41, 3.1, ink);
  return m;
}
// Ambient flights use island time. There are no extra RAF loops, even
// with four independent viewports or a paused map.
export function skyTraffic(map, p, t, clipped, model, stamp) {
  for (const [x, d, y] of map.districts.rotors) {
    if ((p.x - x) ** 2 + (p.d - d) ** 2 < 1740 ** 2 && !clipped(x, d, y, 34))
      stamp(model('rotor', turbine), x, d, y, 0, 1, 0, t * 0.73 + x);
  }
  for (const [i, [cx, cd, y, s, c]] of [
    [-850, -80, 26, 1.62, 'ff5544'],
    [-341, 269, 69, 1.72, 'ffc130'],
    [-1243, 520, 102, 1.4, '15c2bc'],
    [1322, 542, 95, 1.7, 'fc637b'],
    [520, -1350, 130, 1.86, 'd255b4'],
    [-1921, -1800, 159, 1.5, 'ff682e'],
  ].entries()) {
    const x = cx + Math.sin(t * 0.015 + i) * 130,
      d = cd + Math.cos(t * 0.022 + i) * 90;
    if ((p.x - x) ** 2 + (p.d - d) ** 2 > 1720 ** 2 || clipped(x, d, y + 10 * s, 26 * s)) continue;
    stamp(
      model('air' + c, () => balloon(c)),
      x,
      d,
      y + Math.sin(t * 0.13 + i) * 7,
      t * 0.06,
      s,
      0,
      0.04 * Math.sin(t * 0.25)
    );
  }
  // The seaplane banks across the lagoon before climbing over the runway.
  const a = t * 0.044 - 0.59,
    x = 1060 * Math.sin(a),
    d = 154 + 688 * Math.cos(a);
  const h = Math.atan2(1060 * Math.cos(a), -688 * Math.sin(a));
  const y = 77 + Math.sin(2 * a) * 32;
  if (!clipped(x, d, y, 18) && (p.x - x) ** 2 + (p.d - d) ** 2 < 1750 ** 2)
    stamp(model('flight', aircraft), x, d, y, h, 1.24, 0.04 * Math.cos(a * 2), -0.19);
  for (const [cx, cd, alt] of [
    [-874, 5, sea + 11],
    [-552, -341, sea + 37],
    [-441, 578, sea + 52],
    [-2225, -250, -43],
    [2605, 894, -35],
    [500, -640, -47],
  ]) {
    if ((p.x - cx) ** 2 + (p.d - cd) ** 2 > 455 ** 2) continue;
    for (let i = 0; i < 7; i++) {
      const u = t * 0.21 + i * 0.17 + 1.2,
        r = 34 + (i % 3) * 6;
      const x = cx + r * Math.cos(u),
        d = cd + r * Math.sin(u),
        y = alt + 3 * Math.sin(u * 2 + i);
      if (clipped(x, d, y, 2)) continue;
      const beat = Math.round(Math.sin(t * 7 + i * 0.63) * 4);
      stamp(
        model('wing' + beat, () => gull(beat / 4)),
        x,
        d,
        y,
        -u,
        1.09,
        0,
        0.23
      );
    }
  }
}
