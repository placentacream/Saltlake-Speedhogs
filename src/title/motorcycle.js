import { assembly, material as m, TAU } from './geometry.js';

const ink = m('0d101e'),
  rubber = m('1b1a24'),
  leather = m('212031'),
  pad = m('353549'),
  seam = m('55505c');
const gunmetal = m('44404b', 1),
  chrome = m('bfb5ad', 1),
  silver = m('84808a', 1),
  alloy = m('eaa552', 1);
const paint = m('ffffff', 5),
  darkPaint = m('ac6945', 5),
  ivory = m('fff2d6', 2);
const glass = m('172236', 2),
  visor = m('302039', 3),
  light = m('fffcd2', 4),
  tail = m('ff1908', 4);
const sides = [-1, 1];
const { PI, sin, cos } = Math;
export const axle = 0.745,
  radius = 0.348;

function wheels(g, detail) {
  const { tube, ring, box, face } = g;
  for (const end of sides) {
    const z = end * axle,
      front = end > 0,
      w = front ? 0.082 : 0.103,
      y = radius;
    g.part(end);
    const pt = (r, a, x) => [x, y + r * cos(a), z + r * sin(a)];
    ring([0, y, z], y - w, w, rubber, undefined, TAU, detail ? 64 : 28, detail ? 18 : 8);
    tube([-0.067, y, z], [0.067, y, z], 0.064, gunmetal);
    for (let s of sides) {
      ring([s * (w - 0.022), y, z], 0.222, 0.013, gunmetal);
      ring([s * (w - 0.016), y, z], 0.225, 0.005, paint);
      ring([s * (w - 0.002), y, z], 0.241, 0.003, ink);
      for (let j = 0; j < 6; j++) {
        const a = (TAU * j) / 6;
        tube(pt(0.025, a, s * 0.031), pt(0.22, a + 0.14, s * (w - 0.024)), 0.019, gunmetal, 0.012, 6);
        if (detail)
          tube(pt(0.1, a + 0.13, s * 0.04), pt(0.22, a + 0.35, s * (w - 0.032)), 0.009, silver, 0.006, 5);
      }
      const disc = front ? 0.15 : 0.111;
      tube([s * 0.069, y, z], [s * 0.075, y, z], disc, silver, disc, detail ? 36 : 14);
      tube([s * 0.075, y, z], [s * 0.079, y, z], disc * 0.65, gunmetal, disc * 0.65, 12);
      if (detail) {
        for (let j = 0; j < 18; j++) {
          const a = (TAU * j) / 18;
          tube(pt(disc * 0.86, a, s * 0.075), pt(disc * 0.86, a, s * 0.076), 0.007, ink, 0.007, 5);
          if (j % 3 === 0)
            tube(pt(disc * 0.52, a, s * 0.078), pt(disc * 0.52, a, s * 0.083), 0.008, alloy, 0.008, 6);
        }
        for (let i = 0; i < 28; i++) {
          const a = (TAU * i) / 28;
          const mark = (t, a) => pt(y - w + (w + 0.001) * cos(t), a + 0.135 * t, s * w * sin(t));
          face(mark(0.12, a), mark(0.12, a + 0.015), mark(1.31, a + 0.02), ink, mark(1.31, a));
        }
      }
    }
    g.part(0);
    for (let s of sides) {
      tube([s * 0.079, y, z], [s * 0.145, y, z], 0.048, gunmetal);
      tube([s * 0.145, y, z], [s * 0.15, y, z], 0.024, chrome, 0.024, 6);
      if (front) {
        const a = [s * 0.122, y, z],
          b = [s * 0.122, 0.99, 0.456];
        tube(a, b, 0.035, chrome);
        tube(a, [s * 0.122, 0.5, 0.674], 0.047, gunmetal);
        tube([s * 0.122, 0.59, 0.637], b, 0.043, alloy);
        tube([s * 0.122, 0.59, 0.637], [s * 0.122, 0.62, 0.623], 0.047, ink);
        box([s * 0.105, 0.39, 0.63], [0.052, 0.132, 0.068], paint, [0.34, 0, 0]);
      } else {
        tube([s * 0.114, y, z], [s * 0.155, 0.42, -0.07], 0.058, silver, 0.069, 6);
        tube([s * 0.112, y, z], [s * 0.155, 0.58, -0.22], 0.032, gunmetal);
        const shock = (t) => [s * 0.14, 0.38 + 0.35 * t, -0.61 + 0.26 * t];
        tube(shock(0), shock(1), 0.025, chrome);
        for (let i = 0; i < 8; i++) tube(shock(0.21 + i * 0.084), shock(0.255 + i * 0.084), 0.053, alloy);
      }
    }
    // Front mudguard follows the tyre, leaving room for the fork.
    if (front)
      for (let j = 0; j < 16; j++) {
        const vertex = (j, k) => {
          let a = -1.22 + j * 0.139;
          return pt(0.389 - 0.031 * k * k, a, 0.111 * k);
        };
        for (let k = -1; k < 1; k++)
          face(
            vertex(j, k),
            vertex(j, k + 1),
            vertex(j + 1, k + 1),
            j === 13 ? ivory : paint,
            vertex(j + 1, k)
          );
      }
  }
}

