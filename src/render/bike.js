import { drawBuild } from '../garage/model.js';
import { City } from '../world/city.js';
import { graphics, race, track } from '../state.js';
import { I, PI, clamp, cross, dot, lerp, model, mul, norm } from '../math.js';
import { ball, box, cyl, draw, mesh, part, rod } from './mesh.js';
import { center, roadPitch, terrain, yaw } from '../world/terrain.js';
import { bladeDraw, mounted } from '../race/combat.js';
import { dollDraw } from './rider.js';
import { flipPivot } from '../physics/suspension.js';
import { changingSeat } from '../race/walking.js';
import { profilePass } from './profiling.js';

function balanceLeg(hip, knee, foot, base, side, t) {
  const diff = (a, b) => a.map((v, i) => v - b[i]);
  const len = (a) => Math.hypot(...a);
  const upper = diff(knee, hip),
    lower = diff(foot, knee);
  const a = len(upper),
    b = len(lower);
  if (a < 0.01 || b < 0.01) return [knee, foot];
  const reach = a + b;
  const goal = hip.map(
    (v, i) => v + reach * (side * 0.59 * base[i] - 0.75 * base[i + 4] - 0.23 * base[i + 8])
  );
  const span = diff(
    foot.map((v, i) => lerp(v, goal[i], t)),
    hip
  );
  const d = clamp(len(span), Math.abs(a - b) + 0.001, reach * 0.986);
  const axis = norm(span),
    along = (a * a - b * b + d * d) / (2 * d);
  const height = Math.sqrt(Math.max(0, a * a - along * along));
  const pole = upper.map((v, i) => lerp(v, -base[i + 8] + side * 0.16 * base[i], t));
  const dir = norm(pole.map((v, i) => v - axis[i] * dot(pole, axis)));
  return [hip.map((v, i) => v + axis[i] * along + dir[i] * height), hip.map((v, i) => v + axis[i] * d)];
}
function bike(r, isPlayer = false) {
  if (graphics.capture) return bikeRaw(r, isPlayer);
  return profilePass(
    (graphics.shadowPass ? 'shadow.' : 'main.') + (r.debris ? 'wreckBikes' : 'mountedBikes'),
    bikeRaw,
    r,
    isPlayer
  );
}
function bikeRaw(r, isPlayer = false) {
  if (r.debris) {
    for (let q of r.debris) {
      if (q.doll) {
        dollDraw(q);
        continue;
      }
      let transform = mul(model(q.x, q.y, q.z), q.rot || I);
      let rotations = {};
      for (let part of q.parts) {
        let tyre = q.tyres?.[part.mount];
        if (tyre && !rotations[part.mount]) {
          let [x, y, z] = tyre.hub,
            c = Math.cos(tyre.angle),
            s = Math.sin(tyre.angle),
            axis = tyre.axis;
          let R = model(x, y, z);
          for (let i = 0; i < 3; i++) {
            let unit = [0, 0, 0];
            unit[i] = 1;
            let t = cross(axis, unit);
            for (let k = 0; k < 3; k++) R[4 * i + k] = unit[k] * c + s * t[k] + axis[i] * axis[k] * (1 - c);
          }
          rotations[part.mount] = mul(transform, mul(R, model(-x, -y, -z)));
        }
        draw(part.g, mul(rotations[part.mount] || transform, part.m), part.col);
      }
    }
    return;
  }
  let worldX = center(r.d) + r.x,
    z = -r.d,
    lean = r.lean || 0,
    ground = terrain(r.d, r.x),
    altitude = r.alt ?? ground,
    turn = isPlayer ? -r.heading : -(r.heading ?? -yaw(r.d)),
    pitch = r.pitch ?? roadPitch(r.d);
  if (r.dead && r.d < 0) return;
  let fall = r.fallAngle || 0,
    base = model(worldX, altitude, z, 1, 1, 1, turn, lean + fall, pitch);
  flipPivot(base, r);
  let air = Math.max(0, altitude - ground);
  if (r.police) City.drawOfficer(base, r);
  const chassis = r.build ? base : stockBike(r, isPlayer, base);
  if (r.build) drawBuild(r, base, graphics, mesh, draw, isPlayer && !race.driven && race.boosting);
  if (r.waiting || (isPlayer && race.foot)) {
    if (!graphics.capture) {
      rod(base, '313944', [-0.16, 0.52, 0.26], [-0.46, 0.035, 0.41], 0.028);
      if (isPlayer && !race.driven) {
        dollDraw(race.foot.body);
        if (!changingSeat()) bladeDraw();
      }
    }
    return;
  }
  if (!r.body) mounted(r, 0);
  if (!graphics.capture) {
    // Cosmetic balance dab: never move physical attachment targets.
    if (isPlayer && r.grounded && !race.wreck && r.body.doll.player) {
      let amount = Math.abs(r.balanceDab || 0);
      let k = Math.sign(r.balanceDab || 0),
        i = k < 0 ? 7 : 13;
      let pts = r.body.doll.points;
      if (amount > 0 && pts[i + 1].pin && !r.body.separated?.[i]) {
        let knee = pts[i].pos,
          foot = pts[i + 1].pos;
        [pts[i].pos, pts[i + 1].pos] = balanceLeg(pts[i - 1].pos, knee, foot, base, k, amount);
        try {
          dollDraw(r.body);
        } finally {
          pts[i].pos = knee;
          pts[i + 1].pos = foot;
        }
      } else dollDraw(r.body);
    } else dollDraw(r.body);
    if (isPlayer) bladeDraw();
  }
  if (!r.build && isPlayer && !race.driven && race.boosting && !graphics.capture) {
    ball(chassis, 'ff7534', 0.31, 0.4, 1.0, 0.11, 0.1, 0.3);
    ball(chassis, 'f5ce65', 0.31, 0.4, 0.96, 0.065, 0.062, 0.25);
  }
}

