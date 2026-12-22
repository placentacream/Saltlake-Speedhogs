import { I, cross, norm } from '../math.js';
import { ball, box, rod } from './mesh.js';
import { sceneTime } from './theme.js';

// Salty, the club mascot: a big biker hog in a leather lid and orange goggles.
// Built on the same joints as every other rider, so he fights, crashes and
// celebrates like the rest of them.
const skin = 'f59a8d',
  pale = 'ffc3b0',
  blush = 'd96a72',
  leather = '2b2438',
  shell = '3a3252',
  denim = '3c5f8f',
  teal = '12b5b0',
  brass = 'ffc336',
  boot = '1c1826';

export function drawHogHead(head, scale = 1, time = 0) {
  const s = (v) => v * scale;
  const b = (col, x, y, z, w, h, d, ...turn) => ball(head, col, s(x), s(y), s(z), s(w), s(h), s(d), ...turn);
  const r = (col, p, q, w) => rod(head, col, p.map(s), q.map(s), s(w));
  b(skin, 0, 0.02, 0, 0.25, 0.25, 0.235);
  // Jowls and chin.
  b(skin, 0, -0.1, -0.05, 0.225, 0.155, 0.185);
  // Snout with nostrils, tusks either side and a grin beneath.
  r(pale, [0, -0.035, -0.18], [0, -0.04, -0.345], 0.112);
  b(pale, 0, -0.04, -0.34, 0.118, 0.094, 0.03);
  for (const side of [-1, 1]) {
    b('7b2338', side * 0.043, -0.04, -0.366, 0.022, 0.034, 0.014);
    r('fff6dc', [side * 0.125, -0.15, -0.185], [side * 0.15, -0.055, -0.25], 0.023);
    b('fff6dc', side * 0.153, -0.043, -0.257, 0.018, 0.026, 0.018);
    b('ffffff', side * 0.09, 0.052, -0.21, 0.056, 0.05, 0.032);
    b('1a1122', side * 0.08, 0.05, -0.237, 0.024, 0.028, 0.012);
    r('1a1122', [side * 0.035, 0.085, -0.238], [side * 0.142, 0.115, -0.196], 0.014);
    // Ears flap a little in the wind.
    const flap = 0.12 * Math.sin(time * 9 + side);
    b(skin, side * 0.265, 0.085, 0.03, 0.12, 0.07, 0.045, side * 0.3, side * (0.45 + flap));
    b(blush, side * 0.272, 0.085, 0.003, 0.082, 0.042, 0.028, side * 0.3, side * (0.45 + flap));
    // Goggles pushed up on the lid.
    r('d8dde8', [side * 0.088, 0.17, -0.175], [side * 0.088, 0.18, -0.245], 0.07);
    r('ffa329', [side * 0.088, 0.18, -0.245], [side * 0.088, 0.181, -0.254], 0.055);
  }
  b('7d1f35', 0, -0.153, -0.2, 0.095, 0.028, 0.04);
  b('ffffff', 0, -0.143, -0.222, 0.075, 0.013, 0.025);
  // Leather lid with the club stripe, and the goggle strap.
  b(shell, 0, 0.115, 0.015, 0.262, 0.2, 0.25);
  box(head, 'ff4c1f', 0, s(0.303), s(0.015), s(0.075), s(0.03), s(0.27));
  box(head, 'ffe9c4', 0, s(0.311), s(0.015), s(0.018), s(0.03), s(0.25));
  for (const side of [-1, 1]) r('7a3f1d', [side * 0.24, 0.15, 0.06], [side * 0.13, 0.17, -0.19], 0.026);
  b(brass, -0.335, 0.03, 0.02, 0.02, 0.028, 0.02);
}

