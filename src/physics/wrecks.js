import { roadRemount } from '../race/remount.js';
import { island } from '../island/runtime.js';
import { recovery, placeBike } from '../island/trips.js';
import { parkSpawn, placeParkBike } from '../park/respawn.js';
import { diag, physicsBreakdown } from './metrics.js';
import { City } from '../world/city.js';
import { cleanupDistance, graphics, race, track } from '../state.js';
import { I, clamp, cross, dot, lerp, model, mul, norm } from '../math.js';
import { cube, cyl, outside, sphere } from '../render/mesh.js';
import { center, hill, roadPitch, terrain } from '../world/terrain.js';
import { componentMass } from './ejection.js';
import { stepDoll } from './ragdoll.js';
import { loose } from './bodywork.js';
import { flushParts, queuePart } from '../render/batching.js';
import { noticeText } from '../ui/hud.js';
import { playerDistance, results } from '../race/results.js';
import { WHEEL_INERTIA, contactHeight, resetHeading } from './suspension.js';
import { solidContact, solidRider } from './contact.js';
import {
  ensureArms,
  fragmentCars,
  fragmentMove,
  partClock,
  pileTick,
  rotateBy,
  wakePile,
} from './fragments.js';
import { recoverSupercar } from '../race/driving.js';
import { profilePass } from '../render/profiling.js';
import { blendParts, previousPart } from '../race/loop.js';

// Break the mount at the contact point. Preserve world pose and point velocity.
const dependents = {
  fork: ['forkL', 'forkR'],
  swingarm: ['swingL', 'swingR'],
  forkL: ['frontwheel', 'frontguard', 'handlebar'],
  forkR: ['frontwheel', 'frontguard', 'handlebar'],
  swingL: ['rearwheel', 'rearguard'],
  swingR: ['rearwheel', 'rearguard'],
  seat: ['tail', 'plate', 'signalL', 'signalR'],
  exhaust: ['shield'],
  nose: ['lamp'],
};
function shed(r, q, name, rot) {
  for (const child of dependents[name] || []) shed(r, q, child, rot || I);
  rot = rot || I;
  let parts = q.parts.filter((a) => a.mount === name);
  if (!parts.length || parts.length === q.parts.length) return;
  q.parts = q.parts.filter((a) => a.mount !== name);
  let x = 0,
    y = 0,
    z = 0;
  for (let a of parts) {
    a.m = mul(rot, a.m);
    x += a.m[12];
    y += a.m[13];
    z += a.m[14];
  }
  x /= parts.length;
  y /= parts.length;
  z /= parts.length;
  for (let a of parts) a.m = mul(model(-x, -y, -z), a.m);
  let mass = Math.min(q.mass * 0.45, componentMass[name] || 3);
  q.mass -= mass;
  let spin = q.tyres?.[name],
    axis = spin ? rotateBy(rot, spin.axis) : [0, 0, 0],
    omega = spin?.omega || 0;
  if (spin) delete q.tyres[name];
  r.debris.push({
    ...q,
    name,
    parts,
    mass,
    tyres: {},
    spin: q.spin + axis[0] * omega,
    roll: q.roll + axis[2] * omega,
    yawRate: q.yawRate + axis[1] * omega,
    samples: null,
    rot: null,
    count: 0,
    x: q.x + x,
    y: q.y + y,
    z: q.z + z,
    vx: q.vx + q.yawRate * z - q.roll * y,
    vy: q.vy + q.roll * x - q.spin * z,
    vz: q.vz + q.spin * y - q.yawRate * x,
    rx: 0,
    ry: 0,
    rz: 0,
    bounce: 0.09,
  });
  q.samples = null;
}
const mountStrength = {
  forkL: 8,
  forkR: 8,
  swingL: 10,
  swingR: 10,
  plate: 0.56,
  lamp: 0.85,
  shield: 0.8,
  coverL: 1.1,
  coverR: 1.1,
  signalL: 0.47,
  signalR: 0.47,
  pegL: 1.4,
  pegR: 1.4,
  frontguard: 0.75,
  rearguard: 0.85,
  tail: 0.8,
  nose: 1.1,
  exhaust: 1.5,
  seat: 2.1,
  handlebar: 1.8,
  fork: 7,
  swingarm: 8.8,
  frontwheel: 10.5,
  rearwheel: 13,
  tank: 5.8,
};
function mountImpact(source, q, name, impulse) {
  let strength = mountStrength[name];
  if (!strength) return;
  let ratio = impulse / (Math.max(1, componentMass[name] || 73) * strength * 7.5);
  if (ratio < 0.28) return;
  let damage = (q.mountDamage ??= {});
  damage[name] = (damage[name] || 0) + Math.pow(ratio, 2) * 0.55;
  if (name !== 'frontwheel' && name !== 'rearwheel') {
    // Fold the part towards the frame before its mount gives way.
    const fold = Math.min(0.22, ratio * ratio * 0.09);
    for (const piece of q.parts) {
      if (piece.mount !== name) continue;
      const m = piece.m;
      m[12] *= 1 - fold * 0.46;
      m[13] *= 1 - fold * 0.33;
      m[14] *= 1 - fold * 0.55;
      for (let j = 0; j < 3; j++) {
        m[j + 8] *= 1 - fold;
        m[j + 4] += fold * 0.34 * m[j];
      }
    }
    q.samples = null;
    q.contactShapeCache = null;
  }
  if (ratio >= 1.35 || damage[name] >= 1.2) shed(source, q, name, q.rot);
}

