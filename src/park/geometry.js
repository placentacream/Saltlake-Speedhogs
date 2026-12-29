import { groundCut } from '../world/craters.js';
import { blastSites } from '../state.js';
import { drawPerimeter, radial } from './perimeter.js';
import { cross, norm, PI } from '../math.js';
import {
  bowls,
  cell,
  columns,
  edge,
  jumps,
  moonshot,
  parkHeight,
  parkHeights,
  pipes,
  rows,
  hoops,
} from './layout.js';

const tau = 2 * PI;
const amber = 'ffbe15',
  orange = 'ff491c',
  white = 'fff6d6',
  teal = '00b7bf',
  navy = '222337',
  steel = '566279';
const colours = new Map();
function rgb(hex) {
  if (!colours.has(hex))
    colours.set(
      hex,
      hex.match(/../g).map((c) => parseInt(c, 16) / 255)
    );
  return colours.get(hex);
}
const sub = (a, b) => a.map((v, i) => v - b[i]);
function paint(x, d) {
  for (const [cx, cd, rx, rd] of bowls) {
    const r = ((x - cx) / rx) ** 2 + ((d - cd) / rd) ** 2;
    if (r < 1.18) return [cx, cd, rx, rd];
  }
  for (const [cx, cd, width, length] of pipes) {
    const u = Math.abs(x - cx),
      v = Math.abs(d - cd);
    if (u <= width + 20 && v < length)
      return u > width + 2
        ? navy
        : u > width - 2
          ? white
          : u > width - 7
            ? orange
            : u > width - 10
              ? amber
              : 'b59a85';
  }
  for (const [cx, cd, w, run, , t, side, landing] of jumps) {
    const u = Math.abs(side ? d - cd : x - cx),
      along = side ? x - cx : d - cd;
    if (u < w + 14 && along > -run - t && along < (landing ?? run) + t) {
      const v = Math.abs(along);
      if (u > w + 2) return '495163';
      if (u > w - 1) return teal;
      if (v < t + 2) return amber;
      if (v < t + 4) return '242636';
      if (v < t + 7) return white;
      return '86566a';
    }
  }
  if (d > moonshot.start && d < moonshot.end && Math.abs(x) < moonshot.halfWidth + moonshot.shoulder)
    return '424964';
  const border = Math.min(x - edge.left, edge.right - x, d - edge.near, edge.far - d);
  if (border < 26) return border < 11 ? navy : '7a899d';
  return 'b2afac';
}

