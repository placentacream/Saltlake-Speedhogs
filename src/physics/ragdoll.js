import { clamp, dot, norm } from '../math.js';
import { cleanupDistance, race, track } from '../state.js';
import { center } from '../world/terrain.js';
import { anatomyStops, ongoingBleed, riderImpact } from './injuries.js';
import { bloodTrail } from '../render/marks.js';
import { dollSelfContact, humanJoint } from './joints.js';
import { CrashEngine } from '../vendor/cannon.js';
import { hairStep } from '../render/rider.js';
import { diag, physicsBreakdown } from './metrics.js';
import { crashNormal, crashSurface, surfaceNormal } from './wrecks.js';
import { playerDistance } from '../race/results.js';
import { contactHeight } from './suspension.js';
import { bodyCar } from './collisions.js';

function crashRig(...a) {
  if (!diag.active) return crashRigRaw(...a);
  const t = performance.now();
  try {
    return crashRigRaw(...a);
  } finally {
    physicsBreakdown.crashRig = (physicsBreakdown.crashRig || 0) + performance.now() - t;
    diag.calls.crashRig = (diag.calls.crashRig || 0) + 1;
  }
}
function crashRigRaw(q) {
  const C = CrashEngine,
    V = (...a) => new C.Vec3(...a),
    Q = () => new C.Quaternion(),
    pts = q.doll.points;
  const joints = [],
    parts = [],
    marks = [],
    boots = {};
  const world = new C.World({ gravity: V(0, -9.81, 0) });
  world.broadphase = new C.SAPBroadphase(world);
  world.solver.iterations = 40;
  world.solver.tolerance = 1e-7;
  world.defaultContactMaterial.friction = 0.65;
  world.defaultContactMaterial.restitution = 0.03;
  const ground = new C.Body({ mass: 0, shape: new C.Plane() });
  world.addBody(ground);
  // Lab faces +Z. Build the release frame from the mounted shoulders and spine.
  const pos = (i) => V(...pts[i].pos),
    X = pos(3).vsub(pos(9)).unit(),
    Z = X.cross(pos(1).vsub(pos(0))).unit(),
    Y = Z.cross(X);
  if (Y.length() < 0.9) return null;
  const align = Q().setFromVectors(V(0, 1), Y),
    ref = align.vmult(V(1));
  const frame = Q()
    .setFromAxisAngle(Y, Math.atan2(Y.dot(ref.cross(X)), ref.dot(X)))
    .mult(align);
  const origin = pos(0),
    P = (x, h, z = 0) => V(x, h - 0.98, z);
  function yzx({ x, y, z, w }) {
    return {
      x: Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + z * z)),
      y: Math.atan2(2 * (w * y - x * z), 1 - 2 * (y * y + z * z)),
      z: Math.asin(clamp(2 * (x * y + w * z), -1, 1)),
    };
  }
  function segment(name, a, b, r, m, color) {
    const d = b.vsub(a),
      len = d.length(),
      body = new C.Body({ mass: m, linearDamping: 0.08, angularDamping: 0.18 });
    body.position.copy(a.vadd(b).scale(0.5));
    body.quaternion.setFromVectors(V(0, 1, 0), d.unit());
    const h = Math.max(0.02, len - 2 * r);
    body.addShape(new C.Cylinder(r, r, h, 12));
    body.addShape(new C.Sphere(r), V(0, h / 2, 0));
    body.addShape(new C.Sphere(r), V(0, -h / 2, 0));
    world.addBody(body);
    return body;
  }
  function joint(a, b, p, axis, cone, twist) {
    const j = new C.ConeTwistConstraint(a, b, {
      pivotA: a.pointToLocalFrame(p),
      pivotB: b.pointToLocalFrame(p),
      axisA: a.vectorToLocalFrame(axis),
      axisB: b.vectorToLocalFrame(axis),
      angle: cone,
      twistAngle: twist,
      maxForce: 1e5,
      collideConnected: false,
    });
    world.addConstraint(j);
    joints.push(j);
  }
  const rad = Math.PI / 180,
    legs = [];
  function limbJoint(a, b, p, side, knee, arm = false) {
    const opts = {
      pivotA: a.pointToLocalFrame(p),
      pivotB: b.pointToLocalFrame(p),
      collideConnected: false,
      maxForce: 1e5,
    };
    const j = knee
      ? new C.HingeConstraint(a, b, {
          ...opts,
          axisA: a.vectorToLocalFrame(V(1)),
          axisB: b.vectorToLocalFrame(V(1)),
        })
      : new C.PointToPointConstraint(a, opts.pivotA, b, opts.pivotB, 1e5);
    j.collideConnected = false;
    const qa = a.quaternion.clone(),
      qb = b.quaternion.clone();
    const ranges = arm
      ? knee
        ? [[-135, -5]]
        : [[-130, 40], [-42, 42], side > 0 ? [-23, 68] : [-68, 23]]
      : knee
        ? [[4, 125]]
        : [[-98, 22], [-24, 24], side > 0 ? [-10, 44] : [-44, 10]];
    const stops = ranges.map((pair) =>
      pair.map((bound, i) => {
        const eq = new C.Equation(a, b, 0, 1e5);
        eq.eps = 1e-7;
        eq.computeB = function (dt) {
          const gap = (this.value - bound * rad) * (i ? -1 : 1);
          return (
            -Math.max(-5, ((gap < 0 ? 0.35 : 1) * gap) / dt) - this.computeGW() - dt * this.computeGiMf()
          );
        };
        j.equations.push(eq);
        return eq;
      })
    );
    function measure() {
      const base = a.quaternion.mult(qa.inverse());
      const rel = base.inverse().mult(b.quaternion).mult(qb.inverse());
      const e = yzx(rel);
      return {
        base,
        x:
          e.x +
          (knee ? (arm ? -Math.atan2(0.06, 0.29) : Math.atan2(0.03, 0.42) + Math.atan2(0.04, 0.43)) : 0),
        y: e.y,
        z: e.z,
      };
    }
    const update = j.update.bind(j);
    j.update = () => {
      update();
      const { base, x, y, z } = measure(),
        lateral = V(Math.cos(y), 0, -Math.sin(y));
      const axes = knee
        ? [V(1)]
        : [
            lateral.scale(1 / Math.cos(z)),
            V(0, 1).vsub(lateral.scale(Math.tan(z))),
            V(Math.sin(y), 0, Math.cos(y)),
          ];
      stops.forEach((pair, k) =>
        pair.forEach((eq, i) => {
          const axis = base.vmult(axes[k]).scale(i ? -1 : 1);
          eq.value = [x, y, z][k];
          eq.jacobianElementA.rotational.copy(axis.negate());
          eq.jacobianElementB.rotational.copy(axis);
        })
      );
    };
    legs.push({ measure, ranges, knee, arm });
    world.addConstraint(j);
    joints.push(j);
  }
  const sides = [];
  const pelvis = segment('pelvis', P(0, 0.88), P(0, 1.08), 0.15, 10, 0x376c9e),
    chest = segment('chest', P(0, 1.08), P(0, 1.48), 0.19, 22, 0x376c9e),
    head = segment('head', P(0, 1.49), P(0, 1.76), 0.13, 5, 0xe4bd94);
  joint(pelvis, chest, P(0, 1.08), V(0, 1, 0), 0.4, 0.3);
  joint(chest, head, P(0, 1.49), V(0, 1, 0), 0.55, 0.55);
  for (const s of [-1, 1]) {
    const shoulder = P(s * 0.21, 1.42),
      elbow = P(s * 0.28, 1.12),
      hand = P(s * 0.34767, 0.83, 0.06),
      hip = P(s * 0.12, 0.93),
      knee = P(s * 0.14, 0.51, 0.03),
      foot = P(s * 0.15, 0.08, -0.01);
    const upper = segment('upper arm', shoulder, elbow, 0.075, 2.5, 0x709bc4),
      lower = segment('forearm', elbow, hand, 0.065, 1.8, 0xe4bd94),
      thigh = segment('thigh', hip, knee, 0.095, 7, 0x39485e),
      shin = segment('shin', knee, foot, 0.075, 4, 0x39485e);
    limbJoint(chest, upper, shoulder, s, false, true);
    limbJoint(upper, lower, elbow, s, true, true);
    limbJoint(pelvis, thigh, hip, s, false);
    limbJoint(thigh, shin, knee, s, true);
    sides.push({ s, upper, lower, thigh, shin, shoulder, elbow, hand, hip, knee, foot });
  }
  function mount(b, pivot, to, rotation, index, end) {
    const local = b.pointToLocalFrame(pivot),
      tip = b.pointToLocalFrame(end);
    b.rest = b.quaternion.clone();
    b.quaternion.copy(rotation.mult(b.rest));
    b.position.copy(to.vsub(b.quaternion.vmult(local)));
    b.angularVelocity.copy(V(...(q.releaseSpin || [0, 0, 0])));
    b.velocity.copy(V(...pts[index].vel));
    marks[index] = { b, local };
    return b.pointToWorldFrame(tip);
  }
  function bend(i) {
    const d = frame.inverse().vmult(pos(i + 1).vsub(pos(i)));
    return Math.atan2(-d.z, -d.y);
  }
  function rot(angle) {
    return frame.mult(Q().setFromAxisAngle(V(1), angle));
  }
  mount(pelvis, P(0, 0.98), origin, frame, 0, P(0, 1.08));
  mount(chest, P(0, 1.42), origin.vadd(frame.vmult(V(0, 0.44))), frame, 1, P(0, 1.48));
  mount(head, P(0, 1.625), origin.vadd(frame.vmult(V(0, 0.645))), frame, 2, P(0, 1.76));
  for (const { s, upper, lower, thigh, shin, shoulder, elbow, hand, hip, knee, foot } of sides) {
    const i = s === 1 ? 3 : 9;
    const arm = clamp(bend(i), -2.1, 0.55),
      leg = clamp(bend(i + 3) + 0.071, -1.65, 0.32);
    const e = mount(upper, shoulder, origin.vadd(frame.vmult(shoulder)), rot(arm), i, elbow);
    const k = mount(thigh, hip, origin.vadd(frame.vmult(hip)), rot(leg), i + 3, knee);
    mount(lower, elbow, e, rot(arm + clamp(bend(i + 1) - arm + 0.204, -2.1, 0.13)), i + 1, hand);
    mount(shin, knee, k, rot(leg + clamp(bend(i + 4) - leg - 0.093, -0.11, 1.97)), i + 4, foot);
    marks[i + 2] = {
      b: lower,
      local: lower
        .pointToLocalFrame(lower.position)
        .vadd(lower.rest.inverse().vmult(hand.vsub(elbow).scale(0.5))),
    };
    marks[i + 5] = { b: shin, local: shin.rest.inverse().vmult(foot.vsub(knee).scale(0.5)) };
    // Rounded boot toe, oriented in the release frame like the rendered boot.
    shin.addShape(new C.Sphere(0.077), marks[i + 5].local.vadd(shin.rest.inverse().vmult(V(0, 0, 0.139))));
    boots[i + 5] = shin;
  }
  let acc = 0,
    quiet = 0,
    asleep = false;
  const limbs = world.bodies.filter((b) => b.mass > 0);
  const relative = V(),
    upAxis = V(0, 0, 1),
    groundAxis = V();
  function step(dt) {
    // Feed external wheel, wall and vehicle impulses back into the segment bodies.
    for (const t of race.traffic)
      if (t !== q.owner && t.X !== undefined && Math.abs(t.d + q.z) < 6) bodyCar(q, t, null, 0);
    // Sleep the whole constrained rig. External contacts edit the public nodes.
    if (asleep) {
      const disturbed = marks.some(({ last, v }, i) =>
        pts[i].pos.some(
          (x, k) => Math.abs(x - last['xyz'[k]]) > 1e-5 || Math.abs(pts[i].vel[k] - v['xyz'[k]]) > 1e-4
        )
      );
      if (!disturbed) {
        diag.calls.rigSkipped = (diag.calls.rigSkipped || 0) + 1;
        ongoingBleed(q, dt);
        bloodTrail(q, dt);
        hairStep(q, dt);
        return;
      }
      for (const b of limbs) b.wakeUp();
      asleep = false;
      quiet = 0;
    }
    marks.forEach(({ b, last, v }, i) => {
      const n = pts[i];
      if (!n.old || n.old === n.pos) n.old = n.pos.slice();
      else for (let k = 0; k < 3; k++) n.old[k] = n.pos[k];
      n.contact = null;
      if (!last) return;
      for (let k = 0; k < 3; k++) {
        const axis = 'xyz'[k];
        b.position[axis] += n.pos[k] - last[axis];
        b.velocity[axis] += n.vel[k] - v[axis];
      }
    });
    acc += dt;
    const distant =
      track.course?.city &&
      !q.doll.player &&
      -q.z < playerDistance() - 30 &&
      race.trailingLimit < cleanupDistance;
    const substep = distant ? 1 / 120 : 1 / 240;
    const calm = limbs.every(
      (b) => b.velocity.lengthSquared() < 0.25 && b.angularVelocity.lengthSquared() < 4
    );
    world.solver.iterations = distant ? 20 : calm ? 24 : 40;
    while (acc >= substep) {
      const { x, y, z } = pelvis.position,
        N = groundAxis;
      N.set(...crashNormal(x, -z, y, 0.32));
      const rough = crashSurface(x, -z, y);
      world.defaultContactMaterial.friction = 0.71 + 0.22 * rough;
      ground.position.set(x, contactHeight(x, -z, y), z);
      ground.quaternion.setFromVectors(upAxis, N);
      ground.aabbNeedsUpdate = true;
      const rigStart = diag.active ? performance.now() : 0;
      world.step(substep);
      acc -= substep;
      if (diag.active) {
        physicsBreakdown.rigWorld = (physicsBreakdown.rigWorld || 0) + performance.now() - rigStart;
        diag.calls.rigSubsteps = (diag.calls.rigSubsteps || 0) + 1;
      }
    }
    marks.forEach((m, i) => {
      const n = pts[i],
        pt = m.b.pointToWorldFrame(m.local, m.last || V()),
        v = m.v || V();
      pt.vsub(m.b.position, relative);
      m.b.angularVelocity.cross(relative, v);
      m.b.velocity.vadd(v, v);
      const h = contactHeight(pt.x, -pt.z, pt.y),
        touch = pt.y - h <= n.radius + 0.025;
      if (touch && !n.floor) {
        const N = crashNormal(pt.x, -pt.z, pt.y, 0.2);
        riderImpact(q, i, -dot(n.vel, N), N);
      }
      n.floor = touch ? { load: 1, h, N: crashNormal(pt.x, -pt.z, pt.y, 0.2) } : null;
      m.last = pt;
      m.v = v;
      n.pos[0] = pt.x;
      n.pos[1] = pt.y;
      n.pos[2] = pt.z;
      n.vel[0] = v.x;
      n.vel[1] = v.y;
      n.vel[2] = v.z;
    });
    quiet =
      pts.some((n) => n.floor) &&
      limbs.every((b) => b.velocity.lengthSquared() < 0.01 && b.angularVelocity.lengthSquared() < 0.25)
        ? quiet + dt
        : 0;
    if (quiet > 0.65) {
      asleep = true;
      acc = 0;
      for (const b of limbs) b.sleep();
      marks.forEach(({ v }, i) => {
        v.setZero();
        pts[i].vel.fill(0);
      });
    }
    [q.x, q.y, q.z] = pts[0].pos;
    ongoingBleed(q, dt);
    bloodTrail(q, dt);
    hairStep(q, dt);
  }
  return { step, boots, legs, world };
}

