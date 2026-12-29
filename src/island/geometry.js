import { clamp, lerp } from '../math.js';
import { sea, airpark, yard } from './network.js';
import { size, step, smooth, landHeight, onApron } from './terrain.js';

// Coordinates in this module are [east, north, height]. Convert once on
// upload. Colour and material share two attributes with the game's meshes.
const colours = new Map();
export function rgb(value) {
  if (typeof value !== 'string') return value;
  if (!colours.has(value))
    colours.set(
      value,
      [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
    );
  return colours.get(value);
}
export const tint = (color, light) => rgb(color).map((x) => x * light);
const mix = (a, b, t) => rgb(a).map((v, i) => lerp(v, rgb(b)[i], t));
export function batch(x = 0, d = 0) {
  const data = [];
  function add(p, c, k = 0, u = 0, v = 0, w = 0) {
    data.push(p[0] - x, p[2], d - p[1], c[0], c[1], c[2], k, u, v, w);
  }
  function triangle(a, b, c, color, k) {
    const co = rgb(color);
    add(a, co, k);
    add(b, co, k);
    add(c, co, k);
  }
  function quad(a, b, c, d, color, k = 0, u = 1, v = 1) {
    const co = rgb(color);
    add(a, co, k);
    add(b, co, k, u);
    add(c, co, k, u, v);
    add(a, co, k);
    add(c, co, k, u, v);
    add(d, co, k, 0, v);
  }
  function box(X, D, y, width, depth, h, color, k = 0) {
    const a = X - width / 2,
      b = a + width,
      c = D - depth / 2,
      d = c + depth,
      t = y + h;
    const p = [a, c, y],
      q = [b, c, y],
      r = [b, d, y],
      s = [a, d, y];
    const P = [a, c, t],
      Q = [b, c, t],
      R = [b, d, t],
      S = [a, d, t];
    const style = k === 7 ? 0 : k;
    quad(p, q, Q, P, color, k, width / 2.6, h / 3.35);
    quad(r, s, S, R, tint(color, 0.75), k, width / 2.6, h / 3.35);
    quad(s, p, P, S, tint(color, 0.89), k, depth / 2.6, h / 3.35);
    quad(q, r, R, Q, tint(color, 0.65), k, depth / 2.6, h / 3.35);
    quad(P, Q, R, S, tint(color, 1.17), style);
    quad(s, r, q, p, tint(color, 0.57), style);
  }
  function mast(X, D, y, r, top, h, color, n = 7) {
    let p = [X + r, D, y],
      q = [X + top, D, y + h];
    for (let j = 1; j <= n; j++) {
      const a = (j * Math.PI * 2) / n,
        b = [X + r * Math.cos(a), D + r * Math.sin(a), y],
        c = [X + top * Math.cos(a), D + top * Math.sin(a), y + h];
      const co = tint(color, 0.87 - 0.22 * Math.cos(a - 1));
      if (top > 0) {
        quad(p, b, c, q, co);
        triangle(q, c, [X, D, y + h], color);
      } else triangle(p, b, c, co);
      p = b;
      q = c;
    }
  }
  function beam(a, b, r, color, k = 0) {
    const dx = b[0] - a[0],
      dd = b[1] - a[1],
      dy = b[2] - a[2],
      flat = Math.hypot(dx, dd),
      len = Math.hypot(flat, dy) || 1;
    const c = flat ? dx / flat : 1,
      s = flat ? dd / flat : 0;
    const corners = (p) =>
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([m, n]) => [
        p[0] - s * m * r - (c * dy * n * r) / len,
        p[1] + c * m * r - (s * dy * n * r) / len,
        p[2] + (flat * n * r) / len,
      ]);
    const p = corners(a),
      q = corners(b);
    for (let i = 0; i < 4; i++)
      quad(p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i], tint(color, [0.63, 0.84, 1.14, 1][i]), k);
  }
  return { x, d, data, add, triangle, quad, box, mast, beam };
}
export function backdrop() {
  const m = batch(),
    r = 1;
  const a = [-r, r, -r],
    b = [r, r, -r],
    c = [r, -r, -r],
    d = [-r, -r, -r];
  const A = [-r, r, r],
    B = [r, r, r],
    C = [r, -r, r],
    D = [-r, -r, r];
  for (const corners of [
    [a, b, B, A],
    [b, c, C, B],
    [c, d, D, C],
    [d, a, A, D],
    [A, B, C, D],
    [a, b, c, d],
  ])
    m.quad(...corners, 'ffffff', -2);
  return m;
}
export function ocean() {
  const m = batch(),
    a = 3500;
  m.quad([-a, -a, sea], [a, -a, sea], [a, a, sea], [-a, a, sea], '008bad', -1);
  return m;
}

// Four fine cells can share the original two triangles when every edge
// midpoint and the diagonal midpoint lie on those triangles exactly.
function canMerge(grid, k, row) {
  const a = grid[k],
    b = grid[k + 2],
    c = grid[k + 2 * row + 2],
    d = grid[k + 2 * row];
  return (
    grid[k + 1] * 2 === a + b &&
    grid[k + row] * 2 === a + d &&
    grid[k + row + 1] * 2 === a + c &&
    grid[k + row + 2] * 2 === b + c &&
    grid[k + 2 * row + 1] * 2 === c + d
  );
}

