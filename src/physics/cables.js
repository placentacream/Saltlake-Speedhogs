import { PI, clamp, dot, norm } from '../math.js';
import { race, telemetry, track } from '../state.js';
import { center, hill, originalCourse } from '../world/terrain.js';
import { broken } from '../world/scenery.js';
import { diag, physicsBreakdown } from './metrics.js';
import { resolveContact, wreckMass } from './wrecks.js';
import { keys } from '../race/session.js';

// Utility cables are continuous static capsules, not a rideable heightfield.
const CABLE_RADIUS = 0.0125,
  CABLE_CAPTURE = 0;
const TEST_CABLE_START = 132,
  TEST_CABLE_END = 264;
const wireKey = (d, k) => `wire:${d}:${k}`;

let testCableStatus = 'No rail nearby',
  testCableGap = Infinity,
  testCableAngle = 0;
// Traffic, wrecks and the renderer all read the same fixed Hill Country
// endpoints. Editor courses always sample their current terrain.
const stockSpans = new Map();
function cableSpan(t, k) {
  if (track.course?.physicsTest)
    return [
      [0, 5, -t],
      [0, 5, -t - 66],
    ];
  const cacheable = track.course === originalCourse && t >= -66 && t <= track.length + 66;
  const id = t * 4 + k;
  if (cacheable) {
    const span = stockSpans.get(id);
    if (span) return span;
  }
  const span = [
    [center(t) + 8 + k * 0.9, hill(t) + 5, -t],
    [center(t + 66) + 8 + k * 0.9, hill(t + 66) + 5, -t - 66],
  ];
  if (cacheable) stockSpans.set(id, span);
  return span;
}
function cableContact(q, magnetic = false) {
  if (track.course?.openGround) return null;
  if (!track.course?.physicsTest && (track.course?.city || track.course?.emerald || track.course?.jungle))
    return null;
  let best = null,
    boardContact = null,
    near = null,
    boardHits = [],
    allHits = [];
  const test = track.course?.physicsTest && magnetic;
  const origin = track.course?.physicsTest ? TEST_CABLE_START : 0;
  const base = origin + Math.floor((-q.z - origin) / 66) * 66;
  if (test) {
    testCableGap = Infinity;
    testCableStatus = 'Outside rail span or reach';
    testCableAngle = (Math.asin(Math.abs(Math.sin(q.heading))) * 180) / PI;
  }
  const reach = q.bound + (magnetic ? CABLE_CAPTURE : 0);
  for (let t = base - 66; t <= base + 66; t += 66)
    for (const k of track.course?.physicsTest ? [0] : [-1, 1]) {
      if (track.course?.physicsTest && (t < TEST_CABLE_START || t >= TEST_CABLE_END)) continue;
      if (!track.course?.physicsTest && broken.has(wireKey(t, k))) continue;
      const [a, b] = cableSpan(t, k);
      if (
        !test &&
        (q.x < Math.min(a[0], b[0]) - reach ||
          q.x > Math.max(a[0], b[0]) + reach ||
          q.y < Math.min(a[1], b[1]) - reach ||
          q.y > Math.max(a[1], b[1]) + reach)
      )
        continue;
      const axis = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const tangent = norm(axis);
      for (const sample of q.samples) {
        const v = sample.arm;
        // Select the continuous wire by longitudinal position, not capsule end caps.
        const z = q.z + v[2] - a[2];
        const u = -z / 66;
        if (u < 0 || u >= 1) continue;
        // Project first, allocating a normal only for an actual contact.
        const ox = q.x + v[0] - a[0] - u * axis[0];
        const oy = q.y + v[1] - a[1] - u * axis[1];
        const oz = z - u * axis[2];
        const axial = ox * tangent[0] + oy * tangent[1] + oz * tangent[2];
        const dx = ox - axial * tangent[0],
          dy = oy - axial * tangent[1],
          dz = oz - axial * tangent[2];
        const gap = Math.hypot(dx, dy, dz),
          depth = sample.r + CABLE_RADIUS - gap;
        if (gap < 1e-8) continue;
        const board = !!sample.cableFrame;
        const capture = sample.cableFrame;
        if (test && sample.cableFrame && Math.abs(depth) < Math.abs(testCableGap)) {
          testCableGap = -depth;
          testCableStatus = depth > 0 ? 'Engine contact' : 'No engine contact';
        }
        if (depth <= -CABLE_CAPTURE) continue;
        const N = [dx / gap, dy / gap, dz / gap];
        if (magnetic && capture && depth > -CABLE_CAPTURE && N[1] > 0 && oy > 0 && q.y > a[1] + u * axis[1]) {
          const point = a.map((x, i) => x + u * axis[i]);
          const score = depth - (sample.wheel ? 0.12 : 0) - 0.18 * Math.abs(q.x - point[0]);
          if (!near || score > near.score) near = { depth, N, arm: v, axis: tangent, point, score };
        }
        if (depth <= 0) continue;
        const hit = {
          depth,
          N,
          arm: v.map((x, i) => x - N[i] * sample.r),
          point: a.map((x, i) => x + u * axis[i]),
          frame: !!sample.cableFrame,
          axis: tangent,
        };
        allHits.push(hit);
        if (board) {
          boardHits.push(hit);
          if (!boardContact || depth > boardContact.depth) boardContact = hit;
        }
        if (!best || depth > best.depth) best = hit;
      }
    }
  return magnetic ? { contact: best, near, boardHits, allHits } : best;
}

