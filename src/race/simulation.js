import { rivalRecover } from './rivals.js';
import { tyreEffects } from '../physics/chassis.js';
import { usesChassis, modeDStepGame } from '../physics/chassis.js';
import { stepStrikes } from './airstrike.js';
import { grenadeStep } from './throwables.js';
import { unfold, wallContact, recoverOvershoot } from '../park/perimeter.js';
import { observeJump } from '../park/mode.js';
import { City } from '../world/city.js';
import { $ } from '../render/context.js';
import { clamp, lerp, model } from '../math.js';
import { sphere } from '../render/mesh.js';
import { controller, race, track } from '../state.js';
import { center, grade, hill, yaw } from '../world/terrain.js';
import { bloodSkids } from '../world/scenery.js';
import { stepApes } from './passengers.js';
import { monkeyStep } from '../world/jungle.js';
import { eject } from '../physics/ejection.js';
import { bladeStep, challenge, combatControl, fist, footContact, mounted, speak } from './combat.js';
import { stamp } from '../render/marks.js';
import { hairStep } from '../render/rider.js';
import { debrisStep, inDebrisRange, updateTrailingLimit, worldContacts } from '../physics/wrecks.js';
import { scatter } from '../physics/bodywork.js';
import { keys } from './session.js';
import { haulers } from './haulage.js';
import { noticeText } from '../ui/hud.js';
import { recordCrossings, results, runPastLine } from './results.js';
import { emitParticles } from '../render/particles.js';
import { WHEEL_INERTIA, WHEEL_RADIUS, dynamics, tireDrive } from '../physics/suspension.js';
import { field, gradient } from '../physics/contact.js';
import { returnToRoad } from './reset.js';
import { ride, steerBike } from '../physics/steering.js';
import { trafficStep } from './traffic.js';
import { recoverSupercar, syncDriver } from './driving.js';
import { changingSeat, stepFoot } from './walking.js';
import { updateExplosions } from './explosions.js';
import { diag } from '../physics/metrics.js';
import { keyboardHeld } from './controller.js';

