import { rubber } from '../render/tracks.js';
import { strikeLoad } from '../race/combat.js';
import { scaleContact } from '../world/scale.js';
import { contactHeight, sharedAxle } from './suspension.js';
// Restored from the published Speedhogs 0.3.486. The rider evaluates a separate reference
// bike in the local contact plane. Keep those tyre and steering laws isolated
// from the original A and C modes so tuning one does not change the other.
import { race, track, controller } from '../state.js';
import { clamp, lerp } from '../math.js';
import { center, slope, grade } from '../world/terrain.js';
import { pathAt } from '../world/path.js';
import * as parkRim from '../park/perimeter.js';
import { field, gradient } from './contact.js';
import { emitParticles } from '../render/particles.js';
import { tyreTrack } from '../render/tracks.js';
import { eject } from './ejection.js';
import { spill, steerBike } from './steering.js';
import { BIKE_MASS, WHEELBASE, WHEEL_RADIUS, WHEEL_INERTIA } from './suspension.js';
export function usesChassis() {
  return [3, 5, 6, 7].includes(race.physicsVariant);
}
export function resetChassis() {
  modeDStates.delete(race.p);
  controller.hopStick = null;
}
export { modeDStepGame, modeDHopStick };
function referenceDrive(e, d, a, t, i, n) {
  let s = e.riderModel || e.wallContact ? 0 : e === race.p || e.riderModel ? gradient(race.p) : grade(e.d),
    U = e === race.p || e.riderModel ? 1 : Math.hypot(1, s, slope(e.d)),
    $ = e.speed * U,
    c = e.frontOmega,
    l = e.rearOmega,
    o = Math.max(1, Math.ceil(d / 0.006)),
    f = d / o,
    H = e.grounded ? clamp(1 + (e.normalAccel || 0) / 9.81, 0.1, 1.8) * BIKE_MASS * 9.81 : 0,
    R = clamp(0.46 - 0.25 * (e.transfer || 0), 0.2, 0.78),
    b = 1.45 * i,
    L = e.grounded ? n + (9.81 * s) / U : 0.0011 * $ * $,
    J = BIKE_MASS * WHEEL_RADIUS * a,
    p = t * 690,
    Q = t * 430;
  if (
    (e !== race.p &&
      !e.riderModel &&
      ((e.frontLoad = e.patchF = H * R), (e.rearLoad = e.patchR = H * (1 - R))),
    (e === race.p || e.riderModel) &&
      ((H = e.grounded ? e.frontLoad + e.rearLoad : 0), (R = H ? e.frontLoad / H : 0.5)),
    (e === race.p || e.riderModel) && H > 0 && t)
  ) {
    let k = 1 - 0.35 * Math.abs(e.bar || 0);
    p = Math.min(p, b * e.frontLoad * WHEEL_RADIUS * k);
    let y = clamp((t - 0.42) * 1.8, 0, 1) * clamp(Math.abs(e.bar) + Math.abs(e.side || 0) * 0.16, 0, 1);
    Q = lerp(Math.min(Q, b * e.rearLoad * WHEEL_RADIUS * k), t * 825, y);
  }
  let X = 0,
    m = 0,
    V = clamp((1 - i) / 0.28, 0, 1),
    K = Math.abs((e.side || 0) - 0.77 * (e.spinRate || 0)),
    Z = (k, y) => Math.sign(k) * Math.max(0, Math.abs(k) - y);
  for (let k = 0; k < o; k++) {
    (($ =
      Z($, Math.max(0, n) * f) -
      ((e === race.p || e.riderModel) && race.leanMode ? 0 : ((9.81 * s) / U) * f)),
      (c = Z(c, (p * f) / WHEEL_INERTIA)));
    let y = l * WHEEL_RADIUS - $,
      W = J * clamp(1 - ((l * WHEEL_RADIUS) / (e.build?.gearing ?? 1) - 58) / 14, 0, 1),
      j = a === 0 && !t ? clamp(l * 1.6, -65, 65) : 0;
    if ((e.build || e.riderModel) && W > 0) {
      if (e.riderModel && e.loose > 0) {
        W *= lerp(
          e.grounded ? clamp(1 - (y - 0.7) / 3.8, 0, 1) : 1,
          clamp(1 - (y - 0.18) / 1.5, 0, 1),
          e.loose
        );
      } else if (e.grounded) {
        W *= clamp(1 - (y - (e.riderModel ? 0.7 : 0.8)) / (e.riderModel ? 3.8 : 4), 0, 1);
      }
    }
    l = clamp(Z(l + ((W - j) * f) / WHEEL_INERTIA, (Q * f) / WHEEL_INERTIA), -195, 195);
    let q = (Q0, P0) => 0.64 + 0.36 / (1 + (Q0 * Q0 + 0.25 * P0 * P0) / 100),
      G = b * H * R * f * q(c * WHEEL_RADIUS - $, (e.side || 0) + 0.83 * (e.spinRate || 0)),
      i0 = clamp(
        (c * WHEEL_RADIUS - $) / ((WHEEL_RADIUS * WHEEL_RADIUS) / WHEEL_INERTIA + 1 / BIKE_MASS),
        -G,
        G
      );
    (($ += i0 / BIKE_MASS), (c -= (i0 * WHEEL_RADIUS) / WHEEL_INERTIA));
    let r0 = Math.max(0, l * WHEEL_RADIUS - $) / Math.max(3, Math.abs($), Math.abs(l * WHEEL_RADIUS)),
      g = V * clamp((r0 - 0.15) / 0.75, 0, 1) * clamp((K - 3) / 6, 0, 1),
      t0 = b * H * (1 - R) * f * (1 - 0.76 * g) * q(l * WHEEL_RADIUS - $, K),
      U0 = clamp(
        (l * WHEEL_RADIUS - $) / ((WHEEL_RADIUS * WHEEL_RADIUS) / WHEEL_INERTIA + 1 / BIKE_MASS),
        -t0,
        t0
      );
    ((X += i0),
      (m += U0),
      ($ += U0 / BIKE_MASS),
      (l -= (U0 * WHEEL_RADIUS) / WHEEL_INERTIA),
      (e.frontSpin = (e.frontSpin - c * f) % (2 * Math.PI)),
      (e.rearSpin = (e.rearSpin - l * f) % (2 * Math.PI)));
  }
  ((e.frontForce = X / d), (e.rearForce = m / d));
  let S = ($ - e.speed * U) / d,
    z = e.grounded ? clamp((S + (9.81 * s) / U) / 10, -1.12, 0.94) : 0;
  ((e.transferV = (e.transferV || 0) + ((z - (e.transfer || 0)) * 105 - 14 * (e.transferV || 0)) * d),
    (e.transfer = clamp((e.transfer || 0) + e.transferV * d, -1.15, 1)),
    (e.frontOmega = c),
    (e.rearOmega = l),
    (e.speed = (e === race.p || e.riderModel) && !e.grounded ? e.speed : $ / U),
    (e.tireSlip = l * WHEEL_RADIUS - $));
}
function referenceSteering(e, d, a, t, i, n, steeringOnly = false) {
  ((e.breakaway = Math.max(0, (e.breakaway || 0) - d * (e.breakaway > 0.85 ? 0.5 : 1.9))),
    (e.impactLoad = (e.impactLoad || 0) * Math.exp(-d * 6)));
  const tuned = false;
  // Smoothly approach the same rider effort and steering limits.
  const effortLimit = (x, limit) =>
    e.riderModel ? x / Math.pow(1 + Math.pow(x / limit, 6), 1 / 6) : clamp(x, -limit, limit);
  const turnLimit = (x) => (e.riderModel ? effortLimit(x, 1.55) : Math.min(1.55, x));
  let s = e.speed,
    U = e.side,
    $ = e.spinRate,
    c = e.heading,
    l = a;
  e.balanceDelta = 0;
  let o = clamp((e.frontLoad + e.rearLoad) / 2403, 0, 1),
    f = race.leanMode ? clamp((s - 15) / 30, 0, 1) : 0;
  f = f * f * (3 - 2 * f);
  let H = Math.hypot(U, s),
    R = Math.abs(Math.atan2(U, s)),
    b =
      1 -
      clamp((1 - t) / 0.28, 0, 1) *
        clamp((R - 0.25) / 0.65, 0, 1) *
        clamp((H + Math.abs($) * 1.6 - 2) / 3, 0, 1),
    L = R ** 3,
    J = (L / (L + 0.26 ** 3)) * Math.max(1 - b, clamp((H - 2) / 5, 0, 1)),
    p = clamp((9 - H) / 5, 0, 1);
  p = p * p * (3 - 2 * p) * b;
  let Q = race.leanMode ? clamp((s - 4) / 10, 0, 1) : 0,
    X = clamp((s - 6) / 13, 0, 1);
  X = X * X * (3 - 2 * X);
  let m = clamp(
      -l * 0.58 * X +
        (e.chargeSide || 0) * 0.32 * clamp((race.elapsed - (e.chargeStart || 0)) / 0.65, 0, 1) -
        (e.swing?.charge ? e.swing.side * 0.36 * Math.sin(Math.PI * clamp(e.swing.time / 0.265, 0, 1)) : 0),
      -0.85,
      0.85
    ),
    V = -e.lean - (0.076 + 0.025 * f) * e.leanV,
    K = 9.81 * Math.tan(clamp(V, -0.97, 0.97));
  const easing =
    e.riderModel && a !== 0
      ? (1 - (0.32 * (1 - e.loose)) / (1 + Math.max(0, -a * e.bar) * 6)) /
        (1 + 1.03 * (1 - e.loose) * Math.max(0, a * e.bar) ** 4)
      : 1;
  ((e.bar +=
    (a - e.bar) *
    (1 -
      Math.exp(
        -d *
          easing *
          (a === 0
            ? e.riderModel
              ? 11 + 19 * e.loose
              : 30
            : a * e.bar < 0
              ? (e.riderModel ? 40 - 15 * e.loose : 25) +
                (n && (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel || steeringOnly)
                  ? 5
                  : 10) *
                  f
              : 14 +
                (n && (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel || steeringOnly)
                  ? 5
                  : 12) *
                  f)
      ))),
    (a = e.bar));
  let Z = Math.atan((1.6 * 14) / (s * s + 32)) + (0.105 * s * s) / (s * s + 270),
    S = a * turnLimit(lerp(13, 52, f) / Math.max(s, 9)),
    z = l === 0 || l * $ < 0,
    k = Math.atan2(U, Math.max(4, s));
  ((a = effortLimit(a + (0.85 * (S - $) + 0.55 * k) * Math.min(1, s / 15), 1)),
    l || (a = clamp(-1.45 * $ + 0.22 * U, -0.48, 0.48)));
  let y = a * Z;
  if (Q) {
    let a2 =
        e.bar *
        turnLimit(
          (n && (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel || steeringOnly)
            ? lerp(28, 52, f) * (1 - 0.38 * f) * (e.riderModel ? 1.1 : 1)
            : lerp(28, 52, f)) / Math.max(7, s)
        ),
      O2 = Math.atan2(1.6 * a2, s),
      V2 = ((0.054 + 0.025 * f) * K) / 13,
      C4 = (0.12 + 0.09 * f) * (a2 - $) + 0.009 * U;
    y = lerp(y, effortLimit(O2 + V2 + C4, 0.28), Q);
  }
  let W = n && e.grounded ? p * p : 0,
    j = Math.atan((0.81 + 0.24 * p + 0.32 * W) / (1 + (0.044 - 0.019 * W) * s * s));
  y = lerp(y, e.bar * j, p);
  let q = Math.atan2(U + 0.83 * $, Math.max(1, s)),
    G =
      clamp((R - 0.06) / 0.2, 0, 1) *
      clamp((H - 3) / 4, 0, 1) *
      clamp((e.bar * U) / 1.1, 0, 1) *
      clamp(s / 3, 0, 1) *
      (e.grounded ? 1 : 0),
    i0 = clamp(q + e.bar * 0.11, -1.29, 1.29);
  ((y = lerp(y, e.bar * Z, J)), (y = lerp(y, i0, G)));
  let r0 = e.grounded ? clamp(-s / 3, 0, 1) * Math.abs(l) : 0,
    g = Math.atan2(-U - 0.83 * $, Math.max(0.5, -s));
  ((y = lerp(y, clamp(g - 0.12 * l, -1.25, 1.25), r0)),
    (y += 0.035 * (e.crush?.forkX || 0)),
    (e.steer += (y - e.steer) * (1 - Math.exp(-d * (r0 * 65 + (z ? 24 + G * 46 : 15 + 12 * f))))));
  if (steeringOnly) return;
  function t0(a2, O2) {
    let V2 = t * (1.48 + 1.45 * f) * a2;
    return Math.sqrt(Math.max(0, V2 * V2 - O2 * O2)) / BIKE_MASS;
  }
  let U0 = t0(e.frontLoad, e.frontForce),
    Q0 = t0(e.rearLoad, e.rearForce) * (1 - (tuned ? 0.09 : 0.13) * f),
    P0 = clamp(
      (e.rearForce + clamp((1 - t) / 0.28, 0, 1) * Math.max(0, e.tireSlip - 3) * 140 * (e.throttle || 0)) /
        Math.max(1, 1.45 * t * e.rearLoad),
      0,
      1
    ),
    S0 = Math.abs(e.tireSlip) / Math.max(5, H),
    f0 = clamp((Math.abs(U - 0.77 * $) / Math.max(6, H) - 0.025) / 0.11, 0, 1),
    s0 = (1 - Math.exp(-4 * S0)) * P0,
    R0 = clamp((Math.abs($) * H - 11) / 17, 0, 1) * P0,
    L0 = Q0;
  ((Q0 *= 1 - 0.52 * R0), (Q0 *= 1 - 0.48 * s0 * f0));
  let J0 = Math.atan2(s * Math.sin(e.steer) - (U + 0.83 * $) * Math.cos(e.steer), Math.max(3, Math.abs(s))),
    V0 = -Math.atan2(U - 0.77 * $, Math.max(3, Math.abs(s))),
    F0 = U0 * Math.tanh((tuned ? 18 + (15.66 - 18) * f : 18) * J0) * (i ? 0.82 : 1),
    X0 = (Q0 * Math.tanh(19 * V0) * (i ? 0.61 : 1)) / (1 + 0.003 * Math.abs(e.tireSlip));
  if (Q) {
    let a2 = -Math.sin(e.lean) * Q;
    ((F0 = clamp(F0 + U0 * 0.27 * a2, -U0, U0)),
      (X0 = clamp(
        (Q0 *
          Math.tanh(
            (27 -
              (tuned
                ? 13
                : n && (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel)
                  ? 23
                  : 20.5) *
                f) *
              1 *
              V0
          ) *
          (i ? 0.61 : 1)) /
          (1 + 0.003 * Math.abs(e.tireSlip)) +
          Q0 * 0.3 * a2,
        -Q0,
        Q0
      )));
  }
  let w0 = U + 0.83 * $ - s * Math.tan(e.steer),
    z0 = U - 0.77 * $,
    l1 = Math.abs(U) / Math.max(1, Math.hypot(U, s)),
    J1 = Math.max(0, s) / Math.max(1, Math.hypot(U, s)),
    T1 =
      clamp((e.touchTime || 0) / 0.25, 0, 1) *
      clamp((Math.abs(U) - 1.2) / 3.5, 0, 1) *
      (1 - 0.55 * Math.abs(l));
  e.touchTime = Math.max(0, (e.touchTime || 0) - d);
  let o2 = clamp(((e.touchTime || 0) - 1.05) / 0.6, 0, 1),
    r2 = T1 * l1 ** 3 * (1 - 0.8 * o2);
  if (e.grounded && T1) {
    let a2 = J1 * T1 * (1 - 0.2 * Math.abs(l));
    ((e.steer = lerp(
      e.steer,
      clamp(Math.atan2(U + 0.83 * $, Math.max(s, 1)), -0.57, 0.57),
      a2 * (1 - Math.exp(-d * 42))
    )),
      (w0 = U + 0.83 * $ - s * Math.tan(e.steer)));
  }
  if (T1 && e.grounded) {
    let a2 = function (c6, Se, T9, Me, D6) {
      let A8 = Math.sqrt(Math.max(0, (t * Se) ** 2 - T9 ** 2)) / BIKE_MASS;
      ((A8 *= 1 - 0.55 * T1 * l1), D6 > 0 && (A8 *= 1 - 0.92 * J1 ** 2));
      let R9 = Me / (d * (1 + (D6 * D6) / 0.58));
      return lerp(c6, -clamp(R9, -A8, A8), T1);
    };
    ((F0 = a2(F0, e.patchF, e.frontForce, w0, 0.83)), (X0 = a2(X0, e.patchR, e.rearForce, z0, -0.77)));
    let O2 = Math.atan2(U, Math.max(0.1, s)),
      V2 = T1 * clamp(J1 / 0.55, 0, 1) * clamp((e.frontLoad + e.rearLoad) / 2403, 0, 1);
    $ += d * V2 * clamp(15 * O2 - 4 * $, -9 * t, 9 * t);
    let C4 = (((F0 + X0) * d * 0.59) / 0.43) * (0.06 * T1 + 0.94 * r2);
    e.leanV += C4;
  }
  let w1 = Math.hypot(z0, Math.min(18, Math.abs(e.tireSlip))),
    $2 = clamp((Math.abs(z0) - Math.max(2.5, s * 0.13)) / Math.max(4, s * 0.23), 0, 1),
    f2 = clamp((Math.abs(e.tireSlip) - 2.2) / 6, 0, 1),
    Q1 = e.grounded && e.rearLoad > 0 && !T1 ? Math.max($2, f2 * 0.3) * clamp((s - 5) / 9, 0, 1) : 0;
  e.slide = lerp(e.slide || 0, Q1, 1 - Math.exp(-d * (Q1 > e.slide ? 9 : 12)));
  let W1 = e.grounded ? Math.max(e.breakaway, T1 ? 0 : e.slide, J) : 0;
  ((F0 *= 1 - 0.87 * e.breakaway),
    T1 || (X0 *= 1 - 0.26 * f0 * P0),
    (() => {
      if (!n || e.riderModel) return;
      let scrub = 0;
      if (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel) {
        let lateral = z0 * z0;
        let strength =
          e.grounded && e.rearLoad > 0
            ? ((0.74 * lateral) / (lateral + 10)) * clamp(e.rearLoad / 700, 0, 1)
            : 0;
        scrub = e.tyreSound = lerp(
          e.tyreSound || 0,
          strength,
          1 - Math.exp(-d * (strength > (e.tyreSound || 0) ? 25 : 14))
        );
      }
      tyreTrack(d, Math.max(i && Math.abs(e.speed) > 9 ? 0.36 : 0, W1, T1 * clamp(w1 / 7, 0, 1), scrub));
    })());
  let n2 = clamp((1 - t) / 0.28, 0, 1),
    v1 = J * (0.72 + 0.08 * n2),
    i4 = clamp(Math.max(P0 * 1.9, n2 * S0 * clamp(e.throttle || 0, 0, 1)), 0, 1);
  ((F0 *= 1 - v1 * clamp(Math.abs(J0) / 0.28, 0, 1)),
    (F0 *= 1 - 0.78 * n2 * J * clamp(-s / 3, 0, 1) * clamp(Math.abs(J0) / 0.36, 0, 1)));
  let Q5 = z0 * z0,
    Z4 = n && t === 1 ? 0.21 : 0.25,
    L3 = Q5 / (Q5 + 1.4 * 1.4 + Z4 * Z4 * s * s);
  ((X0 *= 1 - L3 * (0.72 + 0.08 * n2) * (0.38 + 0.42 * i4)),
    (X0 = lerp(X0, L0 * Math.tanh(7 * V0) * (0.78 - 0.18 * n2), G * (T1 ? 0 : 1))));
  let b3 =
    (1 - Math.abs(e.bar)) * clamp((H - 4) / 5, 0, 1) * clamp(s / 5, 0, 1) * (e.grounded && !T1 ? 1 : 0);
  if (
    n &&
    (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel) &&
    e.grounded &&
    e.rearLoad > 0 &&
    L0 > 0 &&
    !T1
  ) {
    const demand = X0 / L0,
      decay = Math.exp((-d * (Math.abs(s) + 6)) / 0.6);
    e.rearFlex = demand + ((e.rearFlex ?? demand) - demand) * decay;
    X0 = lerp(lerp(X0, L0 * Math.tanh(12 * V0) * 0.84, b3), L0 * e.rearFlex, f);
  } else {
    e.rearFlex = undefined;
    X0 = lerp(X0, L0 * Math.tanh((tuned ? 12 + (25.8 - 12) * f : 12) * V0) * 0.84, b3);
  }
  let i5 = F0 * lerp(1, Math.cos(e.steer), Math.max(G, r0)),
    k2 = i5 + X0;
  if (e.grounded) {
    if (
      (($ += d * ((0.83 * i5 - 0.77 * X0) / (tuned ? 0.56 : 0.58) - 0.42 * $ * o * (1 - 0.83 * J * i4))),
      race.leanMode && l)
    ) {
      let V2 = clamp((e.frontLoad + e.rearLoad) / 2403, 0, 1) * (1 - W1 * 0.99) * (1 - T1),
        C4 =
          e.bar *
          turnLimit(
            (n && (race.physicsVariant === 2 || race.physicsVariant === 4 || e.riderModel)
              ? lerp(28, 52, f) * (1 - 0.38 * f) * (e.riderModel ? 1.1 : 1)
              : lerp(28, 52, f)) / Math.max(7, s)
          );
      if (e.riderModel) {
        // Bar effort and viscous yaw resistance, applied through the patches.
        const effort = (33 + 1.4 * f) * e.bar,
          drag = (18 + 12 * f + 0.28 * Math.max(0, s - 34)) * $;
        $ += d * V2 * effortLimit(effort - drag, 17);
      } else $ += d * V2 * effortLimit((C4 - $) * lerp(18, 30, f), 17);
    }
    H < 4 && !T1 && ($ = lerp($, (s * Math.tan(e.steer)) / 1.6, b * (1 - Math.exp(-d * (4 - s) * 5))));
    let a2 = -(1 - p) * F0 * Math.sin(e.steer);
    ((U += k2 * d), (s += a2 * d));
  }
  if (
    (($ += d * (1 - o) * clamp(l * 34 - 5.2 * $, -34, 34)),
    e.grounded &&
      (($ *= Math.exp(
        -d *
          (1 - J) *
          (1 - e.breakaway ** 2) *
          (1 - 0.96 * W1) *
          (1 - T1) *
          ((z ? 4.8 : 0.65 - 0.35 * f) + Math.min(6, Math.abs(U) * 1.55) * (1 - 0.85 * f * Math.abs(l)))
      )),
      (U *= Math.exp(
        -d *
          (1 - J) *
          (1 - e.breakaway ** 2) *
          (1 - 0.99 * W1) *
          (1 - T1) *
          (0.55 + Math.max(0, Math.abs(U) - 0.65) * 1.4)
      ))),
    p && !T1 && e.grounded && e.frontLoad > 0 && e.rearLoad > 0)
  ) {
    let a2 = (s * Math.tan(e.steer)) / WHEELBASE;
    if (n) {
      let c6 = clamp(1 - Math.abs(s) / 2.6, 0, 1);
      ((a2 += c6 * 0.88 * e.bar), (a2 = clamp(a2, -2.45, 2.45)));
    }
    let O2 = 1 / (1 + (z0 * z0) / 4),
      V2 = p * clamp(t / 0.85, 0, 1) * O2;
    $ += V2 * clamp(a2 - $, -d * 12, d * 12);
    let C4 = (d * 0.5 * t * e.rearLoad) / BIKE_MASS;
    U += V2 * clamp(0.77 * $ - U, -C4, C4);
  }
  if (e.grounded && race.leanMode && l && f && !T1) {
    let a2 =
        0.2 *
        f *
        clamp(t / 0.85, 0, 1) *
        clamp(Math.min(e.frontLoad, e.rearLoad) / 650, 0, 1) *
        (1 - W1) ** 3,
      O2 = 0.77 * $;
    U += clamp((O2 - U) * 5, -9, 9) * a2 * d;
  }
  if (e.riderModel) {
    // C's differential equations supply a contact wrench. Never integrate a second pose.
    const shear = Math.atan2(e.side, Math.hypot(4, e.speed));
    const edge = -Math.tanh(10 * shear) * t * (e.frontLoad + e.rearLoad) * (1.48 + 1.45 * f);
    e.sideForce = (0.6 * (U - e.side) * BIKE_MASS) / d + 0.4 * edge;
    e.yawMoment = (($ - e.spinRate) * BIKE_MASS * 0.58) / d;
    e.turnDrag = ((s - e.speed) * BIKE_MASS) / d;
    const lean = clamp(-Math.atan2(0.57 * k2 + 0.43 * $ * s, 9.81), -0.58, 0.58);
    e.rollTarget = lerp(e.rollTarget || 0, 0.88 * m + 0.12 * lean * X, 1 - Math.exp(-7 * d));
    return;
  }
  let c4 = $ * d,
    j4 = Math.cos(c4),
    B4 = Math.sin(c4);
  ((e.speed = s * j4 + U * B4), (e.side = U * j4 - s * B4), (e.heading += c4), (e.spinRate = $));
  let $6 = s * Math.sin(c) + U * Math.cos(c),
    z5 = s * Math.cos(c) - U * Math.sin(c);
  if (track.path3) {
    let a2 = pathAt(e.d).h,
      O2 = pathAt(e.d + 0.5).h - pathAt(e.d - 0.5).h;
    z5 /= clamp(1 - e.worldX * O2, 0.55, 1.6);
    let V2 = pathAt(e.d + z5 * d).h - a2;
    if (((e.heading -= V2), n && (e.camera -= V2), e.chase)) for (let C4 of e.chase.samples) C4.yaw -= V2;
  }
  ((e.worldX += $6 * d), (e.d += z5 * d), (e.x = e.worldX - center(e.d)), (e.vx = $6 - z5 * slope(e.d)));
  let b9 = clamp(-Math.atan2(0.57 * k2 + 0.43 * $ * s, 9.81), -0.92, 0.92) * (l ? 1 : 0.42);
  if (e.grounded) {
    let a2 = clamp((e.frontLoad + e.rearLoad) / 2403, 0, 1),
      O2 = race.leanMode ? m * 0.88 + clamp(b9, -0.58, 0.58) * 0.12 * X : b9;
    e.rollTarget = lerp(e.rollTarget || 0, O2, 1 - Math.exp(-d * 7));
    let V2 = (e.rollTarget - e.lean) * 105 - e.leanV * 23;
    ((e.balanceDelta = (1 - r2) * (race.leanMode ? clamp(V2, -95, 95) : V2) * d * (race.leanMode ? a2 : 1)),
      (e.leanV += e.balanceDelta));
  }
  e.leanV -= d * (1 - o) * 2 * e.leanV;
  let T3 = e.lean + e.leanV * d,
    X8 = Math.abs(e.side) / Math.max(1, Math.hypot(e.speed, e.side)),
    Ee =
      e.grounded &&
      Math.abs(e.side) > 6 &&
      X8 > 0.53 &&
      (e.breakaway > 0.08 || T1 > 0.2 || Math.abs($) > 1.9);
  if (
    ((e.skidTime = clamp((e.skidTime || 0) + (Ee ? d : -d * 2), 0, 1)),
    !n && e.body && e.skidTime > 0.17 && X8 > 0.62)
  ) {
    spill(e, -Math.sign(e.side), Math.min(16, Math.abs(e.side)));
    return;
  }
  if (
    e.body &&
    e.grounded &&
    ((r2 > 0 && o2 < 0.15) || (!n && e.breakaway > 0.12)) &&
    T3 * e.leanV > 0 &&
    -0.5 * (e.frontTravel + e.rearTravel) + 0.47 * Math.cos(T3) - 0.3 * Math.abs(Math.sin(T3)) - 0.09 <= 0
  ) {
    ((e.lean = T3), spill(e, -Math.sign(T3), 0));
    return;
  }
  e.lean = clamp(T3, -1, 1);
}
const modeDPhysics = (() => {
  const C = (v, a, b) => Math.max(a, Math.min(b, v)),
    add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    length = (a) => Math.hypot(...a),
    unit = (a, f = [0, 1, 0]) => {
      let m = length(a);
      return m > 1e-8 ? mul(a, 1 / m) : f.slice();
    },
    project = (a, n) => sub(a, mul(n, dot(a, n))),
    mix = (a, b, k) => add(mul(a, 1 - k), mul(b, k)),
    angle = (a, b) => Math.atan2(dot(cross(a, b), [0, 1, 0]), dot(a, b));
  const Y = [0, 1, 0],
    zero = () => [0, 0, 0],
    smooth = (x) => {
      x = C(x, 0, 1);
      return x * x * (3 - 2 * x);
    },
    wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x)),
    near = (x, ref) => ref + wrap(x - ref);
  function rotate(v, axis, a) {
    return add(
      add(mul(v, Math.cos(a)), mul(cross(axis, v), Math.sin(a))),
      mul(axis, dot(axis, v) * (1 - Math.cos(a)))
    );
  }
  function basis(heading, lean, pitch) {
    const c = Math.cos(heading),
      s = Math.sin(heading),
      r = [c * Math.cos(lean), Math.sin(lean), s * Math.cos(lean)],
      u0 = [-c * Math.sin(lean), Math.cos(lean), -s * Math.sin(lean)],
      b0 = [-s, 0, c];
    return { r, u: rotate(u0, r, pitch), b: rotate(b0, r, pitch) };
  }
  function pose(q, prevHeading, prevLean) {
    let h = Math.atan2(q.r[2], q.r[0]),
      l = Math.asin(C(q.r[1], -1, 1)),
      p = Math.atan2(-q.b[1], q.u[1]);
    let h2 = near(h + Math.PI, prevHeading),
      h1 = near(h, prevHeading);
    if (Math.abs(h2 - prevHeading) + 0.15 < Math.abs(h1 - prevHeading)) {
      h = h2;
      l = near(Math.PI - l, prevLean);
      p = wrap(p + Math.PI);
    } else h = h1;
    return { heading: h, lean: l, pitch: p };
  }
  function local(q, x, y, z) {
    return add(add(mul(q.r, x), mul(q.u, y)), mul(q.b, z));
  }
  function inertia(q, vec, I) {
    return add(
      add(mul(q.r, dot(q.r, vec) / I[0]), mul(q.u, dot(q.u, vec) / I[1])),
      mul(q.b, dot(q.b, vec) / I[2])
    );
  }
  function momentum(q, omega, I) {
    return add(
      add(mul(q.r, dot(q.r, omega) * I[0]), mul(q.u, dot(q.u, omega) * I[1])),
      mul(q.b, dot(q.b, omega) * I[2])
    );
  }
  function turn(q, omega, h) {
    let a = length(omega) * h;
    if (a < 1e-10) return;
    let ax = unit(omega);
    q.r = unit(rotate(q.r, ax, a));
    q.u = unit(project(rotate(q.u, ax, a), q.r));
    q.b = unit(cross(q.r, q.u));
  }
  function create(p, v, q, omega, spin) {
    return {
      p: p.slice(),
      v: v.slice(),
      q: { r: q.r.slice(), u: q.u.slice(), b: q.b.slice() },
      omega: omega.slice(),
      spin: spin.slice(),
      steer: 0,
      bar: 0,
      contact: [null, null],
      forces: [0, 0],
      slip: [0, 0],
      travel: [0, 0],
      normal: Y.slice(),
      impact: 0,
      impactSide: 1,
      grounded: false,
      rollAssist: 0,
      pitchAssist: 0,
      airtime: 0,
      telemetry: {},
      reference: { touchTime: 0, rollTarget: 0 },
    };
  }
  // Directional sweep of a rounded tyre profile along the actual suspension axis.
  // Environment returns a signed distance and outward world-space normal.
  function wheelContact(body, env, front, arm, steer, unified, longTravel) {
    const q = body.q,
      f = mul(q.b, -1),
      axle = front ? rotate(q.r, q.u, -steer) : q.r,
      rolling = front ? rotate(f, q.u, -steer) : f;
    const down = unit(add(mul(q.u, -1), mul(f, front ? 0.23 : 0))),
      rest = longTravel ? 0.34 : 0.24,
      extension = longTravel ? 0.17 : 0.145,
      compression = longTravel ? 0.33 : 0.21;
    const nominal = add(body.p, local(q, 0, 0.43 - 0.94, front ? -arm : arm)),
      anchor = sub(nominal, mul(down, rest));
    const evaluate = (t) => {
      const center = add(anchor, mul(down, t)),
        s = env.surface(center);
      if (!s) return null;
      const n = unit(s.n),
        radial = project(n, axle),
        radialLen = length(radial),
        offset = add(mul(unit(radial, n), 0.34), mul(n, 0.09));
      return {
        gap: s.distance - dot(offset, n),
        n,
        center,
        offset,
        point: sub(center, offset),
        grip: s.grip ?? 1,
        t,
      };
    };
    let lo = rest - compression,
      hi = rest + extension,
      a = evaluate(lo),
      b = evaluate(hi);
    if (!b || b.gap > 0) return null;
    // A ray facing out of the contacted surface must not create an adhesive force.
    if (dot(down, b.n) > -0.1) return null;
    if (a && a.gap < 0) {
      b = a;
    } else {
      for (let i = 0; i < 9; i++) {
        let m = (lo + hi) * 0.5,
          s = evaluate(m);
        if (!s || s.gap > 0) lo = m;
        else {
          hi = m;
          b = s;
        }
      }
    }
    const alignment = -dot(down, b.n);
    if (alignment < 0.1) return null;
    let travel = rest - b.t,
      armVec = sub(b.point, body.p),
      velocity = add(body.v, cross(body.omega, armVec));
    const rate = -dot(velocity, b.n) / Math.max(0.35, alignment),
      preload = front ? 1157 : 1246;
    const deep = C((travel - 0.038) / 0.105, 0, 1),
      damper =
        rate > 0
          ? (unified ? 1350 : 1080) + (unified ? 2600 : 3890) * deep * deep
          : 440 + (unified ? 730 : 1035) * deep * deep + 400 * smooth((-rate - 1.3) / 2.7);
    let normal = C(
      (preload +
        travel * 13800 +
        rate * damper +
        Math.max(0, travel - 0.112) * 76000 +
        Math.min(0, travel + 0.105) * 95000 +
        Math.max(0, -b.gap) * 85000) /
        Math.max(0.5, alignment),
      0,
      22000
    );
    // A zero-load suspension contact still determines the physical wheel position.
    // It is not a driven or load-bearing patch until the damper produces a positive load.
    const forward = unit(project(rolling, b.n), unit(cross(b.n, axle), f)),
      right = unit(cross(forward, b.n), axle);
    return { ...b, travel, arm: armVec, velocity, normal, forward, right, axle, alignment };
  }
  // Carry relative wheel displacement between the local tangent frames.
  function axleStep(body, patch, index, dt, armLength) {
    const mass = index ? 18 : 14,
      rest = index ? 1246 : 1157,
      axes = (body.axles ??= [null, null]);
    const axis = patch?.n || body.normal,
      arm = local(body.q, 0, -0.51, index ? armLength : -armLength);
    const rate = dot(add(body.v, cross(body.omega, arm)), axis),
      height = patch ? -patch.travel * patch.alignment + Math.min(0, patch.gap) : 0;
    const wheel = (axes[index] ??= { y: -rest / 235000, v: rate, road: 0, load: 0, travel: 0, rate });
    // Rebase the axle to the new contact plane without discarding its suspension stroke.
    wheel.y = wheel.travel;
    wheel.v += rate - wheel.rate;
    const road = patch ? -height : -1000;
    wheel.road = road;
    const result = sharedAxle(wheel, 0, road, rate, mass, rest, dt, body.rebound, 9.81 * axis[1]);
    wheel.travel = wheel.y - rate * dt;
    wheel.rate = rate;
    body.travel[index] = C(wheel.travel, -0.17, 0.273);
    wheel.axis = axis;
    wheel.arm = arm;
    wheel.force = result.force;
    if (!patch) return null;
    patch.travel = body.travel[index];
    patch.tyreLoad = result.instant;
    patch.normal = result.instant;
    return patch;
  }
  function step(body, input, env, dt) {
    let mass = input.mass || 245,
      I = input.inertia || [134, 460, 105],
      radius = 0.43,
      wheelI = 1.8;
    const h = dt / Math.max(1, Math.ceil(dt * 480)),
      count = Math.round(dt / h),
      pitchCommand = C(input.airPitch || 0, -1, 1);
    body.impact = 0;
    body.contactImpulse = [0, 0, 0];
    body.loadPoint = 0;
    body.peakLoad = 0;
    for (let k = 0; k < count; k++) {
      const q = body.q,
        f = mul(q.b, -1),
        speed = dot(body.v, f),
        velocityMag = length(body.v),
        cmd = C(input.steer, -1, 1),
        groundSpeed = length(project(body.v, body.normal));
      // Rider commands a steering angle. The tyre patches alone turn the chassis.
      const n0 = body.normal,
        tf = unit(project(f, n0), f),
        tr = unit(cross(tf, n0), q.r),
        ts = dot(body.v, tf),
        tv = dot(body.v, tr);
      const localYaw = -dot(body.omega, n0),
        nu = unit(project(n0, q.b), q.u);
      const localLean = Math.atan2(dot(cross(nu, q.u), q.b), dot(nu, q.u));
      const ref = body.reference;
      Object.assign(ref, {
        speed: ts,
        side: tv,
        heading: 0,
        spinRate: localYaw,
        lean: localLean,
        leanV: dot(body.omega, q.b),
        bar: body.bar,
        steer: body.steer,
        frontLoad: body.contact[0]?.normal ?? (body.grounded ? 1157 : 0),
        rearLoad: body.contact[1]?.normal ?? (body.grounded ? 1246 : 0),
        frontForce: body.forces[0],
        rearForce: body.forces[1],
        frontTravel: body.travel[0],
        rearTravel: body.travel[1],
        tireSlip: body.slip[1],
        grounded: body.grounded,
        throttle: input.throttle ?? C(input.drive / 13.5, 0, 1),
        worldX: 0,
        d: 0,
      });
      const v = Math.abs(ts),
        wheelbase = (input.frontArm || 0.83) + (input.rearArm || 0.77);
      const hot = ((body.scrubJ || 0) * Math.exp(-h * (0.26 + 0.004 * groundSpeed))) / 135000,
        fade = (hot * hot) / (1 + hot * hot);
      body.scrubJ = (body.scrubJ || 0) * Math.exp(-h * (0.26 + 0.004 * groundSpeed));
      if (input.rider) {
        // Evaluate C in the instantaneous tangent plane.
        Object.assign(ref, {
          riderModel: true,
          build: input.build,
          frontOmega: body.spin[0],
          rearOmega: body.spin[1],
          frontSpin: 0,
          rearSpin: 0,
          patchF: ref.frontLoad,
          patchR: ref.rearLoad,
        });
        // C's cornering demand expressed as tyre capacity instead of vertical force.
        const bend =
          ref.frontLoad > 60 && ref.rearLoad > 60
            ? C(Math.abs(Math.sin(localLean)) * 1.45 + 0.45 * C((Math.abs(localYaw) * v) / 12, 0, 1), 0, 1) *
              C(v / 7, 0, 1)
            : 0;
        ref.cornerLoad =
          (ref.cornerLoad || 0) +
          (bend - (ref.cornerLoad || 0)) * (1 - Math.exp(-h * (bend > (ref.cornerLoad || 0) ? 13 : 8)));
        const capacity = 1 + (1550 * ref.cornerLoad) / 2403;
        for (const wheel of ['frontLoad', 'rearLoad']) {
          const key = wheel + 'Filtered';
          ref[key] =
            ref[wheel] > 0
              ? (ref[key] ?? ref[wheel]) +
                (ref[wheel] * capacity - (ref[key] ?? ref[wheel])) * (1 - Math.exp(-32 * h))
              : 0;
          ref[wheel] = ref[key];
        }
        ref.loose = C((1 - (input.terrainGrip ?? 1)) / 0.28, 0, 1);
        referenceDrive(ref, h, input.drive || 0, (input.brake || 0) * 0.935, input.grip || 1, 0);
        if (body.grounded) {
          let sand = (body.sandRef ??= {}),
            { rearFlex, steer, slide } = sand;
          Object.assign(sand, ref);
          sand.rearFlex = rearFlex;
          sand.steer = steer ?? ref.steer;
          sand.slide = slide ?? ref.slide;
          sand.frontLoad = lerp(ref.patchF, ref.frontLoad, 0.35);
          sand.rearLoad = lerp(ref.patchR, ref.rearLoad, 0.35);
          steerBike(sand, h, cmd, input.grip || 1, input.brake > 0.02, true, true);
        } else body.sandRef = null;
        referenceSteering(ref, h, cmd, input.grip || 1, input.brake > 0.02, true);
        body.bar = ref.bar;
        body.steer = ref.steer;
      } else if (input.unified) {
        // Rider steers relative to front patch motion. Let the fork follow
        // lateral drift and resist rapid yaw through the steering head.
        // Progressive steering damping as the tyre rolls up to speed.
        const rollingWeight = (v * v) / (v * v + 15 * 15);
        body.bar += (cmd - body.bar) * (1 - Math.exp(-h * (14 - 5 * rollingWeight)));
        const flow = Math.atan2(tv + 0.83 * localYaw, Math.max(4, ts));
        const rate = body.forkVelocity || 0;
        const trailMoment = 0.017 * (body.contact[0]?.lateral || 0);
        const leverage = 1 + (0.95 - 0.45 * body.bar * body.bar) * Math.exp(-((v / 5.5) ** 2));
        const moment =
          (250 - 48 * body.bar * body.bar) * leverage * body.bar -
          420 * body.steer -
          (14 + 5 * rollingWeight) * rate -
          trailMoment +
          smooth((body.contact[0]?.normal || 0) / 340) *
            ((390 - 45 * rollingWeight) * flow - (140 + 5 * rollingWeight) * localYaw + tv);
        body.forkVelocity = rate + (h * moment) / 0.18;
        body.steer += h * body.forkVelocity;
      } else if (input.carve) {
        // Use C's bar response, trail and slip correction in the road tangent frame.
        referenceSteering(ref, h, cmd, input.grip, input.brake > 0, true, true);
        body.bar = ref.bar;
        const ratio = smooth((ts - 4) / 10),
          fast = smooth((ts - 15) / 15);
        const goal = ref.bar * Math.min(1.55, ((28 + 24 * fast) * (1 - 0.38 * fast)) / Math.max(7, ts));
        const flow = Math.atan2(tv + 0.83 * localYaw, Math.max(3, ts));
        const aim = flow + C((goal - localYaw + 0.16 * tv) * 0.4 + 0.035 * ref.bar, -0.33, 0.33);
        body.steer = ref.steer + ratio * (C(aim, -1.2, 1.2) - ref.steer) * (1 - Math.exp(-h * 110));
      } else {
        body.barInput =
          (body.barInput ?? body.bar) + (cmd - (body.barInput ?? body.bar)) * (1 - Math.exp(-h * 85));
        body.bar +=
          (body.barInput - body.bar) *
          (1 - Math.exp(-h * (16 + 3 * smooth(Math.abs(cmd)) + 13 * smooth((-cmd * body.bar) / 0.55))));
        const lock = Math.atan(
          (wheelbase * 2.05 * (1 + 0.13 * (1 - smooth(v / 12)))) / Math.sqrt(26 + v * v + 0.48 * tv * tv) +
            0.078 * smooth(v / 49)
        );
        // Dissipated lateral work heats the tread. Rolling and air cool it.

        const slipAngle = Math.atan2(tv, Math.max(4, v));
        const trail =
          (1 - smooth((Math.abs(slipAngle) - 0.22) / 1.25)) *
          (0.72 + 0.55 * smooth(Math.abs(slipAngle) / 0.22)) *
          Math.atan2(tv - (input.rearArm || 0.77) * localYaw, Math.max(5, v)) *
          smooth(groundSpeed / 9) *
          (0.9 + 0.1 * smooth(groundSpeed / 30));
        // When the rider reverses steering, opposing trail must not cancel the held command.
        const opposingTrail =
          smooth((-body.bar * trail) / 0.09) *
          smooth(Math.abs(body.bar) / 0.5) *
          smooth((groundSpeed - 12) / 16);
        const baseSteer =
          body.bar *
            (0.84 + 0.16 * body.bar * body.bar - 0.085 * smooth((groundSpeed - 14) / 13) * body.bar ** 4) *
            lock +
          trail *
            (0.37 + (1 - 0.37) * smooth(Math.hypot(body.bar * 1.67, slipAngle * 3))) *
            (1 - 0.15 * (body.rearBreakaway || 0)) *
            (1 - 0.65 * opposingTrail);
        const frontFlow = Math.atan2(tv + (input.frontArm || 0.83) * localYaw, Math.hypot(ts, 2));
        const caster =
          (1 - smooth((Math.abs(slipAngle) - 1.08) / 0.42)) *
          smooth((Math.abs(slipAngle) - 0.14) / 0.22) *
          smooth((groundSpeed - 8) / 12);
        // Let the front tyre follow incoming flow under countersteer even
        // as longitudinal speed falls and lateral speed dominates.
        const counter = smooth((body.bar * slipAngle) / 0.29) * smooth(groundSpeed / 6);
        const align = (caster + (1 - caster) * counter) * (1 - 0.1 * smooth((groundSpeed - 14) / 14));
        const target =
          baseSteer +
          align *
            (frontFlow -
              0.045 * localYaw +
              body.bar * (0.0338 + 0.0572 * body.bar ** 4 + 0.015 * counter) -
              baseSteer);
        const forkRate =
          24 + 24 * align + 24 * smooth(groundSpeed / 26) * (1 - smooth(Math.abs(slipAngle) / 0.75));
        // Only a loaded front tyre can transmit aligning torque to the bars.
        const frontLoad = body.contact[0]?.normal ?? (body.forkSupport === undefined ? 1157 : 0);
        const supportGoal = smooth(frontLoad / 340);
        body.forkSupport =
          (body.forkSupport ?? 1) + (supportGoal - (body.forkSupport ?? 1)) * (1 - Math.exp(-h * 35));
        const wheelTarget = target / Math.pow(1 + (target / (0.93 + 0.85 * align)) ** 6, 1 / 6);
        // Keep the fork's previous alignment as the contact force fades.
        if (frontLoad > 0) {
          body.lastTrail = wheelTarget;
          body.freeFork = body.steer;
        } else
          body.freeFork =
            (body.freeFork ?? body.steer) +
            (0.27 * body.bar - (body.freeFork ?? body.steer)) * (1 - Math.exp(-h * 9));
        const freeTarget = body.freeFork;
        const barTarget = freeTarget + ((body.lastTrail ?? body.steer) - freeTarget) * body.forkSupport;
        const response = 7 + (forkRate - 7) * body.forkSupport;
        body.steer += (barTarget - body.steer) * (1 - Math.exp(-response * h));
      }
      ref.steer = body.steer;
      if (!input.rider)
        ref.rollTarget += (-0.5 * body.bar * smooth(v / 14) - ref.rollTarget) * (1 - Math.exp(-7 * h));
      ref.touchTime = Math.max(0, (ref.touchTime || 0) - h);
      // Landing timer for rider balance and impact detection.
      if (!input.unified && body.airtime > 0.12) body.skidCatch = 0.65;
      body.skidCatch = Math.max(0, (body.skidCatch || 0) - h);
      const skidCatch = input.unified
        ? 0
        : smooth(body.skidCatch / 0.65) * smooth((Math.abs(tv) - 1.5) / 5) * smooth((groundSpeed - 3) / 8);
      const contacts = [
        wheelContact(body, env, true, input.frontArm || 0.83, body.steer, input.unified, input.rider),
        wheelContact(body, env, false, input.rearArm || 0.77, 0, input.unified, input.rider),
      ];
      let airStep = null,
        force = [0, -mass * 9.81, 0],
        torque = zero(),
        normSum = zero(),
        load = 0;
      const apply = (F, arm) => {
        force = add(force, F);
        torque = add(torque, cross(arm, F));
      };
      // A unilateral collision impulse at a mechanical bump-stop or body collider.
      // Unlike a force cap, it can stop high-speed penetration during a hard landing.
      const impactImpulse = (arm, n, penetration, restitution = 0) => {
        let v = add(body.v, cross(body.omega, arm)),
          closing = -dot(v, n),
          K = 1 / mass + dot(n, cross(inertia(q, cross(arm, n), I), arm));
        let j = Math.max(0, ((1 + restitution) * closing) / Math.max(1e-6, K)); // Correct overlap in position space without adding launch velocity.
        if (penetration > 0.012) body.p = add(body.p, mul(n, Math.min(0.012, (penetration - 0.012) * 0.14)));
        if (j) {
          let J = mul(n, j);
          body.v = add(body.v, mul(J, 1 / mass));
          body.omega = add(body.omega, inertia(q, cross(arm, J), I));
        }
        return { j, closing };
      };
      if (input.rider) {
        body.settle = Math.max(0, (body.settle || 0) - h);
        if (!body.grounded && body.airtime > 0.16 && body.v[1] < -1.5) body.settle = 0.48;
        body.rebound = C(body.settle / 0.32, 0, 1);
        for (let idx = 0; idx < 2; idx++) {
          contacts[idx] = axleStep(
            body,
            contacts[idx],
            idx,
            h,
            idx ? input.rearArm || 0.77 : input.frontArm || 0.83
          );
          const axle = body.axles[idx];
          const suspendedForce = (axle.force * mass) / (mass - 32);
          force = add(force, mul(axle.axis, suspendedForce));
          torque = add(torque, mul(cross(axle.arm, axle.axis), axle.force));
        }
      }
      if (input.unified) {
        const request =
          input.brake > 0 || input.finish ? 0 : Math.max(0, pitchCommand) * smooth(Math.max(0, ts) / 3);
        body.shift = body.shift || 0;
        body.shift += (request - body.shift) * (1 - Math.exp(-h * (pitchCommand < 0 ? 14 : 8)));
      } else
        body.shift =
          (body.shift || 0) +
          ((input.lift ? 1 : 0) - (body.shift || 0)) * (1 - Math.exp(-h * (input.lift ? 7 : 5)));
      const grip = C(input.grip || 1, 0.15, 2.5),
        brake = C(input.brake || 0, 0, 1.8),
        drive = input.carve
          ? input.drive || 0
          : (input.drive || 0) *
            (0.74 +
              0.4 * Math.exp(-Math.abs(body.spin[1] * radius) / 2.4) +
              0.26 * smooth((Math.abs(body.spin[1] * radius) - 12) / 28)) *
            (1 + 0.32 * (1 - smooth(groundSpeed / 16)));
      for (let i = 0; i < 2; i++) {
        let c = contacts[i],
          omega = body.spin[i] || 0,
          driveTorque =
            i === 1 ? mass * radius * drive * C(1 - (Math.abs(omega) * radius - 66) / 13, 0, 1) : 0,
          brakeTorque = brake * (i === 0 ? 790 : input.unified ? 500 : 1050);
        // Rear tread transmits more drive at walking speed. Let engine torque
        // fall progressively as rubber outruns the contact patch under power.
        if (input.carve && i === 1 && c && driveTorque > 0) {
          const excess = Math.max(0, omega * radius - dot(c.velocity, c.forward));
          driveTorque /= 1 + 0.085 * excess * (1 - smooth(groundSpeed / 23));
        }
        // Rear drive and both brakes integrate wheel spin; braking never reverses a wheel.
        omega += (driveTorque * h) / wheelI;
        omega = Math.sign(omega) * Math.max(0, Math.abs(omega) - (brakeTorque * h) / wheelI);
        if (!c) {
          if (body.patchForce) body.patchForce[i].fill(0);
          body.spin[i] = input.rider
            ? i
              ? ref.rearOmega
              : ref.frontOmega
            : C(omega * Math.exp(-h * 0.15), -220, 220);
          body.forces[i] = 0;
          body.slip[i] = 0;
          if (!input.rider) body.travel[i] = -0.145;
          continue;
        }
        if (c.gap < -0.025) {
          const hit = impactImpulse(c.arm, c.n, -c.gap);
          c.velocity = add(body.v, cross(body.omega, c.arm));
          // A bottomed tyre carries an impulsive load beyond the spring force.
          // Resist lateral slip at the patch, bounded by that load and tyre grip.
          if (input.unified && !input.rider && hit.j > 0) {
            const axis = c.right,
              lever = cross(c.arm, axis);
            const inverseMass = 1 / mass + dot(lever, inertia(q, lever, I));
            // A brief bump-stop impact has limited time to build tread shear.
            const limit = Math.min(hit.j, c.normal * h) * grip * c.grip;
            const J = mul(axis, C(-dot(c.velocity, axis) / inverseMass, -limit, limit));
            body.v = add(body.v, mul(J, 1 / mass));
            body.omega = add(body.omega, inertia(q, cross(c.arm, J), I));
            c.velocity = add(body.v, cross(body.omega, c.arm));
          }
        }
        if (input.rider) {
          const longitudinal = i ? ref.rearForce : ref.frontForce + ref.turnDrag;
          // Resolve the yaw couple at the actual contact arms, including the
          // moment from drive and brake forces when the chassis is banked.
          const fa = contacts[0]?.arm,
            ra = contacts[1]?.arm;
          const frontZ = fa ? dot(fa, tf) : 0.83,
            rearZ = ra ? dot(ra, tf) : -0.77;
          const driveMoment =
            (fa ? dot(fa, tr) * (ref.frontForce + ref.turnDrag) : 0) + (ra ? dot(ra, tr) * ref.rearForce : 0);
          const slip = tv - 0.77 * localYaw;
          const ratio = Math.abs(slip) / Math.hypot(8, ts);
          const fadeH = (ratio * ratio) / (ratio * ratio + 0.35 ** 2);
          const edging = smooth(Math.max(0, -localLean * ref.bar) / 0.34);
          const rearLoss = edging * (0.27 + 0.33 * ref.loose) * fadeH * ref.throttle;
          const rearDemand =
            (ref.sideForce * frontZ - ref.yawMoment - driveMoment) / Math.max(0.65, frontZ - rearZ);
          const released = rearDemand * rearLoss;
          let rollingGrip = Math.max(0, ts) / Math.hypot(1, ts, 2 * slip),
            counter = rollingGrip * Math.tanh(Math.max(0, slip * ref.bar) / 2),
            rearSlipLoss =
              (((0.25 * (1 - counter) * (1 - 0.97 / (1 + 25 * ref.bar * ref.bar)) * slip * slip) /
                (slip * slip + 7 + 0.055 * ts * ts)) *
                (ref.sideForce * frontZ - ref.yawMoment - driveMoment)) /
              Math.max(0.65, frontZ - rearZ),
            totalSide = ref.sideForce * (1 - 0.04 / (1 + (tv / 4) ** 2)) - rearSlipLoss - released,
            yaw =
              (3600 + 1600 * ref.loose) *
                rollingGrip *
                (cmd - ref.bar) *
                Math.tanh(Math.max(0, (cmd * slip) / 3)) +
              counter * ((-2400 - 1400 * ref.loose) * localYaw) +
              ref.yawMoment * (1 + 0.36 / (1 + (tv / 4) ** 2)) +
              driveMoment -
              rearZ * (released + rearSlipLoss) -
              (85 + (195 * (1 - ref.loose) * localYaw * localYaw) / (4 + localYaw * localYaw)) *
                localYaw *
                Math.abs(localYaw) -
              (((0.15 * (310 + 155 * localYaw * localYaw) * localYaw * tv * tv) / (tv * tv + 36)) *
                (1 - fadeH)) /
                (1 + (tv / 5) ** 4),
            blendLoose = body.sandRef && body.grounded ? ref.loose : 0;
          if (body.sandRef && body.grounded) {
            let share = ((1 - blendLoose) * 0.66) / (1 + (slip / Math.hypot(2, ts * 0.22)) ** 4);
            totalSide += share * (body.sandRef.sideForce - totalSide);
            yaw += share * (body.sandRef.yawMoment + driveMoment - yaw);
            let carve = (Math.abs(ref.bar) * (1 - blendLoose)) / (1 + (slip / Math.hypot(3, ts * 0.19)) ** 2);
            let bank = (0.16 * Math.tanh(Math.sin(localLean) ** 2 / 0.16) * ts * ts) / (ts * ts + 900);
            totalSide *=
              1 +
              (0.31 + 2 * bank) * carve -
              (0.29 * rollingGrip * (1 - blendLoose)) / (1 + 12 * ref.bar * ref.bar);
            yaw +=
              (860 + 5500 * bank) * carve * ref.bar +
              (1 - blendLoose) *
                rollingGrip ** 2 *
                (((2900 + 3950 / (1 + (ts / 26) ** 4)) * Math.tanh(slip / 6) - 450 * localYaw) *
                  Math.tanh(4 * Math.abs(ref.leanV)));
            let free = ((1 - blendLoose) * rollingGrip) / (1 + 9 * ref.bar * ref.bar);
            yaw +=
              (-1150 * localYaw - yaw) * 0.75 * free +
              ((1 - blendLoose) *
                smooth(Math.abs(slip) / 9) *
                (1900 * Math.tanh(slip / 6) - 600 * localYaw)) /
                (1 + 25 * ref.bar * ref.bar);
          }
          if (blendLoose) {
            yaw +=
              blendLoose *
              (body.sandRef.yawMoment * 1.2 +
                driveMoment -
                135 * localYaw +
                850 * (cmd - ref.bar) +
                550 * ref.bar * Math.tanh(Math.max(0, slip * ref.bar) / 4) -
                yaw);
            totalSide += blendLoose * (body.sandRef.sideForce - totalSide);
          }
          // Allocate both patches together. When one unloads, reduce total
          // cornering force before sacrificing the requested yaw moment.
          const span = Math.max(0.65, frontZ - rearZ);
          const room = (j, long) => {
            const c = contacts[j];
            if (!c) return 0;
            const max =
              grip *
              c.grip *
              c.normal *
              Math.max(1, Math.sqrt((1200 + 1200 * ref.loose) / Math.max(40, c.normal + 1200 * ref.loose))) *
              (1 + (1550 * ref.cornerLoad) / 2403) *
              (j ? 4.3 : 4.25);
            return Math.sqrt(Math.max(0, max * max - long * long));
          };
          const front = room(0, ref.frontForce + ref.turnDrag),
            rear = room(1, ref.rearForce);
          let side = (totalSide * (i ? frontZ : -rearZ) + (i ? -1 : 1) * yaw) / span;
          if (frontZ > 0.1 && rearZ < -0.1 && fa && ra) {
            const budget = frontZ * front - rearZ * rear;
            const momentScale = Math.max(
                1,
                (2.65 - 1.2 * ref.loose) * grip * (frontZ * contacts[0].normal - rearZ * contacts[1].normal)
              ),
              target = C(yaw / (1 + (1 - blendLoose) * (yaw / momentScale) ** 4) ** 0.25, -budget, budget);
            const lo = Math.max((-front * span - target) / -rearZ, (-rear * span + target) / frontZ);
            const hi = Math.min((front * span - target) / -rearZ, (rear * span + target) / frontZ);
            side = (C(totalSide, lo, hi) * (i ? frontZ : -rearZ) + (i ? -1 : 1) * target) / span;
          }
          const right = unit(project(tr, c.n), c.right),
            forward = unit(cross(c.n, right), c.forward);
          const cap =
            grip *
            c.grip *
            c.normal *
            Math.max(1, Math.sqrt((1200 + 1200 * ref.loose) / Math.max(40, c.normal + 1200 * ref.loose))) *
            (1 + (1550 * ref.cornerLoad) / 2403) *
            (i ? 4.3 : 4.25);
          const demand = Math.hypot(side, longitudinal);
          // Share tyre capacity under slip. Each patch takes distance to develop shear.
          const crossSpeed = Math.abs(dot(c.velocity, right)),
            along = Math.abs(dot(c.velocity, forward)),
            slipRatio = crossSpeed / Math.hypot(3.8, 0.255 * along),
            slide = (slipRatio * slipRatio) / (1 + slipRatio * slipRatio),
            loadRatio = c.normal / (mass * 9.81 * 0.5),
            over = Math.max(0, loadRatio - 1),
            nominalGrip = cap / (c.normal || 1),
            capacity =
              (Math.min(c.normal, c.tyreLoad) *
                (nominalGrip +
                  (grip * c.grip * (i ? 1.07 : 1.16) - nominalGrip) * slide * (1 - 0.65 * blendLoose))) /
              Math.sqrt(1 + 0.32 * over * over * (slide + 0.32 * (1 - slide) * (1 - blendLoose))),
            pair = (body.patchForce ??= [
              [0, 0],
              [0, 0],
            ]),
            patch = pair[i],
            blend =
              1 -
              Math.exp(
                (-h * Math.hypot(6, along, crossSpeed)) /
                  (0.09 +
                    0.19 * (1 - blendLoose) * (1 - slide) +
                    0.39 * slide +
                    (0.36 * slide * over) / (1 + over) +
                    0.45 * (1 - blendLoose) * slide * slide)
              ),
            scale =
              capacity > 0
                ? 1 / Math.pow(1 + (demand / capacity) ** (5 + 1 * blendLoose), 1 / (5 + 1 * blendLoose))
                : 0;
          patch[0] += (longitudinal * scale - patch[0]) * blend;
          patch[1] += (side * scale - patch[1]) * blend;
          const bound = Math.min(1, capacity / Math.max(0.001, Math.hypot(...patch)));
          c.longitudinal = patch[0] * bound;
          c.lateral = patch[1] * bound;
          apply(add(mul(forward, c.longitudinal), mul(right, c.lateral)), c.arm);
          normSum = add(normSum, mul(c.n, c.normal));
          load += c.normal;
          body.spin[i] = i ? ref.rearOmega : ref.frontOmega;
          body.forces[i] = c.longitudinal;
          body.slip[i] = c.slip = body.spin[i] * radius - dot(c.velocity, c.forward);
          body.travel[i] = c.travel;
          continue;
        }
        let vLong = dot(c.velocity, c.forward),
          vSide = dot(c.velocity, c.right),
          slip = omega * radius - vLong;
        // Tyre load sensitivity under shock compression. Preserve steady cornering.
        const staticLoad = (mass * 9.81) / 2;
        const overload = input.unified ? Math.max(0, c.normal / staticLoad - 2) : 0;
        const normalGrip = c.normal * grip * c.grip;
        const lateralGrip = normalGrip / Math.sqrt(1 + overload * overload * 0.2);
        const floor = i ? 0.42 + 0.38 * smooth((groundSpeed - 9) / 10) : 0.16,
          sliding = floor + (1 - floor) / (1 + (vSide / Math.hypot(i ? 3 : 2.5, 0.25 * groundSpeed)) ** 2);
        const lockSlip =
          smooth((Math.abs(vLong) - Math.abs(omega * radius)) / Math.max(4, Math.abs(vLong))) * smooth(brake);
        const carveSpeed = smooth((ts - 15) / 30);
        const capLong = input.unified
          ? 1.55 * normalGrip
          : input.carve
            ? (1.45 + (i && !brake ? 0.085 * (1 - smooth(groundSpeed / 20)) : 0)) *
              normalGrip *
              (0.64 + 0.36 / (1 + (slip * slip + 0.25 * vSide * vSide) / 100))
            : (1.8 + 0.55 * Math.min(1, brake)) *
              (1 - 0.25 * brake) *
              (1 - (i === 1 ? 0.42 : 0.28) * lockSlip) *
              normalGrip *
              sliding;
        // Rear tyre progressively breaks traction under hard cornering, power or braking.
        if (i === 1) {
          // Tread shear follows rear contact velocity and wheel slip.
          const shear = Math.hypot(vSide, 0.55 * slip);
          const demand = (shear * shear) / (shear * shear + 36);
          const old = body.rearBreakaway || 0;
          body.rearBreakaway = old + (demand - old) * (1 - Math.exp(-h * (demand > old ? 5 : 6)));
        }
        const capSide = input.unified
          ? (i ? 4.3 : 3.55) * lateralGrip
          : input.carve
            ? normalGrip * (1.48 + 1.45 * carveSpeed) * (i ? 1 + 0.32 * carveSpeed : 1)
            : (i
                ? 6.1 *
                  (1 + 0.26 * smooth((groundSpeed - 15) / 12)) *
                  ((1 - 0.55 * (body.rearBreakaway || 0)) * (1 - 0.24 * fade))
                : 5.1) *
              normalGrip *
              Math.pow(1450 / (250 + c.normal), 0.48) *
              (1 - 0.28 * skidCatch);
        const slipRatio = slip / Math.max(4, Math.abs(vLong), Math.abs(omega * radius));
        const alpha = Math.atan2(vSide, Math.max(3, Math.abs(vLong)));
        const magic = (x, B) => Math.sin(1.36 * Math.atan(B * x));
        const effective = (radius * radius) / wheelI + 1 / mass + c.arm[1] ** 2 / I[0];
        // One friction ellipse. Both velocity errors build tread stress,
        // and saturate together regardless of throttle, brake or steering.
        const rolling = Math.hypot(3, vLong);
        const longitudinal = input.unified
          ? C(
              ((12 * slip) / rolling) * capLong,
              -Math.abs(slip) / (effective * h),
              Math.abs(slip) / (effective * h)
            )
          : Math.sign(slip) *
            Math.min(Math.abs(slip) / (effective * h), capLong * Math.abs(magic(slipRatio, 13)));
        const camber = dot(c.axle, c.n);
        // C's load-dependent cornering curve acting along each tyre's own side axis.
        const lateral = input.unified
          ? ((-(i ? 15 : 11) * vSide) / rolling) * capSide
          : input.carve
            ? capSide *
              C(
                -Math.tanh(alpha * (i ? 27 - 7 * carveSpeed : 18)) *
                  (brake > 0 ? (i ? 0.61 : 0.82) : 1) *
                  (i ? (1 - 0.06 * body.rearBreakaway) / (1 + 0.003 * Math.abs(slip)) : 1) -
                  (i ? 0.3 : 0.27) * Math.sin(localLean) * smooth((ts - 4) / 10),
                -1,
                1
              )
            : ((-capSide * (1 - (i === 1 ? 0.78 : 0.48) * lockSlip) * sliding) / (1 + 0.25 * alpha * alpha)) *
              magic(alpha + 0.003 * camber, (i ? 6 : 5) * Math.pow(1400 / (200 + c.normal), 0.65));
        const usage = Math.hypot(longitudinal / Math.max(1, capLong), lateral / Math.max(1, capSide));
        const fraction = input.unified ? 1 / Math.hypot(1, usage) : 1 / Math.max(1, usage);
        apply(
          add(
            mul(c.n, c.normal),
            add(mul(c.forward, longitudinal * fraction), mul(c.right, lateral * fraction))
          ),
          c.arm
        );
        if (i === 1) body.scrubJ += h * Math.abs(vSide * lateral * fraction);
        c.lateral = lateral * fraction;
        c.util = usage * fraction;
        normSum = add(normSum, mul(c.n, c.normal));
        load += c.normal;
        body.forces[i] = longitudinal * fraction;
        body.slip[i] = slip;
        body.travel[i] = c.travel * dot(q.u, mul(unit(add(mul(q.u, -1), mul(f, i === 0 ? 0.23 : 0))), -1));
        body.spin[i] = C(omega - (longitudinal * fraction * radius * h) / wheelI, -220, 220);
        c.longitudinal = longitudinal * fraction;
        c.slip = slip;
      }
      // Resolve a single push through loaded tyre patches in their local normals.
      if (k === 0 && input.hop > 0 && body.grounded && load > 100) {
        const push = mass * 3.65 * input.hop;
        for (let i = 0; i < 2; i++) {
          const c = contacts[i];
          if (!c || c.normal <= 0) continue;
          const share = contacts[1 - i]?.normal > 0 ? (i ? 0.47 : 0.53) : 0.48;
          const J = mul(c.n, push * share);
          body.v = add(body.v, mul(J, 1 / mass));
          body.omega = add(body.omega, inertia(q, cross(c.arm, J), I));
        }
      }
      // A held weight shift builds while supported. Its remaining effort decays
      // after separation. Short tyre skips cannot fully reload the rider.
      if (body.grounded) {
        const build = 1 - Math.exp(-h * 14);
        body.windPitch = (body.windPitch || 0) * (1 - build) + pitchCommand * build;
        body.windYaw =
          (body.windYaw || 0) * (1 - build) +
          cmd *
            (input.rider ? 1 : cmd * cmd + (1 - cmd * cmd) * smooth(Math.abs(pitchCommand) / 0.6)) *
            build;
      }
      if (load > 30 && body.airtime > 0.16) {
        body.settleTimer = 0.55;
        body.supportBlend = 0;
      }
      body.supportBlend =
        (body.supportBlend ?? 1) +
        (C(load / (mass * 9.81), 0, 1) - (body.supportBlend ?? 1)) * (1 - Math.exp(-h * 18));
      body.settleTimer = Math.max(0, (body.settleTimer || 0) - h);
      const settling = smooth(body.settleTimer / 0.55);
      body.contact = contacts;
      body.grounded = load > 30;
      if (input.rider && !body.grounded) force[1] -= mass * (12.5 - 9.81);
      body.normal = body.grounded ? unit(normSum, body.normal) : body.normal;
      // Rolling resistance / aerodynamic drag acts against actual 3D velocity.
      // Additional tyre hysteresis under excess normal load.
      for (const c of contacts)
        if (c) {
          const resistance = (0.018 * Math.max(0, load - mass * 9.81) * c.normal) / Math.max(1, load);
          apply(mul(c.forward, -resistance * Math.tanh(dot(c.velocity, c.forward) / 2)), c.arm);
        }
      // Damped deflection of the seated rider under increased support.
      let compression = C((input.crouch || 0) * 0.13 + (load / (mass * 9.81) - 1) * 0.046, 0, 0.145);
      if (input.rider) {
        const axial =
          (contacts[0]?.normal || 0) * (contacts[0] ? Math.max(0, dot(contacts[0].n, q.u)) : 0) +
          (contacts[1]?.normal || 0) * (contacts[1] ? Math.max(0, dot(contacts[1].n, q.u)) : 0);
        const excessLoad = Math.max(0, axial / (mass * 9.81) - 1);
        compression = C((input.crouch || 0) * 0.13 + (0.19 * excessLoad) / (excessLoad + 3.8), 0, 0.18);
        const bias = ((contacts[0]?.normal || 0) - (contacts[1]?.normal || 0)) / (mass * 9.81 + load);
        body.loadBias = (body.loadBias || 0) + (bias - (body.loadBias || 0)) * (1 - Math.exp(-h * 12));
      }
      body.riderV = ((body.riderV || 0) + h * 260 * (compression - (body.riderSag || 0))) / (1 + h * 25);
      body.riderSag = C((body.riderSag || 0) + h * body.riderV, 0, 0.16);
      if (velocityMag > 0.01)
        force = add(
          force,
          mul(
            body.v,
            (-mass * (input.drag || 0) * (body.grounded || input.rider ? 1 : 0.25)) / Math.max(velocityMag, 1)
          )
        );
      if (body.grounded) {
        body.spinPhase = 0;
        body.landingAssist = null;
        let n = body.normal,
          support = C(load / (mass * 9.81), 0, 1);
        const footing = smooth((dot(q.u, n) - 0.24) / 0.46);
        let rollAxis = q.b,
          bankUp = unit(project(n, rollAxis), q.u),
          gravityUp = unit(project(Y, rollAxis), bankUp);
        const tangentSpeed = length(project(body.v, n)),
          bankWeight = input.rider
            ? 1 - 0.22 / (1 + (tangentSpeed * tangentSpeed) / 36)
            : smooth((tangentSpeed - 3) / 10);
        const balanceUp = unit(mix(gravityUp, bankUp, bankWeight), bankUp);
        if (input.rider) {
          // Sprung rider transfers weight across the pegs in response to lateral load.
          const sensed = dot(force, tr) / mass;
          const reach = 0.28 * Math.tanh((ref.rollTarget || 0) - sensed / 9.81);
          body.hipV = ((body.hipV || 0) + h * 105 * (reach - (body.hip || 0))) / (1 + h * 23);
          body.hip = (body.hip || 0) + h * body.hipV;
          body.riderMoment = (78 * body.hip * dot(force, n)) / mass;
        }
        let targetUp = rotate(
          balanceUp,
          rollAxis,
          (input.rider ? 0.95 - 0.13 * ref.loose : 1) *
            (ref.rollTarget || 0) *
            (1 - settling * (1 - Math.abs(cmd)))
        );
        let upProj = unit(project(q.u, rollAxis), q.u),
          err = Math.atan2(dot(cross(upProj, targetUp), rollAxis), dot(upProj, targetUp)),
          rollVel = dot(body.omega, rollAxis);
        // Measure roll relative to the rotating contact plane on diagonal banks.
        if (input.unified) {
          const bankRate = contacts.every((c) => c?.normal > 30)
            ? (dot(cross(contacts[1].n, contacts[0].n), rollAxis) * dot(body.v, f)) / wheelbase
            : 0;
          body.bankRate = (body.bankRate || 0) + (bankRate - (body.bankRate || 0)) * (1 - Math.exp(-28 * h));
          rollVel -= body.bankRate * bankWeight;
        }
        const recovery = settling * body.supportBlend;
        const bracing = input.unified ? settling * footing : 0;
        const softCatch =
          settling *
          smooth((n[1] - 0.87) / 0.1) *
          (1 - smooth((Math.abs(err) - 0.21) / 0.4)) *
          (1 - smooth(Math.abs(cmd) / 0.7));
        const rollGain =
            99 +
            70 * recovery +
            120 * bracing -
            32 * (settling - recovery) +
            (input.rider ? ((27 * support) / (1 + Math.abs(rollVel))) * (1 - body.supportBlend) : 0),
          compliance = input.rider ? ((1 - settling) * support) / (1 + (tangentSpeed / 50) ** 4) : 0,
          request =
            I[2] *
              ((rollGain + (32 - rollGain) * softCatch) * (1 - 0.34 * compliance) * err -
                (23 + 8 * recovery + 10 * bracing - (6 + 12 * recovery) * softCatch) *
                  (1 -
                    0.43 * compliance +
                    (input.rider
                      ? (0.045 * (1 - ref.loose) * (1 - settling) * rollVel * rollVel) /
                        (1 + rollVel * rollVel)
                      : 0)) *
                  rollVel) -
            (0.97 - 0.035 * compliance) * dot(torque, rollAxis),
          rollLoad = load / (mass * 9.81),
          rollCapacity =
            (11900 * (1 + 0.22 * skidCatch + bracing) * rollLoad) / (1 + (rollLoad / 1.85) ** 6) ** (1 / 6),
          rollDemand = request + (body.riderMoment || 0),
          rollMix = input.rider ? (1 - settling) * (1 - ref.loose) : 0,
          oldCap = 9600 * support * (1 + 0.22 * skidCatch + bracing),
          assist =
            rollMix > 0
              ? lerp(
                  C(rollDemand, -oldCap, oldCap),
                  rollDemand / (1 + (rollDemand / Math.max(0.001, rollCapacity)) ** 8) ** 0.125,
                  rollMix
                )
              : C(
                  request + (input.rider ? body.riderMoment : 0),
                  -9600 * support * (1 + 0.22 * skidCatch + bracing),
                  9600 * support * (1 + 0.22 * skidCatch + bracing)
                );
        torque = add(torque, mul(rollAxis, assist * footing));
        body.rollAssist = assist * footing;
        const curveRate = contacts.every((c) => c?.normal > 30)
          ? (dot(cross(contacts[1].n, contacts[0].n), q.r) * dot(body.v, f)) / wheelbase
          : 0;
        const roadRate = (body.roadRate =
          (body.roadRate || 0) + (curveRate - (body.roadRate || 0)) * (1 - Math.exp(-h * 28)));
        let pitchRate = dot(body.omega, mix(q.r, unit(cross(f, n), q.r), 0.55)),
          targetForward = unit(project(f, n), f);

        let pitchErr = Math.atan2(dot(cross(f, targetForward), q.r), dot(f, targetForward));
        // Bounded rider anti-wheelie/stoppie controller. Leave suspension to carry ordinary weight transfer.
        let both = (contacts[0]?.normal || 0) > 0.01 && (contacts[1]?.normal || 0) > 0.01,
          pitchDemand =
            I[0] *
              ((78 + (1 - body.shift) * 182 * smooth((groundSpeed - 16) / 20)) * pitchErr -
                13 * (pitchRate - roadRate)) -
            (0.77 * (1 - body.shift) * dot(torque, q.r)) / (1 + roadRate * roadRate * 5);
        if (input.carve) {
          // Rider damps pitch rate and resists drive torque. Suspension loads rotate
          // the bike over changes of grade. No pitch target on ordinary takeoff.
          // Greater resistance to pitching as the suspension bottoms out.
          const bump = input.unified ? smooth((Math.max(body.travel[0], body.travel[1]) - 0.112) / 0.098) : 0;
          pitchDemand =
            -(680 + 2300 * bump) * (pitchRate - roadRate) -
            (0.64 +
              (input.rider
                ? 0.28 * smooth(brake / 0.5) +
                  (-0.06 +
                    ((0.15 + 0.195 * smooth(drive / 13.5) ** 2) * (1 - ref.loose) * rollVel ** 2) /
                      (1 + rollVel ** 2)) *
                    (1 - smooth(brake / 0.5)) *
                    smooth(Math.max(0, drive) / 10)
                : 0)) *
              (body.forces[0] + body.forces[1]) *
              0.94;
        }
        // Pull against the bars with rear support. Drive torque and gravity set the balance.
        if (input.unified) {
          // Rider balance relative to the rear tyre's surface. Only the rear
          // contact can support the rider's pull. Preserve torque limits below.
          const rear = C((contacts[1]?.normal || 0) / (mass * 9.81), 0, 1);
          const raised = smooth((body.shift - 0.001) / 0.12);
          const hold = raised * smooth(rear / 0.4);
          const desired = 0.59 * body.shift;
          const balance = I[0] * (60 * (desired + pitchErr) - 15 * (pitchRate - roadRate)) - dot(torque, q.r);
          pitchDemand += (balance - pitchDemand) * hold;
        } else if (body.shift > 0) {
          const rearSupport = C((contacts[1]?.normal || 0) / (mass * 9.81), 0, 1);
          const pull = rearSupport * 2250 + I[0] * (43 * pitchErr - 10 * (pitchRate - roadRate));
          pitchDemand += (pull - pitchDemand) * body.shift;
        }
        // Rider weight shift during the natural unloading at a jump lip. Contact
        // support fades out continuously; held input supplies a bounded pitch torque
        // before full separation, carrying angular momentum into the jump.
        const separation = dot(body.v, n);
        const unloading =
          (1 - smooth(support / 0.75)) * smooth((groundSpeed - 4) / 10) * smooth((separation + 0.2) / 1.4);
        const launchTorque = I[0] * (input.unified && !input.rider ? 10 : 20) * pitchCommand * unloading;
        let pitchAssist =
          C(
            pitchDemand * (1 - Math.abs(pitchCommand) * unloading),
            -(both ? 3400 : 4200) * support,
            (both ? 3400 : 4200) * support
          ) + launchTorque;
        torque = add(torque, mul(q.r, pitchAssist));
        body.pitchAssist = pitchAssist;
        if (input.rider) {
          const tread = (contacts[0]?.tyreLoad || 0) + (contacts[1]?.tyreLoad || 0);
          const free = 1 - smooth(Math.min(load, tread) / (mass * 6));
          const yaw = dot(body.omega, q.u);
          torque = add(torque, mul(q.u, I[1] * free * C(-cmd * 24 - 4 * yaw, -24, 24)));
        }
      } else if (input.rider) {
        // 351-D body-frame air torques, integrated by the shared angular momentum solver.
        body.rollAssist = body.pitchAssist = body.bankRate = 0;
        body.roadRate = (body.roadRate || 0) * Math.exp(-28 * h);
        body.landingAssist = null;
        const decay = Math.exp(-7.2 * h),
          launch = smooth(body.airtime / 0.032) * smooth((groundSpeed - 3) / 7);
        body.windPitch = (body.windPitch || 0) * decay;
        body.windYaw = (body.windYaw || 0) * decay;
        // Rider balance torque from chassis up crossed with world up.
        // Leave launch momentum and active flips alone. No torque about chassis up.
        const tiltRate = Math.hypot(dot(body.omega, q.r), dot(body.omega, q.b));
        const level =
          (smooth(body.airtime / 0.24) * (1 - smooth(Math.abs(pitchCommand) / 0.65))) /
          (1 + (tiltRate / 1.8) ** 4);
        const pitchAccel =
          1.65 * level * q.b[1] +
          pitchCommand * 5.6 +
          launch * body.windPitch * 50 -
          (1.05 + (1 - smooth(Math.abs(pitchCommand) / 0.65)) * smooth(body.airtime / 0.48) * 0.55) *
            dot(body.omega, q.r);
        const rollAccel = -2.35 * level * q.r[1] - 1.6 * dot(body.omega, q.b);
        let yawAccel =
          -cmd * 5.6 -
          launch * body.windYaw * 45 -
          (0.85 + 0.62 * (1 - Math.abs(cmd)) * (1 - launch * Math.min(1, Math.abs(body.windYaw) * 3))) *
            dot(body.omega, q.u);
        const compression = smooth((body.riderSag || 0) / 0.055);
        yawAccel += (C(-cmd * 32 - 5.2 * dot(body.omega, q.u), -32, 32) - yawAccel) * compression;
        torque = add(
          torque,
          add(mul(q.b, I[2] * rollAccel), add(mul(q.r, I[0] * pitchAccel), mul(q.u, I[1] * yawAccel)))
        );
      } else {
        body.bankRate = 0;
        body.roadRate = (body.roadRate || 0) * Math.exp(-28 * h);
        body.rollAssist = 0;
        body.pitchAssist = 0;
        // Takeoff velocity determines how much of the loaded rider's
        // weight shift carries through extension. Never add linear velocity.
        if (!body.airtime || body.pitchLoad == null) {
          body.launchRise = body.v[1];
          body.pitchLoad = (input.rider && body.windPitch) || 0;
        }
        const rise = Math.max(0, body.launchRise || 0);
        const extension = rise / Math.hypot(12, rise);
        const release = Math.exp(-h * 3.6);
        // Release stored pitch effort promptly when the stick centres or reverses.
        const opposingPitch = smooth(-Math.sign(body.pitchLoad) * pitchCommand);
        body.pitchLoad *= Math.exp(-h * 16 * opposingPitch);
        const pitchHold = input.unified ? smooth(Math.sign(body.windPitch || 0) * pitchCommand) : 1;
        body.windPitch = (body.windPitch || 0) * release * Math.exp(-h * 14 * (1 - pitchHold));
        body.windYaw =
          (body.windYaw || 0) * release * Math.exp(-h * 9 * Math.max(0, 1 - Math.abs(cmd) * 1.6));
        const launch =
          (input.unified ? 0.42 : 1) * smooth(body.airtime / 0.11) * smooth((groundSpeed - 3) / 7);
        // Flip the takeoff frame about X. Spin the chassis inside it about Y.
        // Remove accumulated twist to recover the axle of the outer frame.
        const phase = body.spinPhase || 0,
          axleX = rotate(q.r, q.u, -phase);
        const yaw = dot(body.omega, q.u);
        const relative = sub(body.omega, mul(q.u, yaw)),
          flip = dot(relative, axleX);

        const scale = 1 / Math.max(1, Math.hypot(cmd, pitchCommand));
        const effort = input.carve ? 6.44 : 5.6;
        let control = pitchCommand * scale,
          pitchAccel = control * effort + launch * body.windPitch * 62 - 1.05 * flip;
        // Free flight has angular drag but no target attitude or terrain tracking.
        body.landingAssist = null;
        // A diagonal controls both rates. Use the stick radius for effort,
        // and a smooth response on each axis so a small thumb offset doesn't
        // progressively separate the two rotations. No target orientation.
        let yawAccel = -cmd * scale * effort - launch * body.windYaw * 62 - 1.05 * yaw;
        const radiusIn = Math.hypot(cmd, pitchCommand);
        const mixAxes =
          smooth(Math.min(Math.abs(cmd), Math.abs(pitchCommand)) / 0.42) * smooth(body.airtime / 0.065);
        if (mixAxes > 0) {
          const rate = 3.25 * Math.min(1, radiusIn / 0.92);
          const axis = (x) => Math.tanh((4 * x) / radiusIn) / 0.99304;
          const response = 6.8;
          pitchAccel += mixAxes * (response * (rate * axis(pitchCommand) - flip) - pitchAccel);
          yawAccel += mixAxes * (response * (-rate * axis(cmd) - yaw) - yawAccel);
        }
        // Short-lived rotational effort only from preloaded stick input.
        // Steeper launches unload the rider more strongly. Flat lips give less.
        const impulseGain = (extension - 0.5) * launch * (16 + 67 * mixAxes);
        pitchAccel += body.windPitch * impulseGain;
        yawAccel -= body.windYaw * impulseGain;
        // Rider resists continued rotation as the stick returns to centre.
        const coastDrag = (input.unified ? 1.55 : 0.65) * (1 - smooth(radiusIn / 0.46));
        yawAccel -= coastDrag * yaw;
        let extensionAssist =
          Math.abs(body.pitchLoad) *
          extension *
          (1 - smooth(Math.abs(pitchCommand))) *
          (body.pitchLoad > 0 ? 0.88 : 0.95);
        pitchAccel -= (coastDrag - extensionAssist * (coastDrag + 0.38)) * flip;
        let drift = sub(relative, mul(axleX, flip)),
          tiltAccel = add(mul(axleX, pitchAccel), mul(drift, -1.7));
        const next = { ...q },
          nextYaw = yaw + h * yawAccel;
        const tilt = add(relative, mul(tiltAccel, h * 0.5));
        turn(next, tilt, h);
        const dy = (yaw + nextYaw) * h * 0.5;
        turn(next, mul(next.u, dy), 1);
        const carried = rotate(add(relative, mul(tiltAccel, h)), unit(tilt), length(tilt) * h);
        const omega = add(carried, mul(next.u, nextYaw));
        const impulse = sub(momentum(next, omega, I), momentum(q, body.omega, I));
        const fraction = Math.min(1, (22000 * h) / Math.max(1e-10, length(impulse)));
        body.spinPhase = wrap(phase + h * (yaw + 0.5 * h * yawAccel * fraction));
        if (fraction === 1 && length(omega) < 28 && length(torque) === 0) airStep = { next, omega };
        else torque = add(torque, mul(impulse, fraction / h));
      }
      // A tipped-over bike must still collide with the ground using its tyre profile.
      // Suspension contacts provide ride support; sidewall impacts are only collision
      // contacts, not drive patches, and cannot reactivate mounted balance.
      function solidContact(arm, n, penetration, friction = 0.48) {
        const hit = impactImpulse(arm, n, penetration, 0.035),
          vel = add(body.v, cross(body.omega, arm)),
          normal = C(36000 * penetration, 0, 18000),
          tangent = project(vel, n);
        const fv = mul(
          unit(tangent, [0, 0, 0]),
          -Math.min((normal + hit.j / h) * friction, length(tangent) * mass * 8)
        );
        apply(add(mul(n, normal), fv), arm);
        if (hit.closing > 4 && hit.j > 55) {
          body.impact = Math.max(body.impact, hit.closing);
          body.impactSide = dot(n, q.r) > 0 ? 1 : -1;
        }
        return normal + hit.j / h;
      }
      for (let i = 0; i < 2; i++)
        if (!contacts[i]) {
          const isFront = i === 0,
            wheelArm = isFront ? input.frontArm || 0.83 : input.rearArm || 0.77,
            down = unit(add(mul(q.u, -1), mul(f, isFront ? 0.23 : 0)));
          const hub = add(local(q, 0, 0.43 - 0.94, isFront ? -wheelArm : wheelArm), mul(down, 0.145)),
            center = add(body.p, hub),
            surface = env.surface(center);
          if (!surface) continue;
          const n = unit(surface.n),
            axle = isFront ? rotate(q.r, q.u, -body.steer) : q.r,
            radial = project(n, axle),
            offset = add(mul(unit(radial, n), 0.34), mul(n, 0.09)),
            penetration = dot(offset, n) - surface.distance;
          if (penetration > 0) solidContact(sub(hub, offset), n, penetration, 0.55);
        }
      // Actual frame/rider contact spheres. Accumulate transmitted ground impulse
      // to detach the rider when their body is supporting the machine, even slowly.
      let riderLoad = 0;
      for (let probe of [
        [0.39, 0.16, -0.53, 0.075, 1],
        [-0.39, 0.16, -0.53, 0.075, 1],
        [0.3, -0.16, -0.21, 0.115, 1],
        [-0.3, -0.16, -0.21, 0.115, 1],
        [-0.23, -0.39, 0, 0.15],
        [0.23, -0.39, 0, 0.15],
        [0, -0.48, 0, 0.16],
        [0, 0.32, 0.13, 0.22, 1],
        [0, 0.76, -0.13, 0.22, 1],
        [-0.23, 0.58, 0, 0.13, 1],
        [0.23, 0.58, 0, 0.13, 1],
      ]) {
        let arm = local(q, probe[0], probe[1], probe[2]),
          pos = add(body.p, arm),
          s = env.surface(pos);
        if (!s) continue;
        let n = unit(s.n),
          penetration = probe[3] - s.distance;
        if (penetration <= 0) continue;
        let cp = sub(arm, mul(n, probe[3])),
          reaction = solidContact(cp, n, penetration);
        if (probe[4]) {
          riderLoad += reaction;
          body.contactImpulse = add(body.contactImpulse, mul(n, reaction * h));
          if (reaction > body.peakLoad) {
            body.peakLoad = reaction;
            body.loadPoint = probe[1] > 0.7 ? 2 : probe[1] < 0 ? 7 : 1;
            body.impactSide = probe[0] === 0 ? Math.sign(dot(n, q.r)) : Math.sign(probe[0]);
          }
        }
      }
      body.riderGroundImpulse = Math.max(0, (body.riderGroundImpulse || 0) + h * (riderLoad - 180));
      body.riderGroundLoad = riderLoad;
      // Semi-implicit rigid-body integration; inertia rotates with the chassis.
      body.v = add(body.v, mul(force, h / mass));
      body.p = add(body.p, mul(body.v, h));
      if (airStep && length(torque) === 0) {
        Object.assign(q, airStep.next);
        body.omega = airStep.omega;
      } else {
        if (airStep)
          torque = add(
            torque,
            mul(sub(momentum(airStep.next, airStep.omega, I), momentum(q, body.omega, I)), 1 / h)
          );
        const L = add(momentum(q, body.omega, I), mul(torque, h));
        body.omega = inertia(q, L, I);
        let a = length(body.omega);
        if (a > 28) body.omega = mul(body.omega, 28 / a);
        turn(q, body.omega, h);
        body.omega = inertia(q, L, I);
        if (length(body.omega) > 28) body.omega = mul(unit(body.omega), 28);
      }
      if (input.rider)
        for (let idx = 0; idx < 2; idx++) {
          const axle = body.axles[idx];
          // Absorb changes in basis and preserve the wheel's absolute normal velocity.
          axle.rate = dot(add(body.v, cross(body.omega, axle.arm)), axle.axis);
        }
      body.airtime = body.grounded ? 0 : body.airtime + h;
    }
    body.telemetry = {
      normal: body.normal.slice(),
      loads: body.contact.map((c) => c?.normal || 0),
      travel: body.travel.slice(),
      slip: body.slip.slice(),
      contactPoints: body.contact.map((c) => c?.point || null),
      forces: body.contact.map((c) => (c ? [c.longitudinal, c.lateral] : [0, 0])),
      rollAssist: body.rollAssist,
      pitchAssist: body.pitchAssist,
      grounded: body.grounded,
      velocity: body.v.slice(),
      angularVelocity: body.omega.slice(),
      impact: body.impact,
      riderGroundLoad: body.riderGroundLoad,
      riderGroundImpulse: body.riderGroundImpulse,
      landingAssist: body.landingAssist,
      reference: {
        steer: body.reference.steer,
        rollTarget: body.reference.rollTarget,
        yaw: body.reference.spinRate,
      },
    };
    return body;
  }
  return {
    create,
    step,
    basis,
    pose,
    rotate,
    add,
    sub,
    mul,
    dot,
    cross,
    unit,
    project,
    length,
    local,
    near,
    wrap,
  };
})();
export const modeDStates = new WeakMap();
export function modeDSurface(pos) {
  const x = pos[0],
    y = pos[1],
    d = -pos[2],
    P = modeDPhysics;
  if (race.park) {
    // Exact circular skatepark perimeter, including its vertical 2 m lip.
    // No velocity/pitch override: it is an ordinary signed-distance contact surface.
    const edge = parkRim.edge,
      R = parkRim.radius,
      lip = parkRim.lip;
    const dx = x - clamp(x, edge.left + R, edge.right - R),
      dd = d - clamp(d, edge.near + R, edge.far - R),
      rr = Math.hypot(dx, dd);
    if (rr > 0) {
      const radial = [dx / rr, 0, -dd / rr];
      if (y < R) {
        let v = [radial[0] * rr, y - R, radial[2] * rr],
          l = Math.hypot(...v);
        return { distance: R - l, n: P.mul(P.unit(v), -1), grip: 1 };
      }
      if (y < lip) return { distance: R - rr, n: P.mul(radial, -1), grip: 1 };
      if (rr >= R) return { distance: y - lip, n: [0, 1, 0], grip: 1 };
      // Above the lip and inside the bowl, the rounded edge is the closest surface.
      const a = R - rr,
        b = y - lip,
        l = Math.hypot(a, b);
      return { distance: l, n: l ? [(-radial[0] * a) / l, b / l, (-radial[2] * a) / l] : [0, 1, 0], grip: 1 };
    }
  }
  const ht = (xx, dd) => contactHeight(xx, dd, y),
    h = ht(x, d),
    eps = 0.07;
  // Avoid averaging separate roof/deck levels into a fake surface normal.
  const diff = (a, b) =>
    Math.abs(a - b) < 3
      ? (a - b) / (2 * eps)
      : Math.abs(a - h) < 1.5
        ? (a - h) / eps
        : Math.abs(h - b) < 1.5
          ? (h - b) / eps
          : 0;
  const dx = diff(ht(x + eps, d), ht(x - eps, d)),
    dd = diff(ht(x, d + eps), ht(x, d - eps)),
    n = P.unit([-dx, 1, dd]);
  const ground = { distance: (y - h) * n[1], n, grip: 1 };
  return track.course?.scaleTest ? scaleContact(x, y, d, ground) : ground;
}
function modeDAngular(q, heading, leanV, pitchRate, spinRate) {
  let P = modeDPhysics;
  return P.add(
    P.add(P.mul(q.r, pitchRate || 0), P.mul([-Math.sin(heading), 0, Math.cos(heading)], leanV || 0)),
    [0, -(spinRate || 0), 0]
  );
}
// Right stick down loads the rider. A forward flick spends that load once.
function modeDHopStick(p, x, y, now) {
  let g = controller.hopStick;
  if (!p) {
    controller.hopStick = null;
    return;
  }
  if (!g || g.p !== p || now - g.sample > 300) g = controller.hopStick = { p, down: 0, armed: false, pop: 0 };
  g.sample = now;
  if (!p.grounded || p.wipeout) {
    g.armed = false;
    g.down = g.pop = 0;
    return;
  }
  if (y > 0.52 && y > Math.abs(x)) {
    if (!g.armed) g.begin = now;
    g.armed = true;
    g.last = now;
    g.down = Math.max(g.down, y);
  } else if (g.armed) {
    if (now - g.last > 260 || Math.abs(x) > 0.82) {
      g.armed = false;
      g.down = 0;
    } else if (y < -0.48 && -y > Math.abs(x)) {
      g.pop = (0.65 + 0.35 * Math.min(1, (now - g.begin) / 250)) * Math.min(1, (g.down - y) / 1.65);
      g.fire = now;
      g.armed = false;
      g.down = 0;
    }
  }
}
function initialHillBasis(s, m, l, heading, surface) {
  const hit = surface(m);
  if (!hit || hit.n[1] <= 0) return l;
  const [nx, ny, nz] = hit.n;
  const pitch = Math.atan2(nz * Math.cos(heading) - nx * Math.sin(heading), ny);
  const height = (0.94 - hit.distance) / ny;
  if (Math.abs(height) > 0.17) return l;
  m[1] += height;
  return s.basis(heading, 0, pitch);
}
function modeDStepGame(e, dt, drive, brake, grip, drag, steer) {
  const P = modeDPhysics;
  let q = P.basis(e.heading, e.lean || 0, e.pitch || 0),
    oldHeading = e.heading,
    oldLean = e.lean || 0,
    oldD = e.d,
    oldX = e.worldX;
  let p = [e.worldX, e.alt + 0.94, -e.d],
    v = [
      e.speed * Math.sin(e.heading) + e.side * Math.cos(e.heading),
      e.vy || 0,
      -e.speed * Math.cos(e.heading) + e.side * Math.sin(e.heading),
    ];
  let b = modeDStates.get(e),
    last = b?.published;
  if (
    race.physicsVariant === 7 &&
    !last &&
    e.grounded &&
    !oldLean &&
    !e.airtime &&
    !e.pitchRate &&
    !e.leanV &&
    !e.spinRate &&
    P.length(v) === 0
  )
    q = initialHillBasis(P, p, q, oldHeading, modeDSurface);
  if (!b || !last || P.length(P.sub(p, b.p)) > 3) {
    b = P.create(p, v, q, modeDAngular(q, e.heading, e.leanV, e.pitchRate, e.spinRate), [
      e.frontOmega || 0,
      e.rearOmega || 0,
    ]);
    b.steer = e.steer || 0;
    b.bar = e.bar || 0;
    b.reference.rollTarget = e.rollTarget || 0;
    b.reference.touchTime = e.touchTime || 0;
    b.airtime = e.airtime || 0;
    b.grounded = e.grounded;
    b.normal = modeDSurface(p)?.n || [0, 1, 0];
    modeDStates.set(e, b);
  } else {
    // External collision impulses, resets and damage remain authoritative.
    b.p = p;
    b.v = v;
    if (
      Math.abs(P.wrap(e.heading - last.heading)) +
        Math.abs(P.wrap(e.lean - last.lean)) +
        Math.abs(P.wrap(e.pitch - last.pitch)) >
      1e-5
    )
      b.q = q;
    b.omega = P.add(
      b.omega,
      modeDAngular(
        q,
        e.heading,
        (e.leanV || 0) - last.leanV,
        (e.pitchRate || 0) - last.pitchRate,
        (e.spinRate || 0) - last.spinRate
      )
    );
    b.spin = [e.frontOmega || 0, e.rearOmega || 0];
  }
  const wasGrounded = e.grounded;
  const gesture = controller.hopStick;
  const stick = gesture?.p === e && performance.now() - gesture.sample < 300 ? gesture : null;
  const hop = stick?.pop && performance.now() - stick.fire < 130 ? stick.pop : 0;
  if (stick) stick.pop = 0;
  b.steerInput = steer;
  P.step(
    b,
    {
      rider: race.physicsVariant === 7,
      terrainGrip: grip / (e.build?.grip || 1),
      build: e.build,
      unified: race.physicsVariant === 6 || race.physicsVariant === 7,
      carve: race.physicsVariant === 5 || race.physicsVariant === 6 || race.physicsVariant === 7,
      finish: race.finishRun,
      hop,
      crouch: stick?.down || 0,
      drive,
      brake,
      grip,
      drag,
      steer,
      lift: e.lifting,
      airPitch: e.airPitch,
      frontArm: e.build?.frontArm || 0.83,
      rearArm: e.build?.rearArm || 0.77,
      leanMode: race.leanMode !== false,
      throttle: e.throttle,
      mass: BIKE_MASS,
      inertia: [
        race.physicsVariant === 6 ? 105 : 134,
        race.physicsVariant === 7
          ? BIKE_MASS * 0.93
          : race.physicsVariant === 6
            ? 310
            : race.physicsVariant === 5
              ? 160
              : 460,
        105,
      ],
    },
    { surface: modeDSurface },
    dt
  );
  // Existing track coordinates are curvilinear on race courses. Adapt only the coordinate representation, not tyre forces.
  if (track.path3) {
    let dd = -b.p[2] - oldD,
      curv = pathAt(oldD + 0.5).h - pathAt(oldD - 0.5).h;
    dd /= clamp(1 - oldX * curv, 0.55, 1.6);
    const yaw = pathAt(oldD + dd).h - pathAt(oldD).h;
    b.p[2] = -oldD - dd;
    if (yaw) {
      b.q.r = P.rotate(b.q.r, [0, 1, 0], yaw);
      b.q.u = P.rotate(b.q.u, [0, 1, 0], yaw);
      b.q.b = P.rotate(b.q.b, [0, 1, 0], yaw);
      b.v = P.rotate(b.v, [0, 1, 0], yaw);
      b.omega = P.rotate(b.omega, [0, 1, 0], yaw);
      e.camera -= yaw;
      if (e.chase) for (let s of e.chase.samples) s.yaw -= yaw;
    }
  }
  let pose = P.pose(b.q, oldHeading, oldLean),
    s = Math.sin(pose.heading),
    c = Math.cos(pose.heading);
  e.heading = pose.heading;
  e.pitch = pose.pitch;
  e.lean = pose.lean;
  e.worldX = b.p[0];
  e.d = -b.p[2];
  e.x = e.worldX - center(e.d);
  e.alt = b.p[1] - 0.94;
  e.speed = b.v[0] * s - b.v[2] * c;
  e.side = b.v[0] * c + b.v[2] * s;
  e.vy = b.v[1];
  e.vx = b.v[0] + b.v[2] * slope(e.d);
  // Export angular rates in the existing heading/pitch/roll representation.
  e.pitchRate = P.dot(b.omega, b.q.r);
  e.leanV = P.dot(b.omega, [-s, 0, c]);
  e.spinRate = -b.omega[1];
  e.frontOmega = b.spin[0];
  e.rearOmega = b.spin[1];
  e.frontSpin = ((e.frontSpin || 0) - b.spin[0] * dt) % (2 * Math.PI);
  e.rearSpin = ((e.rearSpin || 0) - b.spin[1] * dt) % (2 * Math.PI);
  e.frontTravel = b.travel[0];
  e.rearTravel = b.travel[1];
  e.frontForce = b.forces[0];
  e.rearForce = b.forces[1];
  e.frontLoad = e.patchF = b.contact[0]?.normal || 0;
  e.rearLoad = e.patchR = b.contact[1]?.normal || 0;
  e.normalAccel = (b.v[1] - v[1]) / dt;
  e.grounded = b.grounded;
  e.airtime = b.airtime;
  e.tireSlip = b.slip[1];
  e.bar = b.bar;
  e.steer = b.steer;
  e.wallContact = null;
  e.wallAir = false;
  e.susp = 0;
  e.balanceDelta = 0;
  e.breakaway = b.rearBreakaway || 0;
  e.impactLoad = (e.impactLoad || 0) * Math.exp(-dt * 6);
  const rear = b.contact[1],
    scrub = rear ? clamp((Math.abs(P.dot(rear.velocity, rear.right)) - 0.7) / 6, 0, 1) : 0;
  e.slide = lerp(e.slide || 0, scrub, 1 - Math.exp(-dt * 9));
  e.skid = lerp(e.skid || 0, scrub, 1 - Math.exp(-dt * 12));
  e.tyreSound = lerp(e.tyreSound || 0, scrub * 0.74, 1 - Math.exp(-dt * 18));
  e.transfer = lerp(e.transfer || 0, clamp((e.rearLoad - e.frontLoad) / 2403, -1, 1), 1 - Math.exp(-dt * 9));
  e.flipActive = !e.grounded && Math.abs(e.pitch) > 1.35;
  if (e.grounded) {
    e.jump = false;
    e.pitchHold = 0;
    e.lastPitchKey = 0;
  }
  if (!wasGrounded && e.grounded) {
    e.touchTime = b.reference.touchTime = 1.65;
    if (race.park && Math.abs(v[1]) > 5) emitParticles(e, 5, !1);
  }
  e.touchTime = b.reference.touchTime;
  e.rollTarget = b.reference.rollTarget;
  b.published = { ...pose, leanV: e.leanV, pitchRate: e.pitchRate, spinRate: e.spinRate };
  if (e.body && !race.wreck && b.contactImpulse) {
    const impulse = P.length(b.contactImpulse);
    if (impulse > 0) {
      const normal = P.unit(b.contactImpulse),
        fraction = 78 / BIKE_MASS;
      // Distribute rider contact through the existing seat, grip and peg constraints.
      const joint = strikeLoad(e, b.loadPoint, impulse * fraction, normal, b.impactSide);
      if (joint.fall) {
        e.contactSpeed = e.speed;
        eject(e, b.impactSide || Math.sign(e.side) || 1, b.impact);
        e.contactSpeed = null;
        modeDStates.delete(e);
      }
    }
  }
}
window.speedhogsModeD = Object.freeze({
  telemetry: () => {
    let b = race.p && modeDStates.get(race.p);
    return b ? JSON.parse(JSON.stringify({ ...b.telemetry, position: b.p, orientation: b.q })) : null;
  },
  mode: () => ['A', 'C', 'C', 'D', 'C+', 'F', 'G', 'H'][race.physicsVariant],
});

