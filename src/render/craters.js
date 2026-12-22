import { City } from '../world/city.js';
import { materials, soil } from '../world/finish.js';
import { gl, program } from './context.js';
import { blastSites, graphics, race, track } from '../state.js';
import { I } from '../math.js';
import { draw, mesh, tri } from './mesh.js';
import { pathAt, pathPoint } from '../world/path.js';
import { contactHeight } from '../physics/suspension.js';
import { blastSurface, craterEdge } from '../physics/craters.js';

const shardCache = [];
let blastCountLoc, blastDataLoc;

export function brokenSlab(id) {
  if (shardCache[id]) return shardCache[id];
  let state = id * 7351 + 478,
    rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const verts = [],
    top = [],
    bottom = [],
    n = 5 + (id % 5);
  for (let i = 0; i < n; i++) {
    const a = ((i + rand() * 0.55) * 6.283185) / n,
      l = i === 1 ? 0.24 + rand() * 0.12 : 0.39 + 0.21 * rand(),
      x = l * Math.cos(a),
      z = l * Math.sin(a);
    top.push([x, 0.18 + 0.33 * rand(), z]);
    bottom.push([x * (0.62 + 0.44 * rand()), -0.22 - 0.3 * rand(), z * (0.6 + 0.42 * rand())]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(verts, [0.04, 0.48, -0.06], top[j], top[i]);
    tri(verts, [0, -0.47, 0], bottom[i], bottom[j]);
    tri(verts, top[i], top[j], bottom[j]);
    tri(verts, top[i], bottom[j], bottom[i]);
  }
  const g = mesh(verts);
  g.shard = id + 1;
  graphics.bound = null;
  return (shardCache[id] = g);
}

export function blastMeshes(b) {
  const bins = Array.from({ length: 17 }, () => []),
    at = (x, y, d) => pathPoint([x, y, -d]);
  function face(a, c, h, j, k) {
    tri(bins[k], a, c, h);
    tri(bins[k], a, h, j);
  }
  if (b.radius) {
    const ring = [],
      segments = 80;
    for (let i = 0; i <= 20; i++) {
      const row = [];
      for (let j = 0; j < segments; j++) {
        const ang = (2 * Math.PI * j) / segments,
          noise = Math.sin(j * 81 + i * 39 + b.phase),
          dist = b.radius * craterEdge(ang, b.phase) * (i === 20 ? 1.335 : (i ? i + 0.31 * noise : 0) / 15);
        const x = b.x + dist * Math.cos(ang),
          d = b.d + dist * Math.sin(ang);
        row.push(at(x, contactHeight(x, d, b.base) + (i === 20 ? -0.025 : 8e-3), d));
      }
      row.push(row[0]);
      ring.push(row);
    }
    for (let i = 0; i < 20; i++)
      for (let j = 0; j < segments; j++) {
        const k = i + 2 * Math.sin(j * 0.55 + b.phase) + 1.6 * Math.cos(j * 14.53 + i * 9.2);
        let shade = k < 6 ? 0 : k < 11 ? 1 : k < 14 ? 2 : 3;
        if (i >= 10 && i + 0.74 * (k - i) > 12.55) {
          const a = (2 * Math.PI * (j + 0.5)) / segments,
            s = (b.radius * craterEdge(a, b.phase) * (i + 0.5)) / 15;
          shade = blastSurface(b.x + s * Math.cos(a), b.d + s * Math.sin(a));
        }
        face(ring[i][j], ring[i + 1][j], ring[i + 1][j + 1], ring[i][j + 1], shade);
      }
  }
  if (b.radius > 0.45) {
    let seed = (b.phase * 1e8) | 0;
    const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
    for (let cluster = 0; cluster < 24; cluster++) {
      const bearing = b.phase + ((cluster + rnd()) * Math.PI) / 12,
        scale = Math.min(1, b.radius / 4) * (0.48 + 0.65 * rnd());
      for (let chip = 0; chip < 6; chip++) {
        const a = bearing + (rnd() - 0.5) * 0.24,
          rho = b.radius * craterEdge(a, b.phase) * (0.77 + rnd() * (chip ? 0.54 : 0.22));
        const x = b.x + rho * Math.cos(a),
          d = b.d + rho * Math.sin(a),
          y = contactHeight(x, d, b.base);
        if (y < b.base - 0.65 || Math.abs(y - b.base) > 2) continue;
        const mat = blastSurface(x, d),
          tone = mat === 4 ? 10 : mat === 5 ? 12 : 14;
        const rad = scale * (chip === 0 ? 0.23 + 0.19 * rnd() : 0.05 + 0.14 * rnd()),
          tilt = a + rnd() * 2,
          hard = mat < 6;
        const top = [],
          foot = [],
          count = 4 + Math.floor(rnd() * 3);
        const cap = at(x, y + rad * (hard ? 0.57 : 0.83), d);
        for (let n = 0; n < count; n++) {
          const ang = tilt + (6.283185 * (n + 0.23 * rnd())) / count,
            len = rad * (0.72 + 0.48 * rnd()),
            dx = len * Math.cos(ang),
            dz = len * Math.sin(ang);
          foot.push(at(x + dx, y - rad * 0.45, d + dz));
          const height = rad * (0.35 + 0.16 * rnd() + 0.31 * Math.cos(ang - tilt));
          top.push(at(x + 0.81 * dx, y + height, d + 0.81 * dz));
        }
        for (let n = 0; n < count; n++) {
          const m = (n + 1) % count;
          face(foot[n], foot[m], top[m], top[n], tone);
          tri(bins[rnd() < 0.78 ? tone + 1 : tone], cap, top[n], top[m]);
        }
      }
    }
  }
  if (track.course?.city && Math.abs(b.x) + b.size > 7) {
    const inside = (i, j) => {
      const a = (i * Math.PI) / 28,
        t = (j * Math.PI) / 26,
        l = b.size * 0.996;
      return [
        b.x + l * Math.sin(a) * Math.cos(t),
        b.y + l * Math.cos(a),
        b.d + l * Math.sin(a) * Math.sin(t),
      ];
    };
    for (let i = 0; i < 28; i++)
      for (let j = 0; j < 52; j++) {
        const [x, y, d] = inside(i + 0.5, j + 0.5);
        if (
          y < b.base - 0.1 ||
          !City.solidWall(x, d, y, 0.15) ||
          blastSites.some((o) => o !== b && Math.hypot(x - o.x, y - o.y, d - o.d) < o.size - 0.04)
        )
          continue;
        face(
          at(...inside(i, j)),
          at(...inside(i + 1, j)),
          at(...inside(i + 1, j + 1)),
          at(...inside(i, j + 1)),
          Math.sin(i * 17 + j * 55) > 0.6 ? 3 : 0
        );
      }
  }
  for (const [g] of b.meshes) gl.deleteBuffer(g.b);
  b.meshes = bins.flatMap((v, i) =>
    v.length
      ? [
          [
            i === 16 ? Object.assign(mesh(v), { mat: materials[soil[track.course.wild][1]] }) : mesh(v),
            [
              '28292b',
              '424343',
              '60646a',
              '545557',
              '383e45',
              '818b98',
              '8d8068',
              'a79771',
              '647a43',
              'd5aa69',
              '26272b',
              '53565b',
              '737273',
              'a5a9ae',
              '4c5056',
              '85898f',
              soil[track.course?.wild]?.[0],
            ][i],
          ],
        ]
      : []
  );
  graphics.bound = null;
}

// 1 cuts holes in the scene, 2 only adds soot to the crater, 0 turns both off.
export function cutScene(mode) {
  if (!blastSites.length) return;
  blastCountLoc ??= gl.getUniformLocation(program, 'cutCount');
  blastDataLoc ??= gl.getUniformLocation(program, 'cuts[0]');
  const data = [];
  if (mode) {
    for (const b of blastSites)
      if (Math.abs(b.d - race.p.d) < 360)
        data.push(
          ...pathPoint([b.x, b.y, -b.d]),
          b.size,
          b.base,
          b.radius,
          b.phase,
          track.path3 ? pathAt(b.d).h : 0
        );
  }
  gl.uniform1i(blastCountLoc, ((mode === 2 ? -1 : 1) * data.length) / 8);
  if (data.length) gl.uniform4fv(blastDataLoc, new Float32Array(data));
}

export function drawBlastSites() {
  const cull = gl.isEnabled(gl.CULL_FACE);
  if (blastSites.length) {
    gl.disable(gl.CULL_FACE);
    cutScene(2);
    for (const b of blastSites)
      if (Math.abs(b.d - race.p.d) < 350) for (const [g, col] of b.meshes) draw(g, I, col);
    cutScene(0);
    if (cull) gl.enable(gl.CULL_FACE);
  }
}
