function installRaceFocus() {
  const canvas = document.getElementById('game');
  function acquire() {
    if (race.mode === 'race' && !document.hidden) canvas.focus({ preventScroll: true });
  }
  canvas.addEventListener('pointerdown', acquire, true);
  function restore() {
    if (document.activeElement === document.body || document.activeElement === canvas) acquire();
  }
  document.addEventListener('visibilitychange', restore);
  window.addEventListener('pageshow', restore);
  window.addEventListener('focus', restore);
  requestAnimationFrame(restore);
}
requestAnimationFrame(installRaceFocus);
import { island } from '../island/runtime.js';
import { localKey, clearLocal } from '../island/local.js';
import { tossGrenade } from './throwables.js';
import { $, canvas } from '../render/context.js';
import { controller, graphics, race, track } from '../state.js';
import { keys, togglePause } from './session.js';
import { testSpawn, toggleDebug } from './test-course.js';
import { noticeText } from '../ui/hud.js';
import { beginStrike, endStrike } from './combat.js';
import { returnToRoad } from './reset.js';
import { switchHandling } from '../physics/steering.js';
import { cancelStrike, changingSeat, syncWalkCamera, toggleBike, toggleWalkCamera } from './walking.js';
import { bunnyPoop, bunnySelected } from './simulation.js';
import { playerHeadlights } from '../render/sky.js';
import { fireGun } from './weapons.js';
import { keyboardHeld, padHeld, equipNumber } from './controller.js';
import { editorKeys, openEditor } from '../editor/studio.js';