export { modeDPhysics };
const wheelTrails = new WeakMap();
export function tyreEffects(dt) {
  const p = race.p,
    car = race.driven,
    key = car || p,
    dBike =
      !car &&
      (race.physicsVariant === 3 ||
        race.physicsVariant === 5 ||
        race.physicsVariant === 6 ||
        race.physicsVariant === 7);
  const b = dBike && modeDStates.get(p),
    rear = b?.contact?.[1],
    speed = Math.hypot(p.speed, p.side);
  const level = Math.max(
    p.skid || 0,
    car ? 0 : clamp((Math.abs(dBike ? b?.slip[1] || 0 : p.tireSlip || 0) - 3) / 9, 0, 1)
  );
  if (
    !p.grounded ||
    race.wreck ||
    (!car && (race.foot || p.lost?.rearwheel || !(p.rearLoad > 0))) ||
    (dBike && !rear) ||
    level < 0.09
  ) {
    wheelTrails.delete(key);
    return;
  }
  let trail = wheelTrails.get(key);
  if (!trail || trail.mode !== race.physicsVariant) {
    trail = { mode: race.physicsVariant, time: 1, prev: [] };
    wheelTrails.set(key, trail);
  }
  const sn = Math.sin(p.heading),
    cs = Math.cos(p.heading),
    dist = car ? 1.35 : 0.77;
  trail.time += dt;
  const smoke = level > 0.18 && trail.time >= 1 / (14 + level * 22);
  if (smoke) trail.time = 0;
  for (let j = 0; j < (car ? 2 : 1); j++) {
    const sign = car ? 2 * j - 1 : 0,
      x = center(p.d) + p.x - sn * dist + sign * 0.8 * cs,
      d = p.d - cs * dist - sign * 0.8 * sn;
    const pt = rear ? rear.point : [x, contactHeight(x, d, p.alt), -d],
      old = trail.prev[j];
    if (car || dBike) {
      const len = old ? Math.hypot(pt[0] - old[0], pt[2] - old[2]) : 0;
      if (old && len > 0.13 && len < 2 && speed > 1)
        rubber(old, pt, (car ? 0.105 : 0.078) + level * 0.033, level > 0.36 ? '131518' : '36383b');
      if (!old || len > 0.13) trail.prev[j] = pt.slice();
    }
    if (smoke && race.particles.length < 120) {
      const lateral = sign * 1.4 + (Math.random() - 0.5) * 2.2,
        back = 1 + Math.random() * 2,
        life = 1.15 + Math.random() * 0.85;
      race.particles.push({
        tyreMist: true,
        x: pt[0],
        y: pt[1] + 0.14,
        z: pt[2],
        dx: cs * lateral - sn * back,
        dy: 0.45 + Math.random() * 0.66,
        dz: sn * lateral + cs * back,
        size: 0.44 + 0.46 * level,
        life,
        max: life,
        seed: Math.random() * 70,
        opacity: 0.14 + 0.34 * level,
      });
    }
  }
}
