import { I, cross, model, mul, norm } from '../math.js';
import * as G from '../wild/gfx.js';

// A pen draws shapes in the frame of whatever it is attached to: x right, y up
// and f forward. The same drawing code bakes scenery and animates live things.
export const live = (g, m, c, k) => G.add(g, m, c, k);

export function pen(emit, m = I, fine = false) {
  const on = (g, c, x, y, f, sx, sy = sx, sf = sx, k = G.GLOSS, turn = 0, tilt = 0, pitch = 0) => {
    emit(g, mul(m, model(x, y, -f, sx, sy, sf, -turn, tilt, pitch)), c, k, fine);
    return P;
  };
  const P = {
    m,
    on,
    at: (x, y, f, turn = 0, s = 1, tilt = 0, pitch = 0) => pen(emit, mul(m, model(x, y, -f, s, s, s, -turn, tilt, pitch)), fine),
    small: () => pen(emit, m, true),
    // A round bar between two points in this frame.
    bar(c, a, b, r, k = G.GLOSS, g = G.post) {
      const p = [a[0], a[1], -a[2]],
        q = [b[0], b[1], -b[2]];
      const d = q.map((v, i) => v - p[i]),
        l = Math.hypot(...d) || 0.01,
        y = norm(d),
        x = norm(cross(y, Math.abs(y[1]) > 0.96 ? [0, 0, 1] : [0, 1, 0])),
        z = cross(x, y);
      const t = new Float32Array([
        x[0] * r, x[1] * r, x[2] * r, 0,
        y[0] * l, y[1] * l, y[2] * l, 0,
        z[0] * r, z[1] * r, z[2] * r, 0,
        (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, 1,
      ]);
      emit(g, mul(m, t), c, k, fine);
      return P;
    },
    // Points joined by round bars with a ball at each bend.
    pipe(c, points, r, k = G.GLOSS) {
      points.forEach((p, i) => {
        if (i) P.bar(c, points[i - 1], p, r, k, G.tube);
        on(G.bead, c, p[0], p[1], p[2], r, r, r, k);
      });
      return P;
    },
  };
  for (const name of ['box', 'ball', 'tube', 'cone', 'hoop', 'dome', 'bead', 'post', 'donut', 'cup', 'bulb', 'wedge', 'star', 'heart', 'leaf', 'rock', 'slab', 'pin'])
    P[name] = (...a) => on(G[name], ...a);
  return P;
}
export const place = (emit, x, y, d, heading = 0, s = 1) => pen(emit, model(x, y, -d, s, s, s, -heading));
