import { City } from '../world/city.js';
import { I, PI, clamp, cross, dot, model, mul, norm } from '../math.js';
import { cube, cyl } from '../render/mesh.js';
import { race, track } from '../state.js';
import { center, slope, yaw } from '../world/terrain.js';
import { addMark, scuff } from '../render/tracks.js';
import { eject } from './ejection.js';
import { diag, physicsBreakdown } from './metrics.js';
import {
  crashNormal,
  crashSurface,
  inDebrisRange,
  mountImpact,
  resolveContact,
  wreckMass,
} from './wrecks.js';
import { bikeImpact, buckle, dent, loose } from './bodywork.js';
import { carHeight, carVy } from '../render/car.js';
import { hit } from '../race/combat.js';
import { statsFor } from '../race/results.js';
import { contactHeight, flipPivot } from './suspension.js';
import { resolveCable } from './cables.js';
import { solidContact } from './contact.js';
import { spill } from './steering.js';
import { carSurface } from './car.js';
import { contactCars } from '../race/traffic.js';
import { localImpact } from '../race/sound.js';

function rotateBy(m, v, out = [0, 0, 0]) {
  const x = v[0],
    y = v[1],
    z = v[2];
  for (let i = 0; i < 3; i++) out[i] = m[i] * x + m[i + 4] * y + m[i + 8] * z;
  return out;
}
// A mount breaking off invalidates the samples. Otherwise fragmentMove already transformed them.
function ensureArms(q) {
  if (q.samples) return;
  fragmentShape(q);
  for (let a of q.samples) a.arm = rotateBy(q.rot, a.v);
}
function fragmentShape(...a) {
  if (!diag.active) return fragmentShapeRaw(...a);
  const t = performance.now();
  try {
    return fragmentShapeRaw(...a);
  } finally {
    physicsBreakdown.fragmentShape = (physicsBreakdown.fragmentShape || 0) + performance.now() - t;
    diag.calls.fragmentShape = (diag.calls.fragmentShape || 0) + 1;
  }
}
function fragmentShapeRaw(q) {
  let samples = [],
    bound = 0;
  // Wreck vs. rider uses the original part geometry as well as tyre
  // samples. Include the trim when bounding that separate narrow phase.
  q.hitRadius = 0;
  for (let a of q.parts) {
    const m = a.m;
    const scale = a.g === cube ? 0.5 : 1;
    const outer =
      Math.hypot(m[12], m[13], m[14]) +
      scale * Math.hypot(m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]);
    q.hitRadius = Math.max(q.hitRadius, outer + 0.001);
    // The tyre already encloses its spokes, hubs and tread trim.
    if (a.mount?.endsWith('wheel') && a.col !== '222429') continue;
    const size = [0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2]));
    function add(x, y, z, r) {
      let v = rotateBy(m, [x, y, z]).map((n, i) => n + m[12 + i]);
      samples.push({ v, r, mount: a.mount });
      bound = Math.max(bound, Math.hypot(...v) + r);
    }
    if (q.stone) {
      for (let k of [-0.48, 0, 0.48]) add(k / 1.4, 0, 0, 0.89);
    } else if (a.g === cyl) {
      let r = Math.min(size[1] / 2, size[0] * 0.25);
      for (let k = 0; k < 14; k++)
        add(Math.cos((k * PI) / 7) * (1 - r / size[0]), 0, Math.sin((k * PI) / 7) * (1 - r / size[0]), r);
      add(0, 0, 0, r);
    } else if (a.g === cube || a.g.shard || a.g.moto) {
      let r = Math.min(...size) * 0.5;
      let axes = size.map((d) =>
        d <= 2 * r + 0.001 ? [0] : d > 0.62 ? [-0.5 + r / d, 0, 0.5 - r / d] : [-0.5 + r / d, 0.5 - r / d]
      );
      for (let x of axes[0]) for (let y of axes[1]) for (let z of axes[2]) add(x, y, z, r);
    } else add(0, 0, 0, Math.min(...size));
  }
  q.bound = bound;
  q.samples = samples;
  q.rot ??= model(0, 0, 0);
  q.count = q.parts.length;
  q.invRadius = 1 / Math.max(0.002, bound * bound * 0.42);
}
function fragmentMove(...args) {
  if (diag.active) diag.calls.fragmentMove = (diag.calls.fragmentMove || 0) + 1;
  const t = performance.now();
  try {
    return fragmentMoveImpl(...args);
  } finally {
    physicsBreakdown.fragmentMove = (physicsBreakdown.fragmentMove || 0) + performance.now() - t;
  }
}
// Rodrigues rotation. Keep the column arithmetic in double precision until
// the final matrix write. Only two columns are needed to reconstruct a frame.
const colA = new Float64Array(3),
  colB = new Float64Array(3);
