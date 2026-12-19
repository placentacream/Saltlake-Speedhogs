import { parkHeight } from '../park/layout.js';
import { clamp } from '../math.js';
import { track } from '../state.js';

const center = (d) =>
  track.path3 ? 0 : track.curveScale * (12 * Math.sin(d / 135) + 7 * Math.sin(d / 63) + 3 * Math.sin(d / 31));
const slope = (d) => center(d + 0.5) - center(d - 0.5),
  yaw = (d) => -Math.atan(slope(d)),
  bend = (d) => center(d + 1) - 2 * center(d) + center(d - 1);
const hump = (d) => {
  let u = ((((d - 118 + 84) % 168) + 168) % 168) - 84;
  return 1.05 * Math.exp((-u * u) / (2 * 8.1 * 8.1));
};
// Broad, smooth launch crests shared by the road mesh and suspension.
const jumpCrests = [
  [245, 2.4, 8],
  [535, 3.1, 9],
  [845, 2.8, 7.5],
  [1160, 3.6, 10],
  [1490, 2.7, 8],
  [1815, 3.4, 9],
  [2150, 3.0, 8],
  [2500, 3.7, 10],
  [2780, 2.6, 7.5],
];
function jumpHeight(d) {
  let h = 0;
  for (const [at, height, width] of jumpCrests) {
    let u = (d - at) / width;
    if (Math.abs(u) < 4) h += height * Math.exp(-u * u * 0.5);
  }
  return h;
}
const hill = (d) => jumpHeight(d) + track.hillScale * baseHill(d);
function baseHill(d) {
  return (
    hump(d) +
    14 * (Math.sin(d / 115 - 0.52) - Math.sin(-0.52)) +
    8 * (Math.sin(d / 81 - 1.05) - Math.sin(-1.05)) +
    1.0 * (Math.sin(d / 37 - 1.7) - Math.sin(-1.7))
  );
}
const ripple = (d, x) =>
  0.0015 * Math.sin(d * 2.3 + x * 0.75) +
  0.009 * Math.sin(d * 0.43 + Math.sin(x * 1.3)) +
  0.0008 * Math.sin(d * 5.2 + x * 2.2);
const roadSurface = (d, x) => hill(d) + ripple(d, x) * clamp((6.1 - Math.abs(x)) / 0.55, 0, 1);
const grade = (d) => (hill(d + 0.25) - hill(d - 0.25)) / 0.5,
  roadPitch = (d) => Math.atan(grade(d) / Math.hypot(1, slope(d))),
  hillCurve = (d) => hill(d + 1) - 2 * hill(d) + hill(d - 1);
const rand = (n) => {
  let v = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return v - Math.floor(v);
};
function dirtBumps(d, x) {
  let a = Math.abs(x),
    w = clamp((a - 5.9) / 1.1, 0, 1);
  w = w * w * (3 - 2 * w);
  let deep = clamp((a - 8) / 5, 0, 1);
  return (
    w *
    (0.014 + 0.016 * deep) *
    (Math.sin(d * 2.1 + x * 1.7) + 0.48 * Math.sin(d * 4.3 - x * 2.2) + 0.65 * Math.sin(d * 0.87 + x * 3.1))
  );
}
function terrain(d, x) {
  if (track.course?.free) return parkHeight(x, d);
  if (track.course?.city) return 0;
  let side = Math.sign(x),
    a = Math.abs(x),
    w = clamp((a - 9) / 45, 0, 1);
  w = w * w * (3 - 2 * w);
  return (
    hill(d) -
    (track.path3 ? Math.max(0, a - 26) * 0.35 : 0) +
    dirtBumps(d, x) +
    w *
      (3.6 * Math.sin(d / 35 + side * 1.4 + a / 21) +
        6.2 * Math.sin(d / 110 + a / 27 + side * 2) +
        0.045 * a -
        4)
  );
}

const originalCourse = {
  name: 'Hill Country',
  distance: 3000,
  curves: 1,
  hills: 1,
  crowd: true,
  cars: true,
  rails: true,
  items: jumpCrests.map(([d, height, width]) => ({ kind: 'jump', d, height, width })),
};

export {
  center,
  grade,
  hill,
  hillCurve,
  jumpCrests,
  originalCourse,
  rand,
  roadPitch,
  roadSurface,
  slope,
  terrain,
  yaw,
};