function stepDoll(...args) {
  const t = performance.now();
  try {
    return stepDollProfiled(...args);
  } finally {
    physicsBreakdown.stepDoll = (physicsBreakdown.stepDoll || 0) + performance.now() - t;
    diag.calls.stepDoll = (diag.calls.stepDoll || 0) + 1;
  }
}
function stepDollProfiled(q, dt) {
  if (q.doll.points.length === 15 && !q.doll.points.some((n) => n.island)) {
    q.rig ??= crashRig(q);
    if (q.rig) {
      q.fallTime = (q.fallTime || 0) + dt;
      return q.rig.step(dt);
    }
  }
  q.rig = null;

  q.fallTime = (q.fallTime || 0) + dt;
  // No pose motors after release: contacts and inertia drive the limbs.
  let { points, links } = q.doll;
  for (let root of [3, 6, 9, 12]) humanJoint(points, root, dt, 0);
  // Internal damping acts along joint spans. Rigid rotation has no axial velocity.
  for (let [i, j] of [
    [0, 2],
    [3, 5],
    [9, 11],
    [6, 8],
    [12, 14],
    [4, 10],
    [7, 13],
    [1, 8],
    [1, 14],
  ]) {
    let a = points[i],
      b = points[j];
    if (a.island !== b.island) continue;
    let axis = norm(b.pos.map((v, k) => v - a.pos[k]));
    let impulse =
      (dot(
        axis,
        b.vel.map((v, k) => v - a.vel[k])
      ) *
        (1 - Math.exp(-dt * 4))) /
      (a.inv + b.inv);
    for (let k = 0; k < 3; k++) {
      a.vel[k] += axis[k] * impulse * a.inv;
      b.vel[k] -= axis[k] * impulse * b.inv;
    }
  }
  let nearby = race.traffic.filter(
    (t) =>
      t !== q.owner &&
      t.X !== undefined &&
      points.some((n) => Math.abs(t.d + n.pos[2]) < 4 && Math.abs(t.X - n.pos[0]) < 4)
  );
  for (let i = 0; i < points.length; i++) {
    let n = points[i];
    n.contact = null;
    n.old = n.pos.slice();
    // Quadratic air resistance using projected area of each body segment.
    let drag = 1 / (1 + 0.5 * 1.2 * 0.85 * Math.PI * n.radius * n.radius * n.inv * Math.hypot(...n.vel) * dt);
    for (let k = 0; k < 3; k++) {
      n.vel[k] *= drag;
      if (k === 1) n.vel[k] -= 9.81 * dt;
      n.pos[k] += n.vel[k] * dt;
    }
    let [x, y, z] = n.pos,
      d = -z,
      h = contactHeight(x, d);
    n.floor = null;
    if (y - h > n.radius + 0.28) continue;
    let r = n.radius;
    let N = surfaceNormal(x, d, r);
    let vn = dot(n.vel, N),
      rubber = i === 8 || i === 14 || i === 5 || i === 11;
    let mu =
      !track.course?.openGround && Math.abs(x - center(d)) > 5.9
        ? rubber
          ? 0.48
          : 0.42
        : i === 2
          ? 0.35
          : rubber
            ? 0.3
            : 0.32;
    n.floor = { x, h, z, N, mu, vn, load: 0 };
    if (i < 15 && (y - h) * N[1] <= r) riderImpact(q, i, -vn, N);
  }
  for (let pass = 0; pass < 22; pass++) {
    for (let l of q.doll.links) {
      let a = points[l.a],
        b = points[l.b],
        dx = b.pos[0] - a.pos[0],
        dy = b.pos[1] - a.pos[1],
        dz = b.pos[2] - a.pos[2],
        sq = dx * dx + dy * dy + dz * dz;
      if (sq >= l.min * l.min && sq <= l.max * l.max) continue;
      let v = [dx, dy, dz],
        d = Math.sqrt(sq) || 0.001,
        k = (d - clamp(d, l.min, l.max)) / d / (a.inv + b.inv);
      for (let i = 0; i < 3; i++) {
        a.pos[i] += v[i] * k * a.inv;
        b.pos[i] -= v[i] * k * b.inv;
      }
    }
    if (pass % 2 === 0) {
      for (let root of [3, 6, 9, 12]) humanJoint(points, root, dt, 1);
      anatomyStops(points);
      dollSelfContact(points);
    }

    for (let n of points) {
      let f = n.floor;
      if (!f) continue;
      let { N, x, h, z, mu } = f,
        p = n.pos;
      let depth = n.radius - ((p[0] - x) * N[0] + (p[1] - h) * N[1] + (p[2] - z) * N[2]);
      if (depth <= 0) continue;
      // Project at each contact. Tangential impulse is limited by normal reaction.
      let dx = p[0] - n.old[0],
        dy = p[1] - n.old[1],
        dz = p[2] - n.old[2];
      let normal = dx * N[0] + dy * N[1] + dz * N[2];
      dx -= normal * N[0];
      dy -= normal * N[1];
      dz -= normal * N[2];
      let slip = Math.hypot(dx, dy, dz),
        friction = slip <= mu * 1.22 * depth ? 1 : (mu * depth) / slip;
      p[0] += depth * N[0] - dx * friction;
      p[1] += depth * N[1] - dy * friction;
      p[2] += depth * N[2] - dz * friction;
      f.load += depth;
    }
    for (let car of nearby) bodyCar(q, car, null, pass);
  }
  for (let n of points) {
    n.vel = n.pos.map((x, i) => clamp(n.contact ? n.contact[i] : (x - n.old[i]) / dt, -90, 90));
    let f = n.floor;
    if (!f?.load) continue;
    let vn = dot(n.vel, f.N),
      bounce = f.vn < -1 ? Math.min(-f.vn, f.load / dt) * (0.055 + 0.055 * clamp((-f.vn - 3) / 9, 0, 1)) : 0;
    if (vn < bounce) for (let k = 0; k < 3; k++) n.vel[k] += (bounce - vn) * f.N[k];
  }
  // Ground-only sliding resistance, weighted by supported body mass.
  let totalBodyMass = 0,
    supportedMass = 0,
    groundN = [0, 0, 0];
  for (let n of points) {
    if (n.island) continue;
    let m = 1 / n.inv;
    totalBodyMass += m;
    if (n.floor?.load > 0) {
      supportedMass += m;
      for (let k = 0; k < 3; k++) groundN[k] += n.floor.N[k] * m;
    }
  }
  if (supportedMass > 0 && totalBodyMass > 0) {
    let N = norm(groundN),
      v = [0, 0, 0];
    for (let n of points) if (!n.island) for (let k = 0; k < 3; k++) v[k] += n.vel[k] / n.inv / totalBodyMass;
    let vn = dot(v, N),
      t = v.map((a, k) => a - vn * N[k]),
      speed = Math.hypot(...t);
    let loss = Math.min(speed, dt * 1.5 * Math.min(1, (3 * supportedMass) / totalBodyMass));
    if (speed > 0.001)
      for (let n of points) if (!n.island) for (let k = 0; k < 3; k++) n.vel[k] -= (t[k] * loss) / speed;
  }
  // Dampen internal limb motion without removing whole-body momentum.
  let mass = 0,
    mean = [0, 0, 0];
  for (let n of points)
    if (!n.island) {
      let m = 1 / n.inv;
      mass += m;
      for (let k = 0; k < 3; k++) mean[k] += n.vel[k] * m;
    }
  if (mass > 0) {
    for (let k = 0; k < 3; k++) mean[k] /= mass;
    let retain = Math.exp(-dt * 0.45);
    for (let n of points)
      if (!n.island) for (let k = 0; k < 3; k++) n.vel[k] = mean[k] + (n.vel[k] - mean[k]) * retain;
  }

  ongoingBleed(q, dt);
  bloodTrail(q, dt);
  [q.x, q.y, q.z] = points[0].pos;
  hairStep(q, dt);
}

export { stepDoll };
