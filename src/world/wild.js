import { gl } from '../render/context.js';
import { graphics, track } from '../state.js';
import { I, cross, model, norm } from '../math.js';
import { draw, mesh, tri } from '../render/mesh.js';
import { signMesh } from '../render/signs.js';
import { bend, center, hill, terrain } from './terrain.js';
import { passHit } from './emerald.js';
import { materials, soil } from './finish.js';
import { actors, decorate } from './wild-scenery.js';

// Salt Flats, Red Rock Arches, Frostbite Pass and Inferno Ridge are baked in
// 48 m chunks. One builder makes both the picture and the solid shapes, so
// whatever looks solid is solid, in exactly the same place.
export const CHUNK = 48;
const wave = (a, b) => Math.sin(a * 2.7 + b * 1.3) * 0.6 + Math.sin(a * 5.9 - b * 3.1) * 0.4;

class Builder {
  constructor(id, solidsOnly) {
    this.id = id;
    this.start = id * CHUNK;
    this.solidsOnly = solidsOnly;
    this.solids = [];
    this.groups = new Map();
    this.signs = [];
    this.seed = (id + 311) * 7919;
  }
  // The same sequence whether or not anything is drawn.
  random(a = 0, b = 1) {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return a + ((b - a) * this.seed) / 4294967296;
  }
  // True in the chunk that owns this distance along the road.
  owns(d) {
    return d >= this.start && d < this.start + CHUNK;
  }
  // World position from distance, metres from the centre line and height.
  at(d, off, up = 0) {
    return [center(d) + off, terrain(d, off) + up, -d];
  }
  face(paint, a, b, c) {
    if (this.solidsOnly) return;
    const key = paint.mat + ':' + paint.col;
    let g = this.groups.get(key);
    if (!g) this.groups.set(key, (g = { ...paint, data: [] }));
    tri(g.data, a, b, c);
  }
  quad(paint, a, b, c, d) {
    this.face(paint, a, b, c);
    this.face(paint, a, c, d);
  }
  capsule(a, b, r, s = r) {
    const u = b[0] - a[0],
      v = b[1] - a[1],
      w = b[2] - a[2],
      R = Math.max(r, s);
    this.solids.push({
      x: a[0],
      y: a[1],
      z: a[2],
      u,
      v,
      w,
      ll: Math.max(1e-6, u * u + v * v + w * w),
      r,
      s,
      minX: Math.min(a[0], b[0]) - R,
      maxX: Math.max(a[0], b[0]) + R,
      minZ: Math.min(a[2], b[2]) - R,
      maxZ: Math.max(a[2], b[2]) + R,
    });
  }
  // Upright box standing on p. Rotated boxes get an axis-aligned solid.
  box(paint, p, w, h, l, { turn = 0, solid = true } = {}) {
    const c = Math.cos(turn),
      s = Math.sin(turn),
      [x, y, z] = p;
    if (solid) {
      const X = (Math.abs(c) * w + Math.abs(s) * l) / 2,
        Z = (Math.abs(s) * w + Math.abs(c) * l) / 2;
      this.solids.push({
        box: true,
        minX: x - X,
        maxX: x + X,
        minY: y,
        maxY: y + h,
        minZ: z - Z,
        maxZ: z + Z,
      });
    }
    if (this.solidsOnly) return;
    const pt = (a, b, k) => [x + a * w * c + b * l * s, y + k * h, z - a * w * s + b * l * c];
    const ring = [
      [-0.5, 0.5],
      [0.5, 0.5],
      [0.5, -0.5],
      [-0.5, -0.5],
    ];
    for (let i = 0; i < 4; i++) {
      const [a, b] = ring[i],
        [e, f] = ring[(i + 1) % 4];
      this.quad(paint, pt(a, b, 0), pt(e, f, 0), pt(e, f, 1), pt(a, b, 1));
    }
    this.quad(paint, ...ring.map(([a, b]) => pt(a, b, 1)));
    this.quad(paint, ...ring.map(([a, b]) => pt(a, b, 0)).reverse());
  }
  // A tapering tube through the points. Rough tubes read as weathered rock.
  tube(paint, points, radii, { sides = 8, rough = 0, solid = true, flat = 1, facets = 0 } = {}) {
    if (solid)
      for (let i = 1; i < points.length; i++)
        this.capsule(points[i - 1], points[i], radii[i - 1] * 0.96, radii[i] * 0.96);
    if (this.solidsOnly) return;
    const rings = points.map((p, i) => {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(points.length - 1, i + 1)];
      const v = norm(b.map((n, k) => n - a[k])),
        u = norm(cross(v, Math.abs(v[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1])),
        w = cross(v, u);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const t = ((k % sides) * 2 * Math.PI) / sides + facets;
        const r = radii[i] * (1 + rough * wave(t + p[0], p[1] * 0.55 + p[2] * 0.21));
        return p.map((n, j) => n + r * (u[j] * Math.cos(t) + w[j] * Math.sin(t) * flat));
      });
    });
    for (let i = 1; i < rings.length; i++)
      for (let k = 0; k < sides; k++)
        this.quad(paint, rings[i - 1][k], rings[i - 1][k + 1], rings[i][k + 1], rings[i][k]);
    for (const [i, way] of [
      [0, -1],
      [rings.length - 1, 1],
    ])
      if (radii[i] > 0.03)
        for (let k = 0; k < sides; k++)
          way > 0
            ? this.face(paint, points[i], rings[i][k], rings[i][k + 1])
            : this.face(paint, points[i], rings[i][k + 1], rings[i][k]);
  }
  // Rounded lump of rock, snow or leaves, sunk a little into the ground.
  lump(paint, p, rx, ry, rz, { rough = 0.16, solid = true, rows = 6, sides = 9 } = {}) {
    if (solid) {
      const r = Math.min(rx, ry, rz) * 0.94;
      const long = rx > rz ? [rx - r, 0] : [0, rz - r];
      this.capsule([p[0] - long[0], p[1], p[2] - long[1]], [p[0] + long[0], p[1], p[2] + long[1]], r);
      if (ry > r * 1.25) this.capsule(p, [p[0], p[1] + ry - r * 0.8, p[2]], r, r * 0.75);
    }
    if (this.solidsOnly) return;
    const pt = (i, k) => {
      const a = (Math.PI * i) / rows,
        b = ((k % sides) * 2 * Math.PI) / sides;
      const r = 1 + rough * wave(b + p[0], a * 2 + p[2]);
      return [
        p[0] + rx * r * Math.sin(a) * Math.cos(b),
        p[1] + ry * r * Math.cos(a),
        p[2] + rz * r * Math.sin(a) * Math.sin(b),
      ];
    };
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < sides; k++) {
        const a = pt(i, k),
          b = pt(i + 1, k),
          c = pt(i + 1, k + 1),
          d = pt(i, k + 1);
        if (i < rows - 1) this.face(paint, a, c, b);
        if (i) this.face(paint, a, d, c);
      }
  }
  sign(name, p, w, h, turn = 0, lit = false) {
    if (!this.solidsOnly) this.signs.push({ name, lit, m: model(p[0], p[1], p[2], w, h, 0.12, turn) });
  }
  // Roadside billboard on two legs, angled towards the approaching riders.
  billboard(name, d, off, w = 9, h = 4.5) {
    if (!this.owns(d)) return;
    const p = this.at(d, off),
      turn = -Math.sign(off) * 0.28;
    const legs = { col: '3a3440', mat: materials.matte };
    for (const k of [-0.36, 0.36]) {
      const x = p[0] + k * w * Math.cos(turn),
        z = p[2] - k * w * Math.sin(turn) - 0.2;
      this.tube(
        legs,
        [
          [x, p[1] - 1.5, z],
          [x, p[1] + 2.6 + h, z],
        ],
        [0.17, 0.17],
        { sides: 6 }
      );
    }
    this.sign(name, [p[0], p[1] + 2.4 + h / 2, p[2]], w, h, turn);
  }
  // Gantry over the road with the club banner.
  gantry(d, name = 'banner', tone = 'ff4c1f') {
    if (!this.owns(d)) return;
    const x = center(d),
      y = hill(d),
      steel = { col: '2b2a3a', mat: materials.gloss },
      trim = { col: tone, mat: materials.gloss };
    for (const side of [-1, 1]) {
      const foot = Math.min(y, terrain(d, side * 7.7)) - 0.6;
      this.box(steel, [x + side * 7.7, foot, -d], 0.8, y + 8.2 - foot, 0.8);
      this.box(trim, [x + side * 7.7, foot, -d], 1.3, 1.5, 1.3);
    }
    this.box(steel, [x, y + 7.9, -d], 16.4, 0.34, 0.6);
    this.box(steel, [x, y + 5.85, -d], 15, 0.2, 0.35);
    this.sign(name, [x, y + 7, -d], 14.8, 1.85);
    this.sign(name, [x, y + 7, -d - 0.05], 14.8, 1.85, Math.PI);
  }
  // Chevron boards on the outside of the tighter bends.
  chevrons() {
    for (let k = 0; k < 2; k++) {
      const d = this.start + k * 24 + 8;
      const turn = bend(d + 14);
      if (d < 60 || d > track.length - 40 || Math.abs(turn) < 0.0075) continue;
      const off = -Math.sign(turn) * 9.4,
        p = this.at(d, off);
      this.tube(
        { col: '3a3440', mat: materials.matte },
        [
          [p[0], p[1] - 0.5, p[2]],
          [p[0], p[1] + 1.9, p[2]],
        ],
        [0.07, 0.07],
        {
          sides: 5,
        }
      );
      this.sign('bends', [p[0], p[1] + 1.65, p[2] + 0.12], turn > 0 ? 1.15 : -1.15, 1.15);
    }
  }
}

