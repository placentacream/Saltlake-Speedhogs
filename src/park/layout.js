// Airpark coordinates use the same metres as a race (world z = -d).
// Every feature is part of one continuous, rideable concrete surface.
import { clamp } from '../math.js';
import { edge, radial, wallHeight } from './perimeter.js';
export { edge };
// Open-ground courses use full grip and omit race timing and traffic.
export const airpark = {
  bounds: edge,
  name: 'Skyline Airpark',
  free: true,
  openGround: true,
  heightAt: parkHeight,
  distance: 752,
  curves: 0,
  hills: 0,
  rails: false,
  crowd: false,
  cars: false,
  items: [],
};
// Long enough for both stock vehicles to crest under their own power.
export const moonshot = { start: 12, lip: 156, height: 64, halfWidth: 16, shoulder: 36, end: 234 };
export const bowls = [
  // centre, radii, depth
  [-128, 278, 72, 62, 16],
  [131, 482, 76, 68, 18],
  [-146, 632, 56, 56, 12],
  [146, 88, 62, 52, 14],
];
export const pipes = [
  // A pair of opposing curved walls. The flat bottom is open at both ends.
  [-142, 86, 44, 67, 22],
  [136, 282, 46, 78, 20],
  [-138, 469, 45, 75, 18],
  [148, 638, 45, 54, 17],
];
// x, centre distance, half width, run-up, height, half top, sideways,
// optional rounded landing length. All dimensions are in metres.
// After the giant jump a stock bike can already reach 165 km/h.
// Keep the 6 m lip at 530 m and give it a long, descending landing.
export const tabletop = [0, 555, 14, 68, 6, 25, 0, 84];
export const jumps = [
  // Slower bikes land here after the opener. Keep the centre clear.
  [44, 268, 12, 28, 13, 6, 0],
  tabletop,
  [-58, 630, 18, 40, 19, 0, 0],
  [-61, 62, 14, 18, 7, 5, 0],
  [61, 62, 14, 18, 7, 5, 0],
  [-118, 185, 17, 23, 11, 0, 1],
  [116, 169, 17, 24, 10, 0, 1],
  [-48, 369, 15, 18, 8, 2, 1],
  [48, 369, 15, 18, 8, 2, 1],
  [-64, 450, 14, 22, 9, 0, 0],
  [-64, 530, 14, 22, 9, 0, 0],
  [65, 565, 14, 22, 8, 3, 0],
  [54, 710, 20, 15, 5, 1, 1],
  [-214, 340, 13, 20, 9, 0, 0],
  [213, 366, 12, 20, 10, 0, 0],
];
const unit = (n) => clamp(n, 0, 1);
const smooth = (n) => {
  const t = unit(n);
  return t * t * (3 - 2 * t);
};

function surface(x, d) {
  const m = moonshot;
  let h = 0;
  if (d >= m.start && d <= m.end && Math.abs(x) < m.halfWidth + m.shoulder) {
    const u = d < m.lip ? (d - m.start) / (m.lip - m.start) : (m.end - d) / (m.end - m.lip);
    h = m.height * u * u * (1 - smooth((Math.abs(x) - m.halfWidth) / m.shoulder));
  }
  for (const [cx, cd, rx, rd, depth] of bowls) {
    if (Math.abs(x - cx) >= rx || Math.abs(d - cd) >= rd) continue;
    const r = Math.hypot((x - cx) / rx, (d - cd) / rd);
    if (r < 1) h -= depth * (1 - smooth((r - 0.37) / 0.63));
  }
  for (const [cx, cd, width, length, height] of pipes) {
    const t = Math.abs(x - cx),
      v = Math.abs(d - cd);
    if (v >= length || t > width + 20) continue;
    const bank = t < width ? unit((t / width - 0.4) / 0.6) ** 2 : 1 - smooth((t - width) / 20);
    h = Math.max(h, bank * height * (1 - smooth((v - length + 23) / 23)));
  }
  for (const [cx, cd, width, run, height, top, sideways, landing] of jumps) {
    const u = Math.abs(sideways ? d - cd : x - cx),
      v = sideways ? x - cx : d - cd;
    if (u >= width + 14 || v <= -run - top || v >= (landing ?? run) + top) continue;
    const distance = Math.max(0, Math.abs(v) - top);
    const profile = landing && v > 0 ? 1 - smooth(distance / landing) : (1 - distance / run) ** 2;
    h = Math.max(h, height * profile * (1 - smooth((u - width) / 14)));
  }
  return h;
}

// The interior uses exactly these triangles. Lazy construction keeps the park
// out of the opening, the races and the editor's startup path.
export const cell = 2;
export const columns = 1 + (edge.right - edge.left) / cell;
export const rows = 1 + (edge.far - edge.near) / cell;
let heights;
export function parkHeights() {
  if (!heights) {
    heights = new Float32Array(rows * columns);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++)
        heights[j * columns + i] = surface(edge.left + i * cell, edge.near + j * cell);
  }
  return heights;
}
export function parkHeight(x, d) {
  const r = radial(x, d);
  if (r) return wallHeight(r);
  return parkFloor(x, d);
}
// The island shares the entire riding surface and leaves its exits open.
// The perimeter walls only surround the standalone park.
export function parkFloor(x, d) {
  const a = parkHeights();
  const u = clamp((x - edge.left) / cell, 0, columns - 1);
  const v = clamp((d - edge.near) / cell, 0, rows - 1);
  const i = Math.min(columns - 2, Math.floor(u)),
    j = Math.min(rows - 2, Math.floor(v)),
    k = j * columns + i;
  const s = u - i,
    t = v - j;
  return (
    a[k] * (1 - Math.max(s, t)) +
    a[k + columns + 1] * Math.min(s, t) +
    (s > t ? a[k + 1] * (s - t) : a[k + columns] * (t - s))
  );
}
export function bankSlope(x, d, sin, cos) {
  return (parkHeight(x + sin, d + cos) - parkHeight(x - sin, d - cos)) * 0.5;
}

// The v0.3.486 stock bikes and car share this part of the arc. Past 220 m
// the shortest and longest trajectories diverge by more than a ring diameter.
export const hoops = [
  { d: 178, y: 81, r: 10 },
  { d: 198, y: 88, r: 13 },
  { d: 218, y: 88, r: 19 },
];
