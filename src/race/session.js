import { populate } from '../island/population.js';
import { startShowdown } from '../island/activities.js';
import { startLocals } from '../island/local.js';
import { enterIsland, island } from '../island/runtime.js';
import { placeBike } from '../island/trips.js';
import { clearStrikes } from './airstrike.js';
import { clearBlasts, blastSites } from './throwables.js';
import { selectedBike } from '../garage/builds.js';
import { syncMusic, gameMusic } from '../music/player.js';
import { enterPark, leavePark } from '../park/mode.js';
import { City } from '../world/city.js';
import { $, canvas, gl } from '../render/context.js';
import { passPrepare } from '../world/emerald.js';
import { cleanupDistance, graphics, race, telemetry, track } from '../state.js';
import { center, hill, originalCourse, rand } from '../world/terrain.js';
import { bloodSkids, broken, groundShots, scorchMarks, stones, tracks } from '../world/scenery.js';
import { resetApes } from './passengers.js';
import { jungleMonkeys } from '../world/jungle.js';
import { entries, initSuspension, palette } from './rivals.js';
import { pools } from '../render/marks.js';
import { carColors, loose } from '../physics/bodywork.js';
import { resetHaulage } from './haulage.js';
import { toggleDebug } from './test-course.js';
import { noticeText, updateHud } from '../ui/hud.js';
import { leaveAwards, resetResults, results } from './results.js';
import { resetHeading } from '../physics/suspension.js';
import { sceneryBodies } from '../physics/contact.js';
import { enterCar, parkedCar } from './driving.js';
import { leaveSaddle, updateMountButton, walkingUI } from './walking.js';
import { audioInit, updateAudio } from './sound.js';
import { fires } from './explosions.js';
import { clearInputs, syncPistol } from './input.js';
import { resetProps } from '../editor/studio.js';

const keys = new Set();

function fresh({ demo = false } = {}) {
  document.body.removeAttribute('data-island-tools');
  $('toolsIsland').setAttribute('aria-expanded', 'false');
  if (document.body.hasAttribute('data-island')) island.edits = blastSites.splice(0);
  clearBlasts();
  clearStrikes();
  const exploring = !!track.course?.island;
  document.body.toggleAttribute('data-island', exploring);
  const islandStart = exploring ? enterIsland() : null;
  if (!exploring) island.boat = null;
  document.body.toggleAttribute('data-boat', !!island.boat);
  if (exploring) blastSites.push(...island.edits.splice(0));
  $('returnIsland').hidden = $('awardsIsland').hidden = exploring || !island.event;
  $('openIsland').hidden = !exploring;
  race.physicsCarry = 0;
  resetResults();
  if (track.course?.emerald) passPrepare();
  telemetry.testSpawnSerial = 0;
  telemetry.testPeak =
    telemetry.testMag =
    telemetry.testNormal =
    telemetry.testForcePeak =
    telemetry.testImpulse =
      0;
  telemetry.testForceAt = -Infinity;
  telemetry.testForceVector = null;
  telemetry.grindLast = -Infinity;
  telemetry.grindTime = telemetry.grindCarry = telemetry.grindSpeed = 0;
  race.finishRun = null;
  race.trailingLimit = cleanupDistance;
  jungleMonkeys.clear();
  resetApes();
  race.driven = race.parkedBike = race.foot = null;
  fires.length = 0;
  stones.clear();
  sceneryBodies.clear();
  resetProps();
  broken.clear();
  tracks.length = 0;
  groundShots.length = 0;
  bloodSkids.length = 0;
  pools.length = 0;
  scorchMarks.length = 0;
  loose.debris = [];
  race.activeFighter = null;
  race.nextFight = 1.7;
  race.speechUntil = 0;
  $('speech').style.display = 'none';
  for (let t of race.traffic || []) if (t.shell) for (let g of t.shell.panels) if (g) gl.deleteBuffer(g.b);
  race.wreck = null;
  const build = demo ? null : selectedBike();
  race.p = {
    build,
    d: 0,
    x: 0,
    speed: 0,
    health: 100,
    nitro: 100,
    color: build?.b.paint ?? track.edition?.bike.paint ?? palette[0],
    lean: 0,
    attackTimer: 0,
    attackSide: 0,
  };
  race.rivals = Array.from({ length: 5 }, (_, i) => ({
    d: 8 + i * 7,
    x: [-3.6, 3.5, 0, -2.8, 2.8][i],
    speed: 0,
    base: 34 + i * 2.0,
    health: 100,
    color: palette[i + 1],
    lean: 0,
    attackTimer: 0,
    attackSide: 0,
    dead: false,
    phase: rand(i * 7) * 8,
    offset: [-3.3, 3.4, 0, -3, 3][i],
    name: ['VIPER', 'GHOST', 'DIESEL', 'WASP', 'ROOK'][i],
  }));
  const colors = track.edition?.traffic ?? carColors;
  race.traffic = Array.from({ length: track.course === originalCourse ? 50 : 38 }, (_, i) => {
    let on = i % 4 === 2;
    return {
      style: i % 4,
      d: 100 + i * 84 + rand(i + 1) * 48,
      x: on ? -3.7 : i % 3 === 0 ? 0 : 3.65,
      v: on ? -16 : 12 + rand(i + 3) * 10,
      color: colors[i % colors.length],
    };
  });
  if (track.course) {
    if (!track.course.crowd) race.rivals = [];
    if (!track.course.cars) race.traffic = [];
    for (let a of track.course.items)
      if (a.kind === 'car' && a.d < track.length) {
        race.traffic = race.traffic.filter((t) => Math.abs(t.d - a.d) > 7 || Math.abs(t.x - a.x) > 2);
        race.traffic.push({
          style: a.style,
          d: a.d,
          x: a.x,
          v: a.speed,
          color: colors[a.style % colors.length],
        });
      }
  }
  $('placeCount').textContent = 'POSITION / ' + (1 + race.rivals.length);
  entries.length = 0;
  race.nextEntry = 1;
  for (let r of [race.p, ...race.rivals]) initSuspension(r);
  resetHaulage();
  if (track.course?.city) City.reset();
  const startInCar = (results.startCar =
    !demo &&
    !race.wild &&
    !island.boat &&
    (!exploring || island.players === 1) &&
    $('vehicleChoice').value === 'car');
  const bay = track.course?.city ? -3.55 : -3.9;
  const starter =
    (track.course?.physicsTest || track.course?.openGround) && !startInCar
      ? null
      : parkedCar(startInCar ? 0 : bay, startInCar ? 0 : 4.5, 4, 'ffc21c');
  if (starter && islandStart)
    Object.assign(starter, islandStart, { X: islandStart.x, lane: islandStart.x, az: islandStart.heading });
  if (track.course?.city) for (let d = 105; d < track.length - 50; d += 300) parkedCar(7.85, d, 2, 'd46238');
  if (startInCar) race.p.x = bay;
  for (let t of race.traffic) {
    t.targetV = t.v;
    t.vx = 0;
    t.odometer = 0;
  }
  if (islandStart) placeBike(race.p, islandStart, startInCar ? bay : 0, 0, island.map);
  resetHeading();
  if (islandStart) race.p.heading = race.p.camera = islandStart.heading;
  if (islandStart) startLocals(islandStart);
  document.body.toggleAttribute('data-split', !!(exploring && island.players > 1));
  race.particles = [];
  race.elapsed = 0;
  race.knockouts = 0;
  graphics.camX = islandStart ? race.p.worldX : center(0);
  graphics.camY = hill(-8) + 3.5;
  graphics.lookY = hill(13) + 1.1;
  if (islandStart) {
    graphics.camY = islandStart.alt + 3.5;
    graphics.lookY = islandStart.alt + 1.1;
  }
  race.crash = race.hitCooldown = race.attackCooldown = race.notice = 0;
  race.boosting = false;
  clearInputs();
  if (startInCar) {
    // Use the regular seat transition so parking, getting out and ejections
    // all retain the selected rider and the bike waiting beside the grid.
    leaveSaddle(race.p.worldX, race.p.d, race.p.alt, 1);
    race.foot.blend = 1;
    enterCar(starter);
  } else {
    syncPistol();
    walkingUI();
  }
  if (islandStart) populate();
  if (track.course?.free) enterPark();
  else leavePark();
  if (!demo) race.wild?.begin();
  updateHud();
}

