// Flow. SI units. Generalized coordinates are yaw around gravity, bank
// about the course tangent, and pitch about the banked axle. Keep their
// continuous rates across takeoff. There is no inverse Euler extraction.
import { clamp, lerp } from '../math.js';

const wheel = 0.43,
  inertia = 1.8,
  pivot = 0.94;
function chassis(build) {
  const mass = build?.mass ?? 245;
  const ratio = mass / 245;
  // The chassis, wheels and rider don't all stretch with the wheelbase.
  const spread = 0.62 + 0.38 * ((build?.wheelbase ?? 1.6) / 1.6) ** 2;
  return {
    mass,
    weight: 9.81 * mass,
    pitchInertia: 134 * ratio * spread,
    yawInertia: 145 * ratio * spread,
    rollInertia: 86 * ratio,
    front: {},
    rear: {},
  };
}
const slow = (w, impulse) => Math.sign(w) * Math.max(0, Math.abs(w) - impulse);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const fraction = (x) => clamp(x, 0, 1);

// Each sample writes the inward unit normal and signed hub-to-surface gap.
// Separate the two sides of a ledge so its vertical face isn't a launch ramp.
export function surfaceNormal(height, x, d, y, out) {
  const h = height(x, d, y),
    e = 0.14;
  const diff = (a, b) =>
    Math.abs(a - b) < 0.65
      ? (a - b) / (2 * e)
      : Math.abs(a - h) < 0.32
        ? (a - h) / e
        : Math.abs(b - h) < 0.32
          ? (h - b) / e
          : 0;
  const dx = diff(height(x + e, d, y), height(x - e, d, y)),
    dd = diff(height(x, d + e, y), height(x, d - e, y));
  const norm = 1 / Math.sqrt(1 + dx * dx + dd * dd);
  out.nx = -dx * norm;
  out.nd = -dd * norm;
  out.ny = norm;
  out.gap = (y - h) * norm;
}

