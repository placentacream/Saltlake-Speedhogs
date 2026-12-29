import { modeDHopStick } from '../physics/chassis.js';
import { assignPads } from '../island/local.js';
import { canvas } from '../render/context.js';
import { navigateMenu } from '../title/menu.js';
import { clamp } from '../math.js';
import { controller, race, telemetry, track } from '../state.js';
import { noticeText } from '../ui/hud.js';
import { togglePhysicsAB } from '../physics/steering.js';
import { tossGrenade } from './throwables.js';
import { cancelStrike, changingSeat } from './walking.js';
import { togglePause } from './session.js';
import { fireGun, mouseAim, setAim } from './weapons.js';
import { heldPointers, keyDown, releaseKey, syncPistol } from './input.js';

const keyboardHeld = new Set(),
  padHeld = new Set();

let padPrevious = [],
  padIndex = -1;
let padRumbleAt = 0,
  padCursor = null,
  padGrounded = null,
  padLastWreck = false;
const controllerCursor = document.createElement('div');
controllerCursor.textContent = '➤';
controllerCursor.style.cssText =
  'position:fixed;z-index:10000;pointer-events:none;color:white;font:24px sans-serif;text-shadow:0 1px 4px black;display:none;transform:rotate(-35deg)';
document.body.append(controllerCursor);
function hideCursor() {
  padCursor = null;
  controllerCursor.style.display = 'none';
}
window.addEventListener('mousemove', (e) => {
  if (e.isTrusted) hideCursor();
});
let padAirVy = 0,
  padEnvelope = 0,
  padLastActive = false,
  padMotorOn = false,
  padLastSusp = null,
  padBump = 0;
function controllerFeedback(gp, dt) {
  const now = performance.now(),
    active = race.mode === 'race' && document.hasFocus() && !document.hidden;
  const riding = active && !race.wreck && (!race.foot || race.driven),
    ground = riding && race.p.grounded;
  if (riding && padGrounded === false && ground && padAirVy < -2.5)
    controller.padImpact = Math.max(controller.padImpact, clamp((-padAirVy - 2.5) / 12, 0, 0.85));
  if (active && race.wreck && !padLastWreck) controller.padImpact = 1;
  if (riding && !ground) padAirVy = Math.min(padAirVy, race.p.vy || 0);
  else padAirVy = 0;
  padGrounded = riding ? !!ground : null;
  padLastWreck = active && !!race.wreck;
  const susp = Number(race.p.susp) || 0;
  if (ground && padLastSusp !== null)
    padBump = Math.max(
      padBump,
      clamp((Math.abs(susp - padLastSusp) / Math.max(dt, 0.008) - 2.5) * 0.035, 0, 0.18)
    );
  padLastSusp = ground ? susp : null;
  if (!active) {
    controller.padImpact = padEnvelope = padBump = 0;
  }
  if (now - padRumbleAt < 28 && active === padLastActive) return;
  const step = Math.min(0.15, (now - padRumbleAt) / 1000);
  padRumbleAt = now;
  padLastActive = active;
  const speed = Math.hypot(race.p.speed || 0, race.p.side || 0);
  const gravel =
    ground && !track.course?.openGround
      ? clamp((Math.abs(race.p.x) - 6.3) / 0.8, 0, 1) * clamp((speed - 3) / 18, 0, 1)
      : 0;
  const lateral = clamp((Math.abs(race.p.side || 0) - 2.2) / 8, 0, 1);
  const longitudinal = clamp((Math.abs(race.p.tireSlip || 0) - Math.max(3.5, speed * 0.22)) / 12, 0, 1);
  const slip = ground ? Math.max(lateral, longitudinal) * clamp((speed - 4) / 12, 0, 1) : 0;
  const hit = active && controller.padImpact > 0.09 ? controller.padImpact : 0;
  controller.padImpact = Math.max(0, controller.padImpact - step * 5);
  const bump = ground ? padBump : 0;
  padBump = Math.max(0, padBump - step * 3);
  const grind =
    riding && race.elapsed - telemetry.grindLast <= 0.08 ? clamp(telemetry.grindSpeed / 45, 0, 1) : 0;
  const grit = Math.random();
  const strong = clamp(hit + bump * 0.35 + gravel * 0.07 * grit, 0, 1);
  const weak = clamp(
    hit * 0.65 + bump + gravel * 0.23 * grit + slip * 0.36 * (0.85 + 0.15 * grit) + grind * 0.22,
    0,
    1
  );
  const a = gp.vibrationActuator || gp.hapticActuators?.[0];
  const on = strong > 0.045 || weak > 0.045;
  try {
    if (on) {
      if (a?.playEffect)
        Promise.resolve(
          a.playEffect('dual-rumble', { duration: 30, strongMagnitude: strong, weakMagnitude: weak })
        ).catch(() => {});
      else if (a?.pulse) Promise.resolve(a.pulse(Math.max(strong, weak), 30)).catch(() => {});
    } else if (padMotorOn && a?.reset) Promise.resolve(a.reset()).catch(() => {});
  } catch (e) {}
  padMotorOn = on;
}

