import { scaleWalls } from './scale.js';
import { City } from './city.js';
import { gl } from '../render/context.js';
import { graphics, race, track } from '../state.js';
import { I, clamp, cross, lerp, model, norm } from '../math.js';
import { ball, box, cube, cyl, draw, mesh, rock, rod, tri } from '../render/mesh.js';
import { pathPoint } from './path.js';
import { beachStart, emeraldScene } from './emerald.js';
import {
  cableRampOffset,
  cableRampRise,
  cableRampRun,
  cableRampWidth,
  cableTestCrests,
  center,
  grade,
  hill,
  jungleInland,
  rand,
  roadPitch,
  roadSurface,
  terrain,
  yaw,
} from './terrain.js';
import { drawMarks } from '../render/tracks.js';
import { drawMonkeys, jungleLeaf, jungleTree } from './jungle.js';
import { drawApes } from '../race/passengers.js';
import { CABLE_RADIUS, TEST_CABLE_END, TEST_CABLE_START, cableSpan, wireKey } from '../physics/cables.js';
import { drawBloodSkids } from '../render/marks.js';
import { surfaceNormal } from '../physics/wrecks.js';
import { loose, scatter } from '../physics/bodywork.js';
import { flushParts, instanceExt } from '../render/batching.js';
import { contactHeight } from '../physics/suspension.js';
import { profilePass } from '../render/profiling.js';
import { impactGain, localImpact, metal } from '../race/sound.js';
import { drawScorches } from '../race/weapons.js';
import { props3 } from '../editor/studio.js';

let cableRampMeshes = new Map();
function drawCableRamps(d) {
  if (!track.course?.physicsTest && track.course?.name !== 'Hill Country') return;
  for (const end of track.course.physicsTest ? [100] : cableTestCrests) {
    if (Math.abs(d - end) > 360) continue;
    const key = !!track.course.physicsTest + ':' + end + ':' + track.hillScale + ':' + track.curveScale;
    let g = cableRampMeshes.get(key);
    if (!g) {
      let top = [],
        sides = [];
      const pt = (t, k) => [
        center(t) + (track.course.physicsTest ? 0 : cableRampOffset) + (k * cableRampWidth) / 2,
        hill(t) + 0.04 + cableRampRise * ((t - end + cableRampRun) / cableRampRun) ** 2,
        -t,
      ];
      const foot = (t, k) => [
        center(t) + (track.course.physicsTest ? 0 : cableRampOffset) + (k * cableRampWidth) / 2,
        terrain(t, (track.course.physicsTest ? 0 : cableRampOffset) + (k * cableRampWidth) / 2) - 0.12,
        -t,
      ];
      for (let t = end - cableRampRun; t < end; t += 0.5) {
        let e = t + 0.5,
          a = pt(t, -1),
          b = pt(t, 1),
          c = pt(e, 1),
          f = pt(e, -1);
        tri(top, a, b, c);
        tri(top, a, c, f);
        for (const k of [-1, 1]) {
          let A = pt(t, k),
            B = pt(e, k),
            C = foot(e, k),
            D = foot(t, k);
          tri(sides, A, B, C);
          tri(sides, A, C, D);
        }
      }
      tri(sides, pt(end, -1), foot(end, -1), foot(end, 1));
      tri(sides, pt(end, -1), foot(end, 1), pt(end, 1));
      g = [mesh(top), mesh(sides)];
      cableRampMeshes.set(key, g);
    }
    draw(g[0], I, '85898b');
    draw(g[1], I, '53595c');
  }
}