const columns = [
  5.85, 6.5, 7.3, 8, 8.8, 9.8, 11, 12.5, 14, 16, 18, 20.5, 23.5, 27, 32, 38, 46, 56, 70, 90, 118, 155, 230,
];
// Smooth ground each side of the road, from the same height the wheels feel.
function groundMesh(id) {
  const data = [],
    step = 1.5,
    start = id * CHUNK;
  const [col, mat] = soil[track.course.wild];
  const point = (d, off) => [center(d) + off, terrain(d, off) - 0.025, -d];
  const normal = (d, off) => {
    const e = 0.45,
      a = point(d, off - e),
      b = point(d, off + e),
      c = point(d + e, off),
      f = point(d - e, off);
    return norm(
      cross(
        c.map((v, i) => v - f[i]),
        b.map((v, i) => a[i] - v)
      )
    );
  };
  for (const side of [-1, 1]) {
    let last = null;
    for (let j = 0; j <= CHUNK / step; j++) {
      const d = start + j * step;
      const row = columns.map((a) => {
        const off = a * side;
        let n = normal(d, off);
        if (n[1] < 0) n = n.map((v) => -v);
        return [...point(d, off), ...n, off / 100, 0];
      });
      if (last)
        for (let k = 1; k < row.length; k++) {
          const q =
            side > 0
              ? [last[k - 1], last[k], row[k], row[k - 1]]
              : [last[k], last[k - 1], row[k - 1], row[k]];
          data.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
        }
      last = row;
    }
  }
  const g = { b: gl.createBuffer(), n: data.length / 8, gear: true, mat: materials[mat], col };
  gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  graphics.bound = null;
  return g;
}

