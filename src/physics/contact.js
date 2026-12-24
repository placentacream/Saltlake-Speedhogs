import { blastSites, groundCut } from '../race/throwables.js';
import { City } from '../world/city.js';
import { clamp, cross, dot, norm } from '../math.js';
import { beachStart, passHit, passNearby, passRoadside } from '../world/emerald.js';
import { wildNearby } from '../world/wild.js';
import { race, track } from '../state.js';
import { cableRampProgress, center, hill, rand, terrain } from '../world/terrain.js';
import { bendFixture, broken, cliffs, releaseFixture, stone, verge } from '../world/scenery.js';
import {
  CABLE_RADIUS,
  TEST_CABLE_END,
  TEST_CABLE_START,
  cableSpan,
  resolveCable,
  wireKey,
} from './cables.js';
import { diag, physicsBreakdown } from './metrics.js';
import { resolveContact, wreckMass } from './wrecks.js';
import { dent } from './bodywork.js';
import { carFrame, carHeight, carVy, styleOf } from '../render/car.js';
import { results, statsFor } from '../race/results.js';
import { carSurface } from './car.js';
import { impactGain, metal } from '../race/sound.js';
import { props3 } from '../editor/studio.js';

function field(x, d) {
  const h = terrain(d, x - center(d));
  return blastSites.length ? groundCut(x, d, h) : h;
}
function gradient(r) {
  let a = Math.sin(r.heading) * 0.5,
    b = Math.cos(r.heading) * 0.5;
  return field(r.worldX + a, r.d + b) - field(r.worldX - a, r.d - b);
}
const solidShapes = () => (track.course?.emerald ? passNearby : track.course?.wild ? wildNearby : null);
const sceneryBodies = new Map();
function roadside(x, d, visit, radius) {
  if (track.course?.openGround) return;
  if (track.course?.physicsTest) return;
  if (track.course?.city) return City.roadside(x, d, visit, radius);
  if (track.course?.emerald) return passRoadside(x, d, visit, radius);
  for (let f of props3)
    if (!broken.has(f) && Math.abs(f.mid[2] + d) < 5 && Math.abs(f.mid[0] - x) < 5)
      for (let a of f.points) visit(a);

  // Open-country courses keep their own list of solid shapes.
  if (track.course?.wild) return;
  // The beach has no countryside utility poles or cliff faces.
  if (track.course?.emerald && d >= beachStart) return;
  let offset = x - center(d);
  if (Math.abs(offset) < 3.7) return;
  for (let j = Math.floor(d / 18) - 1; j <= Math.floor(d / 18) + 1; j++) {
    for (let f of verge(j, Math.sign(offset)))
      if (!broken.has(f) && Math.abs(f.mid[2] + d) < 5.8) {
        for (let a of f.points) if (Math.abs(a[2] + d) < 3 && Math.abs(a[0] - x) < 3) visit(a);
      }
  }
  if (Math.abs(offset) < 5.9) return;
  if (Math.abs(offset) > 9) cliffs(x, d, visit);
  for (let i = Math.floor(d / 22) - 1; i <= Math.floor(d / 22) + 1; i++) {
    if (!sceneryBodies.has(i)) {
      let shapes = [],
        t = i * 22;
      function post(x, y, d, h, r) {
        let count = Math.ceil(h / (r * 1.4));
        for (let k = 0; k <= count; k++) shapes.push([x, y + (h * k) / count, -d, r]);
      }
      if (i % 3 === 0) {
        // Upper shaft and connector assembly are visual only: clearance for wheels during a boardslide.
        post(center(t) + 8, hill(t), t, 3.15, 0.096);
      }
      for (let side of [-1, 1]) {
        let off = side * (13 + rand(i * 17 + side) * 22),
          td = t + rand(i + side * 22) * 10,
          X = center(td) + off,
          y = terrain(td, off);
        if (rand(i + side * 71) > 0.48) post(X, y, td, 0.86 * (2.1 + rand(i * 5 + side) * 3.7), 0.2);
        else {
          let a = rand(i) * 3;
          shapes.push(...stone(i, side).points);
          shapes.push([X + 1.1, y + 0.22, 1 - td, 0.57]);
        }
      }
      sceneryBodies.set(i, shapes);
    }
    for (let a of sceneryBodies.get(i))
      if (!broken.has(a[4]) && Math.abs(a[0] - x) < 4 && Math.abs(a[2] + d) < 4) visit(a);
  }
}