function stockBike(r, isPlayer, base) {
  // Artificial ground shadow meshes removed; real shadow map retained.
  let color = r.color,
    steel = (isPlayer && track.edition?.bike.trim) || 'a7b6b8',
    dark = '222a30',
    black = '20282c';
  const fd = r.crush?.fork || 0,
    rd = r.crush?.swingarm || 0,
    fx = 0.12 * (r.crush?.forkX || 0),
    rx = 0.1 * (r.crush?.swingarmX || 0);
  const fz = -0.83 + 0.2 * fd,
    rz = 0.77 - 0.16 * rd;
  let steering = (r.steer || 0) + fx,
    frontLift = r.frontTravel || 0,
    rearLift = r.rearTravel || 0;
  let front = mul(base, model(fx, 0.43 + frontLift, fz, 1, 1, 1, -steering)),
    rear = mul(base, model(rx, 0.43 + rearLift, rz));
  for (let [wheel, angle] of [
    [front, r.frontSpin || 0],
    [rear, r.rearSpin || 0],
  ]) {
    graphics.group = wheel === front ? 'frontwheel' : 'rearwheel';
    part(cyl, wheel, '222429', 0, 0, 0, 0.43, 0.235, 0.43, 0, PI / 2);
    part(cyl, wheel, 'a1aeb0', 0, 0, 0, 0.28, 0.25, 0.28, 0, PI / 2);
    part(cyl, wheel, '4a555b', 0, 0, 0, 0.12, 0.28, 0.12, 0, PI / 2);
    for (let j = 0; j < 4; j++) {
      let a = (j * PI) / 4 + angle;
      box(wheel, '3f4c53', 0.14, 0, 0, 0.018, 0.5, 0.052, 0, 0, a);
      box(wheel, '3f4c53', -0.14, 0, 0, 0.018, 0.5, 0.052, 0, 0, a);
    }
    for (let side of [-1, 1]) {
      let a = angle + PI * 0.3;
      box(
        wheel,
        'e4b34a',
        side * 0.135,
        Math.cos(a) * 0.25,
        Math.sin(a) * 0.25,
        0.018,
        0.065,
        0.045,
        0,
        0,
        a
      );
    }
    for (let j = 0; j < 10; j++) {
      let a = (j * PI) / 5 + angle;
      box(wheel, '31363a', 0, Math.cos(a) * 0.428, Math.sin(a) * 0.428, 0.19, 0.018, 0.028, 0, 0, a);
    }
  }
  graphics.group = 'swingarm';
  for (let side of [-1, 1]) {
    graphics.group = side < 0 ? 'swingL' : 'swingR';
    const joint = [side * 0.12 + rx * 0.5, 0.54 + 0.12 * rd, 0.48];
    rod(base, steel, [side * 0.12 + rx, 0.43 + rearLift, rz], joint, 0.065);
    rod(base, steel, joint, [side * 0.12, 0.65, 0.18], 0.065);
  }
  graphics.group = 'frame';
  let transfer = isPlayer ? 0 : r.transfer || 0,
    dive = Math.max(0, -transfer) * 0.042;
  const chassis = mul(
    base,
    mul(
      model(
        0,
        0.64 - r.susp - dive,
        0,
        1,
        1,
        1,
        0,
        0,
        isPlayer ? 0 : transfer * 0.155 + (frontLift - rearLift) / 1.6
      ),
      model(0, -0.64, 0)
    )
  );
  for (let side of [-1, 1]) {
    let top = [side * 0.13, 1.04, -0.43],
      end = [side * 0.13 + fx, 0.43 + frontLift, fz];
    graphics.group = side < 0 ? 'forkL' : 'forkR';
    top[1] += transfer * 0.13 - r.susp;
    const kink = [side * 0.13 + fx * 0.65, (end[1] + top[1]) * 0.5, (end[2] + top[2]) * 0.5 - 0.13 * fd];
    rod(base, 'dce8ed', end, kink, 0.037);
    rod(base, 'dce8ed', kink, top, 0.037);
    let along = (a, b, t) => a.map((v, k) => lerp(v, b[k], t));
    rod(base, 'ca812a', top, along(top, end, 0.32 / Math.hypot(...end.map((v, k) => v - top[k]))), 0.057);
    graphics.group = side < 0 ? 'swingL' : 'swingR';
    let lower = [side * 0.19 + rx, 0.43 + rearLift, rz],
      upper = [side * 0.19, 0.91 - transfer * 0.11 - r.susp, 0.42];
    rod(base, 'bccad1', lower, upper, 0.029);
    if (isPlayer)
      for (let j = 0; j < 8; j++)
        rod(base, 'ffaf28', along(lower, upper, 0.1 + j * 0.1), along(lower, upper, 0.15 + j * 0.1), 0.062);
    else rod(base, 'dc8a30', lower, upper, 0.051);
  }
  graphics.group = 'frame';
  // The steering head and subframe stay with the engine after panels leave.
  rod(chassis, steel, [-0.15, 1.04, -0.43], [0.15, 1.04, -0.43], 0.048);
  rod(chassis, steel, [-0.19, 0.91, 0.42], [0.19, 0.91, 0.42], 0.035);
  for (const side of [-1, 1]) {
    rod(chassis, dark, [side * 0.13, 1.04, -0.43], [side * 0.15, 0.62, -0.14], 0.052);
    rod(chassis, dark, [side * 0.19, 0.91, 0.42], [side * 0.14, 0.59, 0.16], 0.045);
    rod(chassis, dark, [side * 0.19, 0.91, 0.42], [side * 0.13, 0.84, 0.86], 0.035);
  }
  rod(chassis, steel, [0.17, 0.49, 0.15], [0.31, 0.41, 0.36], 0.032);
  box(chassis, dark, 0, 0.64, 0.04, 0.43, 0.35, 0.57);
  box(chassis, steel, 0, 0.47, 0.02, 0.42, 0.28, 0.48);
  for (let j = -1; j <= 1; j++) box(chassis, '4c5760', 0, 0.42 + j * 0.08, 0.02, 0.46, 0.035, 0.5);
  graphics.group = 'tank';
  ball(chassis, color, 0, 0.91, -0.27, 0.31, 0.27, 0.52);
  graphics.group = 'seat';
  box(chassis, color, 0, 0.88, 0.52, 0.43, 0.17, 0.75);
  box(chassis, '1e2528', 0, 1.01, 0.33, 0.38, 0.11, 0.49);
  if (!r.lost?.frontguard) {
    graphics.group = 'frontguard';
    ball(chassis, color, fx, 0.74 + frontLift, fz, 0.29, 0.12, 0.43 - 0.13 * fd);
  }
  if (!r.lost?.rearguard) {
    graphics.group = 'rearguard';
    ball(chassis, color, rx, 0.71 + rearLift, rz, 0.27, 0.105, 0.35 - 0.1 * rd);
  }
  if (!r.lost?.nose) {
    graphics.group = 'nose';
    rod(chassis, dark, [0, 1.04, -0.43], [0, 1.06, -0.6], 0.035);
    rod(chassis, dark, [0, 0.91, -0.705], [0, 1.06, -0.6], 0.04);
    box(chassis, '1f2e38', 0, 1.06, -0.6, 0.42, 0.26, 0.13, 0, 0, -0.16);
    box(chassis, 'eaeed7', 0, 0.91, -0.705, 0.28, 0.13, 0.045);
  }
  if (!r.lost?.tail) {
    graphics.group = 'tail';
    rod(chassis, dark, [0, 0.78, 0.92], [0, 0.93, 0.9], 0.034);
    box(chassis, 'ea4a33', 0, 0.93, 0.9, 0.26, 0.1, 0.045);
    box(chassis, 'eeeedf', 0, 0.78, 0.92, 0.23, 0.1, 0.025);
  }
  if (!r.lost?.exhaust) {
    graphics.group = 'exhaust';
    box(chassis, '40484b', 0.31, 0.39, 0.46, 0.16, 0.14, 0.7);
    box(chassis, 'b6bcba', 0.31, 0.39, 0.77, 0.17, 0.15, 0.12);
  }
  graphics.group = 'handlebar';
  rod(front, steel, [0, 0.56, 0.36], [0, 0.73, 0.29], 0.045);
  rod(front, steel, [-0.37, 0.73, 0.29], [0.37, 0.73, 0.29], 0.04);
  return chassis;
}

export { bike };
