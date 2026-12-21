import { I, PI, cross, norm } from '../math.js';
import { ball, box, cyl, draw, mesh, part, rod } from './mesh.js';
import { fit57, hands03, headAxes, tailor } from './rider.js';
import { race } from '../state.js';

// Skye's helmet and swimsuit follow the same joints in the saddle, on foot
// and during a crash. Build the coloured panels only once.

const skyePink = 'ff2288',
  skyeSkin = 'd9966c';
function skyePanels(profile, color, contour, decorate) {
  const groups = new Map(),
    N = 40;
  const rings = decorate ? [] : null;
  let last;
  for (let i = 0; i < profile.length; i++) {
    const [y, w, d, z = 0] = profile[i],
      lo = profile[Math.max(0, i - 1)],
      hi = profile[Math.min(i + 1, profile.length - 1)];
    const ring = [];
    for (let j = 0; j <= N; j++) {
      const a = (j * 2 * PI) / N,
        s = Math.sin(a),
        c = Math.cos(a);
      const slope =
        (((hi[1] - lo[1]) * s * s) / w + (((hi[2] - lo[2]) * c + (hi[3] || 0) - (lo[3] || 0)) * c) / d) /
        (hi[0] - lo[0]);
      if (contour) {
        // Include the changing contour in both surface tangents for lighting.
        const point = (row, angle) => [
          row[1] * Math.sin(angle),
          row[0],
          row[3] + row[2] * Math.cos(angle) - row[4] * contour(angle),
        ];
        const diff = (a, b) => a.map((v, k) => v - b[k]);
        const around = diff(point(profile[i], a + 0.01), point(profile[i], a - 0.01));
        const up = diff(point(hi, a), point(lo, a));
        ring.push([...point(profile[i], a), ...norm(cross(around, up))]);
      } else ring.push([w * s, y, z + d * c, ...norm([s / w, -slope, c / d])]);
    }
    if (last)
      for (let j = 0; j < N; j++) {
        const a = ((j + 0.5) * 2 * PI) / N;
        const col = color((y + lo[0]) / 2, Math.abs(Math.sin(a)), Math.cos(a));
        if (!groups.has(col)) groups.set(col, []);
        groups
          .get(col)
          .push(...last[j], ...last[j + 1], ...ring[j], ...ring[j], ...last[j + 1], ...ring[j + 1]);
      }
    if (rings) rings.push(ring);
    last = ring;
  }
  if (decorate) decorate(groups, rings);
  return Array.from(groups, ([color, data]) => [mesh(data), color]);
}
const skyeHelmet = skyePanels(
  [
    [-0.207, 0.005, 0.008],
    [-0.202, 0.156, 0.194, -0.023],
    [-0.18, 0.18, 0.224, -0.032],
    [-0.148, 0.19, 0.241, -0.035],
    [-0.098, 0.208, 0.238, -0.023],
    [-0.076, 0.211, 0.232, -0.02],
    [-0.053, 0.213, 0.245, -0.019],
    [0.021, 0.218, 0.246, -0.014],
    [0.051, 0.217, 0.24, -0.01],
    [0.07, 0.212, 0.233, -0.007],
    [0.088, 0.209, 0.224],
    [0.137, 0.19, 0.204, 0.009],
    [0.183, 0.154, 0.164, 0.016],
    [0.218, 0.092, 0.095, 0.017],
    [0.229, 0.001, 0.001, 0.017],
  ],
  (y, side, back) => {
    if (y < -0.18) return '181824';
    if (back < -0.22 && y > -0.098 && y < 0.088) {
      if (y < -0.076 || y > 0.07) return '101222';
      return y > 0.021 ? '5bbed6' : y > -0.053 ? '194468' : '11253f';
    }
    if (y < -0.148 || (side < 0.24 && y > 0.088)) return 'fff4ed';
    if (back > 0.12 && Math.abs(y - 0.085 * side + 0.042) < 0.024) return 'fff4ed';
    return skyePink;
  }
);
const skyeTorso = skyePanels(
  [
    [-0.3, 0.055, 0.072],
    [-0.245, 0.201, 0.169, 0.018],
    [-0.164, 0.278, 0.213, 0.022],
    [-0.072, 0.316, 0.231, 0.018],
    [0.008, 0.315, 0.222, 0.014],
    [0.067, 0.298, 0.207, 0.01],
    [0.12, 0.264, 0.189],
    [0.17, 0.221, 0.165],
    [0.22, 0.181, 0.143],
    [0.3, 0.147, 0.121],
    [0.39, 0.137, 0.116],
    [0.46, 0.147, 0.122],
    [0.535, 0.176, 0.14],
    [0.59, 0.209, 0.166, -0.009],
    [0.64, 0.248, 0.19, -0.024],
    [0.7, 0.274, 0.208, -0.039],
    [0.77, 0.28, 0.212, -0.045],
    [0.83, 0.271, 0.202, -0.043],
    [0.896, 0.245, 0.174, -0.024],
    [0.95, 0.228, 0.141, -0.006],
    [1.015, 0.207, 0.12],
    [1.065, 0.157, 0.107],
    [1.105, 0.075, 0.073],
  ],
  (y, side, back) => {
    // High-cut bottoms and a halter top with a narrow back tie.
    if (y < 0.12) {
      const edge = back > 0 ? 0.76 : 0.69;
      return y > 0.067 || side < edge + y * 1.48 ? skyePink : skyeSkin;
    }
    if (y > 0.59 && y < 0.64) return skyePink;
    if (back < 0 && y >= 0.64 && y < 0.95 && Math.abs(side - 0.49) < 0.59 - (y - 0.64) * 1.08)
      return skyePink;
    return skyeSkin;
  }
);
const skyeParts = {
  arm: tailor(
    [
      [-0.24, 0.015, 0.015],
      [-0.1, 0.078, 0.08],
      [0.12, 0.087, 0.09],
      [0.63, 0.074, 0.076],
      [1, 0.061, 0.064],
      [1.15, 0.026, 0.026],
    ],
    null
  ),
  forearm: tailor(
    [
      [-0.15, 0.036, 0.036],
      [0.08, 0.071, 0.071],
      [0.32, 0.072, 0.074],
      [0.9, 0.052, 0.05],
      [1, 0.048, 0.05],
    ],
    null
  ),
  thigh: tailor(
    [
      [-0.2, 0.035, 0.04],
      [-0.08, 0.137, 0.14],
      [0.13, 0.148, 0.15],
      [0.44, 0.125, 0.129],
      [0.84, 0.088, 0.09],
      [1, 0.084, 0.084],
      [1.17, 0.03, 0.03],
    ],
    null
  ),
  calf: tailor(
    [
      [-0.15, 0.036, 0.036],
      [0.05, 0.086, 0.083],
      [0.34, 0.091, 0.098],
      [0.76, 0.064, 0.06],
      [1, 0.054, 0.052],
    ],
    null
  ),
};
function drawSkye(q, P) {
  const head = headAxes(q),
    skin = skyeSkin,
    suit = skyePink;
  const fit = (part, a, b, col) => fit57(skyeParts[part], P[a], P[b], head, col);
  for (const [g, col] of skyeTorso) fit57(g, P[0], P[1], head, col);
  rod(I, skin, P[1], P[2], 0.079);
  for (const [g, col] of skyeHelmet) draw(g, head, col);
  const chest = head.slice(),
    hips = head.slice();
  chest.set(P[1], 12);
  hips.set(P[0], 12);
  const span = Math.hypot(...P[1].map((v, i) => v - P[0][i]));
  const back = [0, -0.38 * span, 0.17];
  ball(chest, suit, ...back, 0.032, 0.025, 0.027);
  box(head, '17192a', 0, -0.143, -0.277, 0.105, 0.03, 0.012);
  box(head, '262032', 0, -0.091, 0.207, 0.124, 0.026, 0.015);
  for (const s of [-1, 1]) {
    const arm = s < 0 ? 3 : 9,
      leg = arm + 3;
    fit('arm', q.separated?.[arm] ?? arm, arm + 1, skin);
    fit('forearm', q.separated?.[arm + 1] ?? arm + 1, arm + 2, skin);
    fit('thigh', q.separated?.[leg] ?? leg, leg + 1, skin);
    fit('calf', q.separated?.[leg + 1] ?? leg + 1, leg + 2, skin);
    // Visor pivots and cheek guards.
    part(cyl, head, '171c2a', s * 0.211, 0.003, -0.037, 0.048, 0.02, 0.048, 0, PI / 2);
    part(cyl, head, 'e8f2fc', s * 0.222, 0.003, -0.037, 0.023, 0.012, 0.023, 0, PI / 2);
    rod(head, 'fff4ed', [s * 0.18, -0.105, -0.125], [s * 0.129, -0.143, -0.21], 0.014);
    rod(chest, suit, [s * 0.131, -0.1 * span, -0.171], [s * 0.088, 0.072, -0.053], 0.017);
    rod(chest, suit, [s * 0.088, 0.072, -0.053], [s * 0.125, 0.029, 0.102], 0.017);
    const crossTie = [0, -0.205 * span, 0.177];
    rod(chest, suit, [s * 0.125, 0.029, 0.102], crossTie, 0.016);
    rod(chest, suit, crossTie, [-s * 0.148, -0.38 * span, 0.134], 0.016);
    rod(chest, suit, back, [s * 0.05, -0.38 * span - 0.092, 0.183], 0.012);
    const knot = [s * 0.297, 0.082 * span, 0.013];
    ball(hips, suit, ...knot, 0.034, 0.026, 0.031);
    rod(hips, suit, knot, [s * 0.343, -0.038, 0.065], 0.014);
    rod(hips, suit, knot, [s * 0.323, -0.069, -0.023], 0.012);
    const boot = head.slice();
    boot.set(P[leg + 2], 12);
    ball(boot, '172934', 0, 0.025, -0.018, 0.087, 0.103, 0.109);
    ball(boot, suit, 0, -0.011, -0.067, 0.091, 0.066, 0.16);
    ball(boot, 'fff3d8', 0, -0.062, -0.067, 0.092, 0.024, 0.164);
  }
  hands03(P, skin, !race.foot && !q.separated);
}

export { drawSkye, skyePanels };
