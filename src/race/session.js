import { gameMusic, syncMusic } from '../music/player.js';
import { City } from '../world/city.js';
import { $, canvas, gl } from '../render/context.js';
import { graphics, race, track } from '../state.js';
import { hill, originalCourse, rand } from '../world/terrain.js';
import { bloodSkids, broken, groundShots, scorchMarks, stones, tracks } from '../world/scenery.js';
import { entries, initSuspension, palette } from './rivals.js';
import { pools } from '../render/marks.js';
import { carColors, loose } from '../physics/bodywork.js';
import { noticeText, updateHud } from '../ui/hud.js';
import { resetHeading } from '../physics/suspension.js';
import { sceneryBodies } from '../physics/contact.js';
import { parkedCar } from './driving.js';
import { updateMountButton, walkingUI } from './walking.js';
import { audioInit, updateAudio } from './sound.js';
import { fires } from './explosions.js';
import { clearInputs, syncPistol } from './input.js';
import { enterPark, leavePark } from '../park/mode.js';
import { resetProps } from '../editor/studio.js';

const keys = new Set();
function fresh() {
  const colors = track.edition?.traffic ?? carColors;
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
  race.p = {
    d: 0,
    x: 0,
    speed: 0,
    health: 100,
    nitro: 100,
    color: track.edition?.bike.paint ?? palette[0],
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
  race.traffic = Array.from({ length: 38 }, (_, i) => {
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
  if (track.course?.city) City.reset();
  if (track.course?.city || track.course === originalCourse) {
    parkedCar(track.course.city ? -3.55 : -3.9, 4.5, 1, '21acbd');
    if (track.course.city) for (let d = 105; d < track.length - 50; d += 300) parkedCar(7.85, d, 2, 'd46238');
  }
  for (let t of race.traffic) {
    t.targetV = t.v;
    t.vx = 0;
    t.odometer = 0;
  }
  resetHeading();
  race.particles = [];
  race.elapsed = 0;
  race.knockouts = 0;
  graphics.camY = hill(-8) + 3.5;
  graphics.lookY = hill(13) + 1.1;
  race.crash = race.hitCooldown = race.attackCooldown = race.notice = 0;
  race.boosting = false;
  clearInputs();
  syncPistol();
  walkingUI();
  if (track.course?.free) enterPark();
  else leavePark();
  updateHud();
}

function startRace() {
  fresh();
  race.mode = 'race';
  race.lastTime = performance.now();
  $('start').hidden = false;
  $('overlay').classList.add('hidden');
  $('pause').textContent = 'PAUSE';
  $('prompt').classList.remove('show');
  if (!race.park) noticeText('GO!');
  if (race.sound) audioInit();
  gameMusic();
  if (race.park) $('mountBike').hidden = true;
  else updateMountButton();
  canvas.focus();
}
function togglePause() {
  if (race.mode === 'race') {
    race.mode = 'paused';
    syncMusic();
    clearInputs();
    updateAudio();
    $('eyebrow').textContent = track.course.name;
    $('title').innerHTML = race.park ? 'FREE MODE <span>PAUSED</span>' : 'RACE <span>PAUSED</span>';
    $('desc').textContent = race.park
      ? 'Best jump · ' + Math.round(race.park.best) + ' m'
      : Math.floor(race.p.d) + ' m / ' + track.length.toLocaleString('en-US') + ' m';
    $('start').textContent = 'RESUME';
    $('overlay').classList.remove('hidden');
    $('pause').textContent = 'RESUME';
    $('start').focus();
  } else if (race.mode === 'paused') {
    race.mode = 'race';
    syncMusic();
    race.lastTime = performance.now();
    $('overlay').classList.add('hidden');
    $('pause').textContent = 'PAUSE';
    canvas.focus();
  }
}
$('start').addEventListener('click', () => {
  if (race.mode === 'paused') togglePause();
  else startRace();
});
$('pause').addEventListener('click', togglePause);
$('sound').addEventListener('click', () => {
  race.sound = !race.sound;
  if (race.sound) audioInit();
  syncMusic();
  $('sound').textContent = race.sound ? 'SOUND ON' : 'SOUND OFF';
});

export { fresh, keys, startRace, togglePause };