let wheelOpen = false,
  wheelChoice = 0;
const wheelNames = ['FISTS', 'MACHETE', 'SPIKED BAT', 'PISTOL', 'GRENADES', 'DYNAMITE', 'AIRSTRIKE'];
const weaponWheel = document.createElement('div');
weaponWheel.style.cssText =
  'display:none;position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);width:280px;height:280px;border-radius:50%;background:#111d;border:2px solid #aaa;z-index:10001;pointer-events:none;color:white;font:bold 14px system-ui;text-align:center;box-shadow:0 0 40px #0008';
const wheelLabels = wheelNames.map((name, i) => {
  const el = document.createElement('div');
  el.textContent = name;
  const a = (i * 2 * Math.PI) / wheelNames.length;
  el.style.cssText = `position:absolute;left:${50 + 33 * Math.sin(a)}%;top:${50 - 33 * Math.cos(a)}%;transform:translate(-50%,-50%);padding:10px;border-radius:8px;white-space:nowrap`;
  weaponWheel.append(el);
  return el;
});
const wheelHint = document.createElement('div');
wheelHint.style.cssText =
  'position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:11px;color:#ccc';
wheelHint.textContent = 'SELECT WEAPON';
weaponWheel.append(wheelHint);
document.body.append(weaponWheel);
// 0 fists, 1 machete, 2 spiked bat, 3 pistol, 4 grenades, 5 dynamite, 6 airstrike.
export function equipNumber(slot) {
  if (race.foot) cancelStrike();
  race.p.airstrike = slot === 6;
  race.p.dynamite = slot === 5;
  race.p.grenade = slot === 4 || slot === 5;
  race.p.gun = slot === 3;
  race.p.machete = slot === 1;
  race.p.bat = slot === 2;
  syncPistol();
  noticeText(wheelNames[slot]);
}
function updateWeaponWheel(held, x, y, commit = true) {
  if (held && !wheelOpen) {
    wheelChoice = race.p.airstrike
      ? 6
      : race.p.dynamite
        ? 5
        : race.p.grenade
          ? 4
          : race.p.gun
            ? 3
            : race.p.bat
              ? 2
              : race.p.machete
                ? 1
                : 0;
    wheelOpen = true;
  }
  if (held) {
    if (Math.hypot(x, y) > 0.35)
      wheelChoice =
        (Math.round(Math.atan2(x, -y) / ((2 * Math.PI) / wheelNames.length)) + wheelNames.length) %
        wheelNames.length;
    weaponWheel.style.display = 'block';
    wheelLabels.forEach((el, i) => {
      el.style.background = i === wheelChoice ? '#f3b64b' : 'transparent';
      el.style.color = i === wheelChoice ? '#111' : 'white';
    });
  } else if (wheelOpen) {
    wheelOpen = false;
    weaponWheel.style.display = 'none';
    if (commit) equipNumber(wheelChoice);
  }
}
let lastDirection = null,
  backHeld = false;
