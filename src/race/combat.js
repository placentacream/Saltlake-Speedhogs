import { modeDStates } from '../physics/chassis.js';
import { tossGrenade } from './throwables.js';
import { City } from '../world/city.js';
import { $ } from '../render/context.js';
import { PI, clamp, cross, dot, lerp, model, norm } from '../math.js';
import { box } from '../render/mesh.js';
import { race, track } from '../state.js';
import { center, yaw } from '../world/terrain.js';
import { apeMelee } from './passengers.js';
import { eject, makeDoll } from '../physics/ejection.js';
import { bloodSpray, ongoingBleed, separateForearm } from '../physics/injuries.js';
import { dent } from '../physics/bodywork.js';
import { carHeight } from '../render/car.js';
import { keys } from './session.js';
import { audio, audioInit, crashAudio, impactBuffers, impactVoice, mix, thump } from './sound.js';
import { noticeText } from '../ui/hud.js';
import { creditDown, results, statsFor } from './results.js';
import { contactHeight, flipPivot } from '../physics/suspension.js';
import { carSurface, stunCar } from '../physics/car.js';
import { rotateBy } from '../physics/fragments.js';
import { changingSeat, playerBody } from './walking.js';
import { gunDirection, gunKick, recoilAim } from './weapons.js';
import { syncPistol } from './input.js';