function rotateFrame(q, speed, dt) {
  const m = q.rot,
    ax = q.spin / speed,
    ay = q.yawRate / speed,
    az = q.roll / speed;
  const s = Math.sin(speed * dt),
    c = Math.cos(speed * dt);
  for (let i = 0; i < 8; i += 4) {
    const x = m[i],
      y = m[i + 1],
      z = m[i + 2],
      k = (1 - c) * (ax * x + ay * y + az * z);
    const X = c * x + s * (ay * z - az * y) + k * ax;
    const Y = c * y + s * (az * x - ax * z) + k * ay;
    const Z = c * z + s * (ax * y - ay * x) + k * az;
    const length = Math.hypot(X, Y, Z) || 1,
      co = i ? colB : colA;
    co[0] = X / length;
    co[1] = Y / length;
    co[2] = Z / length;
  }
  const a = colA,
    b = colB;
  const x = a[1] * b[2] - a[2] * b[1],
    y = a[2] * b[0] - a[0] * b[2],
    z = a[0] * b[1] - a[1] * b[0];
  const length = Math.hypot(x, y, z) || 1;
  const X = x / length,
    Y = y / length,
    Z = z / length;
  m.set(a, 0);
  m[4] = Y * a[2] - Z * a[1];
  m[5] = Z * a[0] - X * a[2];
  m[6] = X * a[1] - Y * a[0];
  m[8] = X;
  m[9] = Y;
  m[10] = Z;
}
function fragmentMoveImpl(q, dt, source) {
  if (!q.samples) fragmentShape(q);
  if (q.tyres)
    for (let tyre of Object.values(q.tyres)) {
      tyre.omega *= Math.exp(-0.17 * dt);
      tyre.angle += tyre.omega * dt;
    }
  const speed = Math.hypot(q.spin, q.yawRate, q.roll);
  if (speed > 1e-7) rotateFrame(q, speed, dt);
  let drag = (0.5 * 1.2 * Math.min(q.bound * q.bound, 1.4)) / q.mass;
  let air = 1 / (1 + dt * drag * Math.hypot(q.vx, q.vy, q.vz)),
    rotDrag = 1 / (1 + dt * drag * speed * q.bound);
  q.spin *= rotDrag;
  q.roll *= rotDrag;
  q.yawRate *= rotDrag;
  q.vx *= air;
  q.vy = q.vy * air - 9.81 * dt;
  q.vz *= air;
  q.x += q.vx * dt;
  q.y += q.vy * dt;
  q.z += q.vz * dt;
  let contacts = [],
    depth = 0;
  for (let a of q.samples) {
    let v = (a.arm = rotateBy(q.rot, a.v, a.arm)),
      x = q.x + v[0],
      d = -q.z - v[2];
    let h = contactHeight(x, d, q.y + v[1]) + a.r - q.y - v[1];
    if (h < -0.0005) continue;
    let N = crashNormal(x, d, q.y + v[1], Math.max(0.055, a.r));
    contacts.push([v.map((x, k) => x - N[k] * a.r), N, a.mount]);
    depth = Math.max(depth, h);
  }
  q.supported = contacts.length > 0;
  if (!contacts.length) return;
  q.y += depth;
  const rough = crashSurface(q.x, -q.z, q.y),
    slideSpeed = Math.hypot(q.vx, q.vz);
  // A low protrusion can trip a sliding frame. Resolve one oblique contact
  // against the direction of travel, spending translational energy on rotation.
  if (q.name === 'frame' && slideSpeed > 6 && Math.hypot(q.spin, q.roll) < 3.8) {
    const dx = q.vx / slideSpeed,
      dz = q.vz / slideSpeed;
    let catchPoint = null,
      lowest = Infinity;
    for (const [arm, N, mount] of contacts) {
      if (mount?.endsWith('wheel') || arm[1] > -0.11) continue;
      const score = arm[0] * dx + arm[2] * dz;
      if (score < lowest) {
        lowest = score;
        catchPoint = [arm, N, mount];
      }
    }
    if (catchPoint) {
      q.scrapeDistance = (q.scrapeDistance || 0) + slideSpeed * dt;
      if (q.scrapeDistance > 3.2 - rough * 1.5) {
        q.scrapeDistance = 0;
        const [arm, N, mount] = catchPoint;
        const snag = norm(N.map((v, i) => v * (0.36 + 0.06 * rough) - [dx, 0, dz][i]));
        const closing = -dot(
          snag,
          cross([q.spin, q.yawRate, q.roll], arm).map((v, i) => v + [q.vx, q.vy, q.vz][i])
        );
        const lever = cross(arm, snag);
        const dv = clamp(
          closing / (1 + q.invRadius * dot(lever, lever)),
          0,
          Math.min(slideSpeed * 0.42, 6.5 + rough)
        );
        q.vx += snag[0] * dv;
        q.vy += snag[1] * dv;
        q.vz += snag[2] * dv;
        q.spin += lever[0] * dv * q.invRadius;
        q.yawRate += lever[1] * dv * q.invRadius;
        q.roll += lever[2] * dv * q.invRadius;
      }
    }
  }
  let load = 0,
    loads = {};
  for (let pass = 0; pass < 4; pass++)
    for (let [arm, N, mount] of contacts) {
      let tyre = mount?.endsWith('wheel');
      let force = resolveContact(
        q,
        arm,
        N,
        tyre ? 0.91 : 1.02 + 0.24 * rough,
        pass ? 0 : q.bounce,
        null,
        q.tyres?.[mount]
      );
      load += force;
      if (source && mount) loads[mount] = (loads[mount] || 0) + force;
    }
  if (q.name === 'frame' && slideSpeed > 1 && load / q.mass > 0.25) {
    const a = contacts[0][0],
      x = q.x + a[0],
      z = q.z + a[2];
    if (!q.lastMark || Math.hypot(x - q.lastMark[0], z - q.lastMark[1]) > 0.42) {
      scuff(x, q.y + a[1], z, q.vx, q.vz, load / q.mass + slideSpeed * 0.27);
      q.lastMark = [x, z];
    }
  }
  if (load / q.mass > 1.4) localImpact('tumble', q.x, -q.z, Math.min(1.2, (load / q.mass) * 0.15));
  if (source && q.name === 'frame')
    for (let name in loads) {
      mountImpact(source, q, name, loads[name]);
    }
  // Rolling resistance and torsional friction are limited by supporting impulse.
  let rate = Math.hypot(q.spin, q.roll, q.yawRate);
  if (rate > 0) {
    let loss = Math.max(0, 1 - ((load / q.mass) * q.invRadius * Math.min(0.085, 0.16 * q.bound)) / rate);
    q.spin *= loss;
    q.roll *= loss;
    q.yawRate *= loss;
  }
}
function fragmentPair(a, b, arm, N, depth) {
  let A = 1 / a.mass,
    B = 1 / b.mass,
    ra = arm,
    rb = [a.x + ra[0] - b.x, a.y + ra[1] - b.y, a.z + ra[2] - b.z];
  let va = cross([a.spin, a.yawRate, a.roll], ra),
    vb = cross([b.spin, b.yawRate, b.roll], rb);
  let v = [a.vx - b.vx, a.vy - b.vy, a.vz - b.vz].map((x, k) => x + va[k] - vb[k]);
  // Only loose debris uses the resting-contact solver.
  const closing = -dot(v, N),
    quiet = !a.rider && !b.rider && Math.abs(closing) < 1;
  let ca = cross(ra, N),
    cb = cross(rb, N),
    j =
      Math.max(0, (quiet ? 1 : 1.12) * closing) /
      (A + B + A * a.invRadius * dot(ca, ca) + B * b.invRadius * dot(cb, cb));
  if (j > 20 && closing > 1.6)
    localImpact('metal', a.x, -a.z, clamp((j / Math.min(a.mass, b.mass)) * 0.12, 0.2, 1));
  for (let [q, inv, c] of [
    [a, A, ca],
    [b, -B, cb],
  ]) {
    let dv = j * inv,
      dp = ((quiet ? Math.max(0, depth - 0.0015) * 0.65 : depth) * inv) / (A + B);
    if (q.rider && j > 160) {
      const a0 = inv > 0 ? ra : rb,
        s = Math.sin(q.heading),
        co = Math.cos(q.heading);
      buckle(q.rider, a0[2] * co - a0[0] * s, j, Math.sign(inv) * (N[0] * co + N[2] * s));
    }
    q.x += N[0] * dp;
    q.y += N[1] * dp;
    q.z += N[2] * dp;
    q.vx += N[0] * dv;
    q.vy += N[1] * dv;
    q.vz += N[2] * dv;
    q.spin += c[0] * dv * q.invRadius;
    q.yawRate += c[1] * dv * q.invRadius;
    q.roll += c[2] * dv * q.invRadius;
  }
  if (!quiet || j <= 0) return;
  // Clamp tangential impulse by the normal load, accounting for both lever arms.
  const tx = v[0] + closing * N[0],
    ty = v[1] + closing * N[1],
    tz = v[2] + closing * N[2];
  const slip = Math.hypot(tx, ty, tz);
  if (slip < 1e-6) return;
  const T = [tx / slip, ty / slip, tz / slip],
    ta = cross(ra, T),
    tb = cross(rb, T);
  const denom = A + B + A * a.invRadius * dot(ta, ta) + B * b.invRadius * dot(tb, tb);
  const post = slip + j * (A * a.invRadius * dot(ta, ca) + B * b.invRadius * dot(tb, cb));
  const f = clamp(post / denom, -0.6 * j, 0.6 * j);
  a.vx -= T[0] * f * A;
  a.vy -= T[1] * f * A;
  a.vz -= T[2] * f * A;
  b.vx += T[0] * f * B;
  b.vy += T[1] * f * B;
  b.vz += T[2] * f * B;
  const ma = f * A * a.invRadius,
    mb = f * B * b.invRadius;
  a.spin -= ta[0] * ma;
  a.yawRate -= ta[1] * ma;
  a.roll -= ta[2] * ma;
  b.spin += tb[0] * mb;
  b.yawRate += tb[1] * mb;
  b.roll += tb[2] * mb;
}
function samplePair(a, b) {
  if (diag.active) diag.calls.pairAttempts = (diag.calls.pairAttempts || 0) + 1;
  if (a.sleepGroup && b.sleepGroup) return;
  const dx = a.x - b.x,
    dy = a.y - b.y,
    dz = a.z - b.z,
    rr = a.bound + b.bound;
  if (dx * dx + dy * dy + dz * dz > rr * rr) return;
  if (diag.active) {
    function id(q) {
      let n = diag.pairIds.get(q);
      if (n === undefined) {
        n = ++diag.nextPairId;
        diag.pairIds.set(q, n);
      }
      return n;
    }
    const x = id(a),
      y = id(b),
      lo = Math.min(x, y),
      hi = Math.max(x, y);
    let set = diag.pairSeen.get(lo);
    if (!set) diag.pairSeen.set(lo, (set = new Set()));
    const key = set.has(hi) ? 'repeatPairs' : 'uniquePairs';
    diag.calls[key] = (diag.calls[key] || 0) + 1;
    set.add(hi);
  }
  return deep_samplePair(a, b);
}
// Cache a hierarchy per shape. Arms rotate once before the pair phase;
// impulses translate the body but don't change its local bounds in that phase.
const shapeTrees = new WeakMap(),
  hits = [];