let owner = null,
  ready = false;
const chunks = new Map(),
  grid = new Map(),
  cell = 8;
const key = (i, j) => i * 100003 + j;

function build(id, solidsOnly) {
  const b = new Builder(id, solidsOnly);
  decorate(b);
  return b;
}
export function clearWild() {
  for (const c of chunks.values()) release(c);
  chunks.clear();
  grid.clear();
  ready = false;
  owner = track.course;
}
function release(c) {
  for (const g of [...c.parts, c.ground]) gl.deleteBuffer(g.b);
}
function prepare() {
  if (owner !== track.course) clearWild();
  if (ready) return;
  for (let id = -3; id <= Math.ceil(track.length / CHUNK) + 6; id++)
    for (const a of build(id, true).solids)
      for (let i = Math.floor(a.minX / cell); i <= Math.floor(a.maxX / cell); i++)
        for (let j = Math.floor(a.minZ / cell); j <= Math.floor(a.maxZ / cell); j++) {
          const k = key(i, j);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(a);
        }
  ready = true;
}
// Visit every solid shape whose bounds come within r of the point.
export function wildNearby(x, d, r, visit) {
  prepare();
  const z = -d,
    i0 = Math.floor((x - r) / cell),
    j0 = Math.floor((z - r) / cell);
  for (let i = i0; i <= Math.floor((x + r) / cell); i++)
    for (let j = j0; j <= Math.floor((z + r) / cell); j++) {
      const bin = grid.get(key(i, j));
      if (!bin) continue;
      for (const a of bin) {
        if (x + r < a.minX || x - r > a.maxX || z + r < a.minZ || z - r > a.maxZ) continue;
        // A shape in several cells is visited once, from the first that is in reach.
        if (Math.max(i0, Math.floor(a.minX / cell)) !== i || Math.max(j0, Math.floor(a.minZ / cell)) !== j)
          continue;
        visit(a);
      }
    }
}

export function wildBlocked(x, y, d) {
  let hit = false;
  wildNearby(x, d, 0.05, (a) => (hit ||= !!passHit(a, x, y, -d, 0.05)));
  return hit;
}

function chunk(id) {
  let c = chunks.get(id);
  if (!c) {
    const b = build(id, false);
    const parts = [...b.groups.values()].map((g) => {
      const m = mesh(g.data);
      m.mat = g.mat;
      m.col = g.col;
      return m;
    });
    graphics.bound = null;
    c = { parts, signs: b.signs, ground: groundMesh(id) };
    chunks.set(id, c);
  }
  return c;
}
// How far ahead to draw: to where the haze has hidden everything.
const reach = 9;
function visible(d, reverse, visit) {
  if (owner !== track.course) clearWild();
  const id = Math.floor(d / CHUNK);
  for (const [k, c] of chunks)
    if (Math.abs(k - id) > reach + 2) {
      release(c);
      chunks.delete(k);
    }
  const ahead = graphics.shadowPass ? 2 : reach;
  for (let i = graphics.shadowPass ? -1 : -2; i <= ahead; i++) visit(chunk(id + (reverse ? -i : i)));
}
export function wildGround(d, reverse) {
  if (graphics.shadowPass) return;
  visible(d, reverse, (c) => draw(c.ground, I, c.ground.col));
}
export function wildScene(d, reverse) {
  visible(d, reverse, (c) => {
    for (const g of c.parts) if (!graphics.shadowPass || g.mat !== materials.lava) draw(g, I, g.col);
    if (!graphics.shadowPass) for (const s of c.signs) draw(signMesh(s.name, s.lit), s.m, 'ffffff');
  });
  actors(d, reverse);
}