const availableShadow = graphics.shadow;
const accepted = [
  'l',
  'b',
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
function keyDown(k) {
  if (
    island.boat &&
    !['a', 'd', 'shift', 's', 'arrowleft', 'arrowright', 'arrowdown', 'p', 'escape', 'r'].includes(k)
  )
    return;
  if (race.mode === 'finished') return;
  // Wild events only use the riding keys. J and K fire where there is something to fire.
  if (race.wild && ['f', 'g', 'm', 'h', 'l', 'b', 'j', 'k'].includes(k)) {
    keys.add(k);
    return;
  }
  if (race.finishRun && ['shift', 'n', 'f', 'r', ' '].includes(k)) return;
  if (!keys.has(k)) {
    if (k === 'l') {
      graphics.headlightOverride = graphics.headlightOverride === null ? !playerHeadlights() : null;
      noticeText(
        'HEADLIGHTS ' +
          (graphics.headlightOverride === null ? 'AUTO' : graphics.headlightOverride ? 'ON' : 'OFF')
      );
      keys.add(k);
      return;
    }
    if (k === 'b') {
      if (race.mode === 'race' && bunnySelected()) bunnyPoop();
      keys.add(k);
      return;
    }
    if (k === 'f') {
      toggleBike();
      keys.add(k);
      return;
    }
    if ((race.driven || race.foot?.fall) && ['g', 'm', 'j', 'k', 'h'].includes(k)) return;
    if (k === 'n' && race.driven && (race.driven.style !== 4 || race.driven.disabled)) return;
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
    if (k === 'm' || k === 'g') race.p.airstrike = race.p.grenade = race.p.dynamite = false;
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
for (const [slot, id] of [
  [4, 'grenadeBtn'],
  [5, 'dynamiteBtn'],
  [6, 'airstrikeBtn'],
]) {
  $(id).onclick = (e) => {
    e.stopPropagation();
    if (race.mode === 'race' && (!race.driven || slot === 6) && !race.foot?.fall && !changingSeat())
      equipNumber(slot === 6 && race.p.airstrike ? 0 : slot);
    e.currentTarget.blur();
  };
}
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// A second finger can fire while the first holds Gas. Suppress the synthetic mouse shot.
canvas.addEventListener('pointerdown', (e) => {
  if (
    e.pointerType === 'touch' &&
    race.mode === 'race' &&
    (race.p.gun || race.p.grenade || race.p.airstrike)
  ) {
    e.preventDefault();
    fireGun(e);
  }
});
canvas.addEventListener('mousedown', (e) => {
  if (race.wild) return;
  if (race.mode === 'race' && (e.button === 0 || e.button === 2)) {
    e.preventDefault();
    if ((race.p.gun || race.p.grenade || race.p.airstrike) && e.button === 0) fireGun(e);
    else beginStrike(e.button === 0 ? -1 : 1);
  }
});
window.addEventListener('mouseup', (e) => {
  if (race.mode === 'race' && (e.button === 0 || e.button === 2)) endStrike(e.button === 0 ? -1 : 1);
});
window.addEventListener('keydown', (e) => {
  if ($('riderLab').open || document.getElementById('bikeLab')?.open) return;
  if (race.mode === 'finished') return;
  if (e.target?.id === 'vehicleChoice' || e.target?.id === 'characterChoice') return;
  if (localKey(e, true)) return;
  let k = e.key.toLowerCase();
  if (race.mode === 'editor') {
    editorKeys(e, k);
    return;
  }
  if (race.mode !== 'race') {
    if (race.mode === 'paused' && !e.repeat && (k === 'escape' || k === 'p')) togglePause();
    return;
  }
  if (race.wild && /^[0-9qceov]$/.test(k)) return;
  if (island.boat && /^[cq0-9]$/.test(k)) return;
  if (k === 'c' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    toggleWalkCamera();
    return;
  }
  // 1 to 7 choose a weapon. Physics Test uses Shift+6, Shift+7 and 8 to 0.
  if (
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    !e.target?.isContentEditable &&
    !e.target?.matches?.('input,select,textarea')
  ) {
    if (k === 'q' && !e.repeat) return tossGrenade();
    const digit = /^(Digit|Numpad)[0-9]$/.test(e.code) ? e.code.slice(-1) : k;
    const slot = Number(digit) || 10;
    if (/^[0-9]$/.test(digit) && (slot <= 7 || track.course?.physicsTest)) {
      e.preventDefault();
      if (e.repeat) return;
      if (slot > 7 || ((slot === 6 || slot === 7) && e.shiftKey && track.course?.physicsTest))
        testSpawn(slot - 5);
      else if ((!race.driven || slot === 7) && !race.foot?.fall && !race.finishRun && !changingSeat())
        equipNumber(slot === 7 && race.p.airstrike ? 0 : slot - 1);
      return;
    }
  }
  if (
    k === 'p' &&
    track.course?.physicsTest &&
    race.mode === 'race' &&
    !e.repeat &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey
  ) {
    e.preventDefault();
    toggleDebug();
    return;
  }
  if (k === 'o' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    graphics.aoOn = !graphics.aoOn;
    document.getElementById('gameVersion').textContent =
      'v' + __VERSION__ + ' · AO ' + (graphics.aoOn ? 'ON' : 'OFF');
    return;
  }
  if (k === 'v' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    graphics.shadow = graphics.shadow ? null : availableShadow;
    document.getElementById('gameVersion').textContent =
      'v' + __VERSION__ + ' · SHADOWS ' + (graphics.shadow ? 'ON' : 'OFF');
    return;
  }
  if (k === 'f' && (e.repeat || e.ctrlKey || e.metaKey || e.altKey)) return;
  if (k === 'e' && !e.repeat && !race.park && !track.course?.island) {
    openEditor();
    return;
  }
  if (accepted.includes(k)) {
    e.preventDefault();
    keyboardHeld.add(k);
    keyDown(k);
  }
});
function releaseKey(k) {
  keys.delete(k);
  if (race.mode === 'race' && (k === 'j' || k === 'k')) endStrike(k === 'j' ? -1 : 1);
}
window.addEventListener('keyup', (e) => {
  if (localKey(e, false)) return;
  const k = e.key.toLowerCase();
  keyboardHeld.delete(k);
  if (!padHeld.has(k)) releaseKey(k);
});
window.addEventListener('blur', clearInputs);
const touchPad = document.querySelector('.touch');
const pistolButton = touchPad.querySelector('[data-k="g"]');
function syncPistol() {
  controller.triggerArmed = false;
  $('airstrikeBtn').setAttribute('aria-pressed', String(!!race.p.airstrike));
  $('grenadeBtn').setAttribute('aria-pressed', String(!!race.p.grenade && !race.p.dynamite));
  $('dynamiteBtn').setAttribute('aria-pressed', String(!!race.p.dynamite));
  if ((race.p.gun || race.p.grenade || race.p.airstrike) && race.foot) race.foot.frontView = false;
  syncWalkCamera();
  pistolButton.setAttribute('aria-pressed', String(!!race.p.gun));
}
for (const area of [touchPad, document.querySelector('.actions')]) {
  for (const type of ['contextmenu', 'selectstart']) area.addEventListener(type, (e) => e.preventDefault());
}
const heldPointers = new Map();
// The two steering buttons form a single rocker. A thumb at either centre
// gives full lock. Slide toward the gap to feather the steering or cross it
// to countersteer, without lifting the other thumb off the throttle.
const steeringPointers = new Map();
const arrows = ['a', 'd'].map((key) => touchPad.querySelector('[data-k="' + key + '"]'));
let rocker;
window.addEventListener('resize', () => {
  rocker = null;
});
function showSteering() {
  const value = steeringPointers.size > 1 ? 0 : (steeringPointers.values().next().value ?? null);
  controller.touchSteer = value;
  // The captured pointer still belongs to the starting button when the
  // thumb crosses the centre. Show the command, including partial lock.
  for (let i = 0; i < 2; i++) {
    const amount = Math.max(0, i ? value : -value);
    arrows[i].classList.toggle('held', amount > 0);
    arrows[i].style.setProperty('--lock', Math.round(amount * 100) + '%');
  }
}
function steerPointer(e) {
  if (!rocker) {
    const [left, right] = arrows.map((button) => button.getBoundingClientRect());
    rocker = {
      middle: (left.right + right.left) / 2,
      range: Math.max(1, (right.left - left.left) / 2),
    };
  }
  const u = Math.max(-1, Math.min(1, (e.clientX - rocker.middle) / rocker.range));
  steeringPointers.set(e.pointerId, Math.sign(u) * Math.max(0, (Math.abs(u) - 0.08) / 0.92));
  showSteering();
}
for (const button of touchPad.querySelectorAll('[data-k]')) {
  const key = button.dataset.k;
  button.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    heldPointers.set(e.pointerId, button);
    if (track.course?.island && button.classList.contains('steer') && (!race.foot || race.driven)) {
      rocker = null;
      steerPointer(e);
    } else button.classList.add('held');
    keyDown(key);
  });
  button.addEventListener('pointermove', (e) => {
    if (steeringPointers.has(e.pointerId)) steerPointer(e);
  });
  function release(e) {
    const steering = steeringPointers.delete(e.pointerId);
    if (steering) showSteering();
    if (!heldPointers.delete(e.pointerId) || [...heldPointers.values()].includes(button)) return;
    if (!steering) button.classList.remove('held');
    releaseKey(key);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
    button.addEventListener(type, release);
}
function clearInputs() {
  clearLocal();
  keyboardHeld.clear();
  padHeld.clear();
  controller.triggerArmed = false;
  controller.padWalkLook =
    controller.padWalkStrafe =
    controller.padBrake =
    controller.padPitch =
    controller.padSteer =
    controller.padGas =
      0;
  keys.clear();
  if (race.foot) race.foot.turn = race.foot.tapTurn = 0;
  if (race.p) race.p.chargeSide = 0;
  for (const button of heldPointers.values()) button.classList.remove('held');
  heldPointers.clear();
  steeringPointers.clear();
  showSteering();
}

export { clearInputs, heldPointers, keyDown, releaseKey, syncPistol, touchPad };
