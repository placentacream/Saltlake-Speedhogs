import { clamp, lerp } from '../math.js';
import { track } from '../state.js';
import { elevation, incline, beachStart, passCover, passX, passY, seaLevel, shoreWidth } from './profiles.js';

const center = (d) =>
  track.path3 || track.course?.city
    ? 0
    : track.course?.line
      ? track.course.line(d)
      : track.course?.emerald
        ? passX(d)
        : track.curveScale * (12 * Math.sin(d / 135) + 7 * Math.sin(d / 63) + 3 * Math.sin(d / 31));
const slope = (d) => (track.course?.city ? 0 : center(d + 0.5) - center(d - 0.5)),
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
  [3110, 3.1, 9],
  [3445, 2.8, 8],
  [3750, 3.3, 10],
];
function jumpHeight(d) {
  let h = 0;
  for (const [at, height, width] of jumpCrests) {
    let u = (d - at) / width;
    if (Math.abs(u) < 4) h += height * Math.exp(-u * u * 0.5);
  }
  return h;
}
const hill = (d) =>
  track.course?.city
    ? elevation(d)
    : track.course?.rise
      ? track.course.rise(d)
      : track.course?.emerald
        ? passY(d)
        : jumpHeight(d) + track.hillScale * baseHill(d);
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
const roadSurface = (d, x) =>
  track.course?.heightAt
    ? track.course.heightAt(x, d)
    : track.course?.openGround || track.course?.physicsTest
      ? 0
      : hill(d) + ripple(d, x) * clamp((6.1 - Math.abs(x)) / 0.55, 0, 1);
const grade = (d) => (track.course?.city ? incline(d) : (hill(d + 0.25) - hill(d - 0.25)) / 0.5),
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
const jungleInland = (d) => (track.course?.emerald ? passCover(d) : clamp((d - 220) / 520, 0, 1));
const cableTestCrests = [105, 237, 369];
// Separate solid launch ramps; terrain remains unchanged.
const cableRampRun = 12,
  cableRampWidth = 4.8,
  cableRampOffset = 7.7,
  cableRampRise = 3.1;
function cableRampProgress(d, x) {
  if (!track.course?.physicsTest && track.course?.name !== 'Hill Country') return null;
  for (const end of track.course.physicsTest ? [100] : cableTestCrests) {
    const u = (d - end + cableRampRun) / cableRampRun;
    if (
      u < 0 ||
      u > 1 ||
      Math.abs(x - center(d) - (track.course.physicsTest ? 0 : cableRampOffset)) > cableRampWidth / 2
    )
      continue;
    return u;
  }
  return null;
}
function cableRampHeight(d, x, y) {
  const u = cableRampProgress(d, x);
  if (u === null) return null;
  const top = hill(d) + 0.04 + cableRampRise * u * u;
  return y != null && y < top - 0.85 ? null : top;
}

function terrain(d, x) {
  if (track.course?.heightAt) return track.course.heightAt(x, d);
  if (track.course?.openGround) return 0;
  if (track.course?.physicsTest) return 0;
  if (track.course?.city) return elevation(d);
  if (track.course?.ground) {
    const a = Math.abs(x);
    return track.course.ground(d, a, x < 0 ? -1 : 1, hill(d)) + dirtBumps(d, x) * (track.course.verge ?? 1);
  }
  if (track.course?.emerald) {
    if (d >= beachStart) {
      const beach = -0.025 - 0.05 * clamp((Math.abs(x) - 5.9) / 3.1, 0, 1);
      return x >= -9 ? beach : lerp(beach, seaLevel(d), clamp((-x - 9) / (shoreWidth(d) - 9), 0, 1));
    }
    const a = Math.abs(x),
      y = hill(d) + dirtBumps(d, x),
      f = passCover(d);
    if (x < -9) return lerp(y, -1.4, clamp((a - 9) / 24, 0, 1) * (1 - clamp((f - 0.71) * 5, 0, 1)));
    return y + Math.max(0, a - 10) * 0.09 * f;
  }
  if (track.course?.jungle) {
    const f = jungleInland(d),
      w = f * f * (3 - 2 * f),
      a = Math.abs(x);
    const coast =
      hill(d) * Math.max(0, 1 - Math.max(0, a - 6) / 24) +
      dirtBumps(d, x) * 0.08 * (1 - clamp((a - 12) / 20, 0, 1)) -
      (x < -9 ? Math.min(1.4, (-x - 9) * 0.056) : 0);
    const inland =
      hill(d) + dirtBumps(d, x) + Math.max(0, a - 12) * 0.055 * (1 + 0.55 * Math.sin(d * 0.026 + x * 0.08));
    return lerp(coast, inland, w);
  }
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
  distance: 4000,
  curves: 1,
  hills: 1,
  crowd: true,
  cars: true,
  rails: true,
  items: jumpCrests.map(([d, height, width]) => ({ kind: 'jump', d, height, width })),
};

export {
  bend,
  cableRampHeight,
  cableRampOffset,
  cableRampProgress,
  cableRampRise,
  cableRampRun,
  cableRampWidth,
  cableTestCrests,
  center,
  grade,
  hill,
  hillCurve,
  jumpCrests,
  jungleInland,
  originalCourse,
  rand,
  roadPitch,
  roadSurface,
  slope,
  terrain,
  yaw,
};
