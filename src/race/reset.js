import { launchBoat } from '../island/boating.js';
import { island } from '../island/runtime.js';
import { recovery, placeBike, penalizeReset } from '../island/trips.js';
import { remountDistance } from './throwables.js';
import { clamp } from '../math.js';
import { graphics, race, track } from '../state.js';
import { hill, roadPitch } from '../world/terrain.js';
import { leaveBikeParts } from '../physics/wrecks.js';
import { noticeText } from '../ui/hud.js';
import { playerDistance, results } from './results.js';
import { resetHeading } from '../physics/suspension.js';
import { recoverSupercar, resetCar } from './driving.js';
import { cancelStrike, walkingUI } from './walking.js';
import { startRace } from './session.js';
import { clearInputs } from './input.js';

// A wild event picks its own spot, then calls back with force to clear the crash.
function returnToRoad(force = false) {
  if (race.wild && !force) return race.wild.reset();
  if (track.course?.physicsTest || track.course?.free) {
    startRace();
    return;
  }
  if (race.mode !== 'race' || race.finishRun) return;
  if (island.boat) {
    island.position = island.boat = launchBoat();
    clearInputs();
    return;
  }
  const site = track.course?.island && recovery(island.map, race.p, island.trial);
  if (
    results.startCar &&
    (!race.driven ||
      race.driven.recovery > 0 ||
      race.driven.tumble ||
      race.driven.disabled ||
      race.driven.damage >= 0.9 ||
      race.driven.style !== 4)
  ) {
    recoverSupercar(playerDistance());
    return;
  }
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
  if (!site) {
    race.p.x = 0;
    race.p.d = remountDistance(clamp(race.p.d, 0, track.length - 5), 0);
  }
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
  if (site) placeBike(race.p, site, 0, 0, island.map);
  race.p.grounded = true;
  if (site) penalizeReset(island.trial);
  else race.elapsed += 3;
  resetHeading();
  race.p.pitch = roadPitch(race.p.d);
  graphics.camY = hill(race.p.d - 8) + 3;
  graphics.lookY = hill(race.p.d + 13) + 1;
  if (site) {
    race.p.heading = race.p.camera = site.heading;
    race.p.pitch = site.pitch;
    graphics.camY = site.alt + 3.5;
    graphics.lookY = site.alt + 1.1;
  }
  race.hitCooldown = 1.7;
  noticeText(site && island.trial?.start == null ? 'BACK ON ROAD' : 'RESET +3s');
}

export { returnToRoad };