// A tile contains 16 × 16 cells. A crater subdivides each cell into at most
// 36 quads. Reuse storage across rebuilds and transfer only the occupied slice.
const tile = 16;
let tileScratch;
export function parkTile(i, j) {
  const x = edge.left + i * cell,
    d = edge.near + j * cell;
  const heights = parkHeights();
  const out = (tileScratch ??= new Float32Array(tile * tile * 36 * 6 * 10));
  let cursor = 0;
  function point(v, N, col, mat) {
    out[cursor++] = v[0];
    out[cursor++] = v[1];
    out[cursor++] = v[2];
    out[cursor++] = N[0];
    out[cursor++] = N[1];
    out[cursor++] = N[2];
    if (mat === 1 && col.length === 4) {
      out[cursor++] = (v[0] - col[0]) / col[2];
      out[cursor++] = (-v[2] - col[1]) / col[3];
      out[cursor++] = 0;
      out[cursor++] = 4;
    } else {
      out[cursor++] = col[0];
      out[cursor++] = col[1];
      out[cursor++] = col[2];
      out[cursor++] = mat;
    }
  }
  const normal = [0, 0, 0],
    shade = [0, 0, 0],
    baseShade = [0.62, 0.63, 0.67];
  const sites = blastSites.filter(
    (v) =>
      v.park && Math.abs(v.x - x - 16) < 18 + 1.86 * v.radius && Math.abs(v.d - d - 16) < 18 + 1.86 * v.radius
  );
  let low = Infinity,
    high = -Infinity;
  for (let b = 0; b < tile; b++)
    for (let a = 0; a < tile; a++) {
      const X = x + a * cell,
        D = d + b * cell,
        k = (j + b) * columns + i + a;
      if (radial(X + 1, D + 1)) continue;
      if (
        sites.some(
          (v) => Math.abs(v.x - X - 1) < 1 + 1.86 * v.radius && Math.abs(v.d - D - 1) < 1 + 1.86 * v.radius
        )
      ) {
        const surface = paint(X + 1, D + 1),
          base = typeof surface === 'string' ? rgb(surface) : surface;
        function sample(x, d) {
          const y = parkHeight(x, d),
            h = groundCut(x, d, y);
          low = Math.min(low, h);
          high = Math.max(high, h);
          return [x, h, -d, y - h];
        }
        function face(A, B, C) {
          const ax = B[0] - A[0],
            ay = B[1] - A[1],
            az = B[2] - A[2],
            bx = C[0] - A[0],
            by = C[1] - A[1],
            bz = C[2] - A[2],
            nx = ay * bz - az * by,
            ny = az * bx - ax * bz,
            nz = ax * by - ay * bx,
            length = Math.hypot(nx, ny, nz) || 1;
          normal[0] = nx / length;
          normal[1] = ny / length;
          normal[2] = nz / length;
          const depth = (A[3] + B[3] + C[3]) / 3,
            scorch = Math.min(1, Math.abs(depth) * 8),
            grey = 0.31 - 0.16 * Math.min(1, Math.max(0, depth)) + 0.035 * Math.sin(A[0] * 22 + B[2] * 18);
          let col = base,
            mat = 1;
          if (scorch > 0.06) {
            const source = base.length === 4 ? baseShade : base;
            for (let k = 0; k < 3; k++) shade[k] = source[k] + (grey + 0.015 * k - source[k]) * scorch;
            col = shade;
            mat = 1.45;
          }
          point(A, normal, col, mat);
          point(B, normal, col, mat);
          point(C, normal, col, mat);
        }
        let prev;
        for (let iz = 0; iz <= 6; iz++) {
          const row = [];
          for (let ix = 0; ix <= 6; ix++) {
            row.push(sample(X + ix / 3, D + iz / 3));
            if (ix && iz) {
              face(prev[ix - 1], prev[ix], row[ix]);
              face(prev[ix - 1], row[ix], row[ix - 1]);
            }
          }
          prev = row;
        }
        continue;
      }
      const l = heights[k],
        r = heights[k + 1],
        f = heights[k + 1 + columns],
        g = heights[k + columns];
      const A = [X, l, -D],
        B = [X + cell, r, -D],
        C = [X + cell, f, -D - cell],
        E = [X, g, -D - cell];
      const surface = paint(X + 1, D + 1);
      const tint = typeof surface === 'string' ? rgb(surface) : surface;
      const n1 = norm([l - r, cell, f - r]),
        n2 = norm([g - f, cell, g - l]);
      point(A, n1, tint, 1);
      point(B, n1, tint, 1);
      point(C, n1, tint, 1);
      point(A, n2, tint, 1);
      point(C, n2, tint, 1);
      point(E, n2, tint, 1);
      low = Math.min(low, l, r, f, g);
      high = Math.max(high, l, r, f, g);
    }
  return {
    data: out.slice(0, cursor),
    bounds: [x + 16, (low + high) / 2, -d - 16, Math.hypot(23, (high - low) / 2) + 1],
  };
}

