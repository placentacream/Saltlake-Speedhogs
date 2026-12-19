import { syncMusic } from '../music/player.js';
import { updateParkHud } from '../park/mode.js';
import { $ } from '../render/context.js';
import { clamp } from '../math.js';
import { race, track } from '../state.js';
import { gradient } from '../physics/contact.js';
import { updateMountButton } from '../race/walking.js';
import { clearInputs } from '../race/input.js';

function noticeText(t) {
  $('prompt').textContent = t;
  $('prompt').classList.add('show');
  race.notice = 1.25;
}

function raceDistance() {
  return race.driven ? race.p.d : (race.foot?.lastDistance ?? race.p.d);
}
function playerDistance() {
  return race.driven ? race.p.d : (race.foot?.d ?? race.p.d);
}
function rank() {
  return 1 + race.rivals.filter((r) => !r.police && !r.dead && r.d > raceDistance()).length;
}
function updateHud() {
  if (race.park) return updateParkHud();
  updateMountButton();
  let label = $('spring');
  label.style.display =
    race.mode === 'race' &&
    !race.foot &&
    !race.wreck &&
    race.p.rearLoad > 0 &&
    race.p.frontLoad < 10 &&
    race.p.pitch - Math.atan(gradient(race.p)) > 0.14
      ? 'block'
      : 'none';
  label.textContent = 'WHEELIE';
  if (race.mode === 'race' && !race.wreck && race.p.body?.hanging) {
    label.style.display = 'block';
    label.textContent = race.p.body.hangSide > 0 ? 'A / ←  PULL LEFT' : 'D / →  PULL RIGHT';
  }
  $('speed').innerHTML = Math.round(Math.hypot(race.p.speed, race.p.side) * 3.6) + '<span>KM/H</span>';
  $('rank').textContent = rank();
  $('distance').textContent = Math.min(track.length, Math.floor(raceDistance())).toLocaleString() + ' m';
  $('track').style.width = clamp((raceDistance() / track.length) * 100, 0, 100) + '%';
  $('hp').style.width = race.p.health + '%';
  $('hptext').textContent = Math.ceil(race.p.health) + '%';
  $('nitro').style.width = race.p.nitro + '%';
  $('nitrotext').textContent = Math.ceil(race.p.nitro) + '%';
  $('timer').textContent =
    Math.floor(race.elapsed / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (race.elapsed % 60).toFixed(1).padStart(4, '0');
  let rival = race.rivals.find(
    (r) =>
      !r.dead &&
      Math.abs(r.d - race.p.d) < 0.75 &&
      Math.abs(r.x - race.p.x) < 1.45 &&
      Math.abs(r.x - race.p.x) > 0.25
  );
  $('nearby').textContent =
    !race.foot && rival && race.mode === 'race'
      ? rival.name + '  •  STRIKE ' + (rival.x < race.p.x ? 'LEFT [J]' : 'RIGHT [K]')
      : '';
}
function finish() {
  $('speech').style.display = 'none';
  if (race.mode !== 'race') return;
  race.mode = 'finished';
  syncMusic();
  $('eyebrow').textContent = 'RACE COMPLETE';
  $('title').innerHTML =
    'FINISH<br><span>' + ['', '1ST', '2ND', '3RD', '4TH', '5TH', '6TH'][rank()] + '</span>';
  $('desc').textContent =
    'Race time ' +
    race.elapsed.toFixed(1) +
    ' seconds  ·  ' +
    race.knockouts +
    ' KO' +
    (race.knockouts === 1 ? '' : 's') +
    '  ·  ' +
    Math.round(race.p.health) +
    (race.driven ? '% car condition.' : '% condition.');
  $('start').textContent = 'RACE AGAIN';
  $('overlay').classList.remove('hidden');
  $('start').focus();
  $('pause').textContent = 'PAUSE';
  race.boosting = false;
  clearInputs();
}

export { finish, noticeText, playerDistance, updateHud };
