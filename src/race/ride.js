import { clamp, lerp } from '../math.js';
import { race, track } from '../state.js';
import { grade, hill } from '../world/terrain.js';
import { City } from '../world/city.js';
import { gradient } from '../physics/contact.js';
import { WHEEL_INERTIA, WHEEL_RADIUS, dynamics, tireDrive } from '../physics/suspension.js';
import { eject } from '../physics/ejection.js';
import { steerBike } from '../physics/steering.js';
import { rideFlow, usingFlow } from '../physics/ride-flow.js';
import { unfold, wallContact } from '../park/perimeter.js';
import { roadPenalty } from '../island/runtime.js';
import { combatControl } from './combat.js';
import { returnToRoad } from './reset.js';
import { emitParticles } from '../render/particles.js';

// All locally controlled bikes share the same powertrain, suspension and
// chassis. Key, touch and pad layouts only supply normalized rider requests.
export function rideControlled(p, dt, input) {
  const { backInput, boosting, padBrake, padGas, padPitch } = input;
  let gas = !padBrake && !race.finishRun && (boosting || input.gas),
    brake = p.grounded && (backInput || !!race.finishRun || padBrake > 0),
    steer = input.turn;
  if (p.standingStart) {
    if (!gas && !brake && !steer && !input.lift && p.grounded && Math.hypot(p.speed, p.side, p.vy) < 0.2)
      return;
    p.standingStart = false;
  }
  p.airRoll = input.roll;
  // LT brakes first. Once stopped, soften reverse torque as the wheel reaches walking speed.
  const reversing = padBrake > 0 && !race.finishRun && !backInput && p.grounded && p.speed <= 0.05;
  if (reversing) {
    brake = false;
    p.brakePressure = 0;
  }
  let offroad = track.course?.island
      ? roadPenalty(p)
      : track.course?.openGround
        ? 0
        : track.course?.city && p.alt > hill(p.d) + City.deck - 0.46 && City.platform(p.x, p.d)
          ? 0
          : Math.max(0, Math.abs(p.x) - 5.45),
    traction = p.grounded ? Math.max(0.72, 1 - offroad * 0.15) : 0.075;
  if (p.wipeout > 0) {
    gas = false;
    steer *= 0.55;
    traction *= 0.65;
  }

  p.lifting = !race.finishRun && input.lift && !brake && p.speed > 3;
  if (p.vaulted && p.grounded && p.vy - grade(p.d) * p.speed < 1) p.vaulted = false;
  let airborne = !p.grounded;
  // A brake held through contact loss remains a brake. A fresh airborne
  // press can still command a backflip.
  if (!backInput) p.brakingOnGround = false;
  else if (p.grounded) p.brakingOnGround = true;
  p.airPitch =
    padPitch || Number(backInput && (race.legacyPhysics || !p.brakingOnGround)) - Number(input.forward);
  const build = p.build;
  if (build) {
    traction *= build.grip;
    p.airPitch *= build.agility;
    steer *= build.agility;
  }
  let shiftTarget = airborne ? 0.62 * p.airPitch : p.lifting ? 1 : 0;
  p.weightShift = lerp(
    p.weightShift || 0,
    shiftTarget,
    1 - Math.exp(-dt * (airborne ? 10 : p.lifting ? 23 : 8))
  );
  if (race.park && !usingFlow()) unfold(p);
  let oldD = p.d,
    oldSpeed = p.speed,
    drive = gas
      ? 13.5 * Math.max(0, 1 - ((p.rearOmega * WHEEL_RADIUS) / (68 * (build?.gearing ?? 1))) ** 2) +
        (boosting ? 8.3 : 0)
      : 0;
  let resist =
    0.6 +
    0.00205 * p.speed * p.speed +
    (offroad > 0
      ? Math.min(1, offroad) *
        (0.45 + (usingFlow() ? Math.abs(p.speed) : p.speed) * 0.065 + 0.0015 * p.speed * p.speed)
      : 0) +
    (p.wipeout > 0 ? 14 : 0);
  if (race.leanMode) {
    p.throttle = lerp(
      p.throttle,
      gas && (!race.legacyPhysics || !brake) ? 1 : 0,
      1 - Math.exp(-dt * (gas ? 11 : 24))
    );
    p.brakePressure = lerp(p.brakePressure, brake ? 1 : 0, 1 - Math.exp(-dt * (brake ? 16 : 28)));
    drive *= p.throttle;
  }
  if (reversing) drive = -4.2 * padBrake * clamp(1 + Math.min(p.speed, p.rearOmega * WHEEL_RADIUS) / 4, 0, 1);
  if (padGas > 0 && !padBrake && !boosting && !input.digital) drive *= padGas;
  if (build) drive *= build.drive;
  // Wheelie control measures pitch against the road under a grounded bike.
  // Terrain far below an airborne Flow bike must not change its motor torque.
  if (!airborne || !usingFlow()) {
    const nose = p.pitch - Math.atan(gradient(p));
    drive *= clamp(1 - 2.4 * Math.max(0, nose + 0.18 * p.pitchRate - (p.lifting ? 0.49 : 0.24)), 0, 1);
  }
  if (usingFlow()) {
    rideFlow(
      p,
      dt,
      steer * combatControl(p, steer),
      drive,
      (airborne ? 0 : race.leanMode ? p.brakePressure : +brake) * (build?.brake ?? 1),
      (p.wipeout > 0 ? 0.65 : 1) * Math.max(0.72, 1 - offroad * 0.15) * (build?.grip ?? 1),
      resist,
      p.airPitch,
      p.airRoll
    );
  } else {
    let omega = p.frontOmega + p.rearOmega;
    tireDrive(
      p,
      dt,
      drive,
      (airborne ? 0 : race.leanMode ? (p.brakePressure > 0.02 ? p.brakePressure : 0) : brake ? 1 : 0) *
        (build?.brake ?? 1),
      traction,
      resist
    );
    p.rotorKick = p.grounded
      ? 0
      : clamp(((p.frontOmega + p.rearOmega - omega) * WHEEL_INERTIA) / 134, -0.027, 0.027);
    steerBike(p, dt, steer * combatControl(p, steer), traction, brake, true);
    if ((!race.wreck || p.local) && !(race.park && wallContact(p, dt, eject)))
      dynamics(p, dt, oldD, oldSpeed, p === race.p);
  }
  if (!track.course?.openGround && !race.wreck && Math.abs(p.x) > 165) returnToRoad();
  if (
    p.grounded &&
    (offroad > 0.06 || Math.abs(p.tireSlip) > 2.4 || p.skid > 0.32) &&
    p.speed > 9 &&
    Math.random() < dt * 27
  )
    emitParticles(p, 2, false);
}