export function tileLand(map, i, j, span, stride) {
  const x = i * span,
    d = j * span,
    m = batch(x, d);
  const precise = span === size && stride === step ? map.block(i, j) : null;
  const n = precise ? Math.sqrt(precise.length) - 1 : span / stride;
  const refined = precise && n === 2 * (size / step);
  stride = span / n;
  const vertices = [];
  let low = 1e6,
    high = -1e6;
  for (let b = 0; b <= n; b++)
    for (let a = 0; a <= n; a++) {
      const X = x + a * stride,
        D = d + b * stride,
        surface = precise ? precise[vertices.length] : map.grade(X, D);
      const y = landHeight(X, D, surface);
      vertices.push([X, D, y]);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
  if (high < sea - 0.25) return m;
  const pad = (x, d) => Math.abs(x - yard[0]) < 145 && Math.abs(d - yard[1]) < 135;
  for (let b = 0; b < n; b++)
    for (let a = 0; a < n; a++) {
      const slot = b * (n + 1) + a;
      const merged = refined && canMerge(precise, (b & ~1) * (n + 1) + (a & ~1), n + 1);
      if (merged && ((a | b) & 1)) continue;
      const skip = merged ? 2 : 1,
        width = stride * skip,
        A = vertices[slot],
        B = vertices[slot + skip],
        C = vertices[slot + (n + 2) * skip],
        D = vertices[slot + (n + 1) * skip];
      if (Math.max(A[2], B[2], C[2], D[2]) < sea - 0.2) continue;
      const X = A[0] + width / 2,
        Z = A[1] + width / 2,
        Y = (A[2] + C[2]) * 0.5;
      const apron = onApron(X, Z);
      const concrete = apron && Z >= airpark[1] + 8;
      const near = !concrete && width <= 16 ? map.nearest(X, Z, 28) : null;
      let kind = 1,
        half = 0,
        axisX = 0,
        axisD = 0;
      if (near && near.dist <= near.r.width + width * 0.78 + 1) {
        kind = { bridge: 3, trail: 4, runway: 5 }[near.r.kind] || 2;
        half = near.r.width;
        axisX = Math.sin(near.heading);
        axisD = Math.cos(near.heading);
      } else if (pad(X, Z) || apron) {
        kind = 6;
        half = 1000;
      }
      const dry = smooth((-Z - 520) / 970),
        tropics = smooth((Z - 580) / 1050);
      const meadow = mix(mix('90b95d', '519d71', tropics), 'df9c55', dry);
      const slopes = mix('ad8063', 'b25637', dry);
      const land = mix(meadow, slopes, smooth((Y + 24) / 125));
      const beach = mix('ffdf9b', land, smooth((Y - sea - 3) / 16));
      // At a junction two tangents share the same surface. Use the union
      // of their edge distances and leave the centre of the crossing clear.
      const crossing =
        near && half > 0 && half < 100 && Math.min(near.along, near.r.length - near.along) < 24;
      if (crossing) kind = 6;
      const along = near?.along || 0,
        side = near?.side || 0;
      function paint(v, col) {
        if (apron && kind === 6 && half === 1000) {
          m.add(v, col, kind, v[0] - airpark[0], v[1] - airpark[1], 1024);
          return;
        }
        const u = side + (v[0] - X) * axisD - (v[1] - Z) * axisX;
        const t = along + (v[0] - X) * axisX + (v[1] - Z) * axisD;
        if (crossing) {
          if (v[3] === undefined) {
            const q = map.nearest(v[0], v[1], 34);
            v[3] = q ? q.r.width - q.dist : -20;
          }
          m.add(v, col, kind, 0, t, v[3]);
        } else m.add(v, col, kind, u, t, half);
      }
      function face(p, q, r) {
        const riseX = ((q[2] - p[2]) * (r[1] - p[1]) - (r[2] - p[2]) * (q[1] - p[1])) / (width * width);
        const riseD = ((q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2])) / (width * width);
        const gradient = Math.hypot(riseX, riseD);
        const light =
          0.65 +
          0.38 * clamp((1 + 0.64 * riseX + 0.48 * riseD) / Math.sqrt(1 + gradient * gradient), -0.6, 1.4);
        const col = tint(mix(beach, slopes, smooth((gradient - 0.5) / 0.4)), light);
        paint(p, col);
        paint(q, col);
        paint(r, col);
      }
      face(A, B, C);
      face(A, C, D);
    }
  // Vertical skirts hide differences between neighbouring sampling rates.
  if (low !== high)
    for (let a = 0; a < n; a++) {
      const u = n * (n + 1) + a,
        v = a * (n + 1);
      for (const [i, j] of [
        [a, a + 1],
        [u, u + 1],
        [v, v + n + 1],
        [v + n, v + 2 * n + 1],
      ]) {
        const p = vertices[i],
          q = vertices[j];
        if (Math.max(p[2], q[2]) < sea - 0.5) continue;
        m.quad(p, q, [q[0], q[1], q[2] - 65], [p[0], p[1], p[2] - 65], '90735d');
      }
    }
  return m;
}
