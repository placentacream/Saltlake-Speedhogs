import { clamp, cross, dot, lerp, norm } from '../math.js';
import { center } from '../world/terrain.js';
import { surfaceNormal } from './wrecks.js';
import { carVy } from '../render/car.js';
import { race } from '../state.js';
import { contactHeight } from './suspension.js';
import { carSurface } from './car.js';
import { impactVoice } from '../race/sound.js';

const tuckPairs = [
  [0, 2, 0.68],
  [1, 7, 0.59],
  [1, 13, 0.59],
  [5, 2, 0.39],
  [11, 2, 0.39],
  [5, 11, 0.47],
  [4, 10, 0.53],
  [8, 14, 0.36],
];
// Local impacts on a released rider. A whole-body velocity change is not joint strain.
function riderImpact(q, i, speed, normal) {
  if (speed < 5) return;
  let pts = q.doll.points,
    n = pts[i];
  if (!n || n.island) return;
  let split = false;
  impactVoice('body', speed * 0.075);
  bloodSpray(q, i, speed, normal, false);
}
function separateForearm(q, root) {
  let pts = q.doll.points,
    i = root + 1,
    a = pts[i],
    b = pts[i + 1];
  if (b.island) return;
  let stub = {
    ...a,
    pos: a.pos.slice(),
    old: a.pos.slice(),
    vel: a.vel.slice(),
    inv: a.inv * 3,
    radius: 0.08,
    island: i,
    pin: false,
    mount: null,
    contact: null,
  };
  a.inv *= 1.5;
  let id = pts.push(stub) - 1;
  b.island = i;
  b.pin = false;
  b.mount = null;
  q.doll.links = q.doll.links.filter((l) => pts[l.a].island === pts[l.b].island);
  let len = Math.hypot(...b.pos.map((v, k) => v - a.pos[k]));
  q.doll.links.push({ a: id, b: i + 1, min: len, max: len });
  (q.separated ??= {})[i] = id;
  (q.bleeding ??= {})[i] = { age: 0, carry: 0 };
}
function separateLimb(q, root) {
  let pts = q.doll.points,
    a = pts[root],
    b = pts[root + 1],
    c = pts[root + 2];
  b.pin = c.pin = false;
  b.mount = c.mount = null;
  let stub = {
    ...a,
    pos: a.pos.slice(),
    old: a.pos.slice(),
    vel: a.vel.slice(),
    inv: 2,
    radius: 0.08,
    island: root,
    contact: null,
  };
  a.inv = 1 / Math.max(0.5, 1 / a.inv - 1 / stub.inv);
  let id = pts.push(stub) - 1;
  b.island = c.island = root;
  q.doll.links = q.doll.links.filter((l) => pts[l.a].island === pts[l.b].island);
  let len = Math.hypot(...b.pos.map((v, k) => v - a.pos[k]));
  q.doll.links.push(
    { a: id, b: root + 1, min: len, max: len },
    { a: id, b: root + 2, min: 0.3, max: root === 3 || root === 9 ? 0.71 : 0.85 }
  );
  (q.separated ??= {})[root] = id;
  (q.bleeding ??= {})[root] = { age: 0, carry: 0 };
}
function bloodSpray(q, index, speed, normal, split, punch = false) {
  let n = q.doll.points[index];
  if (!punch && !split && race.elapsed < (q.nextBlood || 0)) return;
  q.nextBlood = race.elapsed + 0.13;
  if (speed > 3 || punch || split) {
    let marks = (q.bloodMarks ??= []);
    for (let m = 0; m < (speed > 12 ? 3 : 2); m++) {
      if (marks.length >= 24) marks.shift();
      marks.push({ index, angle: Math.random() * Math.PI * 2, size: 0.045 + Math.random() * 0.045 });
    }
  }
  emitBlood(n.pos, n.vel, speed, normal, split, punch);
}
function emitBlood(origin, velocity, speed, normal, split = false, punch = false) {
  for (
    let k = 0;
    k <
    (split ? 26 : punch ? Math.round(clamp(7 + speed * 0.9, 8, 24)) : Math.min(24, Math.ceil(speed * 1.25)));
    k++
  ) {
    let vel = velocity.map(
      (v, j) =>
        v * (punch ? 0.78 : 0.38) + normal[j] * 2 + (Math.random() - 0.5) * 5 + (punch && j === 1 ? 1.4 : 0)
    );
    if (race.particles.length >= 160) race.particles.shift();
    race.particles.push({
      blood: true,
      x: origin[0],
      y: origin[1],
      z: origin[2],
      dx: vel[0],
      dy: vel[1],
      dz: vel[2],
      life: 1.4,
      max: 1.4,
      size: 0.03 + Math.random() * 0.055,
    });
  }
}
// Signed hinge stops rotate with the pelvis and shoulders. Distribute
// corrections by inverse mass to preserve the centre of mass.
function bendStops(pts) {
  for (let root of [6, 12, 3, 9]) {
    let a = pts[root],
      b = pts[root + 1],
      c = pts[root + 2],
      leg = root === 6 || root === 12;
    let left = pts[leg ? 6 : 3],
      right = pts[leg ? 12 : 9];
    if (a.island || b.island || c.island || left.island || right.island) continue;
    let across = right.pos.map((v, k) => v - left.pos[k]),
      span = c.pos.map((v, k) => v - a.pos[k]);
    let axis = cross(across, span),
      len = Math.hypot(...axis);
    if (len < 0.025) continue;
    let dir = axis.map((v) => (v * (leg ? 1 : -1)) / len);
    let offset = dot(
      dir,
      b.pos.map((v, k) => v - 0.5 * (a.pos[k] + c.pos[k]))
    );
    let error = clamp((leg ? 0.035 : -0.035) - offset, 0, 0.045);
    let j = (error * 0.52) / (b.inv + 0.25 * (a.inv + c.inv));
    for (let k = 0; k < 3; k++) {
      let d = j * dir[k];
      b.pos[k] += d * b.inv;
      a.pos[k] -= 0.5 * d * a.inv;
      c.pos[k] -= 0.5 * d * c.inv;
    }
  }
}
// Anatomical limits in the moving torso frame, independent of world orientation.
function anatomyStops(pts) {
  const sub = (a, b) => a.map((v, k) => v - b[k]);
  let up = norm(sub(pts[1].pos, pts[0].pos)),
    right = norm(sub(pts[9].pos, pts[3].pos)),
    back = norm(cross(right, up));
  if (Math.hypot(...back) < 0.5) return;
  right = norm(cross(up, back));
  function limit(a, b, axis, lo, hi) {
    if (a.island !== b.island) return;
    let v = sub(b.pos, a.pos),
      d = dot(v, axis),
      err = d - clamp(d, lo, hi),
      w = a.inv + b.inv;
    for (let k = 0; k < 3; k++) {
      let j = (axis[k] * err * 0.85) / w;
      a.pos[k] += j * a.inv;
      b.pos[k] -= j * b.inv;
    }
  }
  let chest = pts[1],
    head = pts[2];
  limit(chest, head, up, 0.22, 0.32);
  limit(chest, head, right, -0.13, 0.13);
  limit(chest, head, back, -0.16, 0.12);
  for (let root of [3, 9, 6, 12]) {
    let a = pts[root],
      b = pts[root + 1],
      c = pts[root + 2],
      leg = root === 6 || root === 12,
      sign = root < 9 ? -1 : 1;
    if (a.island !== b.island || b.island !== c.island) continue;
    limit(a, b, back, leg ? -0.36 : -0.31, leg ? 0.12 : 0.19);
    if (leg) {
      limit(a, b, up, -0.36, 0.12);
      limit(a, b, right, sign < 0 ? -0.25 : -0.1, sign < 0 ? 0.1 : 0.25);
    }
  }
}
function releaseRig(q) {
  const { points, links } = q.doll;
  // Keep structural bones, remove pose-dependent diagonal restraints.
  const bones = [
    [0, 1],
    [1, 2],
    [1, 3],
    [1, 9],
    [0, 6],
    [0, 12],
    [3, 9],
    [6, 12],
    [0, 3],
    [0, 9],
    [1, 6],
    [1, 12],
    [3, 4],
    [4, 5],
    [9, 10],
    [10, 11],
    [6, 7],
    [7, 8],
    [12, 13],
    [13, 14],
  ];
  const old = links.slice();
  links.length = 0;
  for (const [a, b] of bones) {
    if (points[a].island !== points[b].island) continue;
    const l = old.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    const limb = [3, 4, 6, 7, 9, 10, 12, 13].includes(a) && b === a + 1;
    const len = limb
      ? { 3: 0.34, 4: 0.36, 6: 0.38, 7: 0.4, 9: 0.34, 10: 0.36, 12: 0.38, 13: 0.4 }[a]
      : l
        ? (l.min + l.max) / 2
        : Math.hypot(...points[a].pos.map((v, k) => v - points[b].pos[k]));
    links.push({ a, b, min: len, max: len });
  }
  for (const root of [3, 6, 9, 12]) {
    const leg = root === 6 || root === 12;
    if (points[root].island !== points[root + 2].island) continue;
    links.push({ a: root, b: root + 2, min: leg ? 0.53 : 0.44, max: leg ? 0.78 : 0.7 });
  }
  for (const l of old) if (l.a >= 15 || l.b >= 15) links.push(l);
}
// Look ahead along each shoulder's ballistic path, in the car's moving frame.
function braceArms(q, dt) {
  let pts = q.doll.points,
    torso = pts[1],
    head = pts[2];
  let across = norm(pts[9].pos.map((x, k) => x - pts[3].pos[k]));
  let up = norm(torso.pos.map((x, k) => x - pts[0].pos[k])),
    back = norm(cross(across, up));
  let nearby = race.traffic.filter(
    (t) => t.X !== undefined && Math.abs(t.d + q.z) < 18 && Math.abs(t.X - q.x) < 8
  );
  let maxBrace = 0;
  let support = pts.filter((n) => !n.island && n.floor?.load).length;
  let moving = clamp((Math.hypot(...torso.vel) - 0.5) / 2, 0, 1);
  for (let shoulder of [3, 9]) {
    let a = pts[shoulder],
      hand = pts[shoulder + 2];
    if (hand.island) continue;
    let N,
      amount = 0;
    for (let time of [0.04, 0.09, 0.14, 0.19, 0.24]) {
      let x = a.pos[0] + time * a.vel[0],
        y = a.pos[1] + time * a.vel[1] - 4.905 * time * time,
        z = a.pos[2] + time * a.vel[2];
      let gap = y - contactHeight(x, -z) - a.radius;
      if (gap < 0.3) {
        let n = surfaceNormal(x, -z, 0.15);
        let speed = -dot(a.vel, n) + 9.81 * time;
        if (speed > 1) {
          N = n;
          amount = clamp(speed / 4, 0, 1) * clamp((0.4 - gap) / 0.35, 0, 1);
        }
      }
      for (let t of nearby) {
        let h = carSurface(t, x - t.X - time * t.VX, -z - t.d - time * t.v, y - time * carVy(t), 0.24);
        if (!h) continue;
        let n = [h.nx, h.ny, -h.nz],
          speed = dot(n, [t.VX - a.vel[0], carVy(t) - a.vel[1], -t.v - a.vel[2]]);
        if (speed > 1) {
          amount = clamp(speed / 5, 0, 1);
          N = n;
        }
      }
      if (amount > 0.15) break;
    }
    // Avoid reaching through the chest for a surface behind the rider.
    let reach = N ? amount * clamp(0.72 + dot(N, back), 0, 1) : 0;
    // Keep a bent arm under load until the shoulder stops approaching the surface.
    let supported = hand.floor?.load > 0;
    if (supported) {
      let floorN = hand.floor.N;
      let compression = Math.max(0, -dot(a.vel, floorN));
      let support = clamp(compression / 2.5, 0, 1) * clamp(0.72 + dot(floorN, back), 0, 1);
      if (support > reach) {
        reach = support;
        N = floorN;
      }
    }
    if (support >= 2 && N && N[1] > 0.7) reach *= moving;
    a.brace = lerp(a.brace || 0, reach, 1 - Math.exp(-dt * (reach ? 24 : 14)));
    if (N) a.normal = N;
    if (!a.normal || a.brace < 0.01) continue;
    maxBrace = Math.max(maxBrace, a.brace);
    let side = shoulder === 3 ? -1 : 1;
    let extension = supported ? 0.43 : 0.56;
    let error = a.pos.map(
      (v, k) => v - extension * a.normal[k] + side * 0.055 * across[k] + 0.085 * up[k] - hand.pos[k]
    );
    let force = error.map(
      (x, k) => (supported ? 325 : 220) * x + (supported ? 29 : 19) * (a.vel[k] - hand.vel[k])
    );
    let scale = (dt * a.brace * Math.min(1, 84 / (Math.hypot(...force) || 1))) / (hand.inv + a.inv);
    for (let k = 0; k < 3; k++) {
      let impulse = scale * force[k];
      hand.vel[k] += impulse * hand.inv;
      a.vel[k] -= impulse * a.inv;
    }
  }
  return maxBrace;
}

