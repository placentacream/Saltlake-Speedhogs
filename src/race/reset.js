import { restartJump } from '../park/mode.js';
import { clamp } from '../math.js';
import { hill, roadPitch } from '../world/terrain.js';
import { graphics, race, track } from '../state.js';
import { leaveBikeParts } from '../physics/wrecks.js';
import { noticeText } from '../ui/hud.js';
import { resetHeading } from '../physics/suspension.js';
import { resetCar } from './driving.js';
import { cancelStrike, walkingUI } from './walking.js';
import { clearInputs } from './input.js';

function returnToRoad() {
  if (race.mode !== 'race') return;
  if (race.park) return restartJump();
  if (race.driven) {
    resetCar();
    return;
  }
  if (race.foot) {
    cancelStrike();
    race.foot = null;
    clearInputs();
    walkingUI();
  }
  if (race.wreck) leaveBikeParts();
  if (race.wreck || race.p.health <= 0) race.p.health = 100;
  race.wreck = null;
  race.particles = [];
  race.crash = 0;
  Object.assign(race.p, {
    debris: null,
    airtime: 0,
    fallAngle: 0,
    fallV: 0,
    wipeout: 0,
    susp: 0,
    suspV: 0,
    normalAccel: 0,
    tireSlip: 0,
    frontTravel: 0,
    rearTravel: 0,
    frontTravelV: 0,
    rearTravelV: 0,
    attackTimer: 0,
  });
  race.p.x = 0;
  race.p.d = clamp(race.p.d, 0, track.length - 5);
  race.p.speed =
    race.p.frontOmega =
    race.p.rearOmega =
    race.p.vx =
    race.p.vy =
    race.p.lean =
    race.p.leanV =
    race.p.steer =
    race.p.transfer =
    race.p.transferV =
      0;
  race.p.alt = hill(race.p.d);
  race.p.grounded = true;
  race.elapsed += 3;
  resetHeading();
  race.p.pitch = roadPitch(race.p.d);
  graphics.camY = hill(race.p.d - 8) + 3;
  graphics.lookY = hill(race.p.d + 13) + 1;
  race.hitCooldown = 1.7;
  noticeText('RESET +3s');
}

export { returnToRoad };