function crashSurface(x, d, y) {
  if (track.course?.city) return City.platform(x, d) && y >= hill(d) + City.platform(x, d) - 0.46 ? 1 : 0;
  return track.course?.openGround ? 0 : clamp((Math.abs(x - center(d)) - 5.9) / 1.4, 0, 1);
}
function crashNormal(x, d, y, r) {
  const h = contactHeight(x, d, y);
  const sample = (a, b) => {
    const z = contactHeight(a, b, y);
    return Math.abs(z - h) > r * 1.5 ? h : z;
  };
  return norm([
    (sample(x - r, d) - sample(x + r, d)) / (2 * r),
    1,
    (sample(x, d + r) - sample(x, d - r)) / (2 * r),
  ]);
}
function surfaceNormal(x, d, r) {
  return norm([
    (contactHeight(x - r, d) - contactHeight(x + r, d)) / (2 * r),
    1,
    (contactHeight(x, d + r) - contactHeight(x, d - r)) / (2 * r),
  ]);
}
function wreckMass(q) {
  return q.mass ?? (q.name === 'frame' ? 145 : q.name.endsWith('wheel') ? 12 : 5);
}
// Rigid body contact with either a moving particle or the static world.
// N points towards the rigid body. Impulses act through the contact point.
function resolveContact(q, arm, N, mu, restitution, n, tyre) {
  let tangent;
  if (tyre) {
    let axis = rotateBy(q.rot, tyre.axis),
      hub = rotateBy(q.rot, tyre.hub);
    tangent = cross(
      axis,
      arm.map((x, k) => x - hub[k])
    );
    let out = dot(tangent, N);
    tangent = tangent.map((x, k) => x - out * N[k]);
  }
  let inv = 1 / wreckMass(q),
    inertia = inv * (q.invRadius ?? (q.name === 'frame' ? 2 : 9)),
    sum = inv + (n?.inv || 0);
  function relative() {
    let w = cross([q.spin, q.yawRate, q.roll], arm);
    return [q.vx, q.vy, q.vz].map(
      (v, k) => v + w[k] - (n ? n.vel[k] : 0) + (tyre ? tyre.omega * tangent[k] : 0)
    );
  }
  function apply(dir, delta, bound) {
    let lever = tyre ? dot(tangent, dir) : 0;
    let moment = cross(arm, dir),
      J = Math.min(bound, delta / (sum + inertia * dot(moment, moment) + (lever * lever) / WHEEL_INERTIA));
    if (tyre) tyre.omega += (lever * J) / WHEEL_INERTIA;
    q.vx += dir[0] * J * inv;
    q.vy += dir[1] * J * inv;
    q.vz += dir[2] * J * inv;
    q.spin += moment[0] * J * inertia;
    q.yawRate += moment[1] * J * inertia;
    q.roll += moment[2] * J * inertia;
    if (n) for (let k = 0; k < 3; k++) n.vel[k] -= dir[k] * J * n.inv;
    return J;
  }
  let speed = -dot(relative(), N);
  if (speed <= 0) return 0;
  let impulse = apply(N, speed * (speed > 1 ? 1 + restitution : 1), Infinity);
  let v = relative(),
    vn = dot(v, N),
    t = v.map((a, k) => vn * N[k] - a),
    slip = Math.hypot(...t);
  if (slip > 1e-6) apply(norm(t), slip, mu * impulse);
  return impulse;
}
// Nearest point on oriented boxes and round wheel/fork shapes.

