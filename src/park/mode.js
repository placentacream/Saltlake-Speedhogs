import { race } from '../state.js';
import { $ } from '../render/context.js';
import { mounted } from '../race/combat.js';
import { hairStep } from '../render/rider.js';
import { thump } from '../race/sound.js';
import { newSession, ridePark, spawn } from './ride.js';
import { followPark } from './camera.js';
import { hoops } from './layout.js';
import { trickReadout, trickSummary } from './tricks.js';

const bestKey = 'speedhogs.airpark.distance.1';
const groundHints = '<b>Shift</b> Gas <b>A / D</b> Steer <b>S</b> Brake <b>Space</b> Hop <b>N</b> Boost';
const airHints = '<b>W / S</b> Flip <b>A / D</b> Spin <b>Space</b> No-hander';
const button = (key) => document.querySelector('.touch [data-k="' + key + '"]');
function controls(air) {
  $('parkTips').innerHTML = air ? airHints : groundHints;
  button('w').textContent = 'FRONT';
  button('w').hidden = !air;
  document.body.toggleAttribute('data-air', air);
  button('s').textContent = air ? 'BACK' : 'BRAKE';
  button(' ').textContent = air ? 'HANDS' : 'HOP';
  button('n').textContent = 'BOOST';
  button('a').setAttribute('aria-label', air ? 'Spin left' : 'Steer left');
  button('d').setAttribute('aria-label', air ? 'Spin right' : 'Steer right');
}
export function enterPark() {
  let best = 0;
  try {
    const value = Number(localStorage.getItem(bestKey));
    if (Number.isFinite(value) && value > 0) best = value;
  } catch {}
  race.park = newSession(best);
  document.body.setAttribute('data-park', '');
  $('pause').setAttribute('aria-label', 'Pause free mode');
  $('resetJump').onclick = restartJump;
  restartJump();
}
export function leavePark() {
  if (!race.park) return;
  race.park = null;
  document.body.removeAttribute('data-park');
  document.body.removeAttribute('data-air');
  button('w').hidden = false;
  $('pause').setAttribute('aria-label', 'Pause race');
  $('resetJump').onclick = null;
  button('n').textContent = 'N₂O';
}
export function restartJump() {
  if (!race.park || race.mode === 'paused') return;
  spawn(race.p, race.park);
  race.boosting = false;
  $('resetJump').blur();
  mounted(race.p, 0);
  hairStep(race.p.body, 0);
  updateParkHud();
}
export function stepPark(dt, keys) {
  const { p, park } = race;
  const best = park.best;
  ridePark(p, park, keys, dt);
  followPark(p, park, dt);
  race.boosting = park.boost;
  mounted(p, dt);
  hairStep(p.body, dt);
  if (park.event === 'land') {
    thump(0.76, 0.26, 460);
    if (park.best > best) {
      try {
        localStorage.setItem(bestKey, String(park.best));
      } catch {}
    }
  } else if (park.event === 'trick') thump(0.18, 0.1, 1400);
  else if (park.event === 'gate') thump(0.32, 0.12, 2100);
  else if (park.event === 'launch') thump(0.26, 0.15, 660);
}
function label(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}

export function updateParkHud() {
  const { p, park } = race;
  const { air, last, timer } = park;
  if (park.showAir !== !!air) {
    park.showAir = !!air;
    controls(!!air);
  }
  const height = Math.max(0, p.alt);
  label('parkHeight', Math.round(height) + ' m');
  label('parkAir', (air?.time ?? (timer ? last.time : 0)).toFixed(1) + ' s');
  label('parkBest', park.best ? Math.round(park.best) + ' m' : '—');
  const speed = Math.hypot(p.speed, air ? p.vy : p.side);
  const value = String(Math.round(speed * 3.6));
  const number = $('speed').firstChild;
  if (number.nodeValue !== value) number.nodeValue = value;
  const call = $('parkCall');
  if (air && air.time > 0.17) {
    if (call.hidden) call.hidden = false;
    const detail = [Math.round(air.meters) + ' m'];
    if (air.gates) detail.push(air.gates + ' / ' + hoops.length + ' rings');
    if (air.tricks.count) detail.push(air.tricks.count + (air.tricks.count === 1 ? ' trick' : ' tricks'));
    label('parkLabel', detail.join(' · '));
    label('parkTrick', trickReadout(air.tricks).replace(/ (\d+°)/g, '\u00a0$1'));
    label('parkDetails', '');
  } else if (timer > 0 && last) {
    if (call.hidden) call.hidden = false;
    label(
      'parkLabel',
      (last.meters === park.best ? 'Personal best' : 'Landed') +
        (last.gates ? ' · ' + last.gates + (last.gates === 1 ? ' ring' : ' rings') : '')
    );
    const summary = trickSummary(last.tricks);
    const partial = trickReadout(last.tricks);
    label('parkDetails', summary || (partial === 'Airborne' ? '' : partial));
    label('parkTrick', Math.round(last.meters) + ' m');
  } else if (!call.hidden) call.hidden = true;
  call.classList.toggle('chain', $('parkTrick').textContent.length > 13);
}
