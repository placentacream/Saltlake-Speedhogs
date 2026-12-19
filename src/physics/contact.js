import { City } from '../world/city.js';
import { cross, dot, norm } from '../math.js';
import { race, track } from '../state.js';
import { center, hill, rand, terrain } from '../world/terrain.js';
import { bendFixture, broken, cliffs, releaseFixture, stone, verge } from '../world/scenery.js';
import { resolveContact, wreckMass } from './wrecks.js';
import { dent } from './bodywork.js';
import { carSurface } from './car.js';
import { metal } from '../race/sound.js';
import { props3 } from '../editor/studio.js';

function field(x, d) {
  return terrain(d, x - center(d));
}
function gradient(r) {
  let a = Math.sin(r.heading) * 0.5,
    b = Math.cos(r.heading) * 0.5;
  return field(r.worldX + a, r.d + b) - field(r.worldX - a, r.d - b);
}
const sceneryBodies = new Map();
function roadside(x, d, visit, radius) {
  if (track.course?.city) return City.roadside(x, d, visit, radius);
  for (let f of props3)
    if (!broken.has(f) && Math.abs(f.mid[2] + d) < 5 && Math.abs(f.mid[0] - x) < 5)
      for (let a of f.points) visit(a);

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
        post(center(t) + 8, hill(t), t, 5, 0.096);
        for (let k = -7; k <= 7; k++) shapes.push([center(t) + 8 + k * 0.17, hill(t) + 4.8, -t, 0.093]);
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
function solidContact(q, mountedBike = false) {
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
        proxy.vel.map((v) => v * fixture.mass)
      );
      return;
    }
    bendFixture(fixture, N, demand);
    if (demand > 8 && Math.abs(q.z + race.p.d) < 24) metal(0.38, false);
  }
  q.x += N[0] * depth;
  q.y += N[1] * depth;
  q.z += N[2] * depth;
  resolveContact(q, arm, N, fixture ? 0.28 : 0.55, 0.1);
}
function solidCar(t) {
  let best;
  roadside(t.X, t.d, ([x, y, z, r, f]) => {
    let h = carSurface(t, x - t.X, -z - t.d, y, r);
    if (h && (!best || h.depth > best.depth)) best = { ...h, fixture: f, at: [x, y, z] };
  });
  if (!best) return;
  let { nx, nz, dx, dz, depth, py, ny } = best,
    lever = dz * nx - dx * nz;
  let inv = (nx * nx + nz * nz) / t.mass + (lever * lever) / t.inertia;
  if (inv < 1e-8) return;
  let J = Math.max(0, (1.08 * (nx * t.VX + nz * t.v + lever * t.spin)) / inv);
  if (best.fixture && J > best.fixture.strength) {
    J *= inv / (inv + 1 / best.fixture.mass);
    releaseFixture(best.fixture, best.at, [nx * J, ny * J, -nz * J]);
  } else {
    if (best.fixture) bendFixture(best.fixture, [-nx, -ny, nz], J);
    t.X -= nx * depth;
    t.d -= nz * depth;
    t.x = t.X - center(t.d);
  }
  t.VX -= (nx * J) / t.mass;
  t.v -= (nz * J) / t.mass;
  t.spin -= (J * lever) / t.inertia;
  if (J > 380) dent(t, dx, dz, py - hill(t.d), -nx, -nz, -ny, J);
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