// All park scenery is static. Upload spatial groups once and cull whole
// groups against the current camera and light frusta each frame.
export function makePark(upload) {
  let data = [];
  function point(p, n, c, type = 0) {
    data.push(p[0], p[1], p[2], n[0], n[1], n[2]);
    // Bowls interpolate local coordinates so their paint stays circular even at the lip.
    if (type === 1 && c.length === 4) data.push((p[0] - c[0]) / c[2], (-p[2] - c[1]) / c[3], 0, 4);
    else data.push(c[0], c[1], c[2], type);
  }
  function tri(a, b, c, col, type = 0) {
    const n = norm(cross(sub(b, a), sub(c, a))),
      tint = rgb(col);
    point(a, n, tint, type);
    point(b, n, tint, type);
    point(c, n, tint, type);
  }
  function quad(a, b, c, d, col, type = 0) {
    tri(a, b, c, col, type);
    tri(a, c, d, col, type);
  }
  function flush(x, y, d, r, shadow = true) {
    if (data.length) upload(new Float32Array(data), [x, y, -d, r], shadow);
    data = [];
  }
  function box(x, y, d, w, h, l, col, kind = 0) {
    const p = Array.from({ length: 8 }, (_, i) => [
      x + (i & 1 ? 0.5 : -0.5) * w,
      y + (i & 2 ? 0.5 : -0.5) * h,
      -d + (i & 4 ? 0.5 : -0.5) * l,
    ]);
    for (const [a, b, c, e] of [
      [0, 2, 3, 1],
      [4, 5, 7, 6],
      [0, 4, 6, 2],
      [1, 3, 7, 5],
      [2, 6, 7, 3],
      [0, 1, 5, 4],
    ])
      quad(p[a], p[b], p[c], p[e], col, kind);
  }
  function pipe(a, b, r, col, kind = 0, sides = 6) {
    const axis = norm(sub(b, a));
    const x = norm(cross(axis, Math.abs(axis[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0])),
      z = cross(axis, x);
    function p(base, j) {
      const t = (tau * j) / sides;
      return base.map((v, i) => v + r * (x[i] * Math.cos(t) + z[i] * Math.sin(t)));
    }
    for (let j = 0; j < sides; j++) quad(p(a, j), p(a, j + 1), p(b, j + 1), p(b, j), col, kind);
  }

  // Sun, clouds and haze are drawn on the inside of this camera-centred box.
  box(0, 0, 0, 1000, 1000, 1000, white, -1);
  flush(0, 0, 0, 3000, false);

  for (let j = 0; j < rows - 1; j += tile)
    for (let i = 0; i < columns - 1; i += tile) {
      const mesh = parkTile(i, j);
      if (mesh.data.length) upload(mesh.data, mesh.bounds, true, { i, j });
    }
  // Salt flats and layered, faceted peaks surround the concrete.
  quad([-1250, -22, 940], [1250, -22, 940], [1250, -22, -1510], [-1250, -22, -1510], 'dfac95', 3);
  for (let layer = 0; layer < 3; layer++) {
    const radius = 560 + layer * 192;
    const ridge = (i, t) => {
      const a = (tau * i) / 177;
      const peak =
        95 +
        layer * 57 +
        Math.sin(a * 13 + layer) * 30 +
        Math.sin(a * 27) * 17 +
        Math.sin(a * 63 + layer) * 21;
      const r = radius - 110 * t + 23 * Math.sin(a * 14 + layer) + 8 * Math.cos(a * 51);
      return [r * Math.cos(a), peak * (1 - t * t) - 35 * t, -310 + r * Math.sin(a)];
    };
    for (let i = 0; i < 177; i++)
      for (let j = 0; j < 4; j++) {
        const t = j * 0.25;
        const col = j === 0 && ridge(i, 0)[1] > 152 ? 'ebdbce' : ['88515b', '956970', '765b78'][layer];
        quad(ridge(i, t), ridge(i + 1, t), ridge(i + 1, t + 0.25), ridge(i, t + 0.25), col, 3);
      }
  }
  flush(0, 0, 320, 2000, false);

  // Safety paint, chrome coping and flags follow the same curved ramp.
  for (const side of [-1, 1]) {
    for (let d = -14; d < moonshot.lip; d += 2) {
      const x = side * 17.6,
        a = parkHeight(x, d),
        b = parkHeight(x, d + 2);
      pipe([x, a + 0.48, -d], [x, b + 0.48, -d - 2], 0.18, white);
      if (d % 4 === 0) box(x, a + 0.2, d, 0.32, 0.52, 0.34, navy);
      if ((d + 6) % 12 === 0) {
        const height = 7.8,
          col = (d + 6) % 24 === 0 ? orange : teal;
        const y = a + height;
        pipe([x, a, -d], [x, y, -d], 0.095, navy);
        quad(
          [x, y, -d],
          [x + side * 1.9, y - 0.4, -d - 2.4],
          [x + side * 1.9, y - 5.9, -d - 2.4],
          [x, y - 5.5, -d],
          col,
          2
        );
        quad(
          [x, y - 1, -d + 0.02],
          [x + side * 1.9, y - 1.4, -d - 2.38],
          [x + side * 1.9, y - 2.1, -d - 2.38],
          [x, y - 1.7, -d + 0.02],
          white,
          2
        );
      }
    }
    flush(side * 18, 32, (moonshot.lip - 14) / 2, Math.hypot(42, (moonshot.lip + 14) / 2));
  }

  // Flight gates trace the arc of a straight, full-throttle takeoff.
  for (const { d, y, r } of hoops) {
    for (let j = 0; j < 56; j++) {
      const at = (t, radius, z = 0) => [
        Math.cos((t * tau) / 56) * radius,
        y + Math.sin((t * tau) / 56) * radius,
        -d + z,
      ];
      const col = j % 7 === 0 ? white : j % 7 < 3 ? orange : amber;
      pipe(at(j, r), at(j + 1, r), 0.61, col, 2, 8);
      pipe(at(j, r + 0.98), at(j + 1, r + 0.98), 0.23, navy);
      if (j % 7 === 0) {
        pipe(at(j, r - 0.25), at(j, r + 1.88), 0.38, white, 2);
        pipe(at(j + 0.08, r + 2), at(j + 1.6, r + 1.68), 0.18, teal, 2);
      }
    }
    flush(0, y, d, r + 4, false);
  }

  // Floodlight trusses and strings of pennants frame the main run.
  function lightTower(x, d, h) {
    const floor = parkHeight(x, d),
      y = floor + h;
    for (const a of [-1, 1]) {
      pipe([x + a * 1.25, floor, -d], [x + a * 1.25, y, -d], 0.21, navy);
      for (let k = 0; k < h - 3; k += 4)
        pipe([x + a * 1.25, floor + k, -d], [x - a * 1.25, floor + k + 4, -d], 0.085, steel);
    }
    box(x, y, d, 10, 4, 0.75, navy);
    for (let i = -2; i <= 2; i++)
      for (const k of [-1, 1]) {
        box(x + i * 1.91, y + 0.91 * k, d, 1.61, 1.45, 1.02, white, 2);
      }
    box(x, y - 2.37, d, 10, 0.41, 0.9, orange, 2);
    flush(x, floor + h * 0.5, d, h * 0.62 + 5);
  }
  for (const side of [-1, 1]) {
    lightTower(side * 29, 47, 32);
    lightTower(side * 38, moonshot.lip, 51);
    for (const d of [162, 310, 410, 586, 670]) lightTower(side * 227, d, 47);
    for (const d of [310, 412, 550]) lightTower(side * 31, d, 26);
  }
  drawPerimeter(quad, flush);
  // Bright metal edges make the bowls and quarterpipes readable from above.
  for (const [cx, cd, rx, rd] of bowls) {
    function rim(i) {
      const a = (tau * i) / 80,
        x = cx + Math.cos(a) * rx,
        d = cd + Math.sin(a) * rd;
      return [x, parkHeight(x, d) + 0.08, -d];
    }
    for (let i = 0; i < 80; i++) pipe(rim(i), rim(i + 1), 0.21, i % 10 < 5 ? white : navy);
    flush(cx, 0, cd, Math.max(rx, rd) + 2);
  }
  for (const [cx, cd, width, length, h] of pipes) {
    for (const sign of [-1, 1]) {
      const x = cx + width * sign;
      for (let d = cd - length; d < cd + length; d += 2)
        pipe([x, parkHeight(x, d) + 0.18, -d], [x, parkHeight(x, d + 2) + 0.18, -d - 2], 0.23, white);
    }
    flush(cx, h * 0.5, cd, Math.hypot(width, length, h) + 4);
  }
}