function buildTree(samples, ids) {
  const node = { lo: [], hi: [], ids, left: null, right: null };
  if (ids.length > 6) {
    let axis = 0,
      width = -1;
    for (let k = 0; k < 3; k++) {
      let min = Infinity,
        max = -Infinity;
      for (const i of ids) {
        const x = samples[i].arm[k];
        min = Math.min(min, x);
        max = Math.max(max, x);
      }
      if (max - min > width) {
        axis = k;
        width = max - min;
      }
    }
    ids.sort((i, j) => samples[i].arm[axis] - samples[j].arm[axis]);
    const mid = ids.length >> 1;
    node.left = buildTree(samples, ids.slice(0, mid));
    node.right = buildTree(samples, ids.slice(mid));
  }
  return node;
}
function fitTree(n, s) {
  if (n.left) {
    fitTree(n.left, s);
    fitTree(n.right, s);
    for (let k = 0; k < 3; k++) {
      n.lo[k] = Math.min(n.left.lo[k], n.right.lo[k]);
      n.hi[k] = Math.max(n.left.hi[k], n.right.hi[k]);
    }
  } else {
    for (let k = 0; k < 3; k++) {
      let l = Infinity,
        h = -Infinity;
      for (const i of n.ids) {
        const a = s[i],
          x = a.arm[k];
        l = Math.min(l, x - a.r);
        h = Math.max(h, x + a.r);
      }
      n.lo[k] = l;
      n.hi[k] = h;
    }
  }
}
function shapeTree(s) {
  let n = shapeTrees.get(s);
  if (!n || n.ids.length !== s.length) {
    n = buildTree(
      s,
      s.map((_, i) => i)
    );
    shapeTrees.set(s, n);
  }
  if (n.tick !== pileTick) {
    fitTree(n, s);
    n.tick = pileTick;
  }
  return n;
}
function collectHits(a, b, A, B, dx, dy, dz) {
  if (
    dx + a.lo[0] > b.hi[0] ||
    dx + a.hi[0] < b.lo[0] ||
    dy + a.lo[1] > b.hi[1] ||
    dy + a.hi[1] < b.lo[1] ||
    dz + a.lo[2] > b.hi[2] ||
    dz + a.hi[2] < b.lo[2]
  )
    return;
  if (a.left && (!b.left || a.ids.length >= b.ids.length)) {
    collectHits(a.left, b, A, B, dx, dy, dz);
    collectHits(a.right, b, A, B, dx, dy, dz);
    return;
  }
  if (b.left) {
    collectHits(a, b.left, A, B, dx, dy, dz);
    collectHits(a, b.right, A, B, dx, dy, dz);
    return;
  }
  for (const i of a.ids) {
    const u = A[i],
      X = dx + u.arm[0],
      Y = dy + u.arm[1],
      Z = dz + u.arm[2];
    if (
      X + u.r < b.lo[0] ||
      X - u.r > b.hi[0] ||
      Y + u.r < b.lo[1] ||
      Y - u.r > b.hi[1] ||
      Z + u.r < b.lo[2] ||
      Z - u.r > b.hi[2]
    )
      continue;
    for (const j of b.ids) {
      const v = B[j],
        x = X - v.arm[0],
        y = Y - v.arm[1],
        z = Z - v.arm[2],
        r = u.r + v.r;
      if (x * x + y * y + z * z < r * r) hits.push(i * B.length + j);
    }
  }
}
function deep_samplePair(...args) {
  if (diag.active) diag.calls.deep_samplePair = (diag.calls.deep_samplePair || 0) + 1;
  const t = performance.now();
  try {
    return deep_samplePairImpl(...args);
  } finally {
    physicsBreakdown.deep_samplePair = (physicsBreakdown.deep_samplePair || 0) + performance.now() - t;
  }
}
function deep_samplePairImpl(a, b) {
  let dx = a.x - b.x,
    dy = a.y - b.y,
    dz = a.z - b.z;
  if (dx * dx + dy * dy + dz * dz > (a.bound + b.bound) ** 2) return;
  let best = 0,
    N,
    arm,
    contacts = 0;
  const slowPair =
    a.batch === pileTick &&
    b.batch === pileTick &&
    Math.abs(a.vy - b.vy) < 1 &&
    Math.abs(dx) < 0.9 &&
    Math.abs(dz) < 0.9 &&
    Math.abs(a.vx - b.vx) + Math.abs(a.vz - b.vz) < 1;
  const A = a.samples,
    B = b.samples;
  hits.length = 0;
  collectHits(shapeTree(A), shapeTree(B), A, B, dx, dy, dz);
  if (!hits.length) return;
  if (diag.active) diag.calls.overlappingSamples = (diag.calls.overlappingSamples || 0) + hits.length;
  // Preserve exact order for tied depths and averaged resting contacts.
  if (hits.length > 1) hits.sort((x, y) => x - y);
  for (const key of hits) {
    const u = A[Math.floor(key / B.length)],
      v = B[key % B.length];
    const X = dx + u.arm[0],
      Y = dy + u.arm[1],
      Z = dz + u.arm[2];
    const x = X - v.arm[0],
      y = Y - v.arm[1],
      z = Z - v.arm[2],
      sq = x * x + y * y + z * z;
    if (sq >= (u.r + v.r) ** 2 || sq < 1e-12) continue;
    let d = Math.sqrt(sq),
      depth = u.r + v.r - d;
    // Spread a shallow flat contact across matching samples rather than rocking on one corner.
    if (slowPair && best && Math.abs(depth - best) < 0.004 && Math.abs(N[1]) > 0.94 && y * N[1] > 0.94 * d) {
      contacts++;
      arm[0] += (u.arm[0] - N[0] * u.r - arm[0]) / contacts;
      arm[1] += (u.arm[1] - N[1] * u.r - arm[1]) / contacts;
      arm[2] += (u.arm[2] - N[2] * u.r - arm[2]) / contacts;
      best = Math.max(best, depth);
    } else if (depth > best) {
      contacts = 1;
      best = depth;
      N = [x / d, y / d, z / d];
      arm = u.arm.map((x, k) => x - N[k] * u.r);
    }
  }
  if (best) {
    // A persistent resting overlap is not an impact. Keep a sleeping island
    // immovable until an approaching contact transfers meaningful momentum.
    if (a.sleepGroup || b.sleepGroup) {
      const ra = arm,
        rb = [a.x + ra[0] - b.x, a.y + ra[1] - b.y, a.z + ra[2] - b.z];
      const va = cross([a.spin, a.yawRate, a.roll], ra),
        vb = cross([b.spin, b.yawRate, b.roll], rb);
      const closing = -dot(
        [a.vx - b.vx + va[0] - vb[0], a.vy - b.vy + va[1] - vb[1], a.vz - b.vz + va[2] - vb[2]],
        N
      );
      if (closing < 0.18 && best < 0.008) return;
    }
    wakePile(a);
    wakePile(b);
    if (a.batch === pileTick && b.batch === pileTick) {
      const x = pileRoot(a),
        y = pileRoot(b);
      if (x !== y) y.parent = x;
      a.inPile = b.inPile = true;
    }
    fragmentPair(a, b, arm, N, best);
  }
}
function fragmentCars(...args) {
  if (diag.active) diag.calls.fragmentCars = (diag.calls.fragmentCars || 0) + 1;
  const t = performance.now();
  try {
    return fragmentCarsImpl(...args);
  } finally {
    physicsBreakdown.fragmentCars = (physicsBreakdown.fragmentCars || 0) + performance.now() - t;
  }
}
function fragmentCarsImpl(q, source) {
  // Loose fragments run just after the cars have been sorted along the road.
  // Rider wrecks run earlier in the tick, before that list is available.
  const cars = source ? race.traffic : contactCars;
  let first = 0;
  if (!source) {
    if (q.owner && Math.abs(q.owner.d + q.z) >= 4) q.owner = null;
    let end = cars.length;
    while (first < end) {
      const mid = (first + end) >> 1;
      if (cars[mid].d + q.z < -4) first = mid + 1;
      else end = mid;
    }
  }
  for (let i = first; i < cars.length; i++) {
    const t = cars[i];
    if (!source && t.d + q.z > 4) break;
    if (t.X === undefined) continue;
    let best;
    if (Math.abs(t.X - q.x) < 4 && Math.abs(t.d + q.z) < 4) {
      const c = Math.cos(t.az),
        s = Math.sin(t.az);
      for (let a of q.samples) {
        let [x, y, z] = a.arm,
          dx = q.x + x - t.X,
          dz = -q.z - z - t.d;
        if (Math.abs(dx * c - dz * s) > 1.38 + a.r || Math.abs(dx * s + dz * c) > 2.43 + a.r) continue;
        let h = carSurface(t, dx, dz, q.y + y, a.r);
        if (h && (!best || best.h.depth < h.depth)) best = { h, a };
      }
    }
    if (t === q.owner) {
      if (!best) q.owner = null;
      continue;
    }
    if (!best) continue;
    let { nx, ny, nz, dx, dz, depth, py } = best.h,
      N = [nx, ny, -nz],
      arm = best.a.arm.map((x, k) => x - N[k] * best.a.r);
    let proxy = { vel: [t.VX + t.spin * dz, carVy(t), -t.v + t.spin * dx], inv: 1 / t.mass };
    if (q.sleepGroup && dot(proxy.vel, N) < 0.18 && depth < 0.008) continue;
    wakePile(q);
    let before = proxy.vel.slice();
    q.x += depth * nx;
    q.y += depth * ny;
    q.z -= depth * nz;
    let j = resolveContact(q, arm, N, 0.42, 0.17, proxy);
    if (j > 30 && j / q.mass > 1.5) localImpact('metal', q.x, -q.z, clamp((j / q.mass) * 0.13, 0.2, 1));
    if (source && q.name === 'frame') {
      // A broken mount invalidates the sample array before the next vehicle.
      mountImpact(source, q, best.a.mount, j);
      ensureArms(q);
    }
    let du = proxy.vel[0] - before[0],
      dv = before[2] - proxy.vel[2];
    t.VX += du;
    t.v += dv;
    t.spin += ((dz * du - dx * dv) * t.mass) / t.inertia;
    if (j > 380) dent(t, dx, dz, py - carHeight(t), -nx, -nz, -ny, j);
  }
}
// Resolve the deepest point, then recheck the rotated bike for a second face.
function bikeFacade(b, r, m) {
  if (!track.course?.city || Math.abs(b.x) < 4.4) return;
  const saved = b.samples.length;
  for (const i of [1, 2]) {
    const n = r.body?.doll.points[i];
    if (!n) continue;
    b.samples.push({ arm: [n.pos[0] - b.x, n.pos[1] - b.y, n.pos[2] - b.z], r: n.radius, body: i });
  }
  for (let pass = 0; pass < 3; pass++) {
    let best = null,
      point;
    for (const a of b.samples) {
      const [x, y, z] = a.arm,
        h = City.wall(b.x + x, -b.z - z, b.y + y, a.r, r);
      if (h && (!best || h.depth > best.depth)) {
        best = h;
        point = a;
      }
    }
    if (!best) break;
    const N = [best.nx, 0, -best.nd],
      arm = point.arm.map((v, i) => v - N[i] * point.r);
    b.x += N[0] * (best.depth + 0.0001);
    b.z += N[2] * (best.depth + 0.0001);
    const tyre = point.wheel ? { axis: [1, 0, 0], hub: point.hub, omega: -r[point.wheel] } : null;
    b.rot = m;
    if (tyre) {
      const centre = rotateBy(m, point.hub);
      tyre.hub = centre.map((v, i) => v + m[12 + i] - (i === 1 ? 0.6 : 0));
      tyre.axis = rotateBy(m, [1, 0, 0]);
      b.rot = I;
    }
    const j = resolveContact(b, arm, N, tyre ? 0.43 : 0.29, 0.12, null, tyre);
    if (tyre) r[point.wheel] = -tyre.omega;
    const loss = j / b.mass;
    if (r === race.p && !point.body && pass === 0 && loss > 1) {
      let x = b.x + arm[0],
        y = b.y + arm[1],
        z = b.z + arm[2];
      // Align with the recessed glass above the street-level plinth.
      if (N[0] && Math.abs(Math.abs(x) - 11.35) < 0.02 && y > 4.1) x -= N[0] * 0.15;
      const L = clamp(loss * 0.075, 0.16, 0.66);
      for (let k = -1; k <= 1; k++) {
        let pts = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([u, v]) => {
          const t = u * L * (1 - 0.26 * Math.abs(k));
          return [
            x + N[0] * 0.014 + t * N[2],
            y + 0.17 * t + k * 0.09 + v * (k ? 0.016 : 0.055),
            z + N[2] * 0.014 - t * N[0],
          ];
        });
        addMark(pts, N, k === 1 ? '938776' : '181b20');
      }
    }
    if (!point.body && j > 120) {
      const local = [0, 4, 8].map(
        (i) => m[i] * (arm[0] - m[12]) + m[i + 1] * (arm[1] + 0.6 - m[13]) + m[i + 2] * (arm[2] - m[14])
      );
      if (r === race.p) bikeImpact(...local, j, N[0], 0, -N[2]);
      else buckle(r, local[2], j, N[0] * m[0] + N[2] * m[2]);
    }
    if (point.body) b.riderShock = Math.max(b.riderShock || 0, loss * (point.body === 2 ? 2 : 1.5));
    if (loss > 2 && r === race.p) hit(Math.min(44, loss * 1.6), point.wheel ? 'WHEEL IMPACT' : 'WALL IMPACT');
  }
  b.samples.length = saved;
}
// Persistent sleeping groups, transient contact graph for awake pieces.
let pileTick = 0,
  partClock = 0;