function skyeSelected() {
  return $('characterChoice').value === 'skye';
}
function bunnySelected() {
  return document.getElementById('characterChoice').value === 'bunny';
}
let bunnyCooldown = 0;
function bunnyPoop() {
  if (bunnyCooldown > 0) return;
  bunnyCooldown = 0.35;
  const x = center(race.p.d) + race.p.x,
    z = -race.p.d;
  scatter(
    [{ g: sphere, col: '60402a', m: model(x, race.p.alt + 0.65, z + 0.65, 0.075, 0.065, 0.085) }],
    race.p,
    [0, 0.4, -race.p.speed * 0.6],
    [0, 1, 0],
    0.15
  );
}
// Keep a race alive if the bike's state ever stops being finite.
function update(dt) {
  grenadeStep(dt);
  window.startupDrive = null;
  stepStrikes(dt);
  const bike = race.p;
  if (Number.isFinite(bike.d)) bike.lastValidRoad = bike.d;
  try {
    advance(dt);
    race.wild?.step(dt);
  } finally {
    const valid = ['d', 'speed', 'x', 'alt', 'heading'].every((k) => Number.isFinite(bike[k]));
    if (!valid && race.mode === 'race' && bike === race.p && !race.driven && !race.foot && !race.finishRun) {
      const elapsed = race.elapsed,
        distance = bike.lastValidRoad ?? 0;
      if (diag.active && diag.errors.length < 100)
        diag.errors.push({
          t: performance.now(),
          message: 'Invalid bike state recovered',
          distance,
          fields: Object.keys(bike).filter((k) => Number.isNaN(bike[k])),
        });
      Object.assign(bike, {
        d: distance,
        x: 0,
        speed: 0,
        rollTarget: 0,
        poseTransfer: 0,
        patchF: 1157,
        patchR: 1246,
      });
      returnToRoad();
      if (race.p === bike) {
        race.elapsed = elapsed;
        noticeText('RECOVERED · NO PENALTY');
      }
    }
  }
}
function advance(dt) {
  const previous = race.p.d;
  updateTrailingLimit();
  stepApes(dt);
  monkeyStep(dt);
  bunnyCooldown = Math.max(0, bunnyCooldown - dt);
  race.elapsed += dt;
  race.notice -= dt;
  if (race.notice <= 0) $('prompt').classList.remove('show');
  race.hitCooldown -= dt;
  race.attackCooldown -= dt;
  race.crash = Math.max(0, race.crash - dt);
  race.p.attackTimer = Math.max(0, race.p.attackTimer - dt);
  race.p.wipeout = Math.max(0, race.p.wipeout - dt);
  if (
    controller.padBrake ||
    (race.driven && (race.driven.disabled || keys.has('s') || keys.has('arrowdown') || keys.has(' '))) ||
    race.finishRun
  )
    race.boosting = false;
  if (race.boosting) {
    race.p.nitro = Math.max(0, race.p.nitro - dt * 29);
    if (!race.p.nitro) race.boosting = false;
  } else if (!race.wreck) race.p.nitro = Math.min(100, race.p.nitro + dt * 3.8);
  if (race.foot) {
    if (!race.driven) stepFoot(dt);
  } else if (race.wreck) {
    debrisStep(race.p, dt);
  } else {
    const chassis = usesChassis();
    let gas = !controller.padBrake && !race.finishRun && (race.boosting || keys.has('shift')),
      backInput = keys.has('s') || keys.has('arrowdown'),
      brake =
        race.p.grounded &&
        ((chassis ? keys.has(' ') : backInput) || !!race.finishRun || controller.padBrake > 0),
      steer =
        controller.padSteer ||
        +(keys.has('d') || keys.has('arrowright')) - +(keys.has('a') || keys.has('arrowleft'));
    // LT brakes first. Once stopped, soften reverse torque as the wheel reaches walking speed.
    const reversing =
      controller.padBrake > 0 && !race.finishRun && !backInput && race.p.grounded && race.p.speed <= 0.05;
    if (reversing) {
      brake = false;
      race.p.brakePressure = 0;
    }
    let offroad = track.course?.openGround
        ? 0
        : track.course?.city &&
            race.p.alt > hill(race.p.d) + City.deck - 0.46 &&
            City.platform(race.p.x, race.p.d)
          ? 0
          : Math.max(0, Math.abs(race.p.x) - 5.45),
      traction = race.p.grounded ? Math.max(0.72, 1 - offroad * 0.15) : 0.075;
    if (race.p.wipeout > 0) {
      gas = false;
      steer *= 0.55;
      traction *= 0.65;
    }

    race.p.lifting =
      !race.finishRun &&
      (chassis ? backInput || controller.padPitch > 0.35 : keys.has(' ')) &&
      !brake &&
      race.p.speed > 3;
    if (race.p.vaulted && race.p.grounded && race.p.vy - grade(race.p.d) * race.p.speed < 1)
      race.p.vaulted = false;
    let airborne = !race.p.grounded;
    // A brake held through contact loss remains a brake. A fresh airborne
    // press can still command a backflip.
    if (!backInput) race.p.brakingOnGround = false;
    else if (race.p.grounded) race.p.brakingOnGround = true;
    race.p.airPitch =
      controller.padPitch ||
      Number(backInput && (chassis || race.legacyPhysics || !race.p.brakingOnGround)) -
        Number(keys.has('w') || keys.has('arrowup'));
    const build = race.p.build;
    if (build) {
      traction *= build.grip;
      race.p.airPitch *= build.agility;
      steer *= build.agility;
    }
    let shiftTarget = airborne ? 0.62 * race.p.airPitch : race.p.lifting ? 1 : 0;
    race.p.weightShift = lerp(
      race.p.weightShift || 0,
      shiftTarget,
      1 - Math.exp(-dt * (airborne ? 10 : race.p.lifting ? 23 : 8))
    );
    if (!chassis && race.park) unfold(race.p);
    let oldD = race.p.d,
      oldSpeed = race.p.speed,
      drive = gas
        ? 13.5 * Math.max(0, 1 - ((race.p.rearOmega * WHEEL_RADIUS) / (68 * (build?.gearing ?? 1))) ** 2) +
          (race.boosting ? 8.3 : 0)
        : 0;
    let resist =
      0.6 +
      0.00205 * race.p.speed * race.p.speed +
      (offroad > 0
        ? Math.min(1, offroad) * (0.45 + race.p.speed * 0.065 + 0.0015 * race.p.speed * race.p.speed)
        : 0) +
      (race.p.wipeout > 0 ? 14 : 0);
    if (race.leanMode) {
      race.p.throttle = lerp(
        race.p.throttle,
        gas && (!race.legacyPhysics || !brake) ? 1 : 0,
        1 - Math.exp(-dt * (gas ? 11 : 24))
      );
      race.p.brakePressure = lerp(race.p.brakePressure, brake ? 1 : 0, 1 - Math.exp(-dt * (brake ? 16 : 28)));
      drive *= race.p.throttle;
    }
    if (reversing)
      drive =
        -4.2 *
        controller.padBrake *
        clamp(1 + Math.min(race.p.speed, race.p.rearOmega * WHEEL_RADIUS) / 4, 0, 1);
    if (controller.padGas > 0 && !controller.padBrake && !race.boosting && !keyboardHeld.has('shift'))
      drive *= controller.padGas;
    if (build) drive *= build.drive;
    window.startupDrive = { requested: gas, braking: brake, steer, drive };
    if (chassis) {
      modeDStepGame(
        race.p,
        dt,
        brake && !reversing ? 0 : drive,
        (airborne
          ? 0
          : race.leanMode
            ? race.p.brakePressure > 0.02
              ? race.p.brakePressure
              : 0
            : Number(brake)) * (build?.brake ?? 1),
        Math.max(0.72, 1 - offroad * 0.15) * (build?.grip ?? 1),
        resist,
        steer * combatControl(race.p, steer)
      );
    } else {
      let nose = race.p.pitch - Math.atan(gradient(race.p));
      drive *= clamp(
        1 - 2.4 * Math.max(0, nose + 0.18 * race.p.pitchRate - (race.p.lifting ? 0.49 : 0.24)),
        0,
        1
      );
      let omega = race.p.frontOmega + race.p.rearOmega;
      tireDrive(
        race.p,
        dt,
        drive,
        (airborne
          ? 0
          : race.leanMode
            ? race.p.brakePressure > 0.02
              ? race.p.brakePressure
              : 0
            : brake
              ? 1
              : 0) * (build?.brake ?? 1),
        traction,
        resist
      );
      race.p.rotorKick = race.p.grounded
        ? 0
        : clamp(((race.p.frontOmega + race.p.rearOmega - omega) * WHEEL_INERTIA) / 134, -0.027, 0.027);
      ride(dt, steer * combatControl(race.p, steer), traction, brake);
      if (!race.wreck && !(race.park && wallContact(race.p, dt, eject)))
        dynamics(race.p, dt, oldD, oldSpeed, true);
    }
    if (!track.course?.openGround && !race.wreck && Math.abs(race.p.x) > 165) returnToRoad();
    if (
      race.p.grounded &&
      (offroad > 0.06 || Math.abs(race.p.tireSlip) > 2.4 || race.p.skid > 0.32) &&
      race.p.speed > 9 &&
      Math.random() < dt * 27
    )
      emitParticles(race.p, 2, false);
  }
  tyreEffects(dt);
  for (let v of race.particles) {
    v.life -= dt;
    v.x += v.dx * dt;
    v.y += v.dy * dt;
    v.z += v.dz * dt;
    v.dy -=
      (v.tyreMist ? -0.25 : v.blast === 'smoke' ? -1.2 : v.blast ? 2 : v.blood ? 9.81 : v.sparks ? 14 : 3.5) *
      dt;
    if (v.blood && v.y <= field(v.x, -v.z) + 0.012) {
      let stretch = clamp(Math.hypot(v.dx, v.dz) * 0.085, 0, 1.8);
      stamp(
        bloodSkids,
        { x: v.x, z: v.z, a: Math.atan2(v.dx, v.dz), w: v.size * 1.65, l: v.size * (2 + stretch) },
        420
      );
      v.life = 0;
    }
  }
  race.particles = race.particles.filter((v) => v.life > 0);
  if (!race.driven) challenge();
  else if (race.elapsed > race.speechUntil) $('speech').style.display = 'none';
  for (let r of race.rivals) {
    r.attackTimer = Math.max(0, r.attackTimer - dt);
    let rD = r.d,
      rSpeed = r.speed;
    r.racePrev = rD;
    if (r.debris) {
      r.downTime = (r.downTime || 0) + dt;
      if (r.downTime < 5 || r.debris.some(inDebrisRange)) debrisStep(r, dt);
      rivalRecover(r, dt);
      continue;
    }
    if (r.dead) {
      tireDrive(r, dt, 0, 0.15, 0.2, 12 + Math.abs(grade(r.d)) * 4);
      r.d += r.speed * dt;
      r.vx *= Math.exp(-2.3 * dt);
      r.x = clamp(r.x + r.vx * dt, -8.1, 8.1);
      dynamics(r, dt, rD, rSpeed);
      continue;
    }
    let target = r.base + Math.sin(race.elapsed * 0.48 + r.phase) * 3.2,
      diff = r.d - race.p.d;
    if (diff > 100) target -= 3;
    let lane = r.offset + Math.sin(race.elapsed * 0.78 + r.phase) * 1.1;
    let c = race.traffic.find(
      (t) => t.d - r.d > 0 && t.d - r.d < Math.max(24, (r.speed - t.v) * 1.35) && Math.abs(t.x - r.x) < 1.9
    );
    if (!c)
      for (const q of haulers) {
        const gap = q.d - r.d;
        if (gap > -5 && gap < (r.speed - q.v) * 1.7 && r.x < -0.6) {
          c = q;
          break;
        }
      }
    if (c) {
      let passSide = c.x > 1 ? -1 : c.x < -1 ? 1 : r.x < c.x ? -1 : 1;
      lane = clamp(c.x + passSide * 3.1, -4.8, 4.8);
      if (c.d - r.d < (r.speed - c.v) * 0.55) target = Math.max(7, target - 10);
    }
    if (!c && Math.abs(diff) < 4.4 && Math.abs(r.x - race.p.x) > 1.0 && Math.abs(r.x - race.p.x) < 4)
      lane = race.p.x + (r.x > race.p.x ? 1.12 : -1.12);
    if (r.name === 'WASP' && !r.fought && race.p.speed > 8 && diff > 24 && diff < 115)
      target = clamp(race.p.speed - (diff - 24) * 0.7, 9, r.base);
    let fighting = race.activeFighter === r;
    if (fighting) {
      let pace = race.p.speed * Math.cos(race.p.heading) - race.p.side * Math.sin(race.p.heading);
      target = clamp(pace - clamp(diff * 0.93, -9, 9), 7, 52);
      if (!c) {
        if (Math.abs(race.p.x + r.flank * 1.12) > 5.35 && Math.abs(diff) > 3) r.flank *= -1;
        lane = clamp(race.p.x + r.flank * 1.12, -5.4, 5.4);
      }
      if (Math.abs(diff) < 0.65 && Math.abs(r.x - race.p.x) < 1.5 && !r.warned) {
        r.warned = true;
        speak(r, r.name === 'VIPER' ? 'Watch your chin!' : 'Eyes on me!');
        r.nextSwing = race.elapsed + 0.52;
      }
    }
    if (r.police) {
      target = clamp(race.p.speed - diff * 1.35, 0, 67);
      if (Math.abs(race.p.x + r.flank * 1.3) > 5.5) r.flank *= -1;
      lane = clamp(race.p.x + r.flank * 1.3, -5.5, 5.5);
      fighting = true;
    }
    if (track.course?.city && !r.police && !fighting) lane = City.rivalLane(r, lane);

    if (r.testStopped) {
      target = 0;
      lane = r.offset;
    }
    if (r.stun > 0) target = Math.min(target, r.speed - 3.5);
    followLane(r, lane, target, dt);
    if (r.dead) continue;
    dynamics(r, dt, rD, rSpeed);
    r.pitch += (r.pitchRate || 0) * dt;
    r.pitchRate = (r.pitchRate || 0) * Math.exp(-dt * (r.grounded ? 13 : 2));
    let dy = Math.abs(r.alt - race.p.alt);
    if (
      !race.foot &&
      dy < 0.9 &&
      Math.abs(diff) < 2.2 &&
      Math.abs(r.x - race.p.x) < 1.75 &&
      !race.wreck &&
      !r.flinch &&
      !r.swing &&
      (fighting ? Math.abs(diff) < 0.72 && race.elapsed > r.nextSwing : Math.random() < dt * 0.45) &&
      r.attackTimer <= 0
    ) {
      r.nextSwing = race.elapsed + 2.45;
      r.attackSide = race.p.x < r.x ? -1 : 1;
      if (r.body?.separated?.[r.attackSide < 0 ? 3 : 9]) continue;
      r.attackTimer = 0.66;
      r.swing = { side: r.attackSide, time: 0, hit: false };
    }
  }
  if (!race.foot && !race.wreck) {
    mounted(race.p, dt);
    if (race.p.body) hairStep(race.p.body, dt);
  }
  for (let r of race.rivals)
    if (!r.dead) {
      mounted(r, dt);
      if (r.name === 'VIPER' && r.body) hairStep(r.body, dt);
    }
  if (!race.driven && !race.wreck && !changingSeat()) {
    bladeStep(dt);
    for (let r of race.rivals)
      if (!race.wreck && !r.dead) {
        fist(race.p, r);
        if (!race.foot && !r.dead && !race.wreck) fist(r, race.p);
      }
    if (race.foot) footContact();
  }
  if (track.course?.city) City.step(dt);
  trafficStep(dt);
  worldContacts();
  updateExplosions();
  if (race.driven) {
    syncDriver();
    if (!race.finishRun && !track.course?.openGround) {
      if (
        results.startCar &&
        (race.driven.recovery > 0 ||
          race.driven.disabled ||
          race.driven.tumble ||
          race.driven.exploded ||
          Object.keys(race.driven.missing || {}).length >= 2)
      ) {
        race.driven.recovery = (race.driven.recovery || 0) + dt;
        if (race.driven.recovery > 2.5) recoverSupercar(race.driven.d);
      } else if (Math.abs(race.p.x) > 160 || race.p.d < -80) returnToRoad();
      else race.driven.recovery = 0;
    }
  }
  if (race.park && !race.wreck && (!race.foot || race.driven)) recoverOvershoot(race.p, race.driven);
  if (race.park) observeJump(dt);
  recordCrossings(dt, previous);
  if (race.finishRun) {
    runPastLine(dt);
    return;
  }
  if (race.driven && race.p.d >= track.length && race.notice <= 0) noticeText('RETURN TO THE ROAD');
  if (race.foot) return;
  // Let collision handlers finish before replacing the mounted bike with debris.
  if (!race.wreck && race.p.health <= 0) eject(race.p, Math.sign(race.p.side) || 1, race.p.speed);
  if (track.course?.openGround) return;
  if (!race.wreck && race.p.d >= track.length) noticeText('RETURN TO ROAD  ·  R RESET');
  else if (!race.wreck && race.notice <= 0 && (Math.abs(race.p.x) > 11 || Math.cos(race.p.heading) < 0))
    noticeText(
      track.course?.city && race.p.alt > hill(race.p.d) + 4 && race.p.x > 11
        ? 'ROOFTOPS · STEER LEFT TO EXIT'
        : (Math.cos(race.p.heading) < 0 ? 'WRONG WAY' : race.p.x > 0 ? 'ROAD LEFT' : 'ROAD RIGHT') +
            '  ·  R RESET'
    );
}