function wreckContacts(body, q) {
  if (Math.abs(q.x - body.x) > 4 || Math.abs(q.z - body.z) > 4 || Math.abs(q.y - body.y) > 4) return;
  // Exclude whole parts before transforming each component and its axes.
  // Use current node positions as earlier contacts may already have moved them.
  if (q.hitRadius && q.count === q.parts.length) {
    let overlap = false;
    for (const n of body.doll.points) {
      const dx = n.pos[0] - q.x,
        dy = n.pos[1] - q.y,
        dz = n.pos[2] - q.z;
      if (dx * dx + dy * dy + dz * dz <= (q.hitRadius + n.radius) ** 2) {
        overlap = true;
        break;
      }
    }
    if (!overlap) return;
  }
  const t = performance.now();
  try {
    return wreckContactsProfiled(body, q);
  } finally {
    physicsBreakdown.wreckContacts = (physicsBreakdown.wreckContacts || 0) + performance.now() - t;
    diag.calls.wreckContacts = (diag.calls.wreckContacts || 0) + 1;
  }
}
function wreckContactsProfiled(body, q) {
  if (Math.abs(q.x - body.x) > 4 || Math.abs(q.z - body.z) > 4 || Math.abs(q.y - body.y) > 4) return;
  let rot = q.rot || model(0, 0, 0, 1, 1, 1, q.ry || 0, q.rz, q.rx);
  let cache = q.contactShapeCache;
  if (
    !cache ||
    cache.parts !== q.parts ||
    cache.count !== q.parts.length ||
    !cache.rot.every((v, i) => v === rot[i])
  ) {
    let shapes = [];
    for (let part of q.parts) {
      let m = mul(rot, part.m),
        size = [0, 4, 8].map((i) => Math.hypot(m[i], m[i + 1], m[i + 2]));
      if (Math.min(...size) < 0.001) continue;
      let axis = [0, 4, 8].map((i, j) => [m[i] / size[j], m[i + 1] / size[j], m[i + 2] / size[j]]);
      if (part.g === cube) size = size.map((x) => x * 0.5);
      if (part.g === cyl) size[1] *= 0.5;
      shapes.push({ axis, size, center: [m[12], m[13], m[14]], type: part.g, bound: Math.hypot(...size) });
    }
    cache = q.contactShapeCache = { parts: q.parts, count: q.parts.length, rot: Array.from(rot), shapes };
  }
  const shapes = cache.shapes;
  for (let n of body.doll.points) {
    const x = n.pos[0] - q.x,
      y = n.pos[1] - q.y,
      z = n.pos[2] - q.z;
    if (q.hitRadius && q.count === q.parts.length && x * x + y * y + z * z > (q.hitRadius + n.radius) ** 2)
      continue;
    let rel = [x, y, z],
      depth = 0,
      N;
    for (let a of shapes) {
      let dx = rel[0] - a.center[0],
        dy = rel[1] - a.center[1],
        dz = rel[2] - a.center[2];
      if (dx * dx + dy * dy + dz * dz > (n.radius + a.bound) ** 2) continue;
      let local = a.axis.map((v) => dx * v[0] + dy * v[1] + dz * v[2]),
        size = a.size;
      let near = local.map((v, k) => clamp(v, -size[k], size[k]));
      if (a.type === cyl) {
        let scale = Math.max(1, Math.hypot(local[0] / size[0], local[2] / size[2]));
        near[0] = local[0] / scale;
        near[2] = local[2] / scale;
      } else if (a.type === sphere) {
        let scale = Math.max(1, Math.hypot(...local.map((v, k) => v / size[k])));
        near = local.map((v) => v / scale);
      }
      let offset = near.map((v, k) => v - local[k]),
        dist = Math.hypot(...offset);
      if (n.radius - dist <= depth) continue;
      if (dist < 1e-7) {
        let gaps = size.map((v, k) => v - Math.abs(local[k])),
          j = gaps.indexOf(Math.min(...gaps));
        offset[j] = -Math.sign(local[j] || 1);
        dist = -gaps[j];
      }
      depth = n.radius - dist;
      let normal = norm(offset);
      N = [0, 1, 2].map((k) => a.axis.reduce((sum, v, i) => sum + v[k] * normal[i], 0));
    }
    if (!N) continue;
    if (q.sleepGroup && dot(n.vel, N) < 0.18 && depth < 0.008) continue;
    wakePile(q);
    let arm = rel.map((v, k) => v + N[k] * n.radius);
    let share = 1 / (1 + n.inv * wreckMass(q));
    q.x += N[0] * depth * share;
    q.y += N[1] * depth * share;
    q.z += N[2] * depth * share;
    for (let k = 0; k < 3; k++) n.pos[k] -= N[k] * depth * (1 - share);
    resolveContact(q, arm, N, 0.48, 0.08, n);
  }
}
function worldContacts(...args) {
  if (diag.active) diag.calls.worldContacts = (diag.calls.worldContacts || 0) + 1;
  const t = performance.now();
  try {
    return worldContactsImpl(...args);
  } finally {
    physicsBreakdown.worldContacts = (physicsBreakdown.worldContacts || 0) + performance.now() - t;
  }
}
function worldContactsImpl() {
  let wrecks = [race.p, ...race.rivals].filter((r) => r.debris?.some(inDebrisRange));
  for (let r of wrecks) {
    let body = r.debris.find((q) => q.doll);
    if (!body) continue;
    solidRider(body);
    for (let other of wrecks) for (let q of other.debris) if (!q.doll) wreckContacts(body, q);
    for (let q of loose.debris) if (Math.abs(q.z - body.z) < 5) wreckContacts(body, q);
  }
}