const nearParts = [],
  partBins = new Map(),
  binPool = [];
function pileRoot(q) {
  while (q.parent !== q) {
    q.parent = q.parent.parent;
    q = q.parent;
  }
  return q;
}
function wakePile(q) {
  if (!q.sleepGroup) return;
  if (diag.active) {
    diag.calls.wakeIslands = (diag.calls.wakeIslands || 0) + 1;
    diag.calls.wakeBodies = (diag.calls.wakeBodies || 0) + q.sleepGroup.length;
  }
  for (const m of q.sleepGroup) {
    m.sleepGroup = null;
    m.newGroup = null;
    m.stillTime = 0;
    m.frozenMatrices = null;
  }
}
function settleParts(list, dt) {
  for (const q of list)
    if (!q.sleepGroup) {
      const root = pileRoot(q);
      if (root.stamp !== pileTick) {
        root.stamp = pileTick;
        root.rest = true;
        root.floor = false;
      }
      if (q.supported) root.floor = true;
    }
  for (const q of list)
    if (!q.sleepGroup) {
      const root = pileRoot(q);
      const motion =
        q.vx * q.vx +
        q.vy * q.vy +
        q.vz * q.vz +
        q.bound * q.bound * (q.spin * q.spin + q.roll * q.roll + q.yawRate * q.yawRate);
      // Ignore transient solver chatter only in supported, low-energy contact piles.
      if (root.floor && q.inPile && motion < 0.64) {
        const damping = Math.exp(-dt * 18 * (1 - motion / 0.64));
        q.vx *= damping;
        q.vy *= damping;
        q.vz *= damping;
        q.spin *= damping;
        q.roll *= damping;
        q.yawRate *= damping;
      }
      q.stillTime = motion < (q.inPile ? 0.12 : 0.04) ? (q.stillTime || 0) + dt : 0;
      if (!root.floor) q.stillTime = 0;
      if (q.stillTime < (q.inPile ? 0.42 : 0.62)) root.rest = false;
    }
  for (const q of list)
    if (!q.sleepGroup) {
      const root = pileRoot(q);
      if (!root.rest || !root.floor) continue;
      if (root.sleepStamp !== pileTick) {
        root.sleepStamp = pileTick;
        root.newGroup = [];
      }
      const group = root.newGroup;
      q.sleepGroup = group;
      group.push(q);
      q.vx = q.vy = q.vz = q.spin = q.roll = q.yawRate = 0;
      const m = mul(model(q.x, q.y, q.z), q.rot);
      q.frozenMatrices = q.parts.map((a) => mul(m, a.m));
    }
}
function fragmentStep(...args) {
  if (diag.active) diag.calls.fragmentStep = (diag.calls.fragmentStep || 0) + 1;
  const t = performance.now();
  try {
    return fragmentStepImpl(...args);
  } finally {
    physicsBreakdown.fragmentStep = (physicsBreakdown.fragmentStep || 0) + performance.now() - t;
  }
}
function fragmentStepImpl(dt) {
  ++pileTick;
  partClock += dt;
  const list = nearParts;
  list.length = 0;
  for (const q of loose.debris)
    if (inDebrisRange(q)) {
      q.batch = pileTick;
      q.parent = q;
      q.inPile = false;
      q.order = list.length;
      list.push(q);
      if (q.sleepGroup && (q.vx || q.vy || q.vz || q.spin || q.roll || q.yawRate)) wakePile(q);
      if (!q.sleepGroup) {
        fragmentMove(q, dt);
        solidContact(q);
      }
      fragmentCars(q);
    }
  // Put rider wrecks in the same broad phase and contact islands as loose parts.
  for (const r of [race.p, ...race.rivals]) {
    if ((r === race.p && race.foot) || !r.debris) continue;
    for (const b of r.debris)
      if (!b.doll && inDebrisRange(b)) {
        if (!b.samples || b.count !== b.parts.length) {
          wakePile(b);
          fragmentShape(b);
          b.mass = wreckMass(b);
        }
        b.batch = pileTick;
        b.parent = b;
        b.inPile = false;
        b.order = list.length;
        list.push(b);
        if (!b.sleepGroup) {
          for (const a of b.samples) a.arm = rotateBy(b.rot || I, a.v, a.arm);
          solidContact(b);
        }
      }
  }
  // Insert the whole projected bounding box, including long panels across cells.
  for (const bin of partBins.values()) {
    bin.length = 0;
    binPool.push(bin);
  }
  partBins.clear();
  for (const q of list) {
    q.left = Math.floor((q.x - q.bound) / 3);
    q.right = Math.floor((q.x + q.bound) / 3);
    q.low = Math.floor((q.z - q.bound) / 3);
    q.high = Math.floor((q.z + q.bound) / 3);
    if (!Number.isFinite(q.left + q.right + q.low + q.high)) continue;
    for (let i = q.left; i <= q.right; i++)
      for (let j = q.low; j <= q.high; j++) {
        const key = i * 1048576 + j;
        let bin = partBins.get(key);
        if (!bin) {
          bin = binPool.pop() || [];
          partBins.set(key, bin);
        }
        bin.push(q);
      }
  }
  for (const a of list) {
    if (a.sleepGroup || !Number.isFinite(a.left + a.right + a.low + a.high)) continue;
    for (let i = a.left; i <= a.right; i++)
      for (let j = a.low; j <= a.high; j++) {
        for (const b of partBins.get(i * 1048576 + j)) {
          if (a === b || (!b.sleepGroup && b.order < a.order)) continue;
          if (i !== Math.max(a.left, b.left) || j !== Math.max(a.low, b.low)) continue;
          if (Math.abs(a.y - b.y) <= a.bound + b.bound) samplePair(a, b);
        }
      }
  }
  let bikes = [];
  for (let r of [race.p, ...race.rivals]) {
    if ((r === race.p && race.foot) || r.debris) continue;
    if (r.dead) continue;
    let x = center(r.d) + r.x;
    let h = r.heading ?? -yaw(r.d),
      s = Math.sin(h),
      c = Math.cos(h),
      m = model(0, 0, 0, 1, 1, 1, -h, r.lean, r.pitch);
    let b = {
      mass: r.flow?.mass ?? 245,
      bound: 2,
      invRadius: 1 / 0.58,
      x,
      y: r.alt + 0.6,
      z: -r.d,
      vx: r.speed * s + (r.side || 0) * c,
      vy: r.vy,
      vz: -r.speed * c + (r.side || 0) * s,
      spin: c * (r.pitchRate || 0) - s * (r.leanV || 0),
      yawRate: -(r.spinRate || 0),
      roll: c * (r.leanV || 0) + s * (r.pitchRate || 0),
      samples: [],
    };
    flipPivot(m, r);
    function add(v, r, wheel, hub) {
      let arm = rotateBy(m, v);
      for (let k = 0; k < 3; k++) arm[k] += m[12 + k];
      arm[1] -= 0.6;
      b.samples.push({ arm, r, wheel, hub });
    }
    for (let z of [-0.83, 0.77]) {
      const h = 0.43 + ((z < 0 ? r.frontTravel : r.rearTravel) || 0);
      const key = z < 0 ? 'fork' : 'swingarm',
        damage = r.crush?.[key] || 0;
      const hub = [(z < 0 ? 0.12 : 0.1) * (r.crush?.[key + 'X'] || 0), h, z + (z < 0 ? 0.2 : -0.16) * damage];
      for (let k = 0; k < 20; k++)
        add(
          [hub[0], h + 0.31 * Math.sin((k * PI) / 10), hub[2] + 0.31 * Math.cos((k * PI) / 10)],
          0.12,
          z < 0 ? 'frontOmega' : 'rearOmega',
          hub
        );
    }
    for (let z of [-0.45, 0, 0.45]) add([0, 0.72, z], 0.275);

    for (let side of [-1, 1]) add([0.34 * side, 1.16, -0.54], 0.075);
    for (let z of [-0.45, -0.2, 0.05]) add([0, 0.92, z], 0.235);
    add([0, 0.88, 0.78], 0.16);
    b.rider = r;
    b.heading = h;
    let before = { ...b };
    bikes.push({ r, b, before, s, c });
    bikeFacade(b, r, m);
    solidContact(b, true);
    if (!track.course?.openGround) {
      // Sample the visible lower engine casing for a cable under the chassis.
      const sampleCount = b.samples.length;
      for (const x of [-0.14, 0, 0.14])
        for (const z of [-0.14, 0.02, 0.18]) {
          add([x, 0.43, z], 0.105);
          b.samples[b.samples.length - 1].cableFrame = true;
        }
      // Rail-only samples follow the visible metal tubes, leaving open gaps.
      function metal(a, c, rad) {
        const n = Math.max(1, Math.ceil(Math.hypot(...c.map((v, i) => v - a[i])) / rad));
        for (let j = 0; j <= n; j++) {
          add(
            a.map((v, i) => v + ((c[i] - v) * j) / n),
            rad
          );
          b.samples[b.samples.length - 1].cableFrame = true;
        }
      }
      for (const side of [-1, 1]) {
        metal([side * 0.13, 1.04, -0.43], [side * 0.15, 0.62, -0.14], 0.052);
        metal([side * 0.19, 0.91, 0.42], [side * 0.14, 0.59, 0.16], 0.045);
        metal([side * 0.19, 0.91, 0.42], [side * 0.13, 0.84, 0.86], 0.035);
        if (!r.lost?.swingarm && !r.lost?.[side < 0 ? 'swingL' : 'swingR']) {
          const rx = 0.1 * (r.crush?.swingarmX || 0),
            rd = r.crush?.swingarm || 0;
          const joint = [side * 0.12 + rx * 0.5, 0.54 + 0.12 * rd, 0.48];
          metal([side * 0.12 + rx, 0.43 + (r.rearTravel || 0), 0.77 - 0.16 * rd], joint, 0.065);
          metal(joint, [side * 0.12, 0.65, 0.18], 0.065);
        }
      }
      metal([0.17, 0.49, 0.15], [0.31, 0.41, 0.36], 0.032);
      if (!r.lost?.exhaust) metal([0.31, 0.39, 0.18], [0.31, 0.39, 0.74], 0.07);
      // Broad body proxies would fill the gaps between the actual frame tubes.
      const originalSamples = b.samples;
      b.samples = originalSamples.filter((v, i) => i >= sampleCount || v.wheel);
      resolveCable(b, r, dt);
      b.samples = originalSamples;
      b.samples.length = sampleCount;
    }
    for (let q of list) {
      if (Math.abs(q.z - b.z) > q.bound + b.bound || Math.abs(q.x - b.x) > q.bound + b.bound) continue;
      // Do not spawn the replacement bike inside its own wreck.
      if (r === race.p && q.remounted) {
        if (Math.hypot(q.x - b.x, q.z - b.z) < q.bound + 3) continue;
        q.remounted = false;
      }
      samplePair(q, b);
    }
    if (r !== race.p)
      for (let t of race.traffic)
        if (t.X !== undefined && Math.abs(t.d - r.d) < 4 && Math.abs(t.X - x) < 3) {
          let best = null;
          for (let a of b.samples) {
            let [ax, ay, az] = a.arm,
              h = carSurface(t, x + ax - t.X, -b.z - az - t.d, b.y + ay, a.r);
            if (h && (!best || best.h.depth < h.depth)) best = { a, h };
          }
          if (!best) continue;
          let { nx, ny, nz, dx, dz, depth, py } = best.h,
            N = [nx, ny, -nz];
          let arm = best.a.arm.map((x, k) => x - N[k] * best.a.r);
          let proxy = { vel: [t.VX + t.spin * dz, carVy(t), -t.v + t.spin * dx], inv: 1 / t.mass };
          let initial = proxy.vel.slice(),
            J = resolveContact(b, arm, N, 0.42, 0.08, proxy);
          if (J > 150 && J / b.mass > 1.5)
            localImpact('metal', b.x, -b.z, clamp((J / b.mass) * 0.13, 0.2, 1));
          b.x += nx * depth;
          b.y += ny * depth;
          b.z -= nz * depth;
          let du = proxy.vel[0] - initial[0],
            dv = initial[2] - proxy.vel[2];
          t.VX += du;
          t.v += dv;
          t.spin += ((dz * du - dx * dv) * t.mass) / t.inertia;
          if (J > 380) dent(t, dx, dz, py - carHeight(t), -nx, -nz, -ny, J, 0, statsFor(r));
        }
  }
  for (let i = 0; i < bikes.length; i++) {
    let a = bikes[i].b;
    for (let k = 0; k < i; k++) samplePair(a, bikes[k].b);
  }
  settleParts(list, dt);
  for (let { r, b, before, s, c } of bikes) {
    let dx = b.vx - before.vx,
      dz = b.vz - before.vz;
    r.vy += b.vy - before.vy;
    r.leanV += c * (b.roll - before.roll) - s * (b.spin - before.spin);
    const yawKick = before.yawRate - b.yawRate,
      rollKick = b.roll - before.roll;
    r.speed += dx * s - dz * c;
    r.side = (r.side || 0) + dx * c + dz * s;
    r.pitchRate = (r.pitchRate || 0) + c * (b.spin - before.spin) + s * (b.roll - before.roll);
    r.spinRate = (r.spinRate || 0) + yawKick;
    r.worldX = b.x;
    r.d = -b.z;
    r.x = b.x - center(r.d);
    r.alt += b.y - before.y;
    r.vx = b.vx + b.vz * slope(r.d);
    if (r !== race.p) r.lastVx = r.vx;
    const shear = Math.abs(dx * c + dz * s - 0.77 * yawKick);
    const shock = Math.max(
      b.riderShock || 0,
      Math.hypot(dx, b.vy - before.vy, dz, yawKick * 0.65, rollKick * 0.65)
    );
    if (shock > 0.005) {
      r.breakaway = clamp((r.breakaway || 0) + shear * 0.3, 0, 1);
      r.impactLoad = (r.impactLoad || 0) + Math.max(0, shock - 0.18);
      // A spinning wheel strike can rotate the bike without unseating its rider.
      // Judge player ejection by abrupt translation or direct rider contact.
      const loss = Math.hypot(dx, b.vy - before.vy, dz);
      const unseat =
        r === race.p || r.local || r.flow
          ? loss > 17 || (b.riderShock || 0) > 14
          : r.impactLoad > 12 || (shock > 9.8 && !r.grounded);
      if (r.body && unseat)
        spill(
          r,
          Math.sign(dx * c + dz * s) || 1,
          r === race.p || r.local || r.flow ? Math.max(loss, b.riderShock || 0) : shock
        );
    }
    if (r === race.p && b.lightHit && !race.wreck) {
      const dv = Math.hypot(dx, dz, b.vy - before.vy);
      if (dv > 1.5) hit(Math.min(55, dv * 2.5), b.lightHit + ' IMPACT');
      if (dv > 13 && race.p.body) eject(race.p, Math.sign(dx) || 1, dv);
    }
  }
}

export { ensureArms, fragmentCars, fragmentMove, fragmentStep, partClock, pileTick, rotateBy, wakePile };