function fork(p, q, body, arm, share, front, dt, sample) {
  const { sp, cp, sl, cl, s, c, vx, vd, mass, weight, yawInertia, pitchInertia } = body;
  // Wheel patch at full ride height. Derivatives of the same orientation
  // basis used by the renderer give the velocity at this point (v + ω × r).
  const along = arm * cp + pivot * sp,
    below = pivot * cp - arm * sp;
  const lateral = sl * below,
    vertical = -cl * below;
  const ax = along * s + lateral * c,
    ad = along * c - lateral * s;
  const x = p.worldX + ax,
    d = p.d + ad,
    y = p.alt + pivot + vertical;
  sample(x, d, y, q);
  const { nx, ny, nd } = q;
  const va = below * p.pitchRate - lateral * p.spinRate;
  const vr = along * p.spinRate + cl * below * p.leanV - sl * along * p.pitchRate;
  const ux = vx + va * s + vr * c,
    ud = vd + va * c - vr * s;
  const uy = p.vy + along * cl * p.pitchRate + sl * below * p.leanV;
  const closing = -(nx * ux + nd * ud + ny * uy);
  const compression = -q.gap;
  const deep = fraction((compression - 0.04) / 0.13);
  const spring = weight * share + compression * 16500 + Math.max(0, compression - 0.115) * 108000;
  const damper = closing * (closing > 0 ? 1510 + deep * 5190 : 1170 + deep * 5400);
  const extension = fraction((compression + 0.115) / 0.045);
  const facing = ny * cl * cp - (nx * s + nd * c) * sp - (nx * c - nd * s) * sl * cp;
  // Implicit bump stop. Absorb the closing impulse before a tyre can
  // tunnel through its full travel in one fixed tick.
  const compressionBudget = Math.max(0, 0.14 - compression);
  const effectiveMass = 1 / (1 / mass + (arm * arm) / pitchInertia);
  const impact = (effectiveMass * (closing * 1.06 - compressionBudget / dt)) / dt;
  let load =
    facing <= 0
      ? 0
      : Math.max(
          impact,
          extension * clamp(spring + damper + Math.max(0, compression - 0.17) * 280000, 0, 75000)
        );
  if (q.wall && facing > 0) {
    // An analytic cylindrical wall resolves each wheel's next normal
    // velocity as a unilateral contact. A conventional vertical spring
    // would unload sideways at the lip and kick the bike into the bowl.
    const alongWall = Math.hypot(nx, nd);
    const tangent = (ny * (ux * nx + ud * nd)) / Math.max(1e-6, alongWall) - uy * alongWall;
    const curve = ny > 0 ? (tangent * tangent) / q.wall : 0;
    const bias = compression < 0 ? compression : Math.min(0.04, compression * 0.18);
    load = Math.max(0, effectiveMass * ((closing + bias / dt) / dt + 9.81 * ny + curve * 0.5));
  }
  q.load = load;
  q.closing = closing;
  q.travel = clamp(compression, -0.115, 0.19);
  q.ax = ax;
  q.ad = ad;
  q.nose = cl * along * ny + (s * nx + c * nd) * below - (c * nx - s * nd) * sl * along;

  // Project the rolling direction onto the terrain. The cross product is
  // the sideways direction even on a bank or on the vertical part of a bowl.
  const ca = front ? Math.cos(p.steer) : 1,
    sa = front ? Math.sin(p.steer) : 0;
  const long = cp * ca,
    side = cl * sa - sl * sp * ca;
  let tx = long * s + side * c,
    td = long * c - side * s,
    ty = cl * sp * ca + sl * sa;
  const dot = tx * nx + td * nd + ty * ny;
  tx -= nx * dot;
  td -= nd * dot;
  ty -= ny * dot;
  const inv = 1 / Math.sqrt(tx * tx + td * td + ty * ty + 1e-12);
  tx *= inv;
  td *= inv;
  ty *= inv;
  const rx = ny * td - nd * ty,
    rd = nx * ty - ny * tx,
    ry = nd * tx - nx * td;
  // A tyre with no contact has no road speed or sideways scrub. The
  // drive slip limiter can still compare the two wheel speeds in flight.
  const u = load ? tx * ux + td * ud + ty * uy : p.frontOmega * wheel,
    v = load ? rx * ux + rd * ud + ry * uy : 0;
  q.angle = Math.atan2(v, Math.sqrt(u * u + 2.8 ** 2));
  q.along = u;
  const roll = front ? p.frontOmega : p.rearOmega;
  const slipSpeed = roll * wheel - u;
  const torque = !front
    ? body.drive * mass * wheel * fraction(1 - (Math.sign(body.drive) * slipSpeed) / 2.5)
    : 0;
  // Bias braking towards the loaded fork. Reserve more grip for cornering
  // at the lightly loaded rear when both brakes are requested.
  const brake = Math.min(body.brake * (front ? 900 : 478), load * body.grip * wheel * (front ? 0.78 : 0.46));
  const brakeStep = (brake * dt) / inertia;
  let omega = slow(roll + (torque * dt) / inertia, brakeStep);
  if (!front && !body.drive && !brake && load) omega *= Math.exp(-dt * 0.57);
  const slip = omega * wheel - u;
  q.slip = slipSpeed;
  // Rolling constraints are implicit impulses, so the contact doesn't
  // oscillate through zero at walking pace. Both forces spend the same grip.
  // Use the wheel's relative speed at contact. The free-wheel prediction
  // above includes this tick's motor impulse before the road has reacted.
  const slipEnergy = q.angle * q.angle + 0.013 * slipSpeed * slipSpeed;
  const smear = slipEnergy / (slipEnergy + 0.075);
  const loadScale = 1 / Math.sqrt(1 + Math.max(0, load / weight - 1) * 0.6);
  // Carcass shear relaxes as the contact patch rolls. Under combined
  // cornering and drive, a loaded rear tyre progressively loses purchase.
  const shear = load ? fraction(Math.abs(v) / 4.85) * fraction(Math.abs(q.angle) / 0.094) : 0;
  q.flex = lerp(q.flex || 0, shear, 1 - Math.exp(-dt * (shear > q.flex ? 0.7 : 4)));
  const scrub = Math.abs(v) / (Math.abs(v) + 4);
  const slide = fraction((q.flex - 0.48) / 0.42) * scrub;
  const mu = body.grip * (1 - 0.36 * smear) * loadScale * (1 - slide * (front ? 0.48 : 0.76));
  const capacity = mu * load;
  const fx0 = slip / (dt * ((wheel * wheel) / inertia + 1 / mass + 0.001));
  const lateralMax =
    (q.wall ? ny ** 2 : 1) * capacity * (front ? 1.48 + 1.55 * body.fast : 1.52 + 0.76 * body.fast);
  const stiffness = ((front ? 21400 : 23900) * body.grip) / 1.54 / Math.max(100, lateralMax);
  const squash = Math.min(lateralMax, Math.abs(v) / (dt * (1 / mass + (arm * arm) / yawInertia) * 1.8));
  const fy0 = clamp(-lateralMax * Math.tanh(stiffness * q.angle), -squash, squash);
  const fx = clamp(fx0, -capacity * 0.88, capacity * 0.9);
  const use = capacity ? fx / capacity : 0;
  const budget = lateralMax * Math.sqrt(Math.max(0, 1 - use * use));
  const fy = clamp(
    fy0 * Math.sqrt(Math.max(0, 1 - use * use)) * (1 - body.drift * 0.94) +
      body.drift * (front ? 1 : -1) * clamp(205 * p.bar - 40 * p.spinRate, -250, 250),
    -budget,
    budget
  );
  q.use = lateralMax ? Math.hypot(use, fy / lateralMax) : 0;
  q.fx = fx;
  q.fy = fy;
  q.x = nx * load + tx * fx + rx * fy;
  q.d = nd * load + td * fx + rd * fy;
  q.y = ny * load + ty * fx + ry * fy;
  q.omega = omega - (fx * wheel * dt) / inertia;
  q.yaw = arm * ((q.x - load * nx) * c - (q.d - load * nd) * s) * ny;
}