function updateTrailingLimit() {
  // Keep the full range when walking, turning around or following a crash.
  const forward =
    (race.foot && !race.driven) || race.wreck
      ? 0
      : race.p.speed * Math.cos(race.p.heading) - race.p.side * Math.sin(race.p.heading);
  race.trailingLimit =
    track.course?.city && forward > 14 ? Math.max(55, 145 - 2.5 * forward) : cleanupDistance;
}
function passedPart(q) {
  if (track.course?.island) return !inDebrisRange(q) && loose.debris.length > 400;
  const behind = q.z + race.p.d;
  if (behind <= race.trailingLimit) return false;
  if (behind > cleanupDistance) return true;
  // Don't remove debris under another racer or a fast fragment catching us.
  if (q.vz < -14 || q.doll?.points.some((n) => n.vel[2] < -14)) return false;
  for (const r of race.rivals) if (!r.dead && Math.abs(r.d + q.z) < 35) return false;
  return true;
}
// Draw and simulate the same area, including when the player leaves the bike.
function inDebrisRange(q) {
  if (track.course?.island) {
    for (const p of race.rivals)
      if (p.local && Math.abs(q.z + p.d) < cleanupDistance && Math.abs(q.x - p.x) < cleanupDistance)
        return true;
    if (Math.abs(q.x - race.p.x) > cleanupDistance) return false;
  }
  return Math.abs(q.z + playerDistance()) <= cleanupDistance;
}
function passedWreck(r) {
  return (
    !r.local &&
    r.dead &&
    r.debris?.every(
      (q) =>
        passedPart(q) && (!q.doll || q.doll.points.every((n) => n.pos[2] + race.p.d > race.trailingLimit))
    )
  );
}
function leaveBikeParts() {
  if (!race.p.debris?.some((q) => !q.doll)) return;
  // Suppress rapid respawn duplicates before the last wreck has had time to settle.
  // Use simulated debris time so a reset's race clock penalty cannot bypass this.
  const site = race.wreck?.origin?.slice() ?? [center(race.p.d) + race.p.x, -race.p.d];
  loose.debris = loose.debris.filter((q) => {
    if (!q.crashSite || q.sleepGroup || partClock - q.leftAt > 1.5) return true;
    return Math.hypot(q.crashSite[0] - site[0], q.crashSite[1] - site[1]) > 18;
  });
  for (const q of race.p.debris)
    if (!q.doll) {
      q.crashSite = site;
      q.leftAt = partClock;
      q.remounted = true;
      loose.debris.push(q);
    }
}