export function followLane(r, lane, target, dt) {
  // AI requests a turn. Both riders use the same tyre forces and yaw integrator.
  r.heading ??= -yaw(r.d);
  r.bar ??= 0;
  r.spinRate ??= 0;
  r.side ??= 0;
  r.steer ??= 0;
  r.worldX = center(r.d) + r.x;
  const shove = r.vx - (r.lastVx ?? r.vx);
  r.side += shove * Math.cos(r.heading);
  r.speed += shove * Math.sin(r.heading);
  const lateral = clamp((lane - r.x) * 1.65, -6.8, 6.8);
  const courseHeading = -yaw(r.d + Math.max(2, r.speed * 0.28));
  const desired = courseHeading + Math.atan2(lateral, Math.max(9, r.speed));
  const angle = Math.atan2(Math.sin(desired - r.heading), Math.cos(desired - r.heading));
  const control = combatControl(r, angle);
  const command = r.grounded ? clamp((angle * 4.2 - 0.19 * r.spinRate) * control, -1, 1) : 0;
  if (track.course?.city && race.mode !== 'demo') target = City.safePace(r, target);
  const aiDrive = clamp(
    (target - r.speed) * 1.1 + 0.72 + 0.00205 * r.speed * r.speed + grade(r.d) * 9.81,
    0,
    13.2
  );
  const aiBrake = clamp((r.speed - target - 0.5) * 0.22, 0, 0.95);
  const grip = Math.abs(r.x) > 5.9 ? 0.68 : 1;
  tireDrive(r, dt, aiDrive, aiBrake, r.grounded ? grip : 0.08, 0.62 + 0.00205 * r.speed * r.speed);
  steerBike(r, dt, command, grip, aiBrake > 0.05, false);
  r.lastVx = r.vx;
}
export { bunnyPoop, bunnySelected, skyeSelected, update };

function startupDiag() {
  const p = race.p;
  return {
    focused: document.hasFocus(),
    activeElement: document.activeElement?.id || document.activeElement?.tagName,
    yaw: p?.spinRate,
    steer: p?.steer,
    mode: race.mode,
    physics: race.physicsVariant,
    foot: !!race.foot,
    wreck: !!race.wreck,
    driven: !!race.driven,
    finish: !!race.finishRun,
    keys: [...keys],
    physicalKeys: [...keyboardHeld],
    padBrake: controller.padBrake,
    padGas: controller.padGas,
    leanMode: race.leanMode,
    carry: race.physicsCarry,
    elapsed: race.elapsed,
    speed: p?.speed,
    throttle: p?.throttle,
    brake: p?.brakePressure,
    grounded: p?.grounded,
    wipeout: p?.wipeout,
    rearOmega: p?.rearOmega,
    worldX: p?.worldX,
    d: p?.d,
    alt: p?.alt,
    drive: window.startupDrive ?? null,
  };
}
window.startupDiag = startupDiag;