function roadInView(mesh) {
  const box = mesh.viewBox;
  if (!box || !graphics.clipPlanes || graphics.capture || graphics.riderStretch) return true;
  for (const p of graphics.clipPlanes) {
    if (
      p[0] * box[p[0] < 0 ? 0 : 3] + p[1] * box[p[1] < 0 ? 1 : 4] + p[2] * box[p[2] < 0 ? 2 : 5] + p[3] <
      -0.15
    )
      return false;
  }
  return true;
}
function roadBox(data) {
  let box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += 6)
    for (let k = 0; k < 3; k++) {
      let x = data[i + k];
      if (x < box[k]) box[k] = x;
      if (x > box[k + 3]) box[k + 3] = x;
    }
  return box;
}
function roadKeep(start, center) {
  if (Math.abs(start - center) <= 380) return true;
  if (graphics.splitViews)
    for (const slot of graphics.splitViews) if (Math.abs(start - slot.p.d) <= 380) return true;
  return false;
}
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
      asphalt = col === '383e45' || col === 'e6d1a0' || col === 'd5aa69',
      step = asphalt ? 0.75 : rough && right - left < 4 ? 0.375 : 3,
      span = rough
        ? Math.ceil((right - left) / (right - left < 4 ? 0.5 : 8))
        : asphalt
          ? Math.ceil((right - left) / 1.3)
          : 1;
    const row = (dist) => {
      const baseX = center(dist),
        points = new Array(span + 1);
      for (let j = 0; j <= span; j++) {
        const x = lerp(left, right, j / span);
        points[j] = pathPoint([
          baseX + x,
          (track.course?.jungle && col === '218f9a'
            ? -1.39
            : rough
              ? terrain(dist, x)
              : asphalt
                ? roadSurface(dist, x)
                : hill(dist)) + height,
          -dist,
        ]);
      }
      return points;
    };
    let a = row(start);
    for (let dist = start; dist < end; dist += step) {
      const b = row(dist + step);
      for (let c = 0; c < span; c++) {
        tri(v, a[c], a[c + 1], b[c + 1]);
        tri(v, a[c], b[c + 1], b[c]);
      }
      a = b;
    }
    if (!g) {
      g = { b: gl.createBuffer(), n: 0 };
      surfaceCache.set(key, g);
    }
    g.sunBank =
      !!track.course?.emerald &&
      rough &&
      start < 480 &&
      (left >= 5.9 || (right <= -5.9 && (col === 'c7b47d' || col === 'e5cc91')));
    g.start = start;
    g.n = v.length / 6;
    const vertices = new Float32Array(v);
    g.viewBox = roadBox(vertices);
    gl.bindBuffer(gl.ARRAY_BUFFER, g.b);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    graphics.bound = null;
  }
  if (roadInView(g)) draw(g, I, col);
}
function paintDashes(start, end) {
  const key = 'stripes:' + start + ':' + end;
  let markingGeometry = surfaceCache.get(key);
  if (!markingGeometry) {
    let v = [];
    for (let i = Math.floor(start / 12) * 12; i < end; i += 12) {
      for (let off of track.course?.emerald ? [-0.115, 0.115] : [-1.85, 1.85])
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
    markingGeometry = { b: gl.createBuffer(), start, n: v.length / 6 };
    surfaceCache.set(key, markingGeometry);
    gl.bindBuffer(gl.ARRAY_BUFFER, markingGeometry.b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
    graphics.bound = null;
  }
  draw(markingGeometry, I, track.course?.emerald ? 'ffbe47' : 'cbbfa7');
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
  if (
    track.course?.name === 'Hill Country' &&
    side === 1 &&
    cableTestCrests.some((at) => Math.abs(d - at) < 30)
  ) {
    track.fixtures.set(key, list);
    return list;
  }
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
// Use the same generated fixtures for picking, collisions and destruction.
// The larger outcrops have stable keys even when their scenery is culled.
const rockKey = (i, s) => 'outcrop:' + i + ':' + s;
const treeKey = (i, s) => 'tree:' + i + ':' + s;
const isStone = (i, s) => rand(i + s * 71) <= 0.48;
function onRock(f, x, y, d) {
  return (
    f.stone &&
    !broken.has(f) &&
    f.points.some(([X, Y, Z, r]) => (x - X) ** 2 + (y - Y) ** 2 + (d + Z) ** 2 <= r * r)
  );
}
function outcropRange(i, s, x, d, y) {
  const [X, Y, Z, A, B, C, a] = outcrop(i, s),
    c = Math.cos(a),
    u = Math.sin(a);
  const px = (x - X) * c + (d + Z) * u,
    pz = (x - X) * u - (d + Z) * c;
  return Math.hypot(px / A, pz / C, y === undefined ? 0 : (y - Y) / B);
}
export function rockTarget(x, y, d) {
  if (props3.some((f) => onRock(f, x, y, d))) return true;
  if (track.course?.name !== 'Hill Country') return false;
  const side = Math.sign(x - center(d)) || 1,
    i = Math.floor((d + 2) / 22);
  if (isStone(i, side) && onRock(stone(i, side), x, y, d)) return true;
  const j = 2 * Math.round((d - 10) / 44);
  for (let n = j - 2; n <= j + 2; n += 2)
    if (!broken.has(rockKey(n, side)) && outcropRange(n, side, x, d, y) <= 1) return true;
  return false;
}
export function shatterRocks(x, d, reach) {
  let budget = 24;
  function fragments(X, Y, Z, size, count) {
    for (let j = 0; j < count && budget > 0; j++, budget--) {
      const a = j * 2.4,
        l = size * (0.16 + 0.24 * rand(j + X)),
        dx = Math.cos(a),
        dz = Math.sin(a);
      scatter(
        [{ g: rock, m: model(X + dx * size, Y, -Z + dz * size, l, l * 0.68, l * 0.8, a), col: 'aa8669' }],
        null,
        [dx * 12, 9 + 13 * rand(j + Z), dz * 12],
        [dx * 6, 4, dz * 5],
        8 * l
      );
      loose.debris.at(-1).blastChunk = true;
    }
  }
  function breakStone(f) {
    const [X, Y, Z] = f.mid;
    if (f.stone && !broken.has(f) && Math.hypot(X - x, Z + d) < reach + 1.6) {
      broken.add(f);
      fragments(X, Y, -Z, 1.1, 6);
    }
  }
  for (const f of props3) breakStone(f);
  if (track.course?.name !== 'Hill Country') return;
  for (let i = Math.floor((d - reach - 55) / 22); i <= (d + reach + 55) / 22; i++)
    for (const side of [-1, 1]) {
      if (isStone(i, side)) breakStone(stone(i, side));
      else {
        const at = i * 22 + rand(i + side * 22) * 10;
        const X = center(at) + side * (13 + rand(i * 17 + side) * 22);
        if (Math.hypot(X - x, at - d) < reach) broken.add(treeKey(i, side));
      }
      if (i % 2 !== 0 || broken.has(rockKey(i, side))) continue;
      const [X, Y, Z, A, , C] = outcrop(i, side);
      if (outcropRange(i, side, x, d) <= 1 + reach / Math.max(A, C)) {
        broken.add(rockKey(i, side));
        fragments(X, Y, -Z, 5, 12);
      }
    }
}

function cliffs(x, d, visit) {
  if (track.course?.openGround) return;
  let s = Math.sign(x - center(d));
  for (let i = Math.floor((d - 10) / 44) * 2 - 2; i <= Math.floor((d - 10) / 44) * 2 + 2; i += 2) {
    if (broken.has(rockKey(i, s))) continue;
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

function releaseFixture(f, at, momentum, by = null) {
  if (broken.has(f)) return;
  if (by && !f.stone) {
    by.fixtures++;
    by.damage += f.kind === 'TRAFFIC LIGHT' ? 12500 : f.kind === 'STREET LIGHT' ? 3200 : 750;
  }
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
    localImpact('tumble', at[0], -at[2], 1);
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
  if (impactGain(at[0], -at[2]) > 0.1) metal((f.mass >= 10 ? 1 : 0.42) * impactGain(at[0], -at[2]), true);
}
// Each strip stores its contact corners once. Batch by finish for rendering.

let padMesh;
function drawPad(d) {
  // Reuse the same flat mesh and sample the existing asphalt in world coordinates.
  if (!padMesh) {
    const verts = [];
    for (let x = -480; x < 480; x += 12)
      for (let z = -480; z < 480; z += 12) {
        const a = [x, 0, z],
          b = [x + 12, 0, z],
          c = [x + 12, 0, z - 12],
          e = [x, 0, z - 12];
        tri(verts, a, b, c);
        tri(verts, a, c, e);
      }
    padMesh = mesh(verts);
    graphics.bound = null;
  }
  draw(padMesh, model(Math.round(race.p.worldX / 48) * 48, 0, -Math.round(d / 48) * 48), '383e45');
}
function road(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'road', roadRaw, ...a);
}
function roadRaw(d, reverse = false) {
  return roadMeasured(d, reverse);
}
function roadMeasured(d, reverse = false) {
  if (!graphics.shadowPass && (!graphics.splitViews || !graphics.roadSwept)) {
    graphics.roadSwept = true;
    for (const [key, g] of surfaceCache)
      if (!roadKeep(g.start, d)) {
        gl.deleteBuffer(g.b);
        surfaceCache.delete(key);
      }
  }
  let start = Math.floor((d - (reverse ? 312 : 180)) / 12) * 12,
    end = start + 492;
  if (track.course?.openGround) drawPad(d);
  else if (track.course?.city) {
    if (!graphics.shadowPass) City.drawStreet();
  } else if (track.course?.jungle) {
    for (let t = Math.floor(start / 24) * 24; t < end; t += 24) {
      if (track.course.emerald && t >= beachStart) break;
      const f = jungleInland(t + 12),
        coast = f < 0.72,
        beach = f < 0.25;
      surface(t, t + 24, 9, 230, -0.09, beach ? 'e5cc91' : '36583b', true);
      surface(t, t + 24, 5.9, 9, -0.025, beach ? 'c7b47d' : '647a43', true);
      surface(t, t + 24, -9, -5.9, -0.025, coast ? 'c7b47d' : '647a43', true);
      surface(t, t + 24, -34, -9, -0.09, coast ? 'e5cc91' : '36583b', true);
      surface(t, t + 24, -230, -34, -0.09, coast ? '218f9a' : '36583b', true);
      if (coast && !graphics.shadowPass) surface(t, t + 24, -34, -32, 0.025, 'e6e9d4', true);
    }
  } else {
    surface(start, end, -230, -9, -0.09, 'a79771', true);
    surface(start, end, 9, 230, -0.09, 'a79771', true);
    surface(start, end, -9, -5.9, -0.025, '8d8068', true);
    surface(start, end, 5.9, 9, -0.025, '8d8068', true);
  }
  if (!track.course?.city && !track.course?.openGround) {
    const paved = track.course?.emerald ? Math.min(end, beachStart) : end;
    surface(start, paved, -5.9, 5.9, 0, '383e45');
    surface(start, paved, -5.64, -5.52, 0.025, 'e6d1a0');
    surface(start, paved, 5.52, 5.64, 0.025, 'e6d1a0');
    if (track.course?.emerald && end > beachStart)
      surface(Math.max(start, beachStart), end, -5.9, 5.9, 0, 'd5aa69');
  }
  if (!graphics.shadowPass) {
    if (!track.course?.city && !track.course?.openGround)
      paintDashes(start, track.course?.emerald ? Math.min(end, beachStart - 3) : end);
    if (race.mode !== 'editor') {
      const batchMarks = !!instanceExt && !track.path3,
        prior = graphics.batchCity;
      graphics.batchCity = batchMarks;
      try {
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
      } finally {
        graphics.batchCity = prior;
        if (batchMarks) flushParts();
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
  if (!track.course?.openGround && d > track.length - 300) {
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

function scenery(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'scenery', sceneryRaw, ...a);
}
function drawScaleWalls() {
  const font = {
    1: [2, 6, 2, 2, 7],
    3: [7, 1, 7, 1, 7],
    6: [7, 4, 7, 5, 7],
    5: [7, 4, 7, 1, 7],
    '.': [0, 0, 0, 0, 2],
    F: [7, 4, 6, 4, 4],
    T: [7, 2, 2, 2, 2],
  };
  for (const { x, h, label, color, stripe } of scaleWalls()) {
    box(I, color, x, h / 2, -18, 7, h, 0.8);
    for (const side of [-1, 1]) {
      const zFace = -18 + side * 0.404;
      box(I, stripe, x, h - 0.055, zFace, 7, 0.11, 0.008);
      for (let k = 1; k <= Math.floor(h / 0.3048); k++) {
        const width = k % 5 === 0 ? 0.56 : 0.3;
        for (const edge of [-1, 1])
          box(
            I,
            stripe,
            x + edge * (3.5 - width / 2),
            Math.min(h - 0.02, k * 0.3048),
            zFace,
            width,
            0.035,
            0.009
          );
      }
      if (h > 2) box(I, '77e5d2', x, 6.5 * 0.3048, zFace, 7, 0.035, 0.009);
      for (let k = 0; k < label.length; k++) {
        const glyph = font[label[k]];
        if (!glyph) continue;
        for (let row = 0; row < 5; row++)
          for (let col = 0; col < 3; col++) {
            if (!(glyph[row] & (4 >> col))) continue;
            box(
              I,
              'fff4d2',
              x + side * ((k - (label.length - 1) / 2) * 4 + col - 1) * 0.155,
              h - 0.92 + (2 - row) * 0.155,
              zFace,
              0.156,
              0.156,
              0.01
            );
          }
      }
    }
  }
}
function sceneryRaw(d, reverse = false) {
  if (track.course?.scaleTest) return drawScaleWalls();
  if (track.course?.openGround) return;
  drawCableRamps(d);
  if (track.course?.physicsTest) {
    for (const t of [TEST_CABLE_START, TEST_CABLE_START + 66]) {
      const [a, b] = cableSpan(t, 0);
      rod(I, 'aab4bd', a, b, CABLE_RADIUS);
    }
    for (const t of [TEST_CABLE_START, TEST_CABLE_START + 66, TEST_CABLE_END])
      rod(I, '68737b', [0, 0, -t], [0, 5, -t], 0.08);
    return;
  }
  if (track.course?.emerald) return emeraldScene(d, reverse);
  if (track.course?.city) return City.draw(d, reverse);
  if (track.course?.jungle) {
    const start = Math.floor((d - (reverse ? 230 : 75)) / 24),
      end = start + (graphics.shadowPass ? 8 : 15);
    const R = (i, k) => rand(i * 173 + k * 37 + 918),
      green = ['193a23', '25482a', '36552e', '46643a'];
    function leaf(x, y, z, a, len, col) {
      draw(jungleLeaf(), model(x, y, z, len * 0.42, len * 0.32, len, a), col);
    }
    function tree(t, o, i, kind) {
      const x = center(t) + o,
        y = terrain(t, o),
        z = -t,
        h = kind === 0 ? 6 + R(i, 1) * 7 : kind === 1 ? 9 + R(i, 1) * 10 : 19 + R(i, 1) * 13;
      const g = jungleTree(kind, Math.abs(i) % 12);
      draw(g.wood, model(x, y, z, h, h, h, R(i, 3) * 6), '66543a');
      draw(g.leaves, model(x, y, z, h, h, h, R(i, 3) * 6), green[Math.abs(i) % 4]);
      if (kind === 2) draw(g.vines, model(x, y, z, h, h, h, R(i, 3) * 6), '315b32');
    }
    for (let i = start; i < end; i++) {
      const t = i * 24 + R(i, 0) * 17,
        f = jungleInland(t),
        clearing = t > 1580 && t < 1830,
        gorge = t > 1050 && t < 1450,
        ruins = t > 2050 && t < 2320;
      for (const side of [-1, 1]) {
        const seed = i * 2 + (side > 0 ? 1 : 0),
          cluster = 0.5 + 0.5 * Math.sin(i * 0.72 + side * 2.3),
          coast = f < 0.5;
        if (gorge) {
          for (let j = 0; j < 2; j++) {
            const o = side * (19 + j * 12 + R(seed, j) * 5),
              xx = center(t) + o,
              yy = terrain(t, o);
            draw(
              rock,
              model(xx, yy + 5, -t, 8 + R(seed, 9) * 5, 9 + R(seed, 10) * 9, 15, R(seed, 8) * 6),
              '53624a'
            );
          }
          if (side === 1 && i % 5 === 0 && !graphics.shadowPass) {
            const o = side * 22;
            box(I, '8bbdc0', center(t) + o, terrain(t, o) + 7, -t, 1.4, 14, 2.8);
          }
        }
        if (ruins && side === -1 && i % 2 === 0) {
          const o = -13 - R(seed, 4) * 5,
            x = center(t) + o,
            y = terrain(t, o);
          for (let k = 0; k < 3; k++) {
            const h = 2 + R(seed, k + 10) * 5;
            box(I, '77736c', x, y + h / 2, -t + k * 3, 2.1, h, 2.5);
          }
          box(I, '53624a', x, y + 0.4, -t, 5, 0.8, 10);
        }
        const count = clearing
          ? R(seed, 5) > 0.75
            ? 1
            : 0
          : coast
            ? side === -1
              ? 2
              : 1
            : cluster > 0.68
              ? 3
              : cluster > 0.25
                ? 1
                : 0;
        for (let j = 0; j < count; j++) {
          const tt = t + j * 5 + R(seed, j + 12) * 5,
            o = side * (9 + R(seed, j + 20) * 10 + j * 11);
          if (!coast || side === 1 || o > -32)
            tree(tt, o, seed * 4 + j, coast ? 0 : R(seed, j + 30) > 0.56 ? 2 : 1);
        }
        if (!graphics.shadowPass) {
          const n = clearing ? 1 : coast ? 2 : Math.floor(2 + cluster * 7);
          for (let j = 0; j < n; j++) {
            const tt = t + j * 3.1,
              o = side * (7 + R(seed, j + 41) * 9),
              x = center(tt) + o,
              y = terrain(tt, o),
              size = 0.8 + R(seed, j + 50) * 2;
            for (let k = 0; k < 7; k++) {
              const a = k * 2.399 + R(seed, j + 70) * 6,
                len = size * (0.55 + 0.55 * R(seed, k + 60));
              leaf(x, y - 0.06, -tt, a, len, green[(j + k) % 4]);
              if (j % 3 === 0 && k < 4) {
                for (let l = 1; l <= 3; l++) {
                  const q = l * 0.21 * len,
                    xx = x + Math.sin(a) * q,
                    zz = -tt + Math.cos(a) * q,
                    yy = y + Math.sin(l * 0.65) * len * 0.22;
                  leaf(xx, yy, zz, a + 1.1, len * 0.38, green[(j + k + l) % 4]);
                  leaf(xx, yy, zz, a - 1.1, len * 0.38, green[(j + k + l + 1) % 4]);
                }
              }
            }
          }
          if (coast && R(seed, 80) > 0.55) {
            const o = side * 13;
            draw(rock, model(center(t) + o, terrain(t, o) + 0.3, -t, 2, 0.6, 1.4, R(seed, 81) * 6), 'a79771');
          }
        }
      }
    }
    drawMonkeys(d);
    drawApes(d);
    return;
  }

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
      if (r > 0.48 && !broken.has(treeKey(i, side))) {
        let h = 2.1 + rand(i * 5 + side) * 3.7;
        draw(cyl, model(x, y + h * 0.43, z, 0.2, h * 0.86, 0.2), '765844');
        draw(rock, model(x, y + h * 0.8, z, 1.5, h * 0.43, 1.3), '607e4d');
        draw(rock, model(x + 0.78, y + h * 0.65, z + 0.18, 0.9, 0.9, 0.88), '486747');
        draw(rock, model(x - 0.82, y + h * 0.66, z - 0.25, 1.0, 1.05, 0.85), '728b51');
      } else if (r <= 0.48) {
        let b = stone(i, side);
        if (!broken.has(b)) draw(rock, b.parts[0].m, 'b28d65');
        if (!broken.has(b)) draw(rock, model(x + 1.1, y + 0.22, z + 1, 0.7, 0.48, 0.63), '92755b');
      }
      let t2 = t + 10,
        z2 = -t2,
        o2 = side * (48 + rand(i * 3 + side) * 33),
        x2 = center(t2) + o2,
        y2 = terrain(t2, o2);
      if (i % 2 === 0 && !broken.has(rockKey(i, side))) {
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
          if (!broken.has(wireKey(t, k))) rod(I, '504b48', ...cableSpan(t, k), 0.025);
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
  treeKey,
  bendFixture,
  bloodSkids,
  broken,
  cliffs,
  groundShots,
  releaseFixture,
  road,
  scenery,
  scorchMarks,
  stone,
  stones,
  surfaceCache,
  tracks,
  verge,
};