function speak(r, line) {
  let el = $('speech');
  el.textContent = r.name + '   “' + line + '”';
  el.style.borderColor = '#' + r.color;
  el.style.display = 'block';
  race.speechUntil = race.elapsed + 2.25;
}
function challenge() {
  if (track.course?.openGround) return;
  if (race.elapsed > race.speechUntil || race.wreck) $('speech').style.display = 'none';
  let f = race.activeFighter;
  if (
    f &&
    (race.wreck ||
      f.dead ||
      race.elapsed > f.until ||
      Math.abs(f.d - race.p.d) > 55 ||
      Math.abs(race.p.x) > 6 ||
      race.p.speed < 5)
  ) {
    if (!race.wreck && !f.dead && Math.abs(f.d - race.p.d) < 15)
      speak(f, f.name === 'VIPER' ? 'Try keeping up now.' : 'See you at the finish.');
    race.activeFighter = null;
    race.nextFight = race.elapsed + 6;
  }
  if (
    race.activeFighter ||
    race.elapsed < race.nextFight ||
    race.wreck ||
    race.p.speed < 10 ||
    Math.abs(race.p.x) > 4.6 ||
    race.p.d > 2800
  )
    return;
  let r = race.rivals.find(
    (b) =>
      !b.dead &&
      !b.fought &&
      ['VIPER', 'WASP'].includes(b.name) &&
      b.d - race.p.d < 47 &&
      b.d - race.p.d > -14
  );
  if (!r) return;
  race.activeFighter = r;
  r.fought = true;
  r.until = race.elapsed + 8;
  r.nextSwing = race.elapsed + 1.3;
  r.flank = race.p.x > 3 ? -1 : race.p.x < -3 ? 1 : r.x < race.p.x ? -1 : 1;
  speak(
    r,
    r.name === 'VIPER' ? 'I’ll slow down. Take your best shot.' : 'Come alongside. Let’s settle this.'
  );
}
// Attachment limits in N s. A blow loads the near arm through the
// shoulder, then the seat and opposite contact points resist the roll.
function contacts() {
  return [5, 11, 8, 14, 0].map((index, j) => ({ index, limit: [24, 24, 34, 34, 57][j], strain: 0, free: 0 }));
}
function strikeLoad(r, index, J, normal, side) {
  let joints = r.body.joints,
    near = side > 0 ? 5 : 11,
    leg = near + 3;
  let head = index === 2,
    low = [0, 6, 7, 8, 12, 13, 14].includes(index);
  let moment =
    Math.abs(normal[0] * Math.cos(r.heading || 0) + normal[2] * Math.sin(r.heading || 0)) +
    0.42 * Math.abs(normal[2] * Math.cos(r.heading || 0) - normal[0] * Math.sin(r.heading || 0));
  let lost = [];
  for (let g of joints) {
    if (g.disabled) continue;
    let arm = g.index === 5 || g.index === 11,
      seat = g.index === 0;
    let transmission = seat
      ? low
        ? 1.2
        : head
          ? 0.94
          : 0.69
      : arm
        ? (g.index === near ? 0.95 : 0.32) * (low ? 0.32 : 1)
        : (g.index === leg ? 0.61 : 0.27) * (low ? 1.68 : 1);
    if (index === g.index) transmission = 1.2;
    let load = J * transmission * (0.76 + 0.26 * moment);
    g.strain += load;
    if (g.strain < g.limit) continue;
    g.free = Math.max(g.free, seat ? 0.78 : arm ? 0.68 : 0.86);
    g.strain = g.limit * 0.46;
    lost.push(g.index);
    let n = r.body.doll.points[g.index];
    n.pin = false;
    for (let k = 0; k < 3; k++) n.vel[k] += normal[k] * Math.min(6, load / (seat ? 11 : 6));
  }
  let detached = (i) => joints.some((g) => g.index === i && (g.disabled || g.free > 0));
  if (detached(0))
    for (let i of [8, 14]) {
      let foot = r.body.doll.points[i];
      foot.pin = false;
      foot.mount = null;
    }
  let fall = detached(0) && detached(5) && detached(11);
  return {
    fall,
    label: lost.includes(0)
      ? 'OFF SEAT'
      : lost.some((i) => i === 8 || i === 14)
        ? 'FOOT OFF PEG'
        : lost.length
          ? 'GRIP BROKEN'
          : '',
  };
}
// Resolve the bend in the moving rider frame, independent of world up.
// Keep the grip and peg positions fixed. Only move the intermediate joint.
function bendStop(nodes, i, axis) {
  const a = nodes[i],
    b = nodes[i + 1],
    c = nodes[i + 2];
  if (a.island || b.island || c.island || b.pin) return;
  const span = c.pos.map((v, k) => v - a.pos[k]),
    pole = cross(span, axis);
  const size = Math.hypot(...pole);
  if (size < 0.045) return;
  const arm = i === 3 || i === 9,
    sign = arm ? 1 : -1;
  const n = pole.map((v) => (sign * v) / size);
  const offset = dot(
    n,
    b.pos.map((v, k) => v - a.pos[k])
  );
  const correction = (arm ? 0.026 : 0.034) - offset;
  if (correction > 0) for (let k = 0; k < 3; k++) b.pos[k] += correction * n[k];
}
function mounted(r, dt) {
  r.flinch = Math.max(0, (r.flinch || 0) - dt);
  r.stun = Math.max(0, (r.stun || 0) - dt);
  let driving = r.swing && !r.swing.blade && r.swing.time < 0.18;
  let recoil = Math.min(1, r.flinch * 4) * (driving ? 0.34 : 1);
  let kick = r.kick || 0,
    rate = r.kickRate || 0;
  rate -= dt * (driving ? kick * 310 + rate * 29 : kick * 48 + rate * 8.6);
  r.kickRate = rate;
  r.kick = kick = clamp(kick + rate * dt, -0.72, 0.72);
  let turn = r === race.p ? -r.heading : -(r.heading ?? -yaw(r.d));
  let m = model(center(r.d) + r.x, r.alt, -r.d, 1, 1, 1, turn, r.lean, r.pitch);
  flipPivot(m, r);
  let at = (x, y, z) => [0, 1, 2].map((i) => m[12 + i] + x * m[i] + y * m[4 + i] + z * m[8 + i]);
  r.poseTransfer = lerp(r.poseTransfer || 0, clamp(r.transfer || 0, -1, 1), 1 - Math.exp(-dt * 4));
  let shift = (r.weightShift || 0) + (r === race.p && race.leanMode ? r.poseTransfer * 0.09 : 0),
    sw = r.swing,
    side = sw?.side || (r === race.p ? race.p.chargeSide : 0) || 0,
    t = sw?.time || 0,
    wind =
      r === race.p && !sw && race.p.chargeSide ? clamp((race.elapsed - race.p.chargeStart) / 0.65, 0, 1) : 0,
    extension = sw ? Math.sin(Math.PI * clamp(t / 0.225, 0, 1)) * (sw.charge ? 1.9 : 1) : -wind * 0.95;
  let pose = [
    at(0, 1.14 - r.susp, 0.23),
    at(side * (driving ? 0.255 : 0.14) * extension, 1.53 - r.susp, 0.005 + 0.23 * shift),
    at(side * (driving ? 0.225 : 0.15) * extension, 1.82 - r.susp, -0.13 + 0.27 * shift),
  ];
  for (let k of [-1, 1]) {
    const forkShift = 0.12 * (r.crush?.forkX || 0);
    let a = (r.steer || 0) + forkShift,
      hand = at(
        forkShift + Math.cos(a) * k * 0.364 - Math.sin(a) * 0.375,
        1.265 + r.frontTravel,
        -0.83 + 0.2 * (r.crush?.fork || 0) + Math.sin(a) * k * 0.364 + Math.cos(a) * 0.375
      );
    pose.push(
      at(k * 0.24 + side * (driving ? 0.255 : 0.14) * extension, 1.51, -0.015 + 0.19 * shift),
      at(k * 0.39, 1.29, -0.25),
      hand,
      at(k * 0.15, 1.14, 0.23),
      at(k * 0.27, 0.88, -0.045),
      at(k * 0.25, 0.6, 0.36)
    );
  }
  // Pivot the loaded rider about the seat, leaving hands and boots on the controls.
  const sag =
    r === race.p && race.physicsVariant === 7 && !race.wreck && !race.foot && !race.driven && !r.body?.hanging
      ? modeDStates.get(r)?.riderSag || 0
      : 0;
  if (sag > 0) {
    const bend = sag * (2.45 + 0.65 * (modeDStates.get(r)?.loadBias || 0)),
      co = Math.cos(bend),
      si = Math.sin(bend),
      drop = sag * 0.19;
    for (const joint of [1, 2, 3, 9]) {
      const delta = pose[joint].map((v, k) => v - pose[0][k]),
        up = dot(delta, [m[4], m[5], m[6]]),
        back = dot(delta, [m[8], m[9], m[10]]);
      for (let k = 0; k < 3; k++)
        pose[joint][k] +=
          m[4 + k] * (up * (co - 1) + back * si - drop) + m[8 + k] * (back * (co - 1) - up * si);
    }
    for (let k = 0; k < 3; k++) {
      for (const joint of [0, 6, 12]) pose[joint][k] -= drop * m[4 + k];
      for (const sign of [-1, 1]) {
        pose[sign < 0 ? 4 : 10][k] += sag * (sign * 0.32 * m[k] - 0.65 * m[4 + k] + 0.22 * m[8 + k]);
        pose[sign < 0 ? 7 : 13][k] += sag * (sign * 0.11 * m[k] - 0.1 * m[4 + k] - 0.16 * m[8 + k]);
      }
    }
  }
  // Open the inside knee around the hip-to-peg axis, preserving both leg lengths.
  let kneeTarget = r.grounded ? clamp(-r.lean * 2.2, -1, 1) * clamp((r.speed - 23) / 14, 0, 1) : 0;
  r.kneeOut = dt ? lerp(r.kneeOut || 0, kneeTarget, 1 - Math.exp(-dt * 8)) : 0;
  for (let k of [-1, 1]) {
    let i = k < 0 ? 7 : 13,
      amount = Math.max(0, k * r.kneeOut);
    let hip = pose[i - 1],
      foot = pose[i + 1],
      axis = norm(foot.map((v, j) => v - hip[j]));
    let d = pose[i].map((v, j) => v - hip[j]),
      along = dot(d, axis),
      rad = d.map((v, j) => v - along * axis[j]);
    let tangent = cross(axis, rad),
      out = [m[0] * k, m[1] * k, m[2] * k];
    let angle = amount * 1.12 * Math.sign(dot(tangent, out) || 1);
    pose[i] = hip.map(
      (v, j) => v + along * axis[j] + rad[j] * Math.cos(angle) + tangent[j] * Math.sin(angle)
    );
  }
  for (let i of [1, 2, 3, 4, 9, 10]) {
    let local = pose[i].map((v, j) => v - pose[0][j]);
    let dx = dot(local, [m[0], m[1], m[2]]),
      dy = dot(local, [m[4], m[5], m[6]]);
    let angle = kick * (i === 2 ? 1.22 : 1),
      x = dx * (Math.cos(angle) - 1) + dy * Math.sin(angle),
      y = dy * (Math.cos(angle) - 1) - dx * Math.sin(angle);
    for (let j = 0; j < 3; j++) pose[i][j] += m[j] * x + m[j + 4] * y;
  }
  if (r === race.p && r.gun) {
    let jolt = gunKick();
    for (let i of [1, 2, 3, 9]) {
      let amount = jolt * (i === 2 ? 0.035 : i === 9 ? 0.028 : 0.018);
      for (let j = 0; j < 3; j++) pose[i][j] += m[8 + j] * amount + m[4 + j] * amount * 0.18;
    }
  }
  let q = r.body;
  if (!q) {
    q = r.body = { joints: contacts(), x: m[12], y: r.alt + 1.32, z: m[14], vx: 0, vy: 0, vz: 0 };
    makeDoll(q, r, 1);
    q.doll.points.forEach((n, i) => {
      n.pos = pose[i].slice();
      n.vel = [0, 0, 0];
    });
    for (let l of q.doll.links) {
      let len = Math.hypot(...pose[l.a].map((v, i) => v - pose[l.b][i]));
      if (l.min === l.max) l.min = l.max = len;
    }
    for (let l of q.doll.links)
      if (l.b === 5 || l.b === 11) {
        if (l.b - l.a === 2) {
          l.min = 0.18;
          l.max = 0.71;
        } else {
          l.min = 0.33;
          l.max = 0.37;
        }
      }
    q.anchor = pose[0];
    let lateral = r.side || 0;
    for (let n of q.doll.points)
      n.vel = [
        -Math.sin(turn) * r.speed + Math.cos(turn) * lateral,
        r.vy,
        -Math.cos(turn) * r.speed - Math.sin(turn) * lateral,
      ];
    return;
  }
  if (!dt) return;
  let nodes = q.doll.points,
    velocity = pose[0].map((v, i) => (v - q.anchor[i]) / dt);
  q.anchor = pose[0];
  if (r === race.p && race.wild?.unbreakable) {
    // These events throw the bike about far harder than any grip could hold.
    nodes.forEach((n, i) => {
      n.old = n.pos;
      n.pos = pose[i].slice();
      n.vel = velocity.slice();
      n.pin = [0, 5, 8, 11, 14].includes(i);
      n.release = 0;
      n.mount = null;
    });
    // Hair rides along too, trailing a little.
    for (const line of q.hair || [])
      for (const n of line) {
        n.pos = n.pos.map((v, k) => v + dt * velocity[k]);
        // A turned bike is posed upright first, facing down the road.
        n.vel = race.wild.giant ? [0, 0.5, Math.min(4, r.speed * 0.06)] : velocity.map((v) => clamp(-0.04 * v, -4, 4));
      }
    q.hanging = q.saving = false;
    return;
  }
  let free = side === 1 ? 11 : side === -1 ? 5 : r === race.p && r.gun ? 11 : -1;
  let loose = r.flinch > 0.21 ? r.looseHand : -1;
  for (let g of q.joints) {
    g.free = Math.max(0, g.free - dt);
    g.strain *= Math.exp(-dt * 1.55);
    let n = nodes[g.index];
    n.release = g.free;
    if (g.free > 0) r.stun = Math.max(r.stun || 0, g.free * 0.6);
  }
  // Rider contacts have finite strength. Measure in bike coordinates.
  let gap = (i) => nodes[i].pos.map((v, j) => v - pose[i][j]);
  let predictedGap = (i) => gap(i).map((x, k) => x + dt * nodes[i].vel[k]);
  function seatDistance(d = gap(0)) {
    return Math.hypot(
      dot(d, [m[0], m[1], m[2]]) / 0.49,
      dot(d, [m[4], m[5], m[6]]) / 0.43,
      dot(d, [m[8], m[9], m[10]]) / 0.66
    );
  }
  let seatGap = seatDistance(predictedGap(0));
  if (nodes[0].release || seatGap >= 1)
    for (let i of [8, 14]) {
      nodes[i].pin = false;
      nodes[i].mount = null;
    }
  let support = clamp(1 - 0.65 * seatGap ** 2, 0, 1);
  // A grip can carry the rider beyond the saddle. Pull the upper body in
  // first, then bring the knees back over the pegs and the hips to the seat.
  let saving = false,
    pull = 0,
    held = [];
  {
    for (let index of [5, 11]) {
      let hand = nodes[index];
      if (index === free || index === loose || hand.release || hand.island || !hand.pin) continue;
      if (Math.hypot(...predictedGap(index)) > 0.39) continue;
      let shoulder = nodes[index - 2],
        span = shoulder.pos.map((v, k) => v - hand.pos[k]);
      let separation = dot(
        norm(span),
        shoulder.vel.map((v, k) => v - hand.vel[k])
      );
      let tension = Math.max(0, Math.hypot(...span) - 0.61) * 3400 + Math.max(0, separation) * 110;
      let joint = q.joints.find((g) => g.index === index);
      // A stretched grip fatigues under sustained load and recovers when unloaded.
      let loaded = seatGap > 1 && !nodes[8].pin && !nodes[14].pin;
      let load = loaded ? Math.max(0, (tension - 350) / 800) + Math.max(0, seatGap - 1) * 0.4 : 0;
      joint.fatigue = clamp((joint.fatigue || 0) + dt * (load - 0.13), 0, 1);
      if (seatGap > 1 && (tension > 2550 || joint.fatigue >= 1)) {
        joint.free = 0.5;
        hand.release = 0.5;
        hand.pin = false;
        continue;
      }
      held.push(index);
    }
    let hanging =
      held.length > 0 &&
      ((held.length === 1 && seatGap >= 1 && !nodes[8].pin && !nodes[14].pin) ||
        (q.hanging && !nodes[0].pin));
    if (hanging && !q.hanging)
      q.hangSide = Math.sign(dot(predictedGap(0), [m[0], m[1], m[2]])) || (held[0] === 5 ? -1 : 1);
    q.hanging = hanging;
    if (held.length && (seatGap >= 1 || (q.saving && (!nodes[0].pin || seatGap > 0.22)))) {
      saving = true;
      let lateral = dot(predictedGap(0), [m[0], m[1], m[2]]);
      let leanInput =
        r !== race.p
          ? -Math.sign(lateral)
          : Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
      let inward = -leanInput * (hanging ? q.hangSide : Math.sign(lateral));
      let effort = hanging ? clamp(0.94 + 0.62 * inward, 0.18, 1.56) : 1 + 0.25 * inward;
      q.effort = lerp(q.effort || 0, effort, 1 - Math.exp(-dt * 6));
      pull = q.effort * (held.length === 1 ? 0.74 : 1);
      // Off-centre rider weight rolls the chassis toward the hanging side.
      r.leanV -= dt * clamp((lateral * 78 * 9.81) / 118, -5, 5);
    } else q.effort = 0;
    if (r === race.p && q.saving && !saving && seatGap < 0.4 && !nodes[0].release)
      noticeText('BACK IN THE SADDLE');
    q.saving = saving;
  }
  // Guide both arm joints toward the near shoulder and upper chest while
  // the fist is travelling. Leave reach, joint limits and swept hits unchanged.
  let punchLine = null;
  if (r === race.p && driving && !sw.elbow && !sw.hit && free >= 0) {
    const origin = pose[free - 2],
      right = [m[0], m[1], m[2]];
    let closest = 1.62;
    for (const rival of race.rivals) {
      if (!rival.body || rival.dead || rival.debris || rival.waiting || Math.abs(r.d - rival.d) > 1.85)
        continue;
      const pts = rival.body.doll.points,
        chest = pts[1],
        near = pts[side > 0 ? 3 : 9];
      const joint = near.island ? chest : near;
      const lead = clamp(0.105 - t, 0, 0.065);
      const delta = origin.map(
        (v, j) =>
          lerp(joint.pos[j], chest.pos[j], 0.42) -
          v +
          clamp((lerp(joint.vel[j], chest.vel[j], 0.42) - velocity[j]) * lead, -0.23, 0.23) +
          (j === 1 ? 0.09 : 0)
      );
      const distance = Math.hypot(...delta);
      if (distance >= closest || side * dot(delta, right) < 0.12) continue;
      closest = distance;
      punchLine = delta.map((x) => x / distance);
    }
    if (punchLine) sw.car = false;
  }
  // Move the chest back over the seat using the remaining hand and leg supports.
  let braced = 0;
  for (let i of [5, 11, 8, 14])
    if (i !== free && !nodes[i].release && !nodes[i].island && nodes[i].pin) braced++;
  if (r.flinch > 0 && braced) {
    let chest = nodes[1],
      hip = nodes[0];
    let recovery = clamp(braced / 3, 0, 1) * clamp(1 - r.flinch / 0.57, 0.15, 1);
    for (let k = 0; k < 3; k++) {
      let err = pose[1][k] - pose[0][k] - (chest.pos[k] - hip.pos[k]);
      let rate = chest.vel[k] - hip.vel[k];
      let dv = dt * recovery * clamp(235 * err - 19 * rate, -48, 48);
      chest.vel[k] += dv;
      if (!hip.pin) hip.vel[k] -= (dv * hip.inv) / chest.inv;
    }
  }
  let pinned = (i) =>
    !nodes[i].release &&
    (i === 0 || i === 8 || i === 14 || ((i === 5 || i === 11) && i !== free && i !== loose));
  for (let i = 0; i < nodes.length; i++) {
    let n = nodes[i],
      wasPinned = n.pin;
    n.old = n.pos.slice();
    if (n.island) {
      n.pin = false;
      n.vel[1] -= 9.81 * dt;
      for (let j = 0; j < 3; j++) n.pos[j] += dt * n.vel[j];
      continue;
    }
    n.pin = pinned(i) && (!(i === 8 || i === 14) || nodes[0].pin);
    if (!n.pin) n.mount = null;
    if (n.pin) {
      // Predict free flight, then constrain the change of momentum per tick.
      let delta = predictedGap(i),
        seat = i === 0,
        hand = i === 5 || i === 11;
      let reach = hand ? (wasPinned ? 0.39 : 0.18) : wasPinned ? 0.29 : 0.18;
      n.pin = seat
        ? seatDistance(delta) < (saving && !wasPinned ? 0.53 : 1)
        : Math.hypot(...delta) < (saving && !wasPinned ? 0.055 : reach);
      if (!n.pin) n.mount = null;
      if (n.pin) {
        // Rider actively drives the commanded lean. External tyre and impact
        // impulses remain on the chassis and must be transmitted by the mounts.
        let x = pose[i][0] - m[12],
          y = pose[i][1] - m[13],
          z = pose[i][2] - m[14];
        let dw = r.balanceDelta || 0;
        n.vel[0] -= dw * y * Math.cos(turn);
        n.vel[1] += dw * (x * Math.cos(turn) - z * Math.sin(turn));
        n.vel[2] += dw * y * Math.sin(turn);
        let next = n.pos.map((x, k) => x + dt * (n.vel[k] - (k === 1 ? 9.81 * dt : 0)));
        let last = n.mount || n.pos;
        let correction = pose[i].map((x, k) => x - next[k] + 0.65 * (n.pos[k] - last[k]));
        n.mount = pose[i];
        let up = [m[4], m[5], m[6]],
          normal = dot(correction, up);
        // Saddle and footrests support compression without gluing the rider down.
        let push = hand ? 0 : Math.max(0, normal);
        if (saving) push = Math.min(push, dt * dt * 95);
        let shear = correction.map((x, k) => x - push * up[k]);
        let capacity = (seat ? 4200 : hand ? 1300 : 1850) * n.inv * dt * dt + 0.72 * push;
        let fraction = Math.min(1, capacity / (Math.hypot(...shear) || 1e-12));
        n.pos = next.map((x, k) => x + push * up[k] + fraction * shear[k]);
        continue;
      }
    }
    if (n.pin) {
      n.pos = pose[i].slice();
      continue;
    }
    let core = [1, 2, 3, 9, 6, 12].includes(i),
      target = pose[i],
      k = core
        ? (i === 2 ? 670 : i === 6 || i === 12 ? 1050 : 755) * (1 - 0.92 * recoil)
        : ([7, 13].includes(i) ? 780 : 315) * (1 - 0.6 * recoil);
    if (i === loose) {
      target = at(i === 5 ? -0.54 : 0.54, 1.46, -0.17);
      k = 180;
    }
    if (n.release && (i === 5 || i === 11) && i !== free) {
      // An unseated glove shields the temple, then reaches back for its grip.
      let guard = at(i === 5 ? -0.27 : 0.27, 1.71, -0.26);
      let protect = clamp(n.release / 0.28, 0, 1);
      target = pose[i].map((v, j) => lerp(v, guard[j], protect));
      k = 960;
    } else if (n.release) {
      let amount = clamp(n.release / 0.24, 0, 1),
        sign = i === 5 || i === 8 ? -1 : 1;
      let away =
        i === 0
          ? at(0.3 * (r.kick || 0), 1.45, 0.46)
          : i === 8 || i === 14
            ? at(sign * 0.64, 0.49, 0.76)
            : at(sign * 0.63, 1.44, 0.14);
      target = pose[i].map((v, j) => lerp(v, away[j], amount));
      k = lerp(1100, 72, amount);
    }
    if (saving && i !== free && i !== free - 1 && !n.island) {
      let arm = [3, 4, 5, 9, 10, 11].includes(i),
        torso = i === 1 || i === 2;
      let targetRate = arm ? 105 : torso ? 70 : 48;
      if (q.hanging && i !== held[0] - 2) targetRate *= 0.74;
      let reachUp = clamp((Math.abs(dot(gap(0), [m[0], m[1], m[2]])) - 0.12) / 0.19, 0, 1);
      let lift = reachUp * (arm ? 0.06 : torso ? 0.17 : 0.27);
      let accel = pose[i].map(
        (v, k) =>
          targetRate * (v + lift * m[4 + k] - n.pos[k] - velocity[k] * dt) -
          1.9 * Math.sqrt(targetRate) * (n.vel[k] - velocity[k])
      );
      let scale = pull * Math.min(1, (arm ? 38 : torso ? 26 : 21) / (Math.hypot(...accel) || 1));
      for (let k = 0; k < 3; k++)
        n.pos[k] +=
          dt * (n.vel[k] + dt * (accel[k] * scale - (k === 1 ? 9.81 * (1 - Math.min(1, pull)) : 0)));
      continue;
    }
    if (r === race.p && r.gun && !sw && (i === 10 || i === 11)) {
      let aim = recoilAim(gunDirection() || [m[8] * -1, 0, m[10] * -1]),
        shoulder = nodes[9].pos;
      let kickback = gunKick();
      let bend = norm(cross(aim, Math.abs(aim[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0]));
      target = shoulder.map(
        (v, j) =>
          v +
          aim[j] * (i === 10 ? 0.3 - 0.045 * kickback : 0.63 - 0.13 * kickback) +
          (i === 10 ? bend[j] * (0.09 + 0.045 * kickback) : 0)
      );
      k = i === 10 ? 1050 : 1250;
    }
    if (sw && i === free && driving) {
      // Raise the glove clear of the bars, drive across the shoulder, then follow through.
      let reach = clamp((t - 0.016) / 0.057, 0, 1);
      let shoulder = pose[side > 0 ? 9 : 3],
        aim = at(side * (sw.charge ? 1.48 : 1.28), 1.56, -0.08),
        near = Infinity;
      if (punchLine) {
        near = 0;
        aim = shoulder.map((x, j) => x + punchLine[j] * (sw.charge ? 1.3 : 1.08));
      } else
        for (let rival of r === race.p ? race.rivals : [race.p]) {
          if (!rival.body || rival.debris || rival.dead || Math.abs(r.d - rival.d) > 1.6) continue;
          let chest = rival.body.doll.points[side > 0 ? 3 : 9];
          let goal = chest.pos.map(
            (x, j) => x + (chest.vel[j] - velocity[j]) * clamp(0.092 - t, 0, 0.045) + (j === 1 ? 0.065 : 0)
          );
          let delta = goal.map((x, j) => x - shoulder[j]),
            len = Math.hypot(...delta);
          if (len >= near || len > 1.52 || side * dot(delta, [m[0], m[1], m[2]]) < 0.06) continue;
          near = len;
          aim = shoulder.map((x, j) => x + (delta[j] * (sw.charge ? 1.3 : 1.08)) / len);
        }
      let guard = at(side * 0.43, 1.61, -0.38);
      target = guard.map((x, j) => lerp(x, aim[j], reach));
      k = sw.hit ? 1250 : 3650;
      if (r === race.p && near === Infinity)
        for (let car of race.traffic) {
          let dx = center(car.d) + car.x - r.worldX,
            dz = r.d - car.d;
          if (
            Math.abs(dz) < 2.25 &&
            side * (dx * m[0] + dz * m[2]) > 0.94 &&
            side * (dx * m[0] + dz * m[2]) < 2.2
          ) {
            target = at(side * 1.29, Math.abs(dz) < 0.89 ? 1.04 : 0.96, -0.12);
            sw.car = true;
            break;
          }
        }
    } else if (sw && i === free && t < 0.155 && !sw.hit) {
      target = at(side * (sw.charge ? 1.45 : 1.24), 1.54, -0.23 + 2.55 * t);
      k = 2050;
      let near = Infinity;
      for (let rival of r === race.p ? race.rivals : [race.p]) {
        if (!rival.body || rival.debris || rival.dead || Math.abs(r.d - rival.d) > 2) continue;
        let shoulder = rival.body.doll.points[side > 0 ? 3 : 9],
          root = pose[side > 0 ? 9 : 3];
        let aim = shoulder.pos.map(
          (v, j) => v + (shoulder.vel[j] - velocity[j]) * clamp(0.085 - t, 0, 0.055)
        );
        let delta = aim.map((v, j) => v - root[j]),
          dist = Math.hypot(...delta);
        if (dist >= near || dist > 1.28 || side * dot(delta, [m[0], m[1], m[2]]) < 0.12) continue;
        near = dist;
        target = root.map((v, j) => v + (delta[j] * (sw.charge ? 1.27 : 1.05)) / dist);
      }
      if (r === race.p && near === Infinity)
        for (let car of race.traffic) {
          if (Math.abs(car.d - r.d) > 2.6) continue;
          let dx = center(car.d) + car.x - r.worldX,
            dz = r.d - car.d;
          let gap = side * (dx * m[0] + dz * m[2]);
          if (gap < 0.95 || gap > 2.22 || Math.abs(dx * m[8] + dz * m[10]) > 2.22) continue;
          target = at(side * 1.29, Math.abs(dz) < 0.89 ? 1.04 : 0.96, -0.12);
          sw.car = true;
          break;
        }
    } else if (sw && i === free) {
      target = pose[i];
      k = 1450;
    }
    if (wind && i === free) {
      target = race.p.bat
        ? at(-side * 0.08, 1.65, -0.58)
        : race.p.bat || race.p.machete
          ? at(side * 0.36, 1.98, 0.13)
          : at(-side * 0.28, 1.56, -0.32);
      k = 3900;
    }
    if (wind && i === free - 1) {
      target = race.p.bat
        ? at(side * 0.38, 1.4, -0.32)
        : race.p.bat || race.p.machete
          ? at(side * 0.52, 1.65, 0.16)
          : at(side * 0.16, 1.34, -0.48);
      k = 3000;
    }
    if (sw?.bat && i === free) {
      let u = clamp(t / 0.085, 0, 1);
      target = at(
        side * (lerp(-0.08, 0.99, u) + 0.62 * Math.sin(PI * u)),
        lerp(1.65, 1.25, u),
        -0.58 + 1.13 * u - 0.28 * Math.sin(PI * u)
      );
      k = 9500;
    } else if (sw?.blade && i === free) {
      let u = clamp(t / 0.19, 0, 1);
      target = sw.blade
        ? at(
            side * lerp(0.36, 0.94, clamp((t - 0.008) / 0.045, 0, 1)),
            lerp(1.98, 1.22, clamp((t - 0.008) / 0.045, 0, 1)),
            lerp(0.13, -0.1, clamp((t - 0.008) / 0.045, 0, 1))
          )
        : at(side * lerp(-0.28, 0.95, u), 1.53, -0.4 + 0.18 * Math.sin(Math.PI * u));
      k = sw.bat ? 9500 : 3300;
    }
    if (sw?.blade && i === free - 1) {
      let u = clamp((t - 0.008) / 0.065, 0, 1);
      let shoulder = nodes[free - 2].pos,
        hand = sw.bat
          ? at(
              side *
                (lerp(-0.08, 0.99, clamp(t / 0.085, 0, 1)) + 0.62 * Math.sin(PI * clamp(t / 0.085, 0, 1))),
              lerp(1.65, 1.25, clamp(t / 0.085, 0, 1)),
              -0.58 + 1.13 * clamp(t / 0.085, 0, 1) - 0.28 * Math.sin(PI * clamp(t / 0.085, 0, 1))
            )
          : at(side * lerp(0.36, 0.94, u), lerp(1.98, 1.22, u), lerp(0.13, -0.1, u));
      let axis = norm(hand.map((x, j) => x - shoulder[j]));
      let bend = at(side * 0.25, 1.0, 0.28).map((x, j) => x - shoulder[j]);
      let pole = norm(bend.map((x, j) => x - axis[j] * dot(bend, axis)));
      let span = Math.min(sw.bat ? 0.7 : 0.69, Math.hypot(...hand.map((x, j) => x - shoulder[j])));
      let h = Math.sqrt(Math.max(sw.bat ? 0.000001 : 0.002, 0.35 * 0.35 - span * span * 0.25));
      target = shoulder.map((x, j) => x + axis[j] * span * 0.5 + pole[j] * h);
      k = sw.bat ? 7500 : 4200;
    }
    if (sw?.charge && !sw.blade && i === free && t < 0.19 && !sw.hit) {
      let sweep = clamp(t / 0.075, 0, 1);
      let start = at(-side * 0.28, 1.56, -0.32);
      target = start.map((x, j) => lerp(x, target[j], sweep));
      k *= 1.65;
    }
    if (sw?.elbow && t < 0.19 && !sw.hit) {
      let ext = Math.sin(Math.PI * clamp(t / 0.2, 0, 1));
      if (i === free) {
        target = at(side * 0.38, 1.52, -0.28);
        k = 2200;
      }
      if (i === free - 1) {
        target = at(side * (0.39 + 0.53 * ext), 1.48, -0.04 + 0.12 * ext);
        k = 4400;
      }
    } else if (sw && i === free - 1 && driving) {
      target = at(side * 0.78, sw.car ? 1.17 : 1.54, 0.02);
      k = 1520;
      if (punchLine)
        for (let j = 0; j < 3; j++)
          target[j] = lerp(target[j], pose[free - 2][j] + punchLine[j] * 0.34, 0.65);
    } else if (sw && !sw.blade && i === free - 1 && t < 0.155 && !sw.hit) {
      target = at(side * 0.77, sw.car ? 1.17 : 1.5, 0.06);
      k = 840;
    }
    for (let j = 0; j < 3; j++) {
      let rel = n.vel[j] - velocity[j];
      if (driving && i === (side > 0 ? 9 : 3)) k = 1750;
      let accel =
        k * (target[j] - n.pos[j] - velocity[j] * dt) -
        (core ? 1.64 : 1.32) * Math.sqrt(k) * rel -
        (j === 1 ? 9.81 : 0);
      n.pos[j] += dt * (n.vel[j] + dt * (support * accel - (1 - support) * (j === 1 ? 9.81 : 0)));
    }
  }
  // Solve saddle, tank and engine contacts in chassis space, even during grip recovery.
  function frameContact(i) {
    let n = nodes[i];
    if (n.pin || n.island) return;
    let d = n.pos.map((v, k) => v - m[12 + k]);
    let x = dot(d, [m[0], m[1], m[2]]),
      y = dot(d, [m[4], m[5], m[6]]),
      z = dot(d, [m[8], m[9], m[10]]);
    let rad = n.radius,
      top = (z < -0.09 ? 1.16 : 1.01) - r.susp;
    if (z < -0.66 - rad || z > 0.89 + rad || y < 0.33 - rad || y >= top + rad) return;
    let side = 0.202 + rad - Math.abs(x),
      up = top + rad - y;
    if (side <= 0) return;
    let over = up <= side || (i === 0 && Math.abs(x) < 0.21 && y > 0.76);
    let push = over ? Math.min(0.035, up) : Math.min(0.035, side) * Math.sign(x || 1);
    for (let k = 0; k < 3; k++) n.pos[k] += push * m[(over ? 4 : 0) + k];
  }
  function keepBends() {
    const axis = norm(nodes[9].pos.map((v, k) => v - nodes[3].pos[k]));
    for (const root of [3, 6, 9, 12]) {
      if (sw && root === free - 2) continue;
      bendStop(nodes, root, axis);
    }
  }
  for (let pass = 0; pass < 7; pass++) {
    keepBends();
    for (let l of q.doll.links) {
      let a = nodes[l.a],
        b = nodes[l.b],
        ia = a.pin ? 0 : a.inv,
        ib = b.pin ? 0 : b.inv;
      if (!ia && !ib) continue;
      let x = b.pos[0] - a.pos[0],
        y = b.pos[1] - a.pos[1],
        z = b.pos[2] - a.pos[2],
        len = Math.sqrt(x * x + y * y + z * z) || 0.001;
      let f = (len - clamp(len, l.min, l.max)) / len / (ia + ib);
      if (!f) continue;
      for (let j = 0; j < 3; j++) {
        let delta = (b.pos[j] - a.pos[j]) * f;
        a.pos[j] += delta * ia;
        b.pos[j] -= delta * ib;
      }
    }
    if (!nodes[0].pin || seatGap > 0.55) for (let i of [0, 1, 2, 3, 6, 9, 12, 7, 13, 8, 14]) frameContact(i);
  }
  for (let i of [1, 2, 3, 9, 6, 12]) {
    let n = nodes[i],
      err = n.pos.map((v, j) => v - pose[i][j]),
      dist = Math.hypot(...err),
      limit =
        (nodes[0].release ? 0.32 : 0) +
        (i === 2 ? 0.14 : i === 6 || i === 12 ? 0.053 : 0.098) +
        recoil * (i === 2 ? 0.3 : i >= 6 && i !== 9 ? 0.025 : 0.21);
    if (support < 0.95) continue;
    if (dist > limit) n.pos = pose[i].map((v, j) => v + (err[j] * limit) / dist);
  }
  keepBends();
  for (let n of nodes)
    if (n.island) {
      let floor = contactHeight(n.pos[0], -n.pos[2]) + n.radius;
      let correction = Math.max(0, floor - n.pos[1]);
      n.pos[1] += correction;
      let drag = Math.min(
        1,
        (0.65 * correction) / (Math.hypot(n.pos[0] - n.old[0], n.pos[2] - n.old[2]) || 1)
      );
      for (let k of [0, 2]) n.pos[k] = lerp(n.pos[k], n.old[k], drag);
    }
  for (let n of nodes) n.vel = n.pos.map((v, i) => clamp((v - n.old[i]) / dt, -95, 95));
  ongoingBleed(q, dt);
  [q.x, q.y, q.z] = nodes[0].pos;
  if (seatDistance() >= 1 && !q.joints.some((g) => g.index !== 0 && nodes[g.index].pin)) {
    let direction = Math.sign(dot(gap(0), [m[0], m[1], m[2]])) || 1;
    if (r !== race.p) {
      eject(r, direction, 0);
      r.dead = true;
      return;
    }
    race.p.contactSpeed = race.p.speed;
    eject(race.p, direction, 0);
    race.p.contactSpeed = null;
    noticeText('RIDER SEPARATED');
    return;
  }
  advanceSwing(r, dt);
}
function advanceSwing(r, dt) {
  const sw = r.swing;
  if (sw) {
    sw.time += dt;
    if (r === race.p) apeMelee(sw);
    if (sw.time > 0.265) {
      r.swing = null;
      r.attackTimer = 0;
      if (!sw.hit && r === race.p) noticeText('MISSED');
      if (r === race.p && race.p.nextPunch) {
        let side = race.p.nextPunch,
          charge = race.p.nextCharge || 0;
        race.p.nextPunch = 0;
        race.p.nextCharge = 0;
        punch(side, charge);
      }
    }
  }
}
function bladePose(sw) {
  let hand = playerBody().doll.points[sw.side < 0 ? 5 : 11],
    u = clamp(sw.time / 0.19, 0, 1);
  if (race.foot) {
    const a = race.foot.heading + sw.side * (sw.idle ? 0.38 : 1.63 - 2.13 * u);
    const pitch = sw.idle ? -0.55 : sw.low ? -1.45 : sw.charge ? 0.24 : 0.16 - 0.62 * u;
    const dir = norm([Math.sin(a), pitch, -Math.cos(a)]);
    return { base: hand.pos.map((x, j) => x - dir[j] * (sw.bat ? 0.08 : 0.015)), dir };
  }
  let angle = -1.25 + 2.85 * u,
    dir = rotateBy(
      model(0, 0, 0, 1, 1, 1, -race.p.heading, race.p.lean, race.p.pitch),
      norm([sw.side * Math.sin(angle), 0.18, -Math.cos(angle)])
    );
  if (sw.bat) {
    let u = clamp(sw.time / 0.085, 0, 1),
      a = lerp(-0.85, 2.15, u);
    dir = rotateBy(
      model(0, 0, 0, 1, 1, 1, -race.p.heading, race.p.lean, race.p.pitch),
      norm([sw.side * Math.sin(a), lerp(0.32, -0.12, u), -Math.cos(a)])
    );
    let f = clamp((u - 0.65) / 0.35, 0, 1);
    f = f * f * (3 - 2 * f);
    let elbow = race.p.body.doll.points[sw.side < 0 ? 4 : 10];
    let fore = norm(hand.pos.map((x, j) => x - elbow.pos[j]));
    let up = rotateBy(model(0, 0, 0, 1, 1, 1, -race.p.heading, race.p.lean, race.p.pitch), [0, 1, 0]);
    let finish = norm(fore.map((x, j) => x + 0.52 * up[j]));
    dir = norm(dir.map((x, j) => lerp(x, finish[j], f)));
  } else if (sw.blade) {
    let u = clamp((sw.time - 0.008) / 0.065, 0, 1);
    u = u * u * (3 - 2 * u);
    let a = 0.2 + 1.85 * u;
    dir = rotateBy(
      model(0, 0, 0, 1, 1, 1, -race.p.heading, race.p.lean, race.p.pitch),
      norm([sw.side * Math.sin(a), Math.cos(a), lerp(0.85, -0.25, u)])
    );
  }
  // Anchor the centre of the handle to the actual glove, not the wrist or barrel.
  let grip = sw.bat ? 0.08 : 0.015;
  return { base: hand.pos.map((x, j) => x - dir[j] * grip), dir };
}
function bladeDraw() {
  let sw = race.p.swing;
  if (race.foot && !sw && !race.p.chargeSide && !race.p.gun && (race.p.machete || race.p.bat)) {
    sw = { blade: true, bat: !!race.p.bat, side: 1, time: 0, idle: true };
  }
  if (!sw?.blade) {
    if (!(race.p.bat || race.p.machete) || !race.p.chargeSide) return;
    sw = { blade: true, bat: !!race.p.bat, side: race.p.chargeSide, time: 0 };
  }
  let { base, dir } = bladePose(sw),
    z = norm(cross(dir, [0, 1, 0])),
    y = cross(z, dir);
  let m = new Float32Array([...dir, 0, ...y, 0, ...z, 0, ...base, 1]);
  if (sw.bat) {
    box(m, '38251b', 0.08, 0, 0, 0.25, 0.045, 0.045);
    box(m, 'a97845', 0.43, 0, 0, 0.55, 0.1, 0.1);
    box(m, 'bb8b55', 0.79, 0, 0, 0.24, 0.15, 0.15);
    for (let x of [0.57, 0.72, 0.87]) {
      box(m, 'aab0b6', x, 0.1, 0, 0.045, 0.13, 0.045);
      box(m, 'aab0b6', x, -0.1, 0, 0.045, 0.13, 0.045);
      box(m, 'aab0b6', x, 0, 0.1, 0.045, 0.045, 0.13);
      box(m, 'aab0b6', x, 0, -0.1, 0.045, 0.045, 0.13);
    }
    return;
  }
  box(m, '312729', 0.015, 0, 0, 0.22, 0.045, 0.045);
  box(m, 'ba762c', 0.107, 0, 0, 0.035, 0.145, 0.068);
  box(m, '8eabbc', 0.396, 0, 0, 0.55, 0.087, 0.024);
  box(m, 'f5f5ea', 0.398, -0.045, 0, 0.55, 0.018, 0.026);
  box(m, 'bdd2d7', 0.67, 0.012, 0, 0.09, 0.068, 0.023, 0, 0.31);
}
function weaponImpact(r, idx, impulse, direction, sw) {
  let result = strikeLoad(r, idx, impulse, direction, sw.side);
  r.flinch = 0.45;
  r.kickRate = sw.side * clamp(impulse * 0.36, 4, 14);
  r.kick = sw.side * 0.09;
  r.stun = 0.65;
  r.vx += (sw.side * impulse) / 10;
  r.leanV -= (sw.side * impulse) / 8;
  r.health -= clamp(impulse * 0.48, 5, 85);
  for (let j of [1, 2, 3, 9])
    for (let k = 0; k < 3; k++) r.body.doll.points[j].vel[k] += direction[k] * impulse * 0.12;
  thump(0.7, 0.16, 700);
  if (result.fall || r.health <= 0) {
    creditDown(r, results.self);
    eject(r, sw.side);
    r.dead = true;
    race.knockouts++;
  }
}
function bladeStep(dt) {
  let sw = race.p.swing;
  if (!sw?.blade || sw.hit) return;
  let now = bladePose(sw),
    old = sw.previous || now;
  sw.previous = now;
  if (sw.time > 0.19) return;
  const d = race.foot?.d ?? race.p.d,
    playerX = race.foot?.x ?? race.p.worldX;
  let targets = race.rivals.filter((r) => !r.dead && r.body && Math.abs(r.d - d) < 3.1);
  let cars = race.traffic.filter(
    (t) => t.X !== undefined && Math.abs(t.d - d) < 4 && Math.abs(t.X - playerX) < 3
  );
  for (let phase of [0.25, 0.5, 0.75, 1])
    for (let k = 0; k <= 10; k++) {
      let along = 0.12 + (sw.bat ? 0.085 : 0.064) * k;
      let a = old.base.map((x, j) => x + old.dir[j] * along),
        b = now.base.map((x, j) => x + now.dir[j] * along);
      let point = a.map((x, j) => lerp(x, b[j], phase));
      if (track.course?.city && sw.time > 0.025 && City.strikeWalker(point, sw)) {
        sw.hit = true;
        return;
      }
      if (track.course?.city && City.strikeHelicopter(point, sw)) {
        sw.hit = true;
        return;
      }
      for (let t of cars) {
        let h = carSurface(t, point[0] - t.X, -point[2] - t.d, point[1], 0.045);
        if (h) {
          sw.hit = true;
          if (t.cruiser || race.foot) {
            const j = (sw.bat ? 4300 : 2600) * (1 + (sw.charge || 0));
            dent(
              t,
              point[0] - t.X,
              -point[2] - t.d,
              point[1] - carHeight(t),
              -h.nx,
              -h.nz,
              -h.ny,
              j,
              0,
              results.self
            );
            t.VX -= (h.nx * j) / t.mass;
            t.v -= (h.nz * j) / t.mass;
            stunCar(t, j);
            noticeText(t.cruiser ? 'PATROL CAR HIT' : 'CAR HIT');
          } else noticeText(sw.bat ? 'BAT BLOCKED' : 'BLADE BLOCKED');
          return;
        }
      }
      for (let r of targets) {
        let q = r.body,
          pts = q.doll.points;
        for (let idx of [1, 2, 0]) {
          let B = pts[idx];
          if (Math.hypot(...point.map((x, j) => x - B.pos[j])) > B.radius + 0.22) continue;
          let v = b.map((x, j) => (x - a[j]) / dt - B.vel[j]),
            speed = Math.hypot(...v);
          if (speed < 2) continue;
          let direction = norm(v),
            impulse = Math.min(180, speed * (sw.bat ? 4.5 : 1.8) * (1 + (sw.charge || 0)));
          for (let j = 0; j < 3; j++) {
            B.vel[j] += direction[j] * impulse * B.inv;
            playerBody().doll.points[sw.side < 0 ? 5 : 11].vel[j] -= (direction[j] * impulse) / 3;
          }
          weaponImpact(r, idx, impulse, direction, sw);
          sw.hit = true;
          noticeText(sw.bat ? 'BAT IMPACT' : 'MACHETE IMPACT');
          return;
        }
        for (let root of [3, 9]) {
          if (q.separated?.[root] || q.separated?.[root + 1]) continue;
          for (let i of [root, root + 1]) {
            let A = pts[i],
              B = pts[i + 1];
            let start = A.pos.map((x, j) => lerp(A.old?.[j] ?? x, x, phase));
            let edge = B.pos.map((x, j) => lerp(B.old?.[j] ?? x, x, phase) - start[j]);
            let rel = point.map((x, j) => x - start[j]),
              u = clamp(dot(rel, edge) / (dot(edge, edge) || 1), 0, 1);
            if (Math.hypot(...rel.map((x, j) => x - u * edge[j])) > 0.045 + lerp(A.radius, B.radius, u))
              continue;
            let v = b.map((x, j) => (x - a[j]) / dt - lerp(A.vel[j], B.vel[j], u));
            let cutting = v.map((x, j) => x - now.dir[j] * dot(v, now.dir)),
              speed = Math.hypot(...cutting);
            if (speed < 2) continue;
            let direction = norm(cutting),
              impulse = (speed / (1 / 0.95 + B.inv)) * (sw.bat ? 1.8 + 1.8 * (sw.charge || 0) : 1);
            for (let j = 0; j < 3; j++) {
              B.vel[j] += direction[j] * impulse * B.inv;
              playerBody().doll.points[sw.side < 0 ? 5 : 11].vel[j] -= (direction[j] * impulse) / 3;
            }
            sw.hit = true;
            r.flinch = 0.23;
            if (!sw.bat && i === root + 1 && 0.5 * impulse * speed >= 30) {
              separateForearm(q, root);
              let grip = q.joints.find((g) => g.index === root + 2);
              grip.disabled = true;
              if (r.swing?.side === (root === 3 ? -1 : 1)) r.swing = null;
              bloodSpray(q, root + 1, speed, direction, true);
              noticeText(r.name + (root === 3 ? '  LEFT GRIP LOST' : '  RIGHT GRIP LOST'));
            } else {
              weaponImpact(r, i, impulse, direction, sw);
              noticeText(sw.bat ? 'BAT HIT' : 'GLANCING HIT');
            }
            return;
          }
        }
      }
    }
}
function footContact() {
  const sw = race.p.swing;
  if (!sw || sw.blade || sw.hit || sw.time < 0.04 || sw.time > 0.19) return;
  const hand = race.foot.body.doll.points[sw.side < 0 ? 5 : 11],
    point = hand.pos;
  if (track.course?.city && City.strikeWalker(point, sw)) {
    sw.hit = true;
    return;
  }
  for (const t of race.traffic) {
    const dx = point[0] - t.X,
      dd = -point[2] - t.d;
    if (Math.abs(dd) > 3 || Math.abs(dx) > 3) continue;
    const h = carSurface(t, dx, dd, point[1], 0.105);
    if (!h) continue;
    sw.hit = true;
    dent(t, dx, dd, point[1] - carHeight(t), -h.nx, -h.nz, -h.ny, 1020 * (1 + sw.charge), 0, results.self);
    impactVoice('metal', 0.55, 0);
    return;
  }
}
function barAuthority(r, request) {
  let side = request < 0 ? 5 : 11;
  let hands = r.body?.joints;
  if (!hands) return 1;
  let held = (i) => {
    let g = hands.find((x) => x.index === i);
    return g && !g.disabled && !g.free && r.body.doll.points[i].pin ? 1 : 0;
  };
  // Pushing through the inside grip and pulling through the opposite grip.
  return 0.12 + 0.63 * held(side) + 0.25 * held(side === 5 ? 11 : 5);
}
function combatControl(r, request) {
  return barAuthority(r, request) * (r.body?.hanging ? 0.6 : 1) * (r.stun > 0 ? 0.55 : 1);
}
// A short glove crack over a falling low note. Build once, outside the hit path.
function makeGloveSound(ctx) {
  const rate = ctx.sampleRate,
    b = ctx.createBuffer(1, Math.ceil(rate * 0.16), rate),
    samples = b.getChannelData(0);
  let phase = 0,
    seed = 42,
    prev = 0,
    soft = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * (70 + 135 * Math.exp(-t * 58))) / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    soft += (noise - soft) * (1 - Math.exp(-26000 / rate));
    const crack = (soft - prev) * 0.64 * Math.exp(-t * 145) + soft * 0.37 * Math.exp(-t * 53);
    prev = soft;
    samples[i] =
      Math.tanh((Math.sin(phase) * 0.86 * Math.exp(-t * 34) + crack) * 1.45) *
      Math.min(1, t * 4000, (0.16 - t) * 150);
  }
  return b;
}
function gloveHit(point, velocity, sw, impulse) {
  const strength = clamp(impulse / 60, 0.15, 1);
  if (race.sound && race.mode === 'race') {
    if (!audio || audio.state !== 'running') audioInit();
    if (race.sound && audio && mix && impactBuffers.glove) {
      const src = audio.createBufferSource(),
        gain = audio.createGain();
      src.buffer = impactBuffers.glove;
      src.playbackRate.value = 1.14 - 0.28 * strength;
      gain.gain.value = 0.56 + 0.42 * strength;
      src.connect(gain);
      gain.connect(mix);
      src.onended = () => {
        src.disconnect();
        gain.disconnect();
      };
      src.start();
    }
  }
  // Carry a little of the contact velocity so the flecks read at speed.
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4 + sw.side * 0.42,
      life = 0.115 + i * 0.013;
    race.particles.push({
      gloveDust: true,
      x: point[0],
      y: point[1],
      z: point[2],
      dx: velocity[0] * 0.74 + Math.cos(a) * 1.45,
      dy: velocity[1] * 0.45 + 0.9 + Math.sin(a) * 1.35,
      dz: velocity[2] * 0.74 + Math.sin(a * 2) * 1.1,
      size: (0.033 + 0.018 * strength) * (1 + i * 0.1),
      life,
      max: life,
    });
  }
}
function fist(r, other) {
  const attacker = r === race.p ? playerBody() : r.body;
  const onFoot = r === race.p && race.foot;
  let sw = r.swing;
  if (
    !sw ||
    sw.blade ||
    sw.hit ||
    sw.time < 0.029 ||
    sw.time > 0.19 ||
    !attacker ||
    !other.body ||
    other.dead ||
    Math.abs((onFoot ? race.foot.d : r.d) - other.d) > 2.3
  )
    return;
  let glove = attacker.doll.points[sw.side < 0 ? 5 : 11],
    elbow = attacker.doll.points[sw.side < 0 ? 4 : 10];
  // Sweep to the front of the knuckles as the forearm extends.
  function tip(a, b) {
    let dir = norm(a.map((v, k) => v - b[k]));
    return a.map((v, k) => v + (r.police ? 0.52 : 0.074) * dir[k]);
  }
  let hand = sw.elbow
    ? { pos: elbow.pos, old: elbow.old || elbow.pos, vel: elbow.vel }
    : {
        pos: tip(glove.pos, elbow.pos),
        old: tip(glove.old || glove.pos, elbow.old || elbow.pos),
        vel: glove.vel,
      };
  for (let i of [2, 1, 3, 9, 4, 10, 5, 11, 0, 6, 12, 7, 13, 8, 14]) {
    let n = other.body.doll.points[i];
    if (n.island) continue;
    let delta = n.pos.map((v, j) => v - hand.pos[j]);
    let start = (n.old || n.pos).map((v, j) => v - (hand.old || hand.pos)[j]),
      step = delta.map((v, j) => v - start[j]);
    let fraction = clamp(-dot(start, step) / (dot(step, step) || 1), 0, 1);
    delta = start.map((v, j) => v + step[j] * fraction);
    // Sweep the glove against both joint spheres and the padded space between them.
    let d = Math.hypot(...delta),
      limit = n.radius + 0.17;
    let partner = { 1: 2, 3: 4, 9: 10, 4: 5, 10: 11, 6: 7, 12: 13 }[i];
    if (partner !== undefined && !other.body.doll.points[partner].island) {
      let end = other.body.doll.points[partner];
      for (let t of [0, 0.5, 1]) {
        let rel = n.pos.map((v, j) => lerp(n.old?.[j] ?? v, v, t) - lerp(hand.old[j], hand.pos[j], t));
        let edge = end.pos.map(
          (v, j) => lerp(end.old?.[j] ?? v, v, t) - lerp(n.old?.[j] ?? n.pos[j], n.pos[j], t)
        );
        let along = clamp(-dot(rel, edge) / (dot(edge, edge) || 1), 0, 1);
        let diff = rel.map((v, j) => v + along * edge[j]),
          gap = Math.hypot(...diff);
        let rad = 0.17 + lerp(n.radius, end.radius, along);
        if (gap - rad < d - limit) {
          d = gap;
          delta = diff;
          limit = rad;
          start = diff;
        }
      }
    }
    if (d > limit || d < 0.001) continue;
    let normal = Math.hypot(...start) > d ? norm(start) : norm(delta),
      speed = dot(
        normal,
        hand.vel.map((v, j) => v - n.vel[j])
      );
    if (speed < 0.55) continue;
    if ([4, 5, 10, 11].includes(i) && sw.time < 0.105 && speed < 5) continue;
    // Include the striking forearm and the shoulder behind the fist.
    let extension = hand.pos.map((x, j) => x - attacker.doll.points[sw.side < 0 ? 3 : 9].pos[j]);
    let alignment = clamp(dot(normal, norm(extension)), 0, 1);
    // An elbow braces against the upper arm. Direct part of its contact
    // impulse outwards only when the elbow is driving into that side.
    if (sw.elbow) {
      const heading = r.heading ?? -yaw(r.d),
        axis = [sw.side * Math.cos(heading), 0, sw.side * Math.sin(heading)];
      const outward = dot(
        axis,
        hand.vel.map((v, j) => v - n.vel[j])
      );
      if (outward > 0 && dot(normal, axis) > 0) {
        const bias = 0.55 * clamp(outward / (speed + 0.01), 0, 1);
        normal = norm(normal.map((v, j) => v + bias * axis[j]));
      }
    }
    let effective = 2.8 + 1.9 * alignment + (sw.elbow ? 1.6 : 0);
    let power = sw.charge ? 2.3 + 1.7 * sw.charge : sw.elbow ? 1.02 : sw.finisher ? 1.85 : 1;
    let impulse = Math.min(46 * power, ((1.12 * speed) / (1 / effective + 1 / 10)) * power);
    sw.hit = true;
    sw.impulse = impulse;
    gloveHit(
      hand.pos.map((v, k) => lerp(hand.old[k], v, fraction) + normal[k] * 0.12),
      n.vel,
      sw,
      impulse
    );
    for (let j = 0; j < 3; j++) {
      hand.vel[j] -= (normal[j] * impulse) / effective;
      n.vel[j] += (normal[j] * impulse) / Math.max(2, 1 / n.inv);
    }
    let direction = sw.side;
    if (![5, 11, 8, 14].includes(i)) bloodSpray(other.body, i, speed, normal, false, true);
    const result = strikeLoad(other, i, impulse, normal, direction);

    other.flinch = 0.25 + (0.52 * impulse) / 42;
    other.looseHand = -1;
    other.kickRate = direction * clamp(impulse * 0.52, 5, 14);
    other.kick = direction * 0.13;
    for (let j of [1, 2, 3, 9]) {
      let part = other.body.doll.points[j],
        scale = j === 2 ? 0.23 : 0.16;
      for (let axis = 0; axis < 3; axis++) part.vel[axis] += normal[axis] * impulse * scale;
    }
    // A blow deflects the arm through its velocity. The motor keeps driving the strike.
    if (other === race.activeFighter && !other.replied && other.health > 45) {
      other.replied = true;
      speak(other, other.name === 'VIPER' ? 'Alright, that one hurt.' : 'Lucky shot. My turn.');
    }
    const heading = other.heading ?? -yaw(other.d);
    const lateral = dot(normal, [Math.cos(heading), 0, Math.sin(heading)]) * impulse;
    const shove = clamp(lateral / (sw.elbow ? 28 : 38), -2.8, 2.8);
    other.side = (other.side || 0) + shove;
    other.spinRate = (other.spinRate || 0) + clamp(lateral / 95, -0.95, 0.95);
    other.leanV = (other.leanV || 0) - clamp(lateral / 13, -4.2, 4.2);
    other.stun = Math.max(other.stun || 0, Math.min(0.5, impulse / 90));
    if (!onFoot)
      r.side =
        (r.side || 0) -
        (dot(normal, [Math.cos(r.heading || 0), 0, Math.sin(r.heading || 0)]) * impulse) /
          (sw.elbow ? 59 : 80);
    let damage = Math.min(33, clamp((i === 2 ? 55 : 48) * Math.tanh(speed / 19) * power, 3, 45 * power));
    other.health = Math.max(1, other.health - damage);
    if (result.fall) {
      creditDown(other, statsFor(r));
      eject(other, direction);
      if (other !== race.p) {
        other.dead = true;
        race.knockouts++;
        noticeText(other.name + ' UNSEATED!');
      }
      return;
    }
    if (other === race.p) {
      race.crash = 0.22;
      noticeText(r.name + ' STRIKES!');
    } else {
      noticeText(
        (result.label || (sw.elbow ? 'ELBOW' : sw.finisher ? 'COMBO PUNCH' : 'HIT')) +
          '  ' +
          Math.round(damage)
      );
      race.p.nitro = Math.min(100, race.p.nitro + 8);
    }
    return;
  }
}
// Paired muscle forces pull the knees up and shield the helmet without anchoring to the world.