export function drawHog(q, P, head) {
  const limb = (a, b, r, col) => P[a] && P[b] && rod(I, col, P[a], P[b], r);
  const up = norm(P[1].map((v, k) => v - P[0][k])),
    across = norm(P[9].map((v, k) => v - P[3][k])),
    front = norm(cross(up, across));
  const at = (p, u, f, x = 0) => p.map((v, k) => v + up[k] * u + front[k] * f + across[k] * x);
  const M = (p) => new Float32Array([...across, 0, ...up, 0, ...front, 0, ...p, 1]);
  // front points out of the back when the shoulders are listed right to left.
  const facing = head[8] * front[0] + head[9] * front[1] + head[10] * front[2] > 0 ? -1 : 1;

  const body = M(at(P[0], 0.17, 0.03 * facing));
  ball(body, 'fff1dc', 0, 0.02, 0.05 * facing, 0.285, 0.29, 0.275);
  ball(M(P[1]), leather, 0, -0.07, -0.02 * facing, 0.32, 0.245, 0.23);
  // Open waistcoat over a white shirt, club colours on the back.
  ball(body, leather, 0, 0.04, -0.03 * facing, 0.305, 0.265, 0.255);
  const back = M(at(P[1], -0.13, -0.225 * facing));
  ball(back, 'ff4c1f', 0, 0, 0, 0.145, 0.145, 0.035);
  ball(back, brass, 0, 0, -0.012 * facing, 0.108, 0.108, 0.034);
  ball(back, pale, 0, -0.012, -0.028 * facing, 0.056, 0.042, 0.034);
  for (const side of [-1, 1]) {
    ball(back, '7b2338', side * 0.02, -0.012, -0.056 * facing, 0.01, 0.017, 0.012);
    ball(back, skin, side * 0.055, 0.062, -0.024 * facing, 0.026, 0.034, 0.02);
  }
  ball(M(P[0]), denim, 0, -0.01, 0, 0.275, 0.185, 0.235);
  box(M(at(P[0], 0.1, 0)), '7a3f1d', 0, 0, 0, 0.5, 0.05, 0.42);
  ball(M(at(P[0], 0.1, 0.225 * facing)), brass, 0, 0, 0, 0.06, 0.046, 0.03);

  for (const [a, b, c, side] of [
    [3, 4, 5, -1],
    [9, 10, 11, 1],
  ]) {
    ball(I, leather, ...P[a], 0.135, 0.125, 0.135);
    limb(a, b, 0.105, skin);
    ball(I, skin, ...P[b], 0.1, 0.1, 0.1);
    limb(b, c, 0.085, skin);
    const wrist = P[b].map((v, k) => v + (P[c][k] - v) * 0.8);
    rod(
      I,
      '1a1122',
      P[b].map((v, k) => v + (P[c][k] - v) * 0.62),
      wrist,
      0.095
    );
    // Fingerless gloves on two-toed trotters.
    ball(I, boot, ...P[c], 0.092, 0.08, 0.098);
    if (side) ball(I, brass, ...wrist, 0.03, 0.1, 0.1);
  }
  for (const [a, b, c] of [
    [6, 7, 8],
    [12, 13, 14],
  ]) {
    limb(a, b, 0.142, denim);
    ball(I, denim, ...P[b], 0.128, 0.128, 0.128);
    limb(b, c, 0.105, denim);
    const shaft = P[b].map((v, k) => v + (P[c][k] - v) * 0.55);
    rod(I, boot, shaft, P[c], 0.122);
    const toe = P[c].map((v, k) => v + front[k] * facing * 0.08 - (k === 1 ? 0.025 : 0));
    ball(I, boot, ...toe, 0.105, 0.075, 0.16);
    ball(
      I,
      brass,
      ...P[c].map((v, k) => v + front[k] * facing * 0.02 + (k === 1 ? 0.03 : 0)),
      0.117,
      0.018,
      0.117
    );
  }
  // Curly tail.
  let last = at(P[0], 0.06, -0.22 * facing);
  for (let i = 1; i <= 9; i++) {
    const t = i / 9,
      a = i * 0.95;
    const next = at(
      P[0],
      0.07 + 0.055 * Math.sin(a),
      -(0.22 + 0.17 * t) * facing,
      0.055 * Math.cos(a) - 0.05
    );
    rod(I, skin, last, next, 0.026 - 0.012 * t);
    last = next;
  }
  // Neckerchief with its tails out behind.
  const time = sceneTime(),
    neck = P[1].map((v, k) => v + (P[2][k] - v) * 0.42);
  ball(M(neck), teal, 0, 0, 0, 0.19, 0.075, 0.18);
  ball(M(neck), teal, 0, -0.09, 0.15 * facing, 0.1, 0.115, 0.06);
  const knot = neck.map((v, k) => v - front[k] * facing * 0.17);
  for (const side of [-1, 1]) {
    const flutter = 0.05 * Math.sin(time * 13 + side * 2);
    rod(
      I,
      teal,
      knot,
      knot.map(
        (v, k) => v - front[k] * facing * 0.2 + across[k] * (side * 0.07 + flutter) + up[k] * (flutter - 0.02)
      ),
      0.03
    );
  }
  drawHogHead(head, 1.12, time);
}
