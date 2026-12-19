import { City } from './city.js';
import { gl } from '../render/context.js';
import { graphics, race, track } from '../state.js';
import { I, clamp, cross, lerp, model, norm } from '../math.js';
import { ball, box, cube, cyl, draw, rock, rod, tri, vertex } from '../render/mesh.js';
import { pathPoint } from './path.js';
import { center, grade, hill, rand, roadPitch, roadSurface, terrain, yaw } from './terrain.js';
import { drawBloodSkids } from '../render/marks.js';
import { surfaceNormal } from '../physics/wrecks.js';
import { loose, scatter } from '../physics/bodywork.js';
import { contactHeight } from '../physics/suspension.js';
import { impactVoice, metal } from '../race/sound.js';
import { drawScorches } from '../race/weapons.js';
import { props3 } from '../editor/studio.js';

const surfaceCache = new Map();
function surface(start, end, left, right, height, col, rough = false) {
  for (let chunk = Math.floor(start / 24) * 24; chunk < end; chunk += 24)
    surfaceChunk(chunk, chunk + 24, left, right, height, col, rough);
}
function surfaceChunk(start, end, left, right, height, col, rough = false) {
  let key = start + ':' + left + ':' + right + ':' + height,
    g = surfaceCache.get(key);
  if (!g || g.start !== start) {
    let v = [],
      asphalt = col === '383e45' || col === 'e6d1a0',
      step = asphalt ? 0.75 : rough && right - left < 4 ? 0.375 : 3,
      span = rough
        ? Math.ceil((right - left) / (right - left < 4 ? 0.5 : 8))
        : asphalt
          ? Math.ceil((right - left) / 1.3)
          : 1;
    for (let d = start; d < end; d += step) {
      let e = d + step;
      for (let j = 0; j < span; j++) {
        let l = lerp(left, right, j / span),
          r = lerp(left, right, (j + 1) / span);
        const pt = (dist, x) =>
          pathPoint([
            center(dist) + x,
            (rough ? terrain(dist, x) : asphalt ? roadSurface(dist, x) : hill(dist)) + height,
            -dist,
          ]);
        let a = pt(d, l),
          b = pt(d, r),
          c = pt(e, r),
          f = pt(e, l);
        tri(v, a, b, c);
        tri(v, a, c, f);
      }
    }
    if (!g) {
      g = { b: gl.createBuffer(), n: 0 };
      surfaceCache.set(key, g);
    }
    g.start = start;
    g.n = v.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    graphics.bound = null;
  }
  draw(g, I, col);
}
let markingGeometry = null;
function paintDashes(start, end) {
  if (!markingGeometry || markingGeometry.start !== start) {
    let v = [];
    for (let i = Math.floor(start / 12) * 12; i < end; i += 12) {
      for (let off of [-1.85, 1.85])
        for (let d = i - 2.1; d < i + 2.1; d += 0.7) {
          let e = d + 0.7,
            pt = (t, x) => pathPoint([center(t) + x, roadSurface(t, x) + 0.027, -t]),
            a = pt(d, off - 0.06),
            b = pt(d, off + 0.06),
            c = pt(e, off + 0.06),
            f = pt(e, off - 0.06);
          tri(v, a, b, c);
          tri(v, a, c, f);
        }
    }
    if (!markingGeometry) markingGeometry = { b: gl.createBuffer() };
    markingGeometry.start = start;
    markingGeometry.n = v.length / 6;
    gl.bindBuffer(gl.ARRAY_BUFFER, markingGeometry.b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    graphics.bound = null;
  }
  draw(markingGeometry, I, 'cbbfa7');
}
const broken = new Set(),
  tracks = [],
  groundShots = [],
  bloodSkids = [],
  scorchMarks = [];
function verge(i, side) {
  if (track.course && !track.course.rails) return [];
  let key = i * 2 + (side > 0 ? 1 : 0);
  if (track.fixtures.has(key)) return track.fixtures.get(key);
  let list = [],
    d = i * 18;
  function point(t, h) {
    return [center(t) + side * 6.35, hill(t) + h, -t];
  }
  function add(a, b, width, height, col, mass, strength) {
    let delta = b.map((v, k) => v - a[k]),
      len = Math.hypot(...delta),
      axis = norm(delta);
    let x = norm(cross(axis, Math.abs(axis[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0])),
      z = cross(x, axis);
    let mid = a.map((v, k) => v + delta[k] * 0.5);
    let m = new Float32Array([
      ...x.map((v) => v * width),
      0,
      ...delta,
      0,
      ...z.map((v) => v * height),
      0,
      ...mid,
      1,
    ]);
    let part = { m, col, g: cube },
      f = { parts: [part], mass, strength, mid, points: [], len };
    let count = Math.ceil(len / 0.125);
    for (let j = 0; j <= count; j++)
      f.points.push([...a.map((v, k) => v + (delta[k] * j) / count), height * 0.53, f]);
    list.push(f);
    return f;
  }
  let post = add(point(d, 0), point(d, 0.72), 0.12, 0.12, 'e0d0ac', 6, 52);
  post.parts.push({ g: cube, col: 'e15035', m: model(...point(d, 0.65), 0.14, 0.18, 0.15) });
  if (Math.abs(grade(d)) > 0.14 || (i >= 0 && i % 12 >= 3 && i % 12 <= 6)) {
    for (let k = 0; k < 6; k++) {
      let t = d + 3 * k;
      add(point(t, 0.65), point(t + 3, 0.65), 0.12, 0.19, '81898c', 24, 235);
      if (k && k % 2 === 0) add(point(t, 0), point(t, 0.65), 0.12, 0.12, '656d70', 10, 105);
    }
  }
  track.fixtures.set(key, list);
  return list;
}
// Permanent plastic deformation before the mounting bolts fail.
function bendFixture(f, N, J) {
  if (f.stone || f.len < 1.2 || J < f.strength * 0.22) return;
  let amount = Math.min(0.11, (J / f.strength) * 0.065),
    remaining = Math.max(0, 0.38 - (f.bend || 0));
  amount = Math.min(amount, remaining);
  if (!amount) return;
  f.bend = (f.bend || 0) + amount;
  for (let k = 0; k < 3; k++) {
    let shift = -N[k] * amount;
    f.mid[k] += shift;
    for (let a of f.parts) a.m[12 + k] += shift;
    for (let a of f.points) a[k] += shift;
  }
  f.strength *= 1 - amount * 0.85;
}
// The distant outcrops are fixed rock faces. Generate only the nearby
// section of each rotated ellipsoid's collision surface.
function outcrop(i, side) {
  let d = i * 22 + 10,
    off = side * (48 + rand(i * 3 + side) * 33),
    h = 12 + rand(i * 6 + side) * 22;
  return [
    center(d) + off,
    terrain(d, off) + h * 0.35,
    -d,
    15 + rand(i) * 18,
    h,
    20 + rand(i + 1) * 18,
    0.8 * rand(i),
  ];
}
function cliffs(x, d, visit) {
  let s = Math.sign(x - center(d));
  for (let i = Math.floor((d - 10) / 44) * 2 - 2; i <= Math.floor((d - 10) / 44) * 2 + 2; i += 2) {
    let [X, Y, Z, A, B, C, a] = outcrop(i, s),
      c = Math.cos(a),
      u = Math.sin(a),
      dx = x - X,
      dz = -d - Z;
    let px = dx * c - dz * u,
      pz = dx * u + dz * c;
    if (Math.hypot(px / (A + 5), pz / (C + 5)) > 1.05) continue;
    let angle = Math.atan2(pz / C, px / A),
      step = 0.75 / Math.max(A, C);
    let base = terrain(d, x - center(d));
    for (let h = Math.max(Y - B + 0.3, base - 2); h < Math.min(Y + B, base + 9); h += 0.82) {
      let k = Math.sqrt(Math.max(0, 1 - ((h - Y) / B) ** 2));
      for (let j = -10; j <= 10; j++) {
        let t = angle + j * step,
          l = (A - 0.48) * k * Math.cos(t),
          w = (C - 0.48) * k * Math.sin(t);
        let xx = X + l * c + w * u,
          zz = Z + w * c - l * u;
        if (Math.abs(xx - x) < 3 && Math.abs(zz + d) < 3) visit([xx, h, zz, 0.69]);
      }
    }
  }
}
const stones = new Map();
function stone(i, side) {
  let id = i * 2 + (side > 0 ? 1 : 0);
  if (stones.has(id)) return stones.get(id);
  let off = side * (13 + rand(i * 17 + side) * 22),
    d = i * 22 + rand(i + side * 22) * 10,
    x = center(d) + off,
    y = terrain(d, off),
    a = rand(i) * 3;
  let f = {
    stone: true,
    mid: [x, y + 0.8, -d],
    mass: 1350,
    len: 2.8,
    strength: 680,
    parts: [{ g: rock, m: model(x, y + 0.8, -d, 1.4, 0.9, 1.1, a), col: 'b28d65' }],
    points: [],
  };
  for (let k of [-0.48, 0, 0.48])
    f.points.push([x + k * Math.cos(a), y + 0.8, -d - k * Math.sin(a), 0.89, f]);
  stones.set(id, f);
  return f;
}

function releaseFixture(f, at, momentum) {
  if (broken.has(f)) return;
  broken.add(f);
  if (f.stone) {
    let v = momentum.map((n) => n / f.mass),
      omega = cross(
        at.map((n, i) => n - f.mid[i]),
        v
      ).map((n) => clamp(n, -6, 6));
    scatter(
      f.parts.map((a) => ({ ...a })),
      null,
      v,
      omega,
      f.mass
    );
    Object.assign(loose.debris.at(-1), { stone: true, bounce: 0.06 });
    impactVoice('tumble', 1);
    return;
  }
  let v = momentum.map((x) => x / f.mass);
  let w = cross(
    at.map((x, k) => x - f.mid[k]),
    v
  ).map((x) => clamp((x * 6) / (f.len * f.len + 0.2), -19, 19));
  scatter(
    f.parts.map((a) => ({ ...a })),
    null,
    v,
    w,
    f.mass
  );
  if (Math.abs(at[2] + race.p.d) < 45) metal(f.mass >= 10 ? 1 : 0.42, true);
}
// Each strip stores its contact corners once. Batch by finish for rendering.
const markBuffers = new Map();
function addMark(points, n, col) {
  // Keep distance for culling, but upload the tyre marks in road coordinates.
  tracks.push({ points: track.path3 ? points.map(pathPoint) : points, n, col, z: points[0][2] });
  if (tracks.length > 640) tracks.shift();
}
function rubber(a, b, width, col) {
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    l = Math.hypot(dx, dz);
  if (l < 0.01 || l > 2 || Math.abs(a[1] - b[1]) > l * 1.3 + 0.05) return;
  function corner(v, side) {
    const x = v[0] + ((side * dz) / l) * width,
      z = v[2] - ((side * dx) / l) * width;
    const y = contactHeight(x, -z, v[1]);
    return [x, y + 0.013, z];
  }
  const pts = [corner(a, -1), corner(a, 1), corner(b, 1), corner(b, -1)];
  if (pts.some((v, i) => Math.abs(v[1] - (i < 2 ? a : b)[1]) > 0.18)) return;
  addMark(pts, [0, 1, 0], col);
}
function scuff(x, y, z, vx, vz, strength) {
  const l = Math.hypot(vx, vz) || 1,
    h = contactHeight(x, -z, y);
  if (Math.abs(h - y) > 0.45) return;
  const len = 0.22 + 0.68 * clamp(strength / 13, 0, 1);
  for (let i = -1; i <= 1; i++) {
    let X = x + (i * 0.093 * vz) / l,
      Z = z - (i * 0.093 * vx) / l;
    const t = len * (i === 0 ? 1 : i < 0 ? 0.66 : 0.43),
      u = X + (t * vx) / l,
      v = Z + (t * vz) / l;
    rubber(
      [X, h, Z],
      [u, contactHeight(u, -v, h), v],
      i === 0 ? 0.069 : 0.019,
      i === 1 ? '938776' : '181b20'
    );
  }
}
function drawMarks(d) {
  for (const g of markBuffers.values()) g.data.length = 0;
  for (const m of tracks) {
    if (Math.abs(m.z + d) > 115) continue;
    if (!markBuffers.has(m.col)) markBuffers.set(m.col, { b: gl.createBuffer(), data: [], n: 0 });
    const g = markBuffers.get(m.col);
    for (const i of [0, 1, 2, 0, 2, 3]) vertex(g.data, m.points[i], m.n);
  }
  for (const [col, g] of markBuffers) {
    if (!g.data.length) continue;
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    graphics.bound = null;
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g.data), gl.DYNAMIC_DRAW);
    g.n = g.data.length / 6;
    draw(g, I, col);
  }
}
function tyreTrack(dt, slip) {
  race.p.skid = slip;
  const d = race.p.d - 0.77 * Math.cos(race.p.heading),
    x = race.p.worldX - 0.77 * Math.sin(race.p.heading);
  if (slip < 0.075 || !race.p.rearLoad || !race.p.grounded || Math.hypot(race.p.speed, race.p.side) < 2) {
    race.p.print = null;
    return;
  }
  const a = race.p.print,
    b = [x, contactHeight(x, d, race.p.alt), -d];
  if (a) {
    if (Math.hypot(x - a[0], b[2] - a[2]) < 0.17) return;
    rubber(
      a,
      b,
      0.061 + 0.046 * slip,
      !track.course?.city && Math.abs(x - center(d)) > 5.9 ? '705339' : slip > 0.32 ? '121417' : '24272a'
    );
  }
  race.p.print = b;
}
function road(d, reverse = false) {
  if (!graphics.shadowPass)
    for (let [key, g] of surfaceCache) {
      if (g.start < d - 380 || g.start > d + 380) {
        gl.deleteBuffer(g.b);
        surfaceCache.delete(key);
      }
    }
  let start = Math.floor((d - (reverse ? 312 : 180)) / 12) * 12,
    end = start + 492;
  if (track.course?.city) {
    if (!graphics.shadowPass) box(I, '818b98', 0, -0.12, -Math.floor((d + 300) / 600) * 600, 460, 0.24, 1360);
  } else {
    surface(start, end, -230, -9, -0.09, 'a79771', true);
    surface(start, end, 9, 230, -0.09, 'a79771', true);
    surface(start, end, -9, -5.9, -0.025, '8d8068', true);
    surface(start, end, 5.9, 9, -0.025, '8d8068', true);
  }
  if (!track.course?.city) {
    surface(start, end, -5.9, 5.9, 0, '383e45');
    surface(start, end, -5.64, -5.52, 0.025, 'e6d1a0');
    surface(start, end, 5.52, 5.64, 0.025, 'e6d1a0');
  }
  if (!graphics.shadowPass) {
    if (!track.course?.city) paintDashes(start, end);
    if (race.mode !== 'editor') {
      drawScorches(d);
      drawBloodSkids(d);
      for (let h of groundShots) {
        if (Math.abs(h.d - d) > 130) continue;
        let y = contactHeight(h.x, h.d) + 0.035;
        let n = surfaceNormal(h.x, h.d, 0.08),
          rx = Math.atan2(n[2], n[1]),
          rz = -Math.atan2(n[0], n[1]);
        ball(I, h.road ? '77736c' : '887354', h.x, y, -h.d, 0.15, 0.014, 0.13, 0, rz, rx);
        ball(I, '17191a', h.x, y + 0.015, -h.d, 0.085, 0.012, 0.072, 0, rz, rx);
        for (let j = 0; j < 3; j++) {
          let a = h.angle + j * 2.094,
            x = h.x + Math.cos(a) * 0.14,
            t = h.d + Math.sin(a) * 0.14;
          ball(I, h.road ? 'aaa39a' : 'b6a17e', x, contactHeight(x, t) + 0.035, -t, 0.035, 0.009, 0.024);
        }
      }
    }
  }
  for (
    let i = Math.floor((graphics.shadowPass ? Math.max(start, d - (reverse ? 115 : 40)) : start) / 18);
    i < (graphics.shadowPass ? Math.min(end, d + (reverse ? 40 : 115)) : end) / 18;
    i++
  )
    for (let side of [-1, 1])
      for (let f of verge(i, side)) if (!broken.has(f)) for (let a of f.parts) draw(a.g, a.m, a.col);
  if (!graphics.shadowPass && race.mode !== 'editor') drawMarks(d);
  for (let f of props3)
    if (!broken.has(f) && Math.abs(f.mid[2] + d) < 200) for (let a of f.parts) draw(a.g, a.m, a.col);
  if (d > track.length - 300) {
    for (let j = 0; j < 12; j++)
      for (let k = 0; k < 2; k++) {
        let t = track.length - k * 0.8;
        draw(
          cube,
          model(center(t) - 5.5 + j, hill(t) + 0.03, -t, 1, 0.03, 0.8, yaw(t), 0, roadPitch(t)),
          (j + k) % 2 ? 'e5e2d4' : '20242b'
        );
      }
  }
}
function scenery(d, reverse = false) {
  if (track.course?.city) return City.draw(d, reverse);
  let start = Math.floor((d - (reverse && !graphics.shadowPass ? 330 : 110)) / 22),
    end = start + (graphics.shadowPass ? 11 : 20);
  for (let i = start; i < end; i++) {
    let t = i * 22;
    for (let side of [-1, 1]) {
      let off = side * (13 + rand(i * 17 + side) * 22),
        td = t + rand(i + side * 22) * 10,
        x = center(td) + off,
        z = -td,
        y = terrain(td, off),
        r = rand(i + side * 71);
      if (r > 0.48) {
        let h = 2.1 + rand(i * 5 + side) * 3.7;
        draw(cyl, model(x, y + h * 0.43, z, 0.2, h * 0.86, 0.2), '765844');
        draw(rock, model(x, y + h * 0.8, z, 1.5, h * 0.43, 1.3), '607e4d');
        draw(rock, model(x + 0.78, y + h * 0.65, z + 0.18, 0.9, 0.9, 0.88), '486747');
        draw(rock, model(x - 0.82, y + h * 0.66, z - 0.25, 1.0, 1.05, 0.85), '728b51');
      } else {
        let b = stone(i, side);
        if (!broken.has(b)) draw(rock, b.parts[0].m, 'b28d65');
        draw(rock, model(x + 1.1, y + 0.22, z + 1, 0.7, 0.48, 0.63), '92755b');
      }
      let t2 = t + 10,
        z2 = -t2,
        o2 = side * (48 + rand(i * 3 + side) * 33),
        x2 = center(t2) + o2,
        y2 = terrain(t2, o2);
      if (i % 2 === 0) {
        let h = 12 + rand(i * 6 + side) * 22;
        draw(
          rock,
          model(x2, y2 + h * 0.35, z2, 15 + rand(i) * 18, h, 20 + rand(i + 1) * 18, 0.8 * rand(i)),
          '997b68'
        );
      }
      if (i % 3 === 0 && side === 1) {
        let px = center(t) + 8,
          y = hill(t);
        draw(cube, model(px, y + 2.5, -t, 0.16, 5, 0.16), '675c51');
        draw(cube, model(px, y + 4.8, -t, 2.6, 0.14, 0.16), '66594e');
        for (let k of [-1, 1]) {
          draw(cyl, model(px + k * 0.9, y + 5, -t, 0.11, 0.25, 0.11), 'd9b47b');
          rod(
            I,
            '504b48',
            [px + k * 0.9, y + 5, -t],
            [center(t + 66) + 8 + k * 0.9, hill(t + 66) + 5, -t - 66],
            0.025
          );
        }
      }
    }
  }
  if (!graphics.shadowPass)
    for (let i = 0; i < 6; i++) {
      let t = Math.floor(d / 90) * 90 + (reverse ? -1 : 1) * (170 + i * 35);
      let side = i % 2 ? -1 : 1;
      draw(
        rock,
        model(center(t) + side * (95 + i * 12), hill(t) + 25, -t, 45, 28 + rand(i) * 23, 55, 0.3 * i),
        '81878b'
      );
    }
}

export {
  addMark,
  bendFixture,
  bloodSkids,
  broken,
  cliffs,
  groundShots,
  markingGeometry,
  releaseFixture,
  road,
  scenery,
  scorchMarks,
  scuff,
  stone,
  stones,
  surfaceCache,
  tracks,
  tyreTrack,
  verge,
};