export function flowStep(p, dt, request, sample) {
  const body = (p.flow ??= chassis(p.build));
  const { mass, weight, pitchInertia, yawInertia, rollInertia } = body;
  const { front: f, rear: b } = body;
  const s = (body.s = Math.sin(p.heading)),
    c = (body.c = Math.cos(p.heading));
  const sp = (body.sp = Math.sin(p.pitch)),
    cp = (body.cp = Math.cos(p.pitch));
  body.sl = Math.sin(p.lean);
  body.cl = Math.cos(p.lean);
  const vx = (body.vx = s * p.speed + c * p.side),
    vd = (body.vd = c * p.speed - s * p.side);
  const v2 = vx * vx + vd * vd;
  const fast = (body.fast = v2 / (v2 + 19 * 19));
  const slipAngle = Math.abs(Math.atan2(p.side, p.speed));
  body.drift = fraction((slipAngle - 0.5) / 0.36) * fraction(Math.sqrt(v2) / 12);
  // Garage drive and brake ratings already include the mass ratio.
  body.brake = (request.brake * mass) / 245;
  body.grip = 1.63 * request.grip;
  // Soft clutch take-up through the low end of the power band.
  body.drive = request.drive * (0.7 + 0.3 * fast);
  const cmd = (body.command = clamp(request.turn, -1, 1));
  const rate = cmd * p.bar <= 0 ? 22 : 13 - 6 * fast;
  p.bar = lerp(p.bar, cmd, 1 - Math.exp(-dt * rate));
  const angleMax = 0.54 / (1 + v2 / 104) + 0.036;
  const caster =
    (1 - Math.abs(p.bar) * fraction(1 - (p.bar * p.side) / 6)) *
    clamp(Math.atan2(p.side, Math.hypot(p.speed, 7)), -0.54, 0.54);
  p.steer = p.bar * angleMax + 1.5 * caster * fraction(fast * 1.5);
  const frontArm = (p.build?.frontArm ?? 0.83) - 0.2 * (p.crush?.fork || 0);
  const rearArm = (p.build?.rearArm ?? 0.77) - 0.16 * (p.crush?.swingarm || 0);
  const distribution = rearArm / (frontArm + rearArm);
  fork(p, f, body, frontArm, distribution, true, dt, sample);
  fork(p, b, body, -rearArm, 1 - distribution, false, dt, sample);
  p.frontForce = f.fx;
  p.rearForce = b.fx;
  const rotorReaction = (f.omega + b.omega - p.frontOmega - p.rearOmega) * inertia;
  p.frontOmega = f.omega;
  p.rearOmega = b.omega;
  p.frontSpin = (p.frontSpin - f.omega * dt) % (Math.PI * 2);
  p.rearSpin = (p.rearSpin - b.omega * dt) % (Math.PI * 2);
  p.tireSlip = b.omega * wheel - b.along;
  p.frontLoad = p.patchF = f.load;
  p.rearLoad = p.patchR = b.load;
  p.frontTravel = f.travel;
  p.rearTravel = b.travel;
  const load = f.load + b.load;
  const support = fraction(load / weight),
    free = 1 - support;
  const speed = Math.sqrt(v2);
  const loss = dt * (support * request.resist + free * 0.00014 * v2);
  const coast = speed > 0 ? Math.min(1, loss / speed) : 0;
  body.dx = vx * (1 - coast) + (dt * (f.x + b.x)) / mass;
  body.dd = vd * (1 - coast) + (dt * (f.d + b.d)) / mass;
  p.normalAccel = (f.y + b.y) / mass - 9.81;
  p.vy += dt * p.normalAccel;
  p.alt += p.vy * dt;

  // No steering target imposed on the chassis. Caster, tyre scrub and the
  // rider's walking-speed effort on the bars are moments, not yaw resets.
  const slowTurn = 1 / (1 + v2 / 3);
  const damping = (142 + 600 * fast + Math.abs(p.spinRate) * 154) * support * (1 - 0.92 * body.drift);
  const airYaw = cmd * 12.8 - (0.24 + Math.abs(p.spinRate) * 0.24) * p.spinRate;
  const yaw = f.yaw + b.yaw + support * slowTurn * 250 * p.bar - damping * p.spinRate;
  p.spinRate += dt * (yaw / yawInertia + airYaw * free);
  p.heading += p.spinRate * dt;
  const lateral = (f.x + b.x) * c - (f.d + b.d) * s;
  const bank = Math.atan2(
    (f.nx * f.load + b.nx * b.load) * c - (f.nd * f.load + b.nd * b.load) * s,
    f.ny * f.load + b.ny * b.load + 0.01 * weight
  );
  const target = clamp(
    -0.18 * Math.atan2(lateral, weight) - 0.44 * p.bar * fraction(speed / 13) - 0.84 * bank * Math.max(0, cp),
    -1.12,
    1.12
  );
  p.rollTarget = lerp(p.rollTarget || 0, target, 1 - Math.exp(-dt * 13));
  const balance = clamp(rollInertia * (98 * wrap(p.rollTarget - p.lean) - 18 * p.leanV), -3400, 3400);
  body.balance = balance * support;
  const roll = request.roll || 0;
  p.balanceDelta = (dt * body.balance) / rollInertia;
  p.leanV +=
    p.balanceDelta +
    dt * free * (roll * 5 - (roll ? 0.4 : 3) * p.leanV - (roll ? 0 : 3.6 * Math.sin(p.lean)));
  p.lean = wrap(p.lean + p.leanV * dt);

  const shift = p.lifting ? 0.48 : 0;
  const moment =
    f.nose * f.load +
    b.nose * b.load +
    (0.3 + shift * 0.35) * (f.fx + b.fx) +
    support * (shift * weight - 310 * p.pitchRate);
  const airPitch = request.pitch || 0;
  const aero = clamp(Math.atan2(p.vy, Math.hypot(speed, 5)) * 0.08, -0.3, 0.3);
  const pitchDrag = 0.28 + Math.abs(p.pitchRate) * 0.22;
  const weathercock = airPitch
    ? 0
    : fraction(v2 / 260) *
      Math.cos(p.pitch) ** 2 *
      Math.cos(p.pitch * 0.5) ** 4 *
      (1.25 * Math.sin(aero - p.pitch) - 1.65 * p.pitchRate);
  p.pitchRate +=
    dt * (moment / pitchInertia + free * (airPitch * 16 + weathercock - pitchDrag * p.pitchRate)) +
    (free * (request.drive || body.brake ? rotorReaction : 0)) / pitchInertia;
  p.pitch = wrap(p.pitch + p.pitchRate * dt);
  body.landing = !p.grounded && load > 0 ? p.airtime : 0;
  p.grounded = load > 0;
  p.airtime = p.grounded ? 0 : p.airtime + dt;
  p.flipActive = !p.grounded && Math.abs(p.pitch) > 1.25;
  p.touchTime = body.landing > 0.12 ? 1.65 : Math.max(0, (p.touchTime || 0) - dt);
  p.skid = clamp(Math.abs(b.angle) * 1.7 + Math.abs(p.tireSlip) * 0.027, 0, 1);
  p.slide = p.skid;
  p.transfer = load ? 2 * (distribution - f.load / load) : 0;
  p.susp = 0;
  p.breakaway = Math.max(0, (p.breakaway || 0) - dt);
  p.impactLoad = (p.impactLoad || 0) * Math.exp(-dt * 6);
  return body;
}

// Finish in the course's local frame, after accounting for route curvature.
export function flowMove(p, dt, dx, dd) {
  p.worldX += dx * dt;
  p.d += dd * dt;
  p.speed = dx * Math.sin(p.heading) + dd * Math.cos(p.heading);
  p.side = dx * Math.cos(p.heading) - dd * Math.sin(p.heading);
}