function chassis(g, detail) {
  const { tube, box, ball, shell, face } = g;
  // Seat, tapered tail section and rear lamp.
  shell(
    [
      [-1, 0.916, 0.02, 0.01],
      [-0.95, 0.91, 0.13, 0.049],
      [-0.64, 0.843, 0.185, 0.096],
      [-0.27, 0.747, 0.15, 0.073],
      [0.04, 0.74, 0.123, 0.09],
    ],
    paint
  );
  shell(
    [
      [-0.88, 0.96, 0.128, 0.017],
      [-0.73, 0.934, 0.154, 0.044],
      [-0.46, 0.845, 0.157, 0.043],
      [-0.27, 0.814, 0.15, 0.045],
      [-0.045, 0.824, 0.115, 0.026],
    ],
    ink
  );
  box([0, 0.889, -0.971], [0.225, 0.065, 0.051], ink);
  box([0, 0.895, -1], [0.185, 0.037, 0.018], tail);
  for (let s of sides) {
    const v = (y, z) => [s * (0.18 + (z + 0.64) * 0.1), y, z];
    face(v(0.92, -0.75), v(0.88, -0.52), v(0.82, -0.52), ivory, v(0.893, -0.75));
    tube([s * 0.12, 0.75, -0.52], [s * 0.13, 0.355, -0.105], 0.036, gunmetal);
    tube([s * 0.12, 0.72, -0.61], [s * 0.14, 0.73, 0.22], 0.038, gunmetal);
    tube([s * 0.13, 0.4, -0.09], [s * 0.162, 0.8, 0.433], 0.055, silver, 0.079, 6);
  }
  // V-twin, finned cylinders, header pipes and twin slash-cut exhausts.
  box([0, 0.43, 0.018], [0.34, 0.29, 0.45], ink);
  for (let n of sides) {
    const center = (y) => [0, 0.465 + y, 0.046 + y * n * 0.48];
    tube(center(0), center(0.245), 0.143, gunmetal, 0.146, 8);
    if (detail)
      for (let i = 0; i < 7; i++)
        box(center(0.058 + i * 0.025), [0.362, 0.009, 0.211], silver, [n * 0.42, 0, 0]);
  }
  for (let s of sides) {
    const x = s * 0.195;
    tube([0, 0.404, 0], [x, 0.404, 0], 0.148, gunmetal, 0.148, 20);
    tube([x, 0.404, 0], [s * 0.21, 0.404, 0], 0.121, silver, 0.119, 20);
    tube([s * 0.21, 0.404, 0], [s * 0.214, 0.404, 0], 0.081, gunmetal);
    if (detail)
      for (let j = 0; j < 6; j++) {
        const a = (j * TAU) / 6;
        tube(
          [s * 0.209, 0.404 + 0.1 * cos(a), 0.1 * sin(a)],
          [s * 0.222, 0.404 + 0.1 * cos(a), 0.1 * sin(a)],
          0.011,
          chrome,
          0.011,
          6
        );
      }
    const pipe = [
      [x, 0.62, 0.218],
      [x, 0.48, 0.33],
      [x, 0.26, 0.253],
      [x, 0.207, 0.08],
      [x, 0.207, -0.35],
      [s * 0.255, 0.295, -0.56],
    ];
    for (let i = 1; i < pipe.length; i++) {
      tube(pipe[i - 1], pipe[i], 0.035, silver);
      ball(pipe[i], [0.035, 0.035, 0.035], silver);
    }
    const can = (t) => [s * (0.22 + 0.05 * t), 0.235 + t * 0.242, -0.401 - 0.58 * t];
    tube(can(0), can(0.2), 0.039, silver, 0.085);
    tube(can(0.2), can(0.93), 0.085, gunmetal, 0.088);
    tube(can(0.93), can(1), 0.088, chrome, 0.07);
    tube(can(0.999), can(1.012), 0.05, ink);
    for (let t of [0.26, 0.8]) tube(can(t), can(t + 0.04), 0.089, silver);
    tube([s * 0.09, 0.43, -0.22], [s * 0.31, 0.43, -0.22], 0.022, gunmetal);
  }
  // Tank and angular side panels with the team's ivory racing stripe.
  shell(
    [
      [-0.18, 0.821, 0.03, 0.02],
      [-0.066, 0.835, 0.175, 0.084],
      [0.15, 0.857, 0.215, 0.151],
      [0.32, 0.88, 0.2, 0.143],
      [0.464, 0.868, 0.116, 0.086],
    ],
    paint,
    16
  );
  for (let s of sides) {
    const v = (z, y, x = 0.219) => [s * x, y, z];
    face(v(0.05, 0.862), v(0.29, 0.899), v(0.29, 0.85), ivory, v(0.066, 0.811));
    face(v(0.114, 0.844), v(0.22, 0.861), v(0.192, 0.813), ink, v(0.115, 0.81));
    face(v(0.14, 0.81), v(0.207, 0.82), v(0.138, 0.779), ivory);
    // Belly pan and cooling vents.
    face(v(0.233, 0.78), v(0.55, 0.86, 0.247), v(0.435, 0.53, 0.23), paint, v(0.335, 0.25, 0.21));
    face(
      v(0.335, 0.25, 0.21),
      v(0.272, 0.18, 0.202),
      v(-0.13, 0.163, 0.202),
      darkPaint,
      v(0.112, 0.263, 0.216)
    );
    face(
      v(0.276, 0.641, 0.238),
      v(0.505, 0.735, 0.249),
      v(0.485, 0.678, 0.247),
      ivory,
      v(0.287, 0.596, 0.237)
    );
    for (let i = 0; i < 3; i++)
      box(v(0.36, 0.557 - i * 0.044, 0.239), [0.009, 0.018, 0.101], ink, [-0.31, 0, 0]);
  }
  // Nose fairing, dark bubble screen and double headlamp surrounds.
  shell(
    [
      [0.431, 0.925, 0.187, 0.102],
      [0.63, 0.953, 0.278, 0.172],
      [0.835, 0.966, 0.268, 0.158],
      [0.955, 0.946, 0.225, 0.121],
      [0.979, 0.938, 0.195, 0.081],
    ],
    paint,
    16,
    0.66
  );
  shell(
    [
      [0.487, 1.11, 0.179, 0.125],
      [0.592, 1.119, 0.184, 0.096],
      [0.777, 1.068, 0.171, 0.084],
      [0.867, 1.043, 0.149, 0.033],
    ],
    glass,
    12,
    0.78
  );
  tube([-0.18, 1.116, 0.493], [-0.13, 1.208, 0.487], 0.011, ink);
  tube([0.18, 1.116, 0.493], [0.13, 1.208, 0.487], 0.011, ink);
  tube([-0.13, 1.208, 0.487], [0.13, 1.208, 0.487], 0.01, ink);
  for (let s of sides) {
    let x = s * 0.102;
    tube([x, 0.94, 0.945], [x, 0.94, 1.006], 0.105, ink, 0.102, 24);
    tube([x, 0.94, 1.005], [x, 0.94, 1.014], 0.086, chrome, 0.084, 24);
    tube([x, 0.94, 1.013], [x, 0.94, 1.02], 0.074, light, 0.071, 24);
    if (detail) for (let i = -2; i <= 2; i++) box([x, 0.94 + i * 0.022, 1.021], [0.103, 0.002, 0.002], ivory);
    const v = (z, y, x = 0.28) => [s * x, y, z];
    face(v(0.456, 0.916, 0.208), v(0.635, 0.925), v(0.636, 0.99), ivory, v(0.456, 0.977, 0.21));
    face(v(0.635, 0.925), v(0.838, 0.936, 0.269), v(0.838, 0.99, 0.271), ivory, v(0.635, 0.99));
    ball(v(0.666, 0.894, 0.272), [0.017, 0.035, 0.054], alloy);
    tube([s * 0.115, 1.034, 0.46], [s * 0.388, 0.992, 0.464], 0.023, gunmetal);
    tube([s * 0.254, 1.002, 0.463], [s * 0.398, 0.988, 0.463], 0.027, ink);
    tube([s * 0.257, 1.02, 0.484], [s * 0.407, 0.974, 0.518], 0.01, chrome);
    // Mirrors are attached to the fairing, clear of the rider's knuckles.
    tube([s * 0.213, 1.04, 0.698], [s * 0.36, 1.142, 0.641], 0.014, ink);
    ball([s * 0.378, 1.15, 0.641], [0.078, 0.043, 0.041], leather, [0, -s * 0.21, s * 0.11]);
  }
}
function rider(g, detail) {
  const { tube, box, ball, face } = g;
  const hip = [0, 0.969, -0.312],
    chest = [0, 1.264, 0.121];
  const line = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
  function band(a, b, t, u, r, c) {
    tube(line(a, b, t), line(a, b, u), r, c, r, 14);
  }
  ball(hip, [0.222, 0.156, 0.19], leather);
  tube(hip, chest, 0.158, leather, 0.246, 14);
  ball(chest, [0.266, 0.198, 0.181], leather);
  ball([0, 1.291, 0.044], [0.237, 0.162, 0.246], pad, [0.62, 0, 0]);
  tube([0, 1.27, 0.18], [0, 1.446, 0.319], 0.117, ink);
  // Leather racing suit with padded joints. Each glove wraps around its own grip.
  for (const s of sides) {
    const at = (x, y, z) => [s * x, y, z];
    const thigh = at(0.129, 0.95, -0.27),
      knee = at(0.271, 0.664, 0.086),
      ankle = at(0.239, 0.495, -0.284);
    tube(thigh, knee, 0.134, leather, 0.108);
    ball(thigh, [0.132, 0.122, 0.132], leather);
    tube(knee, ankle, 0.088, leather, 0.069);
    ball(knee, [0.11, 0.113, 0.115], leather);
    ball(at(0.325, 0.664, 0.1), [0.068, 0.097, 0.11], pad, [0.43, 0, 0]);
    ball(at(0.368, 0.67, 0.127), [0.024, 0.067, 0.072], gunmetal, [0.43, 0, 0]);
    tube(at(0.25, 0.93, -0.285), at(0.359, 0.733, 0.017), 0.025, paint, 0.032);
    band(knee, ankle, 0.36, 0.47, 0.094, ivory);
    band(knee, ankle, 0.49, 0.57, 0.094, paint);
    band(knee, ankle, 0.57, 0.96, 0.088, ink);
    ball(ankle, [0.08, 0.094, 0.09], ink);
    ball(at(0.259, 0.462, -0.205), [0.085, 0.071, 0.161], leather, [-0.04, 0, 0]);
    box(at(0.26, 0.415, -0.2), [0.148, 0.034, 0.251], ink);
    box(at(0.278, 0.463, -0.151), [0.136, 0.022, 0.081], paint);
    const shoulder = at(0.226, 1.313, 0.13),
      elbow = at(0.414, 1.09, 0.092),
      fist = at(0.339, 1.011, 0.462);
    tube(shoulder, elbow, 0.127, leather, 0.087);
    ball(shoulder, [0.145, 0.132, 0.141], paint);
    ball(at(0.275, 1.335, 0.12), [0.114, 0.119, 0.122], pad);
    ball(at(0.286, 1.35, 0.13), [0.108, 0.111, 0.116], paint);
    band(shoulder, elbow, 0.3, 0.46, 0.12, ivory);
    band(shoulder, elbow, 0.46, 0.56, 0.111, paint);
    ball(elbow, [0.095, 0.098, 0.096], leather);
    ball(at(0.441, 1.092, 0.09), [0.075, 0.083, 0.081], pad);
    tube(elbow, fist, 0.095, leather, 0.057);
    band(elbow, fist, 0.18, 0.5, 0.094, paint);
    band(elbow, fist, 0.3, 0.36, 0.095, ivory);
    band(elbow, fist, 0.62, 0.77, 0.079, pad);
    band(elbow, fist, 0.74, 0.81, 0.079, ivory);
    ball(fist, [0.083, 0.071, 0.082], ink);
    for (let i = 0; i < 4; i++) {
      const x = 0.293 + i * 0.031;
      tube(at(x, 1.071, 0.481), at(x, 1.017, 0.55), 0.019, pad, 0.016);
      ball(at(x, 1.072, 0.489), [0.019, 0.021, 0.021], i === 3 ? paint : seam);
    }
    if (detail)
      for (let j = 0; j < 4; j++) band(thigh, knee, 0.44 + j * 0.057, 0.463 + j * 0.057, 0.128, pad);
  }
  // Helmet and reflective visor share a pivot at the neck.
  g.part(2);
  const head = [0, 1.488, 0.385];
  ball(head, [0.193, 0.209, 0.225], ink, [0.13, 0, 0], detail ? 36 : 16);
  ball([0, 1.518, 0.389], [0.196, 0.19, 0.222], paint, [0.13, 0, 0], detail ? 36 : 16);
  // A wraparound lens with a raised seal and parallel racing stripes.
  const oval = (a, t, r = 1) => [
    r * 0.197 * sin(a) * cos(t),
    1.513 + r * 0.192 * sin(t),
    0.39 + r * 0.227 * cos(a) * cos(t),
  ];
  const patch = (a, b, c, d, r, coat) =>
    face(oval(a, c, r), oval(a, d, r), oval(b, d, r), coat, oval(b, c, r));
  const steps = detail ? 48 : 16;
  for (let j = 0; j < steps; j++) {
    let a = -1.32 + (j * 2.64) / steps,
      b = a + 2.64 / steps;
    patch(a, b, -0.43, 0.32, 1.027, ink);
    if (j > 0 && j < steps - 1)
      for (let i = 0; i < 12; i++) patch(a, b, -0.37 + i * 0.05, -0.37 + (i + 1) * 0.05, 1.057, visor);
    patch(a, b, 0.32, 0.37, 1.025, ivory);
  }
  for (let i = 0; i < 24; i++) {
    const v = (h, t) => [
      h,
      1.517 + 0.194 * sin(t) * Math.sqrt(1 - (h / 0.196) ** 2),
      0.39 + 0.224 * cos(t) * Math.sqrt(1 - (h / 0.196) ** 2),
    ];
    const a = 0.357 + i * 0.12,
      b = a + 0.12;
    for (const [l, r, col] of [
      [-0.05, -0.037, ivory],
      [-0.029, 0.029, ink],
      [0.037, 0.05, ivory],
    ]) {
      face(v(l, a), v(l, b), v(r, b), col, v(r, a));
    }
  }
  for (let s of sides) {
    tube([s * 0.183, 1.494, 0.434], [s * 0.21, 1.494, 0.434], 0.044, ink);
    tube([s * 0.21, 1.494, 0.434], [s * 0.213, 1.494, 0.434], 0.023, silver);
    tube([s * 0.211, 1.494, 0.434], [s * 0.215, 1.494, 0.434], 0.012, gunmetal, 0.012, 6);
    face([s * 0.192, 1.535, 0.36], [s * 0.148, 1.584, 0.248], [s * 0.176, 1.521, 0.285], ivory);
    face([s * 0.192, 1.487, 0.371], [s * 0.172, 1.506, 0.274], [s * 0.184, 1.46, 0.332], ivory);
  }
  ball([0, 1.392, 0.475], [0.171, 0.091, 0.151], paint, [-0.1, 0, 0]);
  box([0, 1.376, 0.613], [0.112, 0.039, 0.027], ink, [0.11, 0, 0]);
  for (let j = -2; j <= 2; j++) box([j * 0.018, 1.376, 0.628], [0.006, 0.029, 0.008], gunmetal, [0.11, 0, 0]);
  g.part(0);
}

export function motorcycle(detail = true) {
  const g = assembly(detail);
  wheels(g, detail);
  chassis(g, detail);
  rider(g, detail);
  return g.finish();
}