// Contact cooldown prevents continuous scraping damage. Individually timed shots count separately.
function hit(dmg, t, slow = 1, impulse = 0, directShot = false) {
  if (race.wreck || (!directShot && race.hitCooldown > 0) || race.mode !== 'race') return;
  if (race.driven) {
    race.driven.damage = Math.min(1, race.driven.damage + (dmg * 9) / 1000);
    race.driven.v *= slow;
    race.driven.VX = race.driven.VX * slow + impulse;
    race.hitCooldown = 0.65;
    race.crash = 0.22;
    noticeText(t);
    return;
  }
  race.p.health = Math.max(0, race.p.health - dmg);
  race.p.speed *= slow;
  race.p.vx += impulse;
  race.p.side += impulse;
  race.p.spinRate += impulse * 0.06;
  race.hitCooldown = 0.65;
  race.crash = 0.22;
  race.p.susp = 0.07;
  crashAudio(clamp(dmg * 0.07, 0.35, 1));
  noticeText(t);
  $('flash').style.opacity = '.24';
  setTimeout(() => ($('flash').style.opacity = '0'), 130);
}
function beginStrike(side) {
  if (side === -1 && race.p.grenade) {
    tossGrenade();
    return;
  }
  if (race.mode !== 'race' || race.driven || changingSeat() || race.wreck) return;
  if (race.foot && race.p.gun) {
    race.p.gun = false;
    syncPistol();
  }
  race.p.chargeSide = side;
  race.p.chargeStart = race.elapsed;
}
function endStrike(side) {
  if (race.p.chargeSide !== side) return;
  let duration = race.elapsed - race.p.chargeStart;
  race.p.chargeSide = 0;
  punch(side, duration >= 0.35 ? clamp(duration / 0.9, 0.4, 1) : 0);
}
// Check current body colliders at the start of the swing, including queued swings.
// Bike overlap and the extra reach used by the fist sweep do not count.
function touchingMountedRider(side) {
  const self = playerBody()?.doll?.points;
  if (!self || race.foot || race.driven || race.wreck) return false;
  const base = self[0].pos,
    c = Math.cos(race.p.heading),
    s = Math.sin(race.p.heading);
  const root = side < 0 ? 3 : 9;
  if (self[root].island || self[root + 1].island) return false;
  for (const r of race.rivals) {
    const target = r.body?.doll?.points;
    if (!target || r.dead || r.debris || r.waiting || r.pedestrian) continue;
    const pelvis = target[0].pos;
    if (side * ((pelvis[0] - base[0]) * c + (pelvis[2] - base[2]) * s) <= 0) continue;
    for (let i = 0; i < 15; i++) {
      if (i >= 3 && i < 9 !== side < 0) continue;
      const a = self[i];
      if (!a || a.island) continue;
      for (let j = 0; j < 15; j++) {
        const b = target[j];
        if (!b || b.island) continue;
        const x = a.pos[0] - b.pos[0],
          y = a.pos[1] - b.pos[1],
          z = a.pos[2] - b.pos[2];
        if (x * x + y * y + z * z <= (a.radius + b.radius) ** 2) return true;
      }
    }
  }
  return false;
}
function punch(side, charge = 0) {
  if (race.wreck || race.mode !== 'race') return;
  let hand = playerBody()?.doll.points[side < 0 ? 5 : 11];
  if (hand?.island) return;
  if (race.p.swing) {
    race.p.nextPunch = side;
    race.p.nextCharge = charge;
    return;
  }
  if (!race.p.machete && !race.p.bat) {
    race.p.comboStep =
      race.elapsed - (race.p.comboTime ?? -99) > 1.1 ? 0 : ((race.p.comboStep ?? -1) + 1) % 3;
    race.p.comboTime = race.elapsed;
  }
  race.p.swing = {
    side,
    time: 0,
    hit: false,
    blade: !!(race.p.machete || race.p.bat),
    bat: !!race.p.bat,
    charge,
    elbow:
      !race.foot &&
      !charge &&
      !race.p.machete &&
      !race.p.bat &&
      race.p.comboStep < 2 &&
      touchingMountedRider(side),
    finisher: !!charge || (!race.p.machete && race.p.comboStep === 2),
  };
  race.p.attackSide = side;
  race.p.attackTimer = 0.265;
  if (race.foot && track.course?.city && race.p.swing.blade) race.p.swing.low = City.lowTarget(race.foot);
}

export {
  advanceSwing,
  beginStrike,
  bladeDraw,
  bladePose,
  bladeStep,
  challenge,
  combatControl,
  endStrike,
  fist,
  footContact,
  gloveHit,
  hit,
  makeGloveSound,
  mounted,
  speak,
  strikeLoad,
};