function tuck(q, dt) {
  q.fallTime = (q.fallTime || 0) + dt;
  let brace = braceArms(q, dt),
    motion = Math.hypot(...q.doll.points[1].vel);
  // Use relative motion to sense a roll even when forward speed has dropped.
  let pts = q.doll.points;
  let spin = Math.hypot(...pts[2].vel.map((v, k) => v - pts[0].vel[k]));
  let roll = clamp((spin - 1) / 4, 0, 1),
    protect = clamp((motion - 2) / 8 + roll, 0, 1);
  for (let root of [3, 9]) {
    let hand = pts[root + 2],
      elbow = pts[root + 1],
      head = pts[2];
    if (hand.island) continue;
    let guard = protect * (1 - (pts[root].brace || 0));
    // Shorten the hand-to-head and elbow-to-ribs spans under load.
    for (let [a, b, length] of [
      [hand, head, 0.325],
      [elbow, pts[1], 0.315],
      [pts[root + 4], pts[1], 0.51],
    ]) {
      if (a.island || b.island) continue;
      let dir = a.pos.map((x, k) => b.pos[k] - x),
        d = Math.hypot(...dir);
      if (d <= length) continue;
      let speed =
        dot(
          dir,
          b.vel.map((v, k) => v - a.vel[k])
        ) / d;
      let J =
        (dt *
          guard *
          (a === pts[root + 4] ? 1 - (pts[root + 5].brace || 0) : 1) *
          clamp(148 * (d - length) + 11 * speed, 0, 48)) /
        (a.inv + b.inv);
      for (let k = 0; k < 3; k++) {
        let impulse = (J * dir[k]) / d;
        a.vel[k] += impulse * a.inv;
        b.vel[k] -= impulse * b.inv;
      }
    }
  }
  let strength = clamp(q.fallTime / 0.16, 0, 1) * Math.max(roll, clamp((motion - 1) / 3, 0, 1));
  for (let [i, j, target] of tuckPairs) {
    let a = pts[i],
      b = pts[j];
    if (a.island || b.island) continue;
    let v = b.pos.map((x, k) => x - a.pos[k]),
      d = Math.hypot(...v) || 0.001;
    let rate =
      dot(
        v,
        b.vel.map((x, k) => x - a.vel[k])
      ) / d;
    let relaxed =
      i === 1 && (j === 7 || j === 13)
        ? pts[j + 1].brace || 0
        : j === 2 && i === 5
          ? pts[3].brace || 0
          : j === 2 && i === 11
            ? pts[9].brace || 0
            : i === 5 || i === 4
              ? brace
              : 0;
    let J = (clamp((d - target) * 95 + rate * 8, -32, 38) * strength * (1 - relaxed) * dt) / (a.inv + b.inv);
    for (let k = 0; k < 3; k++) {
      let push = (J * v[k]) / d;
      a.vel[k] += push * a.inv;
      b.vel[k] -= push * b.inv;
    }
  }
}
// A finite contact patch resists rolling and twisting. Remove only the
// rotational component, preserving linear momentum and joint flexion.
function resistBodyRoll(pts, dt) {
  let load = 0,
    mass = 0,
    centre = [0, 0, 0],
    velocity = [0, 0, 0];
  for (let n of pts) {
    if (n.island) continue;
    let m = 1 / n.inv;
    mass += m;
    load +=
      (((n.floor?.load || 0) * m) / dt) * (Math.abs(n.pos[0] - center(-n.pos[2])) > 5.9 ? 0.125 : 0.085);
    for (let k = 0; k < 3; k++) {
      centre[k] += m * n.pos[k];
      velocity[k] += m * n.vel[k];
    }
  }
  if (!load) return;
  for (let k = 0; k < 3; k++) {
    centre[k] /= mass;
    velocity[k] /= mass;
  }
  let L = [0, 0, 0];
  for (let n of pts)
    if (!n.island) {
      let arm = n.pos.map((x, k) => x - centre[k]),
        moment = cross(
          arm,
          n.vel.map((v, k) => v - velocity[k])
        );
      for (let k = 0; k < 3; k++) L[k] += moment[k] / n.inv;
    }
  let axis = norm(L),
    I = 0;
  for (let n of pts)
    if (!n.island) {
      let tangent = cross(
        axis,
        n.pos.map((v, k) => v - centre[k])
      );
      I += dot(tangent, tangent) / n.inv;
    }
  if (I < 0.001) return;
  let dw = Math.min(Math.hypot(...L), load) / I;
  for (let n of pts)
    if (!n.island) {
      let tangent = cross(
        axis,
        n.pos.map((x, k) => x - centre[k])
      );
      for (let k = 0; k < 3; k++) n.vel[k] -= dw * tangent[k];
    }
}
// Compliant joint drives. The feet reach for the ground only when below
// the hips, then the knee yields under load and extends as pressure falls.
function bodyReflex(q, dt) {
  let pts = q.doll.points;
  function muscle(i, j, length, stiffness, damping, activation) {
    let a = pts[i],
      b = pts[j];
    if (a.island || b.island || activation < 0.001) return;
    let axis = b.pos.map((x, k) => x - a.pos[k]),
      len = Math.hypot(...axis);
    if (len < 0.001) return;
    let speed =
      dot(
        axis,
        b.vel.map((v, k) => v - a.vel[k])
      ) / len;
    let J =
      (dt * activation * clamp(0.72 * stiffness * (len - length) + 0.62 * damping * speed, -48, 48)) /
      (a.inv + b.inv);
    for (let k = 0; k < 3; k++) {
      let impulse = (axis[k] * J) / len;
      a.vel[k] += impulse * a.inv;
      b.vel[k] -= impulse * b.inv;
    }
  }
  let motion = clamp((Math.hypot(...pts[0].vel) - 0.5) / 3, 0, 1);
  for (let hip of [6, 12]) {
    let foot = pts[hip + 2],
      knee = pts[hip + 1],
      pelvis = pts[hip];
    if (foot.island) continue;
    let [x, y, z] = foot.pos,
      [vx, vy, vz] = foot.vel;
    let h = contactHeight(x + 0.15 * vx, -z - 0.15 * vz);
    let approach = clamp((h + foot.radius + 0.38 - y - 0.15 * vy + 0.11) / 0.36, 0, 1);
    let upright = clamp((pelvis.pos[1] - y) / 0.45, 0, 1);
    let loaded = clamp((foot.floor?.load || 0) / (dt * dt * 60), 0, 1);
    foot.brace = lerp(foot.brace || 0, approach * upright * motion, 1 - Math.exp(-dt * 16));
    let brace = foot.brace;
    muscle(hip, hip + 2, 0.76 - 0.21 * loaded, 265, 17, brace);
    muscle(1, hip + 1, 0.85 - 0.22 * loaded, 140, 12, brace);
    muscle(0, hip + 2, 0.6, 76, 10, motion * (1 - brace));
    let arm = hip - 3;
    muscle(arm, arm + 2, 0.42, 88, 10, motion * (1 - (pts[arm].brace || 0)));
    muscle(arm, hip, 0.43, 150, 14, motion);
  }
  muscle(0, 2, 0.68, 175, 16, motion);
  muscle(3, 12, 0.47, 105, 12, motion);
  muscle(9, 6, 0.47, 105, 12, motion);
}

// Persistent ground-contact blood trails, independent of airborne particles.
function ongoingBleed(q, dt) {
  for (let [i, w] of Object.entries(q.bleeding || {})) {
    let n = q.doll.points[i];
    if (!n) continue;
    w.age += dt;
    w.carry += dt * (5 + 15 * Math.exp(-w.age / 8));
    while (w.carry >= 1) {
      w.carry--;
      let [x, y, z] = n.pos;
      if (race.particles.length >= 160) race.particles.shift();
      race.particles.push({
        blood: true,
        x,
        y,
        z,
        dx: n.vel[0] * 0.8 + (Math.random() - 0.5) * 0.8,
        dy: n.vel[1] * 0.8 - 0.6,
        dz: n.vel[2] * 0.8 + (Math.random() - 0.5) * 0.8,
        life: 1.1,
        max: 1.1,
        size: 0.035 + Math.random() * 0.025,
      });
    }
  }
}
// Shared decal meshes in local XY. Separate random stream keeps gameplay independent.

export {
  anatomyStops,
  bloodSpray,
  emitBlood,
  ongoingBleed,
  releaseRig,
  riderImpact,
  separateForearm,
  separateLimb,
};