function debrisStep(...args) {
  const t = performance.now();
  try {
    return debrisStepProfiled(...args);
  } finally {
    physicsBreakdown.debrisStep = (physicsBreakdown.debrisStep || 0) + performance.now() - t;
    diag.calls.debrisStep = (diag.calls.debrisStep || 0) + 1;
  }
}
function debrisStepProfiled(r, dt) {
  for (let q of r.debris.slice()) {
    if (q.doll) {
      stepDoll(q, dt);
      continue;
    }
    if (q.sleepGroup) {
      if (q.vx || q.vy || q.vz || q.spin || q.roll || q.yawRate) wakePile(q);
      else {
        fragmentCars(q, r);
        if (q.sleepGroup) continue;
      }
    }
    const passed = r !== race.p && race.trailingLimit < cleanupDistance && q.z + race.p.d > 30;
    let steps = Math.min(
      10,
      Math.max(passed ? 1 : 2, Math.ceil((Math.hypot(q.vx, q.vy, q.vz) * dt) / (passed ? 0.28 : 0.16)))
    );
    for (let i = 0; i < steps; i++) {
      fragmentMove(q, dt / steps, r);
      ensureArms(q);
      fragmentCars(q, r);
      ensureArms(q);
      solidContact(q);
    }
  }
  if (r !== race.p) return;
  race.wreck.time += dt;
  let body = r.debris.find((q) => q.name === 'rider');
  race.p.d = Math.min(-body.z, track.length - 0.1);
  race.p.x = body.x - center(race.p.d);
  race.p.alt = terrain(race.p.d, race.p.x);
  if (race.wreck.time > 1.35) noticeText('REMOUNT IN ' + Math.ceil(5 - race.wreck.time));
  if (race.wreck.time >= 5) {
    if (results.startCar && !race.finishRun) {
      recoverSupercar(race.p.d, 0);
      return;
    }
    leaveBikeParts();
    race.p.health = 100;
    if (body?.pool) body.pool.released = race.elapsed;
    race.p.debris = null;
    const site = track.course?.island && recovery(island.map, race.p, island.trial);
    const spawn = race.park && parkSpawn(race, contactHeight, loose.debris);
    if (!spawn && !site) Object.assign(race.p, roadRemount(race.p.d, clamp(race.p.x, -4.6, 4.6)));
    race.wreck = null;
    Object.assign(race.p, {
      frontTravel: 0,
      rearTravel: 0,
      frontTravelV: 0,
      rearTravelV: 0,
      rollTarget: 0,
      poseTransfer: 0,
      patchF: 1157,
      patchR: 1246,
      x: Number.isFinite(race.p.x) ? clamp(race.p.x, -4.6, 4.6) : 0,
      alt: hill(race.p.d),
      pitch: roadPitch(race.p.d),
      vy: 0,
      vx: 0,
      speed: 0,
      airtime: 0,
      steer: 0,
      lean: 0,
      leanV: 0,
      grounded: true,
      frontOmega: 0,
      rearOmega: 0,
      transfer: 0,
      transferV: 0,
      normalAccel: 0,
      susp: 0,
      suspV: 0,
      fallAngle: 0,
      fallV: 0,
      wipeout: 0,
    });
    if (spawn) placeParkBike(race.p, spawn);
    if (site) placeBike(race.p, site, 0, 0, island.map);
    resetHeading();
    if (spawn) race.p.heading = race.p.camera = spawn.heading;
    if (site) race.p.heading = race.p.camera = site.heading;
    race.hitCooldown = 1.7;
    noticeText('BACK ON');
  }
}
// Two-link balance pose in bike space. The toe moves out and forward
// while the knee flexes towards the front of the bike.

function drawLoose(...a) {
  return profilePass((graphics.shadowPass ? 'shadow.' : 'main.') + 'loose', drawLooseRaw, ...a);
}
function drawLooseRaw() {
  for (let q of loose.debris) {
    if (!inDebrisRange(q) || (graphics.shadowPass && Math.abs(q.z + playerDistance()) > 120)) continue;
    if (
      track.course?.city &&
      graphics.clipPlanes &&
      q.bound &&
      outside(model(q.x, q.y, q.z, q.bound, q.bound, q.bound))
    )
      continue;
    if (q.frozenMatrices) {
      for (let i = 0; i < q.parts.length; i++) queuePart(q.parts[i].g, q.frozenMatrices[i], q.parts[i].col);
    } else {
      const v = previousPart.get(q),
        mix = v && v[3] === pileTick - 1 ? blendParts : 1;
      const origin =
        mix === 1
          ? model(q.x, q.y, q.z)
          : model(lerp(v[0], q.x, mix), lerp(v[1], q.y, mix), lerp(v[2], q.z, mix));
      let m = q.rot ? mul(origin, q.rot) : origin;
      for (let a of q.parts) queuePart(a.g, mul(m, a.m), a.col);
    }
  }
  flushParts();
}

export {
  crashNormal,
  crashSurface,
  debrisStep,
  dependents,
  drawLoose,
  inDebrisRange,
  leaveBikeParts,
  mountImpact,
  passedPart,
  passedWreck,
  resolveContact,
  shed,
  surfaceNormal,
  updateTrailingLimit,
  worldContacts,
  wreckMass,
};