function menuDirection(b, axis) {
  if (b(12)) return 'ArrowUp';
  if (b(13)) return 'ArrowDown';
  if (b(14)) return 'ArrowLeft';
  if (b(15)) return 'ArrowRight';
  const x = axis(0),
    y = axis(1);
  if (Math.max(Math.abs(x), Math.abs(y)) < (lastDirection ? 0.3 : 0.5)) return null;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'ArrowLeft' : 'ArrowRight';
  return y < 0 ? 'ArrowUp' : 'ArrowDown';
}
function pollController(dt) {
  const pads = Array.from(navigator.getGamepads?.() || []).filter((g) => g && g.connected);
  const gp = track.course?.island ? assignPads(document.hasFocus() && !document.hidden ? pads : []) : pads[0];
  const wanted = new Set();
  controller.padWalkLook =
    controller.padWalkStrafe =
    controller.padBrake =
    controller.padPitch =
    controller.padSteer =
    controller.padGas =
      0;
  const aimed = race.p?.airstrike || (!race.driven && (race.p?.gun || race.p?.grenade));
  if (gp) {
    const b = (i) => !!gp.buttons[i]?.pressed,
      val = (i) => gp.buttons[i]?.value || 0;
    const axis = (i) => {
      let v = gp.axes[i] || 0;
      return Math.abs(v) < 0.16 ? 0 : (Math.sign(v) * (Math.abs(v) - 0.16)) / 0.84;
    };
    if (padIndex !== gp.index) {
      padPrevious = [];
      lastDirection = null;
      backHeld = false;
      controller.triggerArmed = false;
      padIndex = gp.index;
    }
    const edge = (i) => b(i) && !padPrevious[i];
    if (document.hasFocus() && !document.hidden) {
      const ax = axis(2),
        ay = axis(3);
      const racing = race.mode === 'race' && !race.wild?.over?.shown;
      updateWeaponWheel(racing && !race.wild && b(12), ax, ay, racing);
      modeDHopStick(
        racing &&
          race.physicsVariant === 3 &&
          !race.foot &&
          !race.driven &&
          !race.wreck &&
          !race.finishRun &&
          !race.p?.gun &&
          !race.p?.grenade &&
          !b(12) &&
          !edge(9)
          ? race.p
          : null,
        ax,
        ay,
        performance.now()
      );
      const direction = menuDirection(b, axis);
      if (!b(1)) backHeld = false;
      if (!racing) {
        if (edge(1) || (edge(9) && race.mode === 'paused')) {
          backHeld = b(1);
          hideCursor();
          navigateMenu('Escape');
        } else if (direction && direction !== lastDirection) {
          hideCursor();
          navigateMenu(direction);
        } else if (!padCursor && !ax && !ay && edge(0)) {
          navigateMenu('Enter');
        } else if (!padCursor && (ax || ay)) padCursor = [innerWidth / 2, innerHeight / 2];
        if (padCursor) {
          padCursor[0] = clamp(padCursor[0] + ax * 850 * dt, 0, innerWidth - 1);
          padCursor[1] = clamp(padCursor[1] + ay * 850 * dt, 0, innerHeight - 1);
          const [clientX, clientY] = padCursor;
          controllerCursor.style.left = clientX + 'px';
          controllerCursor.style.top = clientY + 'px';
          controllerCursor.style.display = 'block';
          if (edge(0) || edge(11)) {
            const target = document.elementFromPoint(clientX, clientY);
            if (target instanceof HTMLElement) target.click();
          }
        }
      } else {
        hideCursor();
        if (!wheelOpen && race.foot && !race.driven && !changingSeat()) {
          controller.padWalkLook = ax;
          if (aimed && (ax || ay)) {
            race.foot.controllerSight = true;
            mouseAim[1] = clamp(mouseAim[1] + ay * dt, 0, 1);
          }
        } else if (!wheelOpen && aimed && (ax || ay)) {
          const r = canvas.getBoundingClientRect();
          setAim({
            clientX: r.left + r.width * clamp(mouseAim[0] + ax * dt, 0, 1),
            clientY: r.top + r.height * clamp(mouseAim[1] + ay * dt, 0, 1),
          });
        }
      }
      if (racing && track.course?.island && !wheelOpen && edge(0)) {
        const el = document.getElementById('islandAction');
        document.getElementById(el.hidden ? 'islandMapButton' : 'islandAction').click();
      }
      if (racing && !race.wild && b(12) && edge(2)) tossGrenade();
      if (!race.wild && edge(8)) togglePhysicsAB();
      lastDirection = direction;
      if (racing && edge(9)) togglePause();
      if (racing && race.mode === 'race') {
        controller.padSteer = axis(0) || Number(b(15)) - Number(b(14));
        const rt = val(7),
          armedBike = aimed && !race.foot && !race.driven;
        if (!aimed || wheelOpen) controller.triggerArmed = false;
        else if (rt < 0.08) controller.triggerArmed = true;
        controller.padGas = armedBike
          ? clamp(-axis(1), 0, 1)
          : aimed && !race.driven
            ? 0
            : rt > 0.08
              ? rt
              : 0;
        controller.padBrake = val(6) > 0.12 && (!race.foot || race.driven) ? val(6) : 0;
        if (controller.padGas) wanted.add('shift');
        controller.padPitch = race.p.grounded ? 0 : axis(1);
        if (b(13) || (race.foot && !race.driven && (val(6) > 0.12 || axis(1) > 0.35))) wanted.add('s');
        if (!armedBike && axis(1) < -0.35) wanted.add('w');
        if (race.foot && !race.driven) {
          controller.padWalkStrafe = wheelOpen ? 0 : axis(0);
          if (b(14)) wanted.add('a');
          if (b(15)) wanted.add('d');
        } else {
          if (controller.padSteer < -0.2) wanted.add('a');
          if (controller.padSteer > 0.2) wanted.add('d');
        }
        if (b(4)) wanted.add(' ');
        if (b(5)) wanted.add('n');
        if (!wheelOpen && b(2) && !aimed) wanted.add('j');
        if (!wheelOpen && b(1) && !backHeld) wanted.add('k');
        if (edge(3)) (keyDown('f'), releaseKey('f'));
        if (edge(10)) (keyDown('r'), releaseKey('r'));
        if (!wheelOpen && edge(11) && !aimed) {
          keyDown('g');
          releaseKey('g');
        }
        if (!wheelOpen && race.driven && race.p.airstrike && edge(2)) {
          const r = canvas.getBoundingClientRect();
          fireGun({ clientX: r.left + r.width * mouseAim[0], clientY: r.top + r.height * mouseAim[1] });
        }
        if (!wheelOpen && aimed && !race.driven && controller.triggerArmed && rt > 0.18) {
          const r = canvas.getBoundingClientRect();
          // One grenade for each pull of the trigger.
          if (race.p.grenade || race.p.airstrike) controller.triggerArmed = false;
          fireGun({ clientX: r.left + r.width * mouseAim[0], clientY: r.top + r.height * mouseAim[1] });
        }
      }
    }
    if (!document.hasFocus() || document.hidden || race.mode !== 'race') {
      controller.triggerArmed = false;
      updateWeaponWheel(false, 0, 0, false);
    }
    if (race.p) controllerFeedback(gp, dt);
    padPrevious = gp.buttons.map((x) => x.pressed);
  } else {
    updateWeaponWheel(false, 0, 0, false);
    hideCursor();
    controller.padImpact = padEnvelope = 0;
    padGrounded = null;
    padAirVy = 0;
    padLastWreck = false;
    padIndex = -1;
    padPrevious = [];
  }
  for (const k of padHeld)
    if (!wanted.has(k)) {
      padHeld.delete(k);
      if (!keyboardHeld.has(k) && ![...heldPointers.values()].some((x) => x.dataset.k === k)) releaseKey(k);
    }
  for (const k of wanted)
    if (!padHeld.has(k)) {
      padHeld.add(k);
      keyDown(k);
    }
}

export { keyboardHeld, padHeld, padIndex, pollController };