function startRace() {
  leaveAwards();
  race.mode = 'race';
  fresh();
  race.lastTime = performance.now();
  $('start').hidden = false;
  $('overlay').classList.add('hidden');
  $('pause').textContent = 'PAUSE';
  $('prompt').classList.remove('show');
  if (!race.park && !track.course.island) noticeText('GO!');
  if (race.sound) audioInit();
  gameMusic();
  updateMountButton();
  canvas.focus();
}
function togglePause() {
  if (race.mode === 'race') {
    race.mode = 'paused';
    race.wild?.pause();
    clearInputs();
    updateAudio();
    syncMusic();
    updateHud();
    $('eyebrow').textContent = track.course.name;
    $('title').innerHTML = race.wild
      ? 'Event <span>Paused</span>'
      : track.course.openGround
        ? 'Free <span>Ride</span>'
        : 'Race <span>Paused</span>';
    $('desc').textContent =
      track.course.openGround || race.wild
        ? 'Session paused'
        : Math.floor(race.p.d) + ' m / ' + track.length.toLocaleString('en-US') + ' m';
    $('start').textContent = 'Resume';
    $('restartRace').hidden = false;
    $('restartRace').textContent = race.wild
      ? 'Restart event'
      : race.park
        ? 'Restart jump'
        : track.course.openGround
          ? 'Restart session'
          : 'Restart race';
    $('overlay').classList.remove('hidden');
    $('pause').textContent = 'RESUME';
    $('start').focus();
  } else if (race.mode === 'paused') {
    race.mode = 'race';
    race.lastTime = performance.now();
    syncMusic();
    updateHud();
    $('overlay').classList.add('hidden');
    $('pause').textContent = 'PAUSE';
    canvas.focus();
  }
}
$('start').addEventListener('click', () => {
  if (race.mode === 'paused') togglePause();
  else startRace();
});
$('restartRace').addEventListener('click', () => {
  if (!track.course?.island) return startRace();
  // A fast-travel run-up or a boat launch can share a map junction with
  // another activity. Repeat the actual start, including local riders.
  const crew = island.showdown?.team;
  island.launching = !!island.boat;
  if (!crew && !island.trial) island.customSpawn = { ...island.spawn };
  startRace();
  if (crew) startShowdown(island, crew, race);
});
$('debugToggle').addEventListener('click', toggleDebug);
$('pause').addEventListener('click', togglePause);
export { fresh, keys, startRace, togglePause };
