import { batch } from './geometry.js';
const dark = '1c2738',
  metal = 'a6b4ba',
  white = 'fff8dc',
  glass = '354e62',
  tyre = '20212a';
function wheel(m, x, d, y, r, width, rim) {
  const n = rim ? 12 : 6;
  let v = [x, d + r, y];
  for (let i = 1; i <= n; i++) {
    const a = (i * Math.PI * 2) / n,
      q = [x, d + r * Math.cos(a), y + r * Math.sin(a)];
    if (rim) {
      m.beam(v, q, 0.022, tyre);
      if (i % 2) m.beam(q, [x, d, y], 0.008, metal);
    } else
      m.quad(
        [x - width, ...v.slice(1)],
        [x + width, ...v.slice(1)],
        [x + width, q[1], q[2]],
        [x - width, q[1], q[2]],
        tyre
      );
    v = q;
  }
}
export function cyclist(w, k) {
  const m = batch(),
    { box, beam, mast } = m;
  const col = w.color;
  const hub = [0, -0.04, 0.31],
    seat = [0, -0.18, 0.93],
    grip = [0, 0.5, 1.02];
  for (const f of [-0.56, 0.56]) {
    wheel(m, 0, f, 0.362, 0.34, 0.028, true);
    beam([0, f, 0.36], f < 0 ? seat : grip, 0.026, col);
    beam([0, f, 0.36], hub, 0.02, col);
  }
  beam(hub, seat, 0.033, col);
  beam(seat, grip, 0.025, col);
  beam(hub, grip, 0.031, col);
  beam([-0.32, 0.5, 1.02], [0.32, 0.5, 1.02], 0.026, dark);
  box(0, -0.15, 0.9, 0.22, 0.29, 0.11, tyre);
  box(0, -0.14, 0.98, 0.31, 0.36, 0.2, dark);
  beam([0, -0.15, 1.05], [0, 0.13, 1.51], 0.175, col);
  mast(0.0, 0.21, 1.49, 0.145, 0.14, 0.29, w.skin);
  mast(0, 0.17, 1.7, 0.195, 0.132, 0.13, col);
  box(0, 0.34, 1.64, 0.29, 0.04, 0.05, dark);
  for (const side of [-1, 1]) {
    const hip = [side * 0.136, -0.14, 1],
      a = (k * Math.PI) / 6 + side * Math.PI * 0.5;
    const foot = [side * 0.136, 0.184 * Math.cos(a) - 0.05, 0.32 + 0.184 * Math.sin(a)];
    const knee = [side * 0.151, 0.14 + 0.13 * Math.sin(a) + 0.09 * Math.cos(a), 0.662 + 0.1 * Math.sin(a)];
    beam(hip, knee, 0.071, dark);
    beam(knee, foot, 0.056, w.skin);
    box(foot[0], foot[1], foot[2] - 0.035, 0.113, 0.23, 0.077, white);
    beam(hub, foot, 0.021, dark);
    beam([side * 0.17, 0.12, 1.45], [side * 0.26, 0.49, 1.02], 0.05, w.skin);
  }
  return m;
}
// The intermediate silhouettes preserve the dimensions, paint and heading
// of the live meshes. The detailed car and biker take over close to the eye.
export function vehicle(agent) {
  const m = batch(),
    { box, beam, mast } = m,
    c = agent.color;
  if (agent.kind === 'car') {
    const roof = [1.21, 1.39, 1.44, 1.46, 1.11][agent.style],
      l = [4, 4.26, 3.52, 4.26, 4.4][agent.style],
      cab = [1.42, 1.62, 2, 2.45, 1.22][agent.style];
    box(0, 0, 0.25, 1.94, l, 0.59, c);
    box(0, 0.13 - cab * 0.23, 0.83, 1.62, cab, roof - 0.83, glass);
    box(0, 0.13 - cab * 0.23, roof - 0.04, 1.57, cab, 0.09, c);
    for (const s of [-1, 1]) {
      box(0.69 * s, l * 0.5, 0.63, 0.43, 0.06, 0.16, white);
      box(0.69 * s, -l * 0.5, 0.63, 0.4, 0.06, 0.18, 'db332b');
      for (const f of [-1.23, 1.23]) box(0.91 * s, f, 0, 0.245, 0.68, 0.51, tyre);
    }
  } else {
    for (const f of [-0.79, 0.79]) wheel(m, 0, f, 0.43, 0.426, 0.156, false);
    box(0, 0, 0.49, 0.53, 1.77, 0.42, c);
    box(0, -0.3, 0.87, 0.4, 0.63, 0.28, dark);
    beam([0, -0.19, 1.12], [0, 0.08, 1.62], 0.212, c);
    mast(0, 0.15, 1.62, 0.21, 0.21, 0.41, c, 6);
    box(0, 0.32, 1.79, 0.38, 0.075, 0.135, dark);
    for (const s of [-1, 1]) {
      beam([0.19 * s, 0.03, 1.53], [0.34 * s, 0.44, 1], 0.086, dark);
      beam([0.23 * s, -0.28, 1.1], [0.31 * s, 0.14, 0.53], 0.102, dark);
    }
    box(0, -1.03, 0.68, 0.18, 0.16, 0.12, 'ff3333');
    box(0, 0.9, 0.91, 0.34, 0.16, 0.35, white);
  }
  return m;
}
export function silhouette(w) {
  const m = batch(),
    { box, beam } = m;
  box(0, 0, 0.84, 0.44, 0.32, 0.74, w.look === 'glam' ? 'd82f63' : w.look === 'strong' ? dark : w.color);
  box(0, 0, 1.57, 0.32, 0.34, 0.32, w.skin);
  box(0, 0, 1.81, 0.35, 0.37, 0.127, w.hair);
  for (const s of [-1, 1]) {
    beam([s * 0.115, 0, 0.9], [s * 0.144, s * 0.113, 0.04], 0.09, dark);
    beam([s * 0.242, 0, 1.45], [s * 0.33, -s * 0.12, 0.84], 0.075, w.skin);
  }
  return m;
}
export function pip() {
  const m = batch();
  for (const side of [-1, 1])
    for (const d of [-1, 1])
      m.triangle([side * 0.4, 0, 0.3], [0, d * 0.4, 0.3], [0, 0, -0.16], side === d ? 'fe4086' : 'ff82bf');
  return m;
}
