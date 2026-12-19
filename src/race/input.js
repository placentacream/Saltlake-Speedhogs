import { $, canvas } from '../render/context.js';
import { graphics, race } from '../state.js';
import { keys, togglePause } from './session.js';
import { noticeText } from '../ui/hud.js';
import { beginStrike, endStrike } from './combat.js';
import { returnToRoad } from './reset.js';
import { switchHandling } from '../physics/steering.js';
import { cancelStrike, changingSeat, toggleBike } from './walking.js';
import { fireGun } from './weapons.js';
import { editorKeys, openEditor } from '../editor/studio.js';

const availableShadow = graphics.shadow;
const accepted = [
  'f',
  'n',
  'g',
  'm',
  'h',
  'shift',
  'r',
  'w',
  'a',
  's',
  'd',
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  ' ',
  'j',
  'k',
  'escape',
  'p',
];
function keyDown(k, time) {
  if (
    race.park &&
    ![
      'shift',
      'w',
      's',
      'a',
      'd',
      'n',
      'r',
      ' ',
      'p',
      'escape',
      'arrowup',
      'arrowdown',
      'arrowleft',
      'arrowright',
    ].includes(k)
  )
    return;
  if (!keys.has(k)) {
    if (race.mode === 'race') race.park?.air?.controls.press(k, time);
    if (k === 'f') {
      toggleBike();
      keys.add(k);
      return;
    }
    if (race.driven && ['g', 'm', 'n', 'j', 'k', 'h'].includes(k)) return;
    if (race.foot && !race.driven && ['n', 'h', ' '].includes(k)) return;
    if (
      race.foot &&
      !race.driven &&
      !changingSeat() &&
      race.mode === 'race' &&
      ['a', 'd', 'arrowleft', 'arrowright'].includes(k)
    ) {
      // Preserve short taps that start and finish between two animation frames.
      const right = k === 'd' || k === 'arrowright' || keys.has('d') || keys.has('arrowright');
      const left = k === 'a' || k === 'arrowleft' || keys.has('a') || keys.has('arrowleft');
      race.foot.tapTurn = Number(right) - Number(left);
      race.foot.turn = 0;
    }
    if (race.foot && (k === 'm' || k === 'g')) cancelStrike();
    if (k === 'n' && race.mode === 'race' && !race.wreck && race.p.nitro > 0) race.boosting = true;
    if (k === 'g') {
      race.p.gun = !race.p.gun;
      syncPistol();
      noticeText(
        race.p.gun
          ? matchMedia('(pointer:coarse)').matches
            ? 'TAP TARGET TO FIRE'
            : 'PISTOL — AIM WITH MOUSE'
          : 'PISTOL HOLSTERED'
      );
    }
    if (k === 'm') {
      race.p.gun = false;
      syncPistol();
      let w = race.p.bat ? 0 : race.p.machete ? 2 : 1;
      race.p.machete = w === 1;
      race.p.bat = w === 2;
      noticeText(race.p.bat ? 'SPIKED BAT' : race.p.machete ? 'MACHETE' : 'FISTS');
    }
    if (k === 'h') switchHandling();
    if (k === 'r') returnToRoad();
    if (k === 'j') beginStrike(-1);
    if (k === 'k') beginStrike(1);
    if ((k === 'escape' || k === 'p') && (race.mode === 'race' || race.mode === 'paused')) togglePause();
  }
  keys.add(k);
}
$('resetRoad').addEventListener('click', (e) => {
  returnToRoad();
  e.currentTarget.blur();
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// A second finger can fire while the first holds Gas. Suppress the synthetic mouse shot.
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' && race.mode === 'race' && race.p.gun) {
    e.preventDefault();
    fireGun(e);
  }
});
canvas.addEventListener('mousedown', (e) => {
  if (!race.park && race.mode === 'race' && (e.button === 0 || e.button === 2)) {
    e.preventDefault();
    if (race.p.gun && e.button === 0) fireGun(e);
    else beginStrike(e.button === 0 ? -1 : 1);
  }
});
window.addEventListener('mouseup', (e) => {
  if (!race.park && race.mode === 'race' && (e.button === 0 || e.button === 2))
    endStrike(e.button === 0 ? -1 : 1);
});
window.addEventListener('keydown', (e) => {
  let k = e.key.toLowerCase();
  if (race.mode === 'editor') {
    editorKeys(e, k);
    return;
  }
  if (race.mode !== 'race') {
    if (race.mode === 'paused' && !e.repeat && (k === 'escape' || k === 'p')) togglePause();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'o' && !e.repeat) {
    graphics.aoOn = !graphics.aoOn;
    document.getElementById('gameVersion').textContent = 'v0.3.68 · AO ' + (graphics.aoOn ? 'ON' : 'OFF');
    return;
  }
  if (k === 'v' && !e.repeat) {
    graphics.shadow = graphics.shadow ? null : availableShadow;
    document.getElementById('gameVersion').textContent =
      'v0.3.68 · SHADOWS ' + (graphics.shadow ? 'ON' : 'OFF');
    return;
  }
  if (k === 'f' && e.repeat) return;
  if (!race.park && k === 'e' && !e.repeat) {
    openEditor();
    return;
  }
  if (accepted.includes(k)) {
    e.preventDefault();
    keyDown(k, e.timeStamp);
  }
});
function releaseKey(k, time) {
  race.park?.air?.controls.release(k, time);
  keys.delete(k);
  if (!race.park && race.mode === 'race' && (k === 'j' || k === 'k')) endStrike(k === 'j' ? -1 : 1);
}
window.addEventListener('keyup', (e) => releaseKey(e.key.toLowerCase(), e.timeStamp));
window.addEventListener('blur', clearInputs);
const touchPad = document.querySelector('.touch');
const pistolButton = touchPad.querySelector('[data-k="g"]');
function syncPistol() {
  pistolButton.setAttribute('aria-pressed', String(!!race.p.gun));
}
for (const area of [touchPad, document.querySelector('.actions')]) {
  for (const type of ['contextmenu', 'selectstart']) area.addEventListener(type, (e) => e.preventDefault());
}
const heldPointers = new Map();
for (const button of touchPad.querySelectorAll('[data-k]')) {
  const key = button.dataset.k;
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    heldPointers.set(e.pointerId, button);
    button.classList.add('held');
    keyDown(key, e.timeStamp);
  });
  function release(e) {
    if (!heldPointers.delete(e.pointerId) || [...heldPointers.values()].includes(button)) return;
    button.classList.remove('held');
    releaseKey(key, e.timeStamp);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    button.addEventListener(type, release);
}
function clearInputs() {
  keys.clear();
  race.park?.air?.controls.clear();
  if (race.foot) race.foot.turn = race.foot.tapTurn = 0;
  race.p.chargeSide = 0;
  for (const button of heldPointers.values()) button.classList.remove('held');
  heldPointers.clear();
}

export { clearInputs, syncPistol, touchPad };