function resolveCable(...args) {
  const t = performance.now();
  try {
    return resolveCableProfiled(...args);
  } finally {
    physicsBreakdown.resolveCable = (physicsBreakdown.resolveCable || 0) + performance.now() - t;
    diag.calls.resolveCable = (diag.calls.resolveCable || 0) + 1;
  }
}
function resolveCableProfiled(q, r, dt = 0) {
  const assist = r === race.p && dt > 0;
  const result = cableContact(q, assist);
  const h = assist ? result?.contact : result;
  const near = assist ? result?.near : null;
  if (assist && track.course?.physicsTest) telemetry.testMag = 0;
  if (assist && h) r.lastRailContact = race.elapsed;
  if (assist && track.course?.physicsTest) telemetry.testForceVector = null;

  if (!h) return;
  if (assist && track.course?.physicsTest)
    testCableStatus = h.frame ? 'Boardslide contact' : 'Non-grind collision (wheel/frame)';
  const { N, arm, depth, point } = h;
  // Unilateral normal reaction plus low steel-on-steel friction. No snap,
  // yaw lock, rail-following velocity, or special grounded state.
  q.x += N[0] * depth;
  q.y += N[1] * depth;
  q.z += N[2] * depth;
  const J = resolveContact(q, arm, N, h.frame ? 0.035 : 0.16, 0);
  if (assist && track.course?.physicsTest) telemetry.testImpulse = J;
  // Solve the entire lower casing contact patch, not just its deepest sphere.
  // Multiple unilateral impulses distribute load and reduce rocking on the cable.
  if (assist) {
    // Keep a small manifold of distinct surface normals, avoiding duplicate impulses.
    const patch = [];
    for (const hit of result.allHits.sort((a, b) => b.depth - a.depth)) {
      if (
        patch.some((v) => dot(v.N, hit.N) > 0.94 && Math.hypot(...v.arm.map((x, i) => x - hit.arm[i])) < 0.18)
      )
        continue;
      patch.push(hit);
      if (patch.length >= 8) break;
    }
    for (let pass = 0; pass < 5; pass++)
      for (const hit of patch) resolveContact(q, hit.arm, hit.N, hit.frame ? 0.035 : 0.16, 0);
  }
  const scrape = assist ? result.boardHits.sort((a, b) => b.depth - a.depth)[0] : null;
  if (r && r === race.p && scrape && Math.abs(dot([q.vx, q.vy, q.vz], scrape.axis)) > 3) {
    const point = scrape.point;
    if (race.elapsed - telemetry.grindLast > 0.1) {
      telemetry.grindTime = 0;
      telemetry.grindCarry = 0;
    }
    // Manual weight shift only after sustained physical casing contact.
    // Use the cable tangent, oriented consistently towards the road ahead.
    if (assist && telemetry.grindTime > 0.12) {
      const balance =
        Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
      if (balance) {
        const t =
          (track.course?.physicsTest ? TEST_CABLE_START : 0) +
          Math.floor((-point[2] - (track.course?.physicsTest ? TEST_CABLE_START : 0)) / 66) * 66;
        const span = cableSpan(t, 0),
          axis = norm(span[1].map((v, i) => v - span[0][i]));
        const dw = ((balance * 80 * 9.81 * 0.18 * q.invRadius) / wreckMass(q)) * dt;
        q.spin += axis[0] * dw;
        q.yawRate += axis[1] * dw;
        q.roll += axis[2] * dw;
      }
    }
    telemetry.grindLast = race.elapsed;
    telemetry.grindTime += dt;
    telemetry.grindSpeed = Math.hypot(q.vx, q.vz);
    telemetry.grindCarry += dt * clamp(30 + telemetry.grindSpeed * 2, 40, 120);
    while (telemetry.grindCarry >= 1) {
      telemetry.grindCarry--;
      if (race.particles.length >= 160) race.particles.shift();
      const life = 0.22 + Math.random() * 0.35;
      race.particles.push({
        x: point[0],
        y: point[1],
        z: point[2],
        dx: -q.vx * 0.28 + (Math.random() - 0.5) * 7,
        dy: 1 + Math.random() * 4,
        dz: -q.vz * 0.28 + (Math.random() - 0.5) * 7,
        life,
        max: life,
        sparks: true,
        size: 0.035 + Math.random() * 0.035,
      });
    }
  }
}

export {
  CABLE_RADIUS,
  TEST_CABLE_END,
  TEST_CABLE_START,
  cableSpan,
  resolveCable,
  testCableAngle,
  testCableGap,
  testCableStatus,
  wireKey,
};