function solidContact(...args) {
  if (diag.active) diag.calls.solidContact = (diag.calls.solidContact || 0) + 1;
  const t = performance.now();
  try {
    return solidContactImpl(...args);
  } finally {
    physicsBreakdown.solidContact = (physicsBreakdown.solidContact || 0) + performance.now() - t;
  }
}
function solidContactImpl(q, mountedBike = false) {
  if (!mountedBike) resolveCable(q, null);
  let depth = 0,
    arm,
    N,
    fixture;
  if (track.course?.city && !mountedBike && Math.abs(q.x) > 5)
    for (const a of q.samples) {
      const [x, y, z] = a.arm,
        h = City.wall(q.x + x, -q.z - z, q.y + y, a.r);
      if (!h || h.depth <= depth) continue;
      depth = h.depth;
      N = [h.nx, 0, -h.nd];
      arm = a.arm.map((v, k) => v - N[k] * a.r);
    }
  const nearby = solidShapes();
  if (nearby)
    nearby(q.x, -q.z, q.bound, (a) => {
      for (const sample of q.samples) {
        const v = sample.arm,
          h = passHit(a, q.x + v[0], q.y + v[1], q.z + v[2], sample.r);
        if (h && h.depth > depth) {
          depth = h.depth;
          N = h.N;
          arm = v.map((n, j) => n - N[j] * sample.r);
          fixture = null;
        }
      }
    });
  roadside(
    q.x,
    -q.z,
    ([x, y, z, r, f]) => {
      if (
        Math.abs(x - q.x) > q.bound + r ||
        Math.abs(y - q.y) > q.bound + r ||
        Math.abs(z - q.z) > q.bound + r
      )
        return;
      for (let a of q.samples) {
        let v = a.arm,
          dx = q.x + v[0] - x,
          dy = q.y + v[1] - y,
          dz = q.z + v[2] - z;
        if (Math.abs(dx) > a.r + r || Math.abs(dy) > a.r + r || Math.abs(dz) > a.r + r) continue;
        let gap = Math.hypot(dx, dy, dz);
        if (gap < 1e-6 || a.r + r - gap <= depth) continue;
        fixture = f;
        depth = a.r + r - gap;
        N = [dx / gap, dy / gap, dz / gap];
        arm = v.map((n, j) => n - N[j] * a.r);
      }
    },
    q.bound
  );
  if (!N) return;
  if (fixture) {
    let motion = cross([q.spin, q.yawRate, q.roll], arm),
      lever = cross(arm, N);
    let closing = -dot(N, [q.vx + motion[0], q.vy + motion[1], q.vz + motion[2]]);
    let demand = (closing * 1.08 * wreckMass(q)) / (1 + dot(lever, lever) * q.invRadius);
    if (mountedBike && fixture.kind) q.lightHit = fixture.kind;
    if (demand > fixture.strength) {
      let proxy = { inv: 1 / fixture.mass, vel: [0, 0, 0] };
      resolveContact(q, arm, N, 0.32, 0.08, proxy);
      releaseFixture(
        fixture,
        arm.map((v, k) => v + [q.x, q.y, q.z][k]),
        proxy.vel.map((v) => v * fixture.mass),
        statsFor(q.rider)
      );
      return;
    }
    bendFixture(fixture, N, demand);
    if (demand > 8 && impactGain(q.x, -q.z, 24) > 0.1) metal(0.38, false);
  }
  q.x += N[0] * depth;
  q.y += N[1] * depth;
  q.z += N[2] * depth;
  resolveContact(q, arm, N, fixture ? 0.28 : 0.55, 0.1);
}
// Test the whole span against the chassis so a thin wire cannot slip
// between panel samples. Use the same box dimensions as a rolling car.
function carCableContact(t) {
  const test = track.course?.physicsTest;
  if (!test && track.course?.name !== 'Hill Country') return;
  if (test && (t.d < TEST_CABLE_START - 3 || t.d > TEST_CABLE_END + 3 || Math.abs(t.X) > 3)) return;
  const origin = test ? TEST_CABLE_START : 0;
  const pole = origin + 66 * Math.round((t.d - origin) / 66);
  const y = carHeight(t),
    nearPole = Math.abs(t.d - pole) < 3;
  const span = origin + 66 * Math.floor((t.d - origin) / 66);
  let best, axes, mid, half;
  function check(a, b, r, wire) {
    for (let i = 0; i < 3; i++) {
      const v = [t.X, y, -t.d][i];
      if (v < Math.min(a[i], b[i]) - 3 || v > Math.max(a[i], b[i]) + 3) return;
    }
    if (!axes) {
      const m = carFrame(t);
      axes = [0, 4, 8].map((i) => [m[i], m[i + 1], m[i + 2]]);
      half = [0.96, styleOf(t).roof / 2, 2.08];
      mid = [t.X, y, -t.d].map((v, i) => v + axes[1][i] * half[1]);
    }
    const line = b.map((v, i) => v - a[i]),
      offset = mid.map((v, i) => v - a[i]);
    let depth = Infinity,
      normal;
    // Separating axes: box faces and the span crossed with each box edge.
    for (const axis of [...axes, ...axes.map((e) => cross(line, e))]) {
      const len = Math.hypot(...axis);
      if (len < 1e-8) continue;
      const n = axis.map((v) => v / len),
        end = dot(line, n),
        dist = end / 2 - dot(offset, n);
      const extent = half.reduce((sum, h, i) => sum + h * Math.abs(dot(axes[i], n)), 0);
      const overlap = extent + r + Math.abs(end) / 2 - Math.abs(dist);
      if (overlap <= 0) return;
      if (overlap < depth) {
        depth = overlap;
        normal = dist < 0 ? n.map((v) => -v) : n;
      }
    }
    if (best && best.depth >= depth) return;
    const u = clamp(dot(offset, line) / dot(line, line), 0, 1);
    const [x, py, z] = a.map((v, i) => v + u * line[i]);
    best = {
      depth,
      nx: normal[0],
      ny: normal[1],
      nz: -normal[2],
      dx: x - t.X,
      dz: -z - t.d,
      py,
      cable: true,
      wire,
    };
  }
  if (nearPole) {
    const x = test ? 0 : center(pole) + 8,
      h = test ? 0 : hill(pole);
    check([x, h, -pole], [x, h + 5, -pole], 0.08);
    if (!test) check([x - 1.3, h + 4.8, -pole], [x + 1.3, h + 4.8, -pole], 0.08);
  }
  for (const d of nearPole ? [pole - 66, pole] : [span]) {
    if (test && (d < TEST_CABLE_START || d >= TEST_CABLE_END)) continue;
    for (const k of test ? [0] : [-1, 1]) {
      const key = test ? null : wireKey(d, k);
      if (!broken.has(key)) check(...cableSpan(d, k), test ? CABLE_RADIUS : 0.025, key);
    }
  }
  return best;
}
function solidCar(t) {
  let best = carCableContact(t);
  const y0 = carHeight(t),
    flat = track.course?.city && !t.tumble && !t.shell;
  const c = Math.cos(t.az),
    s = Math.sin(t.az);
  const nearby = solidShapes();
  if (nearby)
    nearby(t.X, t.d, 4, (a) => {
      for (const u of [-0.8, 0, 0.8])
        for (const v of [-1.7, 0, 1.7]) {
          const dx = u * c + v * s,
            dz = -u * s + v * c,
            py = y0 + 0.65,
            h = passHit(a, t.X + dx, py, -t.d - dz, 0.65);
          if (h && (!best || h.depth > best.depth))
            best = { nx: -h.N[0], nz: h.N[2], ny: -h.N[1], dx, dz, depth: h.depth, py };
        }
    });
  roadside(t.X, t.d, ([x, y, z, r, f]) => {
    // Most pole samples are overhead or outside the vehicle's side panels.
    if (flat) {
      const dx = x - t.X,
        dd = -z - t.d;
      if (y - y0 > 2.9 + r || Math.abs(dx * c - dd * s) > 1.85 + r || Math.abs(dx * s + dd * c) > 2.95 + r)
        return;
    }
    let h = carSurface(t, x - t.X, -z - t.d, y, r);
    if (h && (!best || h.depth > best.depth)) best = { ...h, fixture: f, at: [x, y, z] };
  });
  if (!best) return;
  let { nx, nz, dx, dz, depth, py, ny } = best,
    lever = dz * nx - dx * nz;
  const vertical = best.cable ? ny : 0;
  let inv = (nx * nx + nz * nz + vertical * vertical) / t.mass + (lever * lever) / t.inertia;
  if (inv < 1e-8) return;
  let J = Math.max(
    0,
    (1.08 * (nx * t.VX + nz * t.v + lever * t.spin + (vertical ? vertical * carVy(t) : 0))) / inv
  );
  // A straight span can cross the curved ramp. Let the wire give way
  // instead of forcing the car through the deck.
  const snap = best.wire && cableRampProgress(t.d, t.X) !== null;
  if (snap) {
    broken.add(best.wire);
    J = Math.min(J, 1200);
  } else if (best.fixture && J > best.fixture.strength) {
    J *= inv / (inv + 1 / best.fixture.mass);
    releaseFixture(best.fixture, best.at, [nx * J, ny * J, -nz * J], t === race.driven ? results.self : null);
  } else {
    if (best.fixture) bendFixture(best.fixture, [-nx, -ny, nz], J);
    t.X -= nx * depth;
    t.d -= nz * depth;
    t.x = t.X - center(t.d);
  }
  t.VX -= (nx * J) / t.mass;
  t.v -= (nz * J) / t.mass;
  t.spin -= (J * lever) / t.inertia;
  if (vertical) {
    t.vy = carVy(t) - (vertical * J) / t.mass;
    if (!snap) {
      t.alt = y0 - vertical * depth;
      t.airborne = true;
    }
  }
  if (J > 380) dent(t, dx, dz, py - (best.cable ? y0 : hill(t.d)), -nx, -nz, -ny, J);
}
function solidRider(body) {
  let pts = body.doll.points;
  if (track.course?.city)
    for (const n of pts) {
      const [x, y, z] = n.pos,
        h = City.wall(x, -z, y, n.radius);
      if (!h) continue;
      const vn = Math.min(0, n.vel[0] * h.nx - n.vel[2] * h.nd);
      n.pos[0] += h.nx * h.depth;
      n.pos[2] -= h.nd * h.depth;
      n.vel[0] -= 1.08 * h.nx * vn;
      n.vel[2] += 1.08 * h.nd * vn;
    }
  const nearby = solidShapes();
  if (nearby)
    nearby(body.x, -body.z, 4, (a) => {
      for (const n of pts) {
        const h = passHit(a, ...n.pos, n.radius);
        if (!h) continue;
        const vn = Math.min(0, dot(h.N, n.vel));
        for (let k = 0; k < 3; k++) {
          n.pos[k] += h.N[k] * h.depth;
          n.vel[k] -= 1.08 * h.N[k] * vn;
        }
      }
    });
  roadside(body.x, -body.z, ([x, y, z, r, f]) => {
    if (f && broken.has(f)) return;
    for (let n of pts) {
      let v = [n.pos[0] - x, n.pos[1] - y, n.pos[2] - z],
        len = Math.hypot(...v);
      if (len >= n.radius + r || len < 1e-7) continue;
      let N = norm(v),
        vn = Math.min(0, dot(N, n.vel));
      let mass = 1 / Math.max(0.001, n.inv),
        J = -vn * mass;
      if (f && J > f.strength) {
        let impulse = -vn / (n.inv + 1 / f.mass);
        releaseFixture(
          f,
          [x, y, z],
          N.map((v) => -v * impulse)
        );
        for (let k = 0; k < 3; k++) n.vel[k] += N[k] * impulse * n.inv;
        continue;
      }
      if (f) bendFixture(f, N, J);
      for (let k = 0; k < 3; k++) {
        n.pos[k] += N[k] * (r + n.radius - len);
        n.vel[k] -= 1.08 * N[k] * vn;
      }
    }
  });
}

export { field, gradient, roadside, sceneryBodies, solidCar, solidContact, solidRider };
