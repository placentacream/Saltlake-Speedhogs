import { clamp } from '../math.js';

// After the rooftop route, climb 68 m and descend 156 m to the lower district.
// Zero grade at both ends and at the crest keeps the suspension continuous.
function elevation(d) {
  if (d <= 2120) return 0;
  if (d >= 3360) return -88;
  const up = d < 2540,
    u = up ? (d - 2120) / 420 : (d - 2540) / 820;
  return (up ? 0 : 68) + (up ? 68 : -156) * u * u * (3 - 2 * u);
}
function incline(d) {
  if (d <= 2120 || d >= 3360) return 0;
  const up = d < 2540,
    u = up ? (d - 2120) / 420 : (d - 2540) / 820;
  return (up ? 68 / 420 : -156 / 820) * 6 * u * (1 - u);
}

function passProfile(keys) {
  const heights = new Float64Array(13601);
  for (let j = 1; j < keys.length; j++) {
    const [a, x] = keys[j - 1],
      [b, y] = keys[j];
    for (let i = 4 * a; i <= 4 * b; i++) {
      let t = (i * 0.25 - a) / (b - a);
      heights[i] = x + (y - x) * t * t * t * (10 + t * (6 * t - 15));
    }
  }
  return (d) => {
    let f = Math.min(13599.99, Math.max(0, d * 4)),
      i = f | 0;
    return heights[i] + (heights[i + 1] - heights[i]) * (f - i);
  };
}
// The last 848 m of Emerald Pass run along the water. Align the
// transition with the cached 48 m scenery and 24 m road sections.
const beachStart = 2352;
function shoreWidth(d) {
  const f = clamp((d - beachStart) / 96, 0, 1);
  return 34 + (13.5 + 1.1 * Math.sin(d * 0.041) + 0.37 * Math.sin(d * 0.14) - 34) * f * f * (3 - 2 * f);
}
function seaLevel(d) {
  return -1.39 + 0.96 * clamp((d - beachStart) / 96, 0, 1);
}
const passX = passProfile([
  [0, 0],
  [90, 0],
  [310, 33],
  [560, -24],
  [755, 12],
  [970, -32],
  [1250, 38],
  [1480, -9],
  [1680, 17],
  [1850, -14],
  [2010, 8],
  [2200, -19],
  [2480, 12],
  [2760, -11],
  [3010, 10],
  [3180, 0],
  [3400, 0],
]);
const passY = passProfile([
  [0, 0],
  [185, 0],
  [470, 14],
  [850, 43],
  [995, 40],
  [1320, 13],
  [1510, 21],
  [1700, 12],
  [1970, 33],
  [beachStart, 0],
  [3400, 0],
]);
const passCover = (d) => Math.min(clamp((d - 90) / 470, 0, 1), clamp((beachStart - d) / 330, 0, 1));

export { elevation, incline, beachStart, passCover, passX, passY, seaLevel, shoreWidth };
