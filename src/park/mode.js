import { contactHeight } from '../physics/suspension.js';
import { race } from '../state.js';
import { $ } from '../render/context.js';
import { hoops } from './layout.js';
import { observeTricks, startTricks, trickReadout, trickSummary } from './tricks.js';

const bestKey = 'speedhogs.airpark.distance.1';
export function enterPark() {
  let best = 0;
  try {
    const saved = Number(localStorage.getItem(bestKey));
    if (Number.isFinite(saved) && saved > 0) best = saved;
  } catch {}
  race.park = { best, timer: 0, last: null, air: null, tilt: -0.3, sweep: 0, camera: 0 };
  document.body.setAttribute('data-park', '');
  $('pause').setAttribute('aria-label', 'Pause free mode');
  $('resetRoad').title = 'Restart jump (R)';
  $('resetRoad').firstChild.textContent = 'Restart jump';
  $('resetRoad').querySelector('.shortcut').textContent = ' [R]';
}
export function leavePark() {
  if (!race.park) return;
  race.park = null;
  document.body.removeAttribute('data-park');
  $('pause').setAttribute('aria-label', 'Pause race');
  $('resetRoad').title = 'Return to the road (+3 seconds)';
  $('resetRoad').firstChild.textContent = 'RESET';
  $('resetRoad').querySelector('.shortcut').textContent = ' TO ROAD [R]';
}

// Only measure the simulation. No park controls, assists or changes to the vehicle.
export function observeJump(dt) {
  const { p, park, driven, foot, wreck } = race;
  park.timer = Math.max(0, park.timer - dt);
  if (wreck || (foot && !driven) || driven?.tumble) {
    park.air = null;
    return;
  }
  if (!p.grounded) {
    const pose = driven ? { pitch: driven.pitch, heading: p.heading } : p;
    const air = (park.air ??= {
      startX: p.x,
      startD: p.d,
      prevD: p.d,
      time: 0,
      gates: 0,
      tricks: startTricks(pose),
    });
    air.time += dt;
    air.meters = Math.hypot(p.x - air.startX, p.d - air.startD);
    for (const hoop of hoops)
      if (air.prevD < hoop.d && p.d >= hoop.d && Math.hypot(p.x, p.alt + 1 - hoop.y) < hoop.r) air.gates++;
    air.prevD = p.d;
    observeTricks(air.tricks, pose);
  } else if (park.air) {
    if (park.air.time > 0.35 && (!park.timer || park.air.time > park.last.time * 0.4)) {
      park.last = park.air;
      park.timer = 3.2;
      if (park.air.meters > park.best) {
        park.best = park.air.meters;
        try {
          localStorage.setItem(bestKey, String(park.best));
        } catch {}
      }
    }
    park.air = null;
  }
}
function label(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}

export function updateParkHud() {
  const { p, park } = race;
  const { air, last, timer } = park;
  const height = p.wallContact ? 0 : Math.max(0, p.alt - contactHeight(p.x, p.d));
  label('parkHeight', Math.round(height) + ' m');
  const flying = air && air.time > (timer ? 0.8 : 0.17);
  label('parkAir', (flying ? air.time : timer ? last.time : 0).toFixed(1) + ' s');
  label('parkBest', park.best ? Math.round(park.best) + ' m' : '—');
  const call = $('parkCall');
  if (flying) {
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
