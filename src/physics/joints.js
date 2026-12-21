import { clamp, dot } from '../math.js';

// Internal capsule contacts: distribute corrections to both segment endpoints.
const dollCapsules = [
  [0, 1, 0.19],
  [1, 2, 0.12],
  [3, 4, 0.115],
  [4, 5, 0.09],
  [9, 10, 0.115],
  [10, 11, 0.09],
  [6, 7, 0.12],
  [7, 8, 0.1],
  [12, 13, 0.12],
  [13, 14, 0.1],
];
function separatedSegments(a, b, c, d, r) {
  for (let k = 0; k < 3; k++) {
    if (Math.min(a[k], b[k]) - Math.max(c[k], d[k]) > r || Math.min(c[k], d[k]) - Math.max(a[k], b[k]) > r)
      return true;
  }
  return false;
}
function dollSelfContact(pts) {
  for (let i = 0; i < dollCapsules.length; i++)
    for (let j = i + 1; j < dollCapsules.length; j++) {
      let [a, b, ra] = dollCapsules[i],
        [c, d, rb] = dollCapsules[j];
      if (a === c || a === d || b === c || b === d) continue;
      // Proximal limbs are attached to the torso, so their overlap is intentional.
      if (i < 2 && [2, 4, 6, 8].includes(j)) continue;
      let A = pts[a],
        B = pts[b],
        C = pts[c],
        D = pts[d];
      if (A.island !== B.island || C.island !== D.island) continue;
      if (separatedSegments(A.pos, B.pos, C.pos, D.pos, ra + rb + 1e-9)) continue;
      let u = B.pos.map((v, k) => v - A.pos[k]),
        v = D.pos.map((x, k) => x - C.pos[k]);
      let uu = dot(u, u),
        vv = dot(v, v);
      if (uu < 1e-8 || vv < 1e-8) continue;
      let t = 0.5,
        h = 0.5;
      for (let k = 0; k < 3; k++) {
        t = clamp(
          dot(
            u,
            C.pos.map((x, n) => x + h * v[n] - A.pos[n])
          ) / uu,
          0,
          1
        );
        h = clamp(
          dot(
            v,
            A.pos.map((x, n) => x + t * u[n] - C.pos[n])
          ) / vv,
          0,
          1
        );
      }
      let delta = A.pos.map((x, k) => x + t * u[k] - C.pos[k] - h * v[k]),
        len = Math.hypot(...delta),
        depth = ra + rb - len;
      if (depth <= 0 || len < 1e-6) continue;
      let weights = [1 - t, t, -(1 - h), -h],
        nodes = [A, B, C, D];
      let mass = nodes.reduce((sum, n, k) => sum + n.inv * weights[k] * weights[k], 0);
      if (mass < 1e-8) continue;
      let impulse = (Math.min(depth, 0.06) * 0.65) / (mass * len);
      for (let k = 0; k < 4; k++)
        for (let axis = 0; axis < 3; axis++)
          nodes[k].pos[axis] += delta[axis] * impulse * weights[k] * nodes[k].inv;
    }
}
// Passive joint tone and angular limits, using mass-weighted angle gradients.
function humanJoint(pts, root, dt, pass) {
  let a = pts[root],
    b = pts[root + 1],
    c = pts[root + 2],
    leg = root === 6 || root === 12;
  if (a.island !== b.island || b.island !== c.island) return;
  let u = a.pos.map((v, k) => v - b.pos[k]),
    v = c.pos.map((x, k) => x - b.pos[k]);
  let U = Math.hypot(...u),
    V = Math.hypot(...v);
  if (U < 0.001 || V < 0.001) return;
  u = u.map((x) => x / U);
  v = v.map((x) => x / V);
  let cos = clamp(dot(u, v), -0.9999, 0.9999),
    angle = Math.acos(cos),
    sin = Math.sqrt(1 - cos * cos);
  let ga = v.map((x, k) => (cos * u[k] - x) / (U * sin)),
    gc = u.map((x, k) => (cos * v[k] - x) / (V * sin)),
    gb = ga.map((x, k) => -x - gc[k]);
  let ns = [a, b, c],
    gs = [ga, gb, gc],
    w = ns.reduce((sum, n, i) => sum + n.inv * dot(gs[i], gs[i]), 0);
  if (w < 1e-8) return;
  let min = leg ? 1.55 : 1.35,
    max = 3.13;
  let error = angle - clamp(angle, min, max);
  if (pass === 0) {
    // Weak extensor tone, not a prescribed pose; impacts can overcome it.
    let rate = ns.reduce((sum, n, i) => sum + dot(gs[i], n.vel), 0);
    let impulse = (clamp(((leg ? 2.65 : 2.35) - angle) * 5 - rate * 1.6, -12, 12) * dt) / w;
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) ns[i].vel[k] += gs[i][k] * impulse * ns[i].inv;
  } else if (Math.abs(error) > 1e-5) {
    let lambda = (-error * 0.8) / w;
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) ns[i].pos[k] += gs[i][k] * lambda * ns[i].inv;
  }
}

export { dollSelfContact, humanJoint };
