// Physics D. The bike is an inverted pendulum on two tyres. Nothing holds it
// upright except its rider, who has two tools: arms that turn the bars, and a
// body that can move across the saddle. Leaning into a turn, countersteering,
// a tank slapper, a low side and a high side all come out of the same forces.
//
// Signs: right is positive for steering, side force, yaw and the rider's body.
// Lean is positive to the left, as in the rest of the game.
import { clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { pathAt } from '../world/path.js';
import { center, grade, slope } from '../world/terrain.js';
import { tyreTrack } from '../render/tracks.js';
import { combatControl } from '../race/combat.js';
import { BIKE_MASS, WHEELBASE } from './bike.js';

const G = 9.81,
  RIDER_MASS = 80,
  // Heights above the road when upright. Together they balance at 0.94 m,
  // which is the pivot the renderer and suspension already use.
  HEIGHT = 0.94,
  RIDER_ABOVE = 0.67,
  SHARE = RIDER_MASS / BIKE_MASS,
  // Two bodies turning about their shared centre.
  COUPLING = RIDER_MASS * (1 - SHARE) * RIDER_ABOVE,
  ROLL_INERTIA = 15 + COUPLING * RIDER_ABOVE,
  YAW_INERTIA = 0.45 * BIKE_MASS,
  FRONT = 0.83,
  REAR = 0.77,
  // Tyres. PEAK is the slip angle with the most grip.
  GRIP = 2.3,
  PEAK = 0.155,
  CAMBER = 0.055,
  RELAX = 0.2,
  // Fork and wheel turning about the steering head.
  FORK_INERTIA = 0.45,
  TRAIL = 0.095,
  WHEEL_SPIN = 0.35 / 0.43,
  // What a strong rider can do.
  ARM_TORQUE = 125,
  BODY_ACCEL = 24,
  BODY_REACH = 0.3,
  LEG_TORQUE = 650,
  // Hardest corner a rider will ask for, as a fraction of their weight.
  CORNER = 1.25,
  // Tightest turn at town speeds, as a yaw rate.
  TIGHT = 0.8,
  SHOULDER = 0.6,
  LEAD = 0.17;
const STEPS = 4,
  // Chain pull and swingarm angle cancel part of the lever a tyre has on pitch.
  DRIVE_ARM = 0.42,
  PITCH_INERTIA = 134;

// How quickly each rider moves. Rivals ride more gently than the player.
const PLAYER = {
    // How fast they answer the keys, and let go again.
    bars: 14,
    centre: 16,
    spring: 200,
    damping: 27,
    // The fastest they roll the bike, in radians a second, at town speeds and on
    // the open road. Stopping a roll takes grip too, so they ease off in time to
    // do it at `stop`, or at `settle` when picking the bike up.
    slow: 2,
    fast: 3.3,
    stop: 5.5,
    settle: 2.2,
    // Front load, in newtons, that lets them tip in at full speed.
    press: 1200,
    // How far they close the throttle to tip in, and how fast they open it again.
    shut: 0.1,
    open: 10,
    // Lean where the knee touches down, and how hard it can push the bike back up.
    knee: 0.93,
    push: 1900,
    drag: 250,
  },
  RIVAL = {
    bars: 10,
    centre: 13,
    spring: 80,
    damping: 17,
    slow: 2,
    fast: 2,
    stop: 40,
    settle: 40,
    press: 1300,
    shut: 0.7,
    open: 5,
    knee: 0.96,
    push: 950,
    drag: 110,
  };

const smooth = (n) => {
  const t = clamp(n, 0, 1);
  return t * t * (3 - 2 * t);
};
// Side grip against slip: a firm rise to the peak, then a gradual slide.
function bite(slip) {
  return slip < 1 ? slip * (1.5 - 0.5 * slip * slip) : 0.68 + 0.32 * Math.exp(-0.55 * (slip - 1));
}
// Slip that gives a share of the peak force, for a rider placing the bars.
function slipFor(share) {
  const s = clamp(Math.abs(share), 0, 0.98);
  return Math.sign(share) * 2 * Math.sin(Math.asin(s) / 3);
}

function relaxRider(p) {
  p.hang = p.hangV = p.steerV = p.sideF = p.sideR = p.want = p.wantV = p.sag = p.oneWheel = 0;
  p.heft = G;
  p.handThrottle = 14;
}

// How much of the rider is still attached to the bike.
function hold(p, raw) {
  // combatControl keeps 0.12 for steering with no hands. Here that is caster.
  const arms = clamp((combatControl(p, raw) - 0.12) / 0.88, 0, 1) * (1 - 0.4 * (p.breakaway || 0));
  const seat = p.body?.joints.find((g) => g.index === 0);
  const seated = !seat || (!seat.disabled && !seat.free && p.body.doll.points[0].pin);
  return { arms, body: seated ? 1 - 0.5 * (p.breakaway || 0) : 0.15 };
}

// Returns the side the bike has fallen to, or 0.
export function balance(p, dt, raw, grip, brake, player) {
  if (p.hang === undefined || !Number.isFinite(p.hang)) relaxRider(p);
  p.breakaway = Math.max(0, (p.breakaway || 0) - dt * (p.breakaway > 0.85 ? 0.5 : 1.9));
  p.impactLoad = (p.impactLoad || 0) * Math.exp(-dt * 6);
  p.touchTime = Math.max(0, (p.touchTime || 0) - dt);
  p.balanceDelta = 0;

  const frontLoad = (p.grounded && p.frontLoad) || 0,
    rearLoad = (p.grounded && p.rearLoad) || 0,
    load = frontLoad + rearLoad;
  const contact = clamp(load / 2403, 0, 1),
    // A wheel skipping over a bump is not a jump.
    flight = p.grounded ? 0 : clamp(((p.airtime || 0) - 0.08) / 0.12, 0, 1);
  const { arms, body } = hold(p, raw);
  raw = clamp(raw, -1.2, 1.2);

  let v = p.speed,
    u = p.side,
    w = p.spinRate,
    yaw = p.heading,
    lean = p.lean,
    leanV = p.leanV,
    steer = p.steer,
    steerV = p.steerV,
    hang = p.hang,
    hangV = p.hangV,
    F = p.sideF,
    R = p.sideR;
  const motion = Math.hypot(u, v),
    before = leanV;
  const light = 1 - contact,
    level = clamp(1.6 - 2 * Math.abs(p.pitch), 0, 1);
  // Dropping onto a steep wall crossways, the tyres skid before they bite.
  if (flight) p.flew = true;
  else if (p.flew && load > 200) {
    p.flew = false;
    if (p.wallContact && Math.abs(u) > 2.5) p.breakaway = 1;
  }
  // At walking pace the bike rolls where the front wheel points. The feet come
  // down a little sooner to steady it.
  const walk = p.grounded ? smooth(v < 0 ? (7 - motion) / 3 : (3.4 - motion) / 2) : 0,
    feet = p.grounded ? smooth((6 - motion) / 4) : 0;

  // 1. Intent. The keys ask for a corner, not for a lean angle or a yaw rate.
  const rider = player ? PLAYER : RIVAL;
  p.bar += (raw - p.bar) * (1 - Math.exp(-dt * (raw === 0 ? rider.centre : rider.bars)));
  p.heft = lerp(p.heft, clamp(load / BIKE_MASS, 5, 50), 1 - Math.exp(-dt * 6));
  // On the back wheel there is little to steer with, so ask for less.
  const lifted = p.grounded && rearLoad > 200 ? 1 - clamp(frontLoad / 250, 0, 1) : 0;
  p.oneWheel += (lifted - p.oneWheel) * (1 - Math.exp(-dt * (lifted ? 7 : 14)));
  const corner = p.bar * (1 - 0.75 * p.oneWheel) * Math.min(CORNER * grip * p.heft, TIGHT * Math.max(0, v));
  // Tip in at a rate the suspension can follow. Any faster and the bike falls
  // away from its own tyres.
  const target = -Math.atan2(corner, p.heft);
  // Wait for both tyres to be pressed into the road before tipping further.
  const both = clamp(Math.min(frontLoad, rearLoad) / 600, 0, 1);
  const stop = lerp(rider.settle, rider.stop, Math.min(1, Math.abs(target) / 0.25));
  const rate =
    Math.min(
      lerp(rider.slow, rider.fast, clamp((v - 22) / 8, 0, 1)) * Math.min(1, grip),
      0.25 + Math.sqrt(2 * stop * Math.abs(target - lean))
    ) *
    (Math.abs(target) > Math.abs(lean)
      ? clamp(0.15 + frontLoad / rider.press, 0.2, Math.min(1, 0.2 + both))
      : 1);
  p.wantV = clamp(p.wantV + dt * (rider.spring * (target - p.want) - rider.damping * p.wantV), -rate, rate);
  p.want += dt * p.wantV;
  // Never ask for a lean far ahead of the one the bike has reached.
  let lineLean = lean - Math.atan((SHARE * hang) / HEIGHT);
  if (Math.abs(p.want) > Math.abs(lineLean) || Math.abs(target) < Math.abs(p.want) - 0.03) {
    // Too far over, a rider hauls it up as hard as they can.
    const lead = LEAD + Math.max(0, Math.abs(lineLean) - 0.9);
    p.want = clamp(p.want, lineLean - lead, lineLean + lead);
  }
  const wanted = p.want,
    wantedV = p.wantV;

  // 2. Body. Hang off towards the inside, and throw weight against a wobble.
  const wind =
    (p.chargeSide || 0) * clamp((race.elapsed - (p.chargeStart || 0)) / 0.65, 0, 1) -
    (p.swing?.charge ? p.swing.side * Math.sin(Math.PI * clamp(p.swing.time / 0.265, 0, 1)) : 0);
  const seatTarget =
    body *
    clamp(
      0.22 * p.bar * smooth(v / 14) - 0.1 * wind + 0.32 * (lineLean - wanted) * contact + 0.045 * leanV,
      -BODY_REACH,
      BODY_REACH
    );

  // Grip stops growing once a hard landing has squashed the tyre flat.
  // Pressed into a curved wall at several times their weight, a real rider
  // would crumple. Free Mode lets them ride it as if it were level ground.
  const most = p.wallContact ? 1500 : 5000,
    weight = p.wallContact ? Math.min(load, 2400) : load;
  const drag = p.crush?.forkX || 0;
  const peakF = GRIP * grip * Math.min(frontLoad, most) * (1 - 0.5 * p.breakaway),
    peakR = GRIP * grip * Math.min(rearLoad, most) * (1 - 0.8 * p.breakaway);
  // Drive and brakes use up part of the same grip.
  const left = (peak, force) => Math.sqrt(Math.max(0.06 * peak * peak, peak * peak - force * force));
  const capF = left(peakF, p.frontForce || 0),
    capR = left(peakR, p.rearForce || 0);
  const spin = p.grounded ? (p.tireSlip || 0) / Math.max(9, Math.abs(v)) / 0.16 : 0;
  // A standing bike turns on its feet and fork instead of on slip angles.
  const lock = Math.atan(Math.min(1.3, (1.15 * WHEELBASE * TIGHT) / Math.max(0.5, Math.abs(v))));
  const turnIn = 4 + 110 / (Math.abs(v) + 6);
  const yawGain = 4 + 80 / (Math.abs(v) + 5);
  const h = dt / STEPS;
  const settle = 1 - Math.exp((-h * (Math.abs(v) + 5)) / RELAX);
  let dx = 0,
    dd = 0,
    rearSlide = 0;

  for (let i = 0; i < STEPS; i++) {
    const cl = Math.cos(lean),
      sl = Math.sin(lean);
    const hangA = clamp(170 * (seatTarget - hang) - 24 * hangV, -BODY_ACCEL * body, BODY_ACCEL * body) || 0;

    // Tyres. Rolling the bike swings the contact patches out sideways.
    const swing = (HEIGHT * leanV - SHARE * hangV) * cl * (1 - walk);
    const uf = u + swing + FRONT * w,
      ur = u + swing - REAR * w;
    const cs = Math.cos(steer),
      ss = Math.sin(steer);
    const flowF = -Math.atan2(uf * cs - v * ss, Math.max(3, Math.abs(v * cs + uf * ss))),
      flowR = -Math.atan2(ur, Math.max(3, Math.abs(v)));
    const a = (flowF - CAMBER * sl) / PEAK,
      b = (flowR - CAMBER * sl) / PEAK;
    const slipR = Math.hypot(b, spin);
    const aimF = capF * bite(Math.abs(a)) * Math.sign(a),
      aimR = slipR > 1e-6 ? (capR * bite(slipR) * b) / slipR : 0;
    F += (aimF - F) * settle;
    R += (aimR - R) * settle;
    rearSlide = Math.max(rearSlide, slipR);

    // 3. Arms. Work out the side force that would bring the bike back under
    // its rider, then turn the bars until the front tyre provides it.
    lineLean = lean - Math.atan((SHARE * hang) / HEIGHT);
    const lineRate = leanV - (SHARE * hangV) / HEIGHT;
    const right = -85 * (lineLean - wanted) - 17 * (lineRate - wantedV);
    const total = clamp(
      (ROLL_INERTIA * right) / HEIGHT - weight * Math.tan(clamp(lineLean, -1.2, 1.2)),
      -0.97 * (peakF + peakR),
      0.97 * (peakF + peakR)
    );
    // The rear tyre cannot be steered. Turn the frame until it carries its share.
    const rearAsk =
      capR > 1 ? slipFor((total * rearLoad) / Math.max(1, load) / capR) * PEAK + CAMBER * sl : 0;
    const turn =
      (-p.heft * Math.tan(clamp(lineLean, -1.1, 1.1))) / Math.max(7, Math.abs(v)) +
      turnIn * clamp(rearAsk - flowR, -0.12, 0.12);
    // On one wheel, steering only spins the bike round. Let the bars trail.
    const ask = both * (total - R + (yawGain * YAW_INERTIA * (turn - w)) / FRONT);
    const slipAngle = capF > 1 ? slipFor(ask / capF) * PEAK + CAMBER * sl : 0;
    let bars = Math.atan2(uf, Math.max(3, Math.abs(v))) + slipAngle;
    bars = lerp(clamp(bars, -1.05, 1.05), p.bar * lock, walk);
    const grab = (ARM_TORQUE * arms) / FORK_INERTIA;
    const armA = clamp(7000 * (bars - steer) - 130 * steerV, -grab, grab);
    // Trail makes the wheel follow the bike, and fall into a lean.
    const caster = -TRAIL * (F * cl + frontLoad * sl) * (1 - walk);
    const gyro = -WHEEL_SPIN * v * leanV * (1 - walk);
    steerV += h * (armA + (caster + gyro - 5 * steerV) / FORK_INERTIA + 25 * drag);
    steerV = clamp(steerV, -28, 28);
    steer += h * steerV;
    if (Math.abs(steer) > 1.15) {
      steer = clamp(steer, -1.15, 1.15);
      steerV = 0;
    }

    // 4. Chassis. Every push on the road also tips the bike.
    const front = F * cs,
      side = front + R;
    const pushed = lerp(side, BIKE_MASS * Math.max(0, v) * w, walk);
    let tip =
      weight * (HEIGHT * sl - SHARE * hang * cl) +
      pushed * (HEIGHT * cl + SHARE * hang * sl) +
      COUPLING * hangA;
    if (feet) {
      const leg = 3400 * Math.sign(lean) * Math.max(0, Math.abs(lean) - 0.035) + 520 * leanV;
      // Nearly stopped, they can also heave a fallen bike back up.
      const strength = LEG_TORQUE * (1 + 4 * clamp(1.5 - motion / 3, 0, 1));
      tip -= feet * body * clamp(leg, -strength, strength);
    }
    // A knee slider and peg on the road take some of the weight.
    const scrape = Math.abs(lean) - rider.knee;
    if (scrape > 0 && p.grounded)
      tip -=
        contact * body * clamp(Math.sign(lean) * 6500 * scrape + rider.drag * leanV, -rider.push, rider.push);
    leanV += (h * tip) / (ROLL_INERTIA + RIDER_MASS * (1 - SHARE) * hang * hang);
    // With no weight on the tyres, the rider can still swing the bike under
    // them with hips and knees. In flight that means level for the landing.
    const loose = Math.max(light, p.breakaway);
    if (p.wallContact) leanV += h * clamp(-200 * (lean - wanted) - 24 * leanV, -90, 90);
    else if (loose)
      leanV += h * loose * body * clamp(-60 * (lean - wanted * (1 - flight)) - 13 * leanV, -26, 26);
    // On the back wheel they do the same with the footrests, and twist the
    // bike round to face where it is leaning.
    if (p.oneWheel > 0.05) {
      leanV += h * p.oneWheel * body * clamp(-80 * (lean - wanted) - 17 * leanV, -26, 26);
      w += h * p.oneWheel * body * 26 * (turn - w) * (1 - walk);
    }
    lean += h * leanV;
    hangV += h * hangA;
    hang += h * hangV;
    if (Math.abs(hang) > BODY_REACH) {
      hang = clamp(hang, -BODY_REACH, BODY_REACH);
      hangV = 0;
    }

    if (p.grounded) {
      const roll = 1 - walk;
      u += (h * side * roll) / BIKE_MASS;
      v -= (h * F * ss * roll) / BIKE_MASS;
      w += (h * roll * (FRONT * front - REAR * R)) / YAW_INERTIA;
      w -= h * 0.4 * w * contact;
      if (walk) {
        // Paddle the bike round, no faster than the tyres and feet allow.
        const pivot = player ? 0.88 * p.bar * clamp(1 - Math.abs(v) / 2.6, 0, 1) : 0;
        const goal = clamp((Math.abs(v) * Math.tan(steer)) / WHEELBASE + pivot, -2.45, 2.45);
        w += walk * clamp(goal - w, -14 * h, 14 * h);
        const most = h * 0.9 * grip * G * contact;
        u += walk * clamp(REAR * w - u, -most, most);
      }
    }
    // Short hops keep the bike pointing where the rider is looking.
    w -= h * light * (1 - flight) * 5 * w;
    // Spinning in flight is a trick control shared with Free Mode.
    w += h * flight * clamp(raw * 34 - 5.2 * w, -34, 34);
    // With the bars let go, the rider turns the bike to land the way it is going.
    if (flight && Math.abs(raw) < 0.1 && Math.abs(v) + Math.abs(u) > 3)
      w += h * flight * body * level * clamp(12 * Math.atan2(v < 0 ? -u : u, Math.abs(v)), -9, 9);

    dx += h * (v * Math.sin(yaw) + u * Math.cos(yaw));
    dd += h * (v * Math.cos(yaw) - u * Math.sin(yaw));
    const c = Math.cos(w * h),
      s = Math.sin(w * h),
      ahead = v;
    v = v * c + u * s;
    u = u * c - ahead * s;
    yaw += w * h;
  }

  // The hand on the throttle leaves the rear tyre enough grip for the corner,
  // and keeps enough weight on the front tyre to hold the line.
  const steep = Math.tan(clamp(Math.max(Math.abs(p.want), Math.abs(lineLean)), 0, 1.2)) * p.heft * BIKE_MASS;
  const frontRoom = (1157 * p.heft) / G - (0.7 * steep) / (GRIP * grip);
  const used = clamp((0.52 * steep) / Math.max(1, peakR), 0, 0.98);
  const rearRoom = 1.36 * grip * rearLoad * Math.sqrt(1 - used * used);
  const tipping = clamp(Math.abs(target - p.want) * 1.6 + Math.abs(p.wantV) * 0.3, 0, 1);
  const hand =
    (1 - rider.shut * tipping) *
    (steep > 900 ? 0.1 + 0.9 * both : 1) *
    Math.min(
      steep > 400 ? (Math.max(0, frontRoom) * WHEELBASE) / DRIVE_ARM / BIKE_MASS : 14,
      rearRoom / BIKE_MASS
    );
  p.handThrottle += (hand - p.handThrottle) * (1 - Math.exp(-dt * (hand < p.handThrottle ? 14 : rider.open)));

  p.speed = v;
  p.side = u;
  p.spinRate = w;
  p.heading = yaw;
  p.steer = steer;
  p.steerV = steerV;
  p.hang = hang;
  p.hangV = hangV;
  p.sideF = F;
  p.sideR = R;
  p.leanV = leanV;
  // The seat and pegs carry the rider along with the roll they asked for.
  p.balanceDelta = clamp(leanV - before, -95 * dt, 95 * dt);

  if (track.path3) {
    const here = pathAt(p.d).h,
      curve = pathAt(p.d + 0.5).h - pathAt(p.d - 0.5).h;
    dd /= clamp(1 - p.worldX * curve, 0.55, 1.6);
    const bend = pathAt(p.d + dd).h - here;
    p.heading -= bend;
    if (player) p.camera -= bend;
    if (p.chase) for (const sample of p.chase.samples) sample.yaw -= bend;
  }
  p.worldX += dx;
  p.d += dd;
  p.x = p.worldX - center(p.d);
  p.vx = (dx - dd * slope(p.d)) / dt;

  const slipping = p.grounded ? clamp((rearSlide - 1.1) / 2.2, 0, 1) * clamp((motion - 4) / 6, 0, 1) : 0;
  p.slide = lerp(p.slide || 0, slipping, 1 - Math.exp(-dt * 14));
  if (player) {
    const scrub = (u - REAR * w) ** 2;
    const squeal =
      p.grounded && rearLoad > 0 ? ((0.74 * scrub) / (scrub + 10)) * clamp(rearLoad / 700, 0, 1) : 0;
    p.tyreSound = lerp(p.tyreSound || 0, squeal, 1 - Math.exp(-dt * (squeal > (p.tyreSound || 0) ? 25 : 14)));
    tyreTrack(dt, Math.max(brake && motion > 9 ? 0.36 : 0, p.slide, p.tyreSound));
  }

  // A round tyre rolls onto its shoulder, so a leaning bike drops less than a
  // blade would, and the rider's legs smooth out the quick part of it.
  p.sag = lerp(p.sag, SHOULDER * (1 - Math.cos(lean)), 1 - Math.exp(-dt * 9));

  // Past this angle the pegs and bars are on the road and it is down.
  const down = p.grounded && Math.abs(lean) > 1.24 && lean * leanV > 0;
  p.lean = clamp(lean, -1.35, 1.35);
  if (!down) return 0;
  if (motion > 5 || !player) return Math.sign(lean);
  p.leanV = 0;
  p.lean = Math.sign(lean) * 1.24;
  return 0;
}

// How sharply the road turns at a distance.
const bendAt = (d) =>
  track.path3 ? (pathAt(d + 1).h - pathAt(d - 1).h) * 0.5 : (slope(d + 1) - slope(d - 1)) * 0.5;
// Sideways acceleration needed to follow the road, a little way ahead.
const roadBend = (r) => bendAt(r.d + r.speed * 0.45) * r.speed * r.speed;
// Slow for a corner that is too tight for the speed, leaving some grip spare.
export function cornerPace(r, target) {
  const bend = Math.max(Math.abs(bendAt(r.d + r.speed * 0.4)), Math.abs(bendAt(r.d + r.speed * 1.3)));
  return Math.min(target, Math.sqrt(8.5 / Math.max(1e-4, bend)));
}
// A rival decides how hard to corner to reach a lane, then leans to do it.
export function pilot(r, lane) {
  // Before a crest, aim where the road will be at the end of the jump.
  const crest = clamp((grade(r.d) - grade(r.d + r.speed * 0.5)) * 5, 0, 1);
  const ahead = slope(r.d + 0.6 * crest * r.speed);
  const drift = r.speed * Math.sin(r.heading) + r.side * Math.cos(r.heading) - r.speed * ahead;
  // The bike takes a moment to pick up, so allow for the corner it is still in.
  const turning = -Math.tan(clamp(r.lean, -1.1, 1.1)) * (r.heft || G) - bendAt(r.d) * r.speed * r.speed;
  const off = lane - r.x;
  const pull = clamp(1.5 * off, -5, 5) - 2.3 * (drift + 0.3 * clamp(turning, -10, 10)) + roadBend(r);
  return clamp(pull / Math.min(CORNER * (r.heft || G), TIGHT * Math.max(1, r.speed)), -1, 1);
}
// Rivals feel for wheelspin instead of standing on the throttle.
// The rider's own hand: limited by grip and by a rear wheel starting to spin.
export function playerThrottle(p, drive, boost) {
  const spin = clamp(1.45 - 0.13 * Math.max(0, p.tireSlip || 0), 0.3, 1);
  return Math.min(drive, (p.handThrottle ?? 14) * (boost ? 1.3 : 1)) * spin;
}
// A wheelie needs the engine. Without the gas held, the rider blips it.
export const wheelieThrottle = (drive, nose) => Math.max(drive, 12 * clamp((0.36 - nose) * 5, 0, 1));
export function rivalThrottle(r, drive) {
  if (!r.handThrottle) return drive;
  return Math.min(drive, r.handThrottle) * clamp(1.3 - 0.6 * Math.max(0, r.tireSlip || 0), 0.1, 1);
}
export const riderBalances = () => race.physicsVariant === 3 && race.leanMode && !race.legacyPhysics;

// Extra load along the leaned bike, beyond the weight it carries upright.
export function cornerSqueeze(r) {
  const c = Math.cos(r.lean),
    side = Math.abs((r.sideF || 0) + (r.sideR || 0));
  return clamp(BIKE_MASS * G * (c - 1) + side * Math.abs(Math.sin(r.lean)), 0, 2600);
}

export function brakeReserve(r, grip) {
  const share = (force, load) => clamp(Math.abs(force || 0) / Math.max(1, GRIP * grip * load), 0, 0.97);
  const f = share(r.sideF, r.frontLoad),
    b = share(r.sideR, r.rearLoad);
  return 0.93 * Math.sqrt(1 - Math.max(f, b) ** 2);
}

// Nose up and down. The rider slides back to lift the front, braces rearwards
// under braking, and otherwise lets the springs and wheel forces do the work.
export function pitchBike(r, front, rear, load, angle, cp, dt) {
  const contact = clamp(load / 2403, 0, 1),
    free = 1 - contact;
  const shift = r.weightShift || 0,
    { body } = hold(r, 0);
  // Moving 80 kg by up to 0.45 m moves the shared centre by a third of that.
  const reach = SHARE * 0.45 * shift * body;
  let torque =
    ((FRONT + reach) * front.force - (REAR - reach) * rear.force) * cp +
    DRIVE_ARM * (r.frontForce + r.rearForce);
  // Throwing the body back pulls on the bars; the legs then damp the pitch.
  const pull = (shift - (r.lastShift ?? shift)) / dt;
  r.lastShift = shift;
  torque += contact * body * clamp(pull * 210, -900, 1500);
  if (r.lifting) torque += contact * body * clamp(2600 * (0.42 - angle) - 700 * r.pitchRate, -2600, 1700);
  torque -= contact * body * 420 * r.pitchRate;
  if (angle > 0.6)
    torque -= contact * body * Math.min(3500, 7000 * (angle - 0.6) + 700 * Math.max(0, r.pitchRate));
  const command = r.grounded ? 0 : r.airPitch || 0;
  torque += PITCH_INERTIA * (free * command * 34 - (0.45 + free * 4.8) * r.pitchRate);
  r.pitchRate += (torque / PITCH_INERTIA) * dt + (r.rotorKick || 0) * free;
  const next = r.pitch + r.pitchRate * dt;
  r.pitch = Math.atan2(Math.sin(next), Math.cos(next));
  r.flipActive = Math.abs(r.pitch) > 1.35 || (Math.abs(command) > 0 && contact < 0.5);
  r.susp = 0;
}
export { relaxRider };
