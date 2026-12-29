import { race, track, usesChassis } from '../state.js';
import { clamp } from '../math.js';
import { advanceTrial, guidanceFor, island } from './runtime.js';
import { placeBike, recovery, trialAt, penalizeReset } from './trips.js';
import { resetHeading } from '../physics/suspension.js';
import { initSuspension, palette } from '../race/rivals.js';
import { debrisStep } from '../physics/wrecks.js';
import { loose } from '../physics/bodywork.js';
import { sea } from './network.js';

const keysets = [
  null,
  ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Slash', 'Period', 'Comma'],
  ['KeyT', 'KeyF', 'KeyG', 'KeyH', 'KeyY', 'Digit4', 'Digit5'],
  ['KeyI', 'KeyJ', 'KeyK', 'KeyL', 'KeyO', 'KeyU', 'Digit8'],
];
const held = new Set();
export const split = () => track.course?.island && island.players > 1;
export function clearLocal() {
  held.clear();
}
export function localKey(e, down) {
  if (!split() || race.mode !== 'race' || e.altKey || e.ctrlKey || e.metaKey) return false;
  for (let i = 1; i < island.players; i++) {
    if (keysets[i].includes(e.code || e.key)) {
      if (down) held.add(e.code || e.key);
      else held.delete(e.code || e.key);
      e.preventDefault();
      e.stopImmediatePropagation();
      return true;
    }
  }
  return false;
}

// Keep standard controls when everyone has a gamepad. With fewer pads, one
// keyboard can cover the first two riders, even with two more on gamepads.
export function assignPads(pads) {
  if (!split()) return pads[0];
  const first = pads.length >= island.players ? 0 : Math.min(2, island.players - pads.length);
  for (const p of race.rivals) if (p.local) p.pad = pads[p.local - first] ?? null;
  return first === 0 ? pads[0] : undefined;
}
function inputFor(p) {
  const [gas, left, brake, right, nitro, lift, reset] = keysets[p.local];
  const pad = p.pad;
  const btn = (i) => pad?.buttons[i]?.value || 0;
  const axis = (i) => {
    const a = pad?.axes[i] || 0;
    return Math.sign(a) * clamp((Math.abs(a) - 0.16) / 0.84, 0, 1);
  };
  const request = !!(held.has(reset) || btn(10));
  const input = {
    gas: held.has(gas) || btn(7) > 0.08,
    digital: held.has(gas),
    boosting: !!(held.has(nitro) || btn(5)),
    turn: axis(0) || +!!(btn(15) || held.has(right)) - +!!(btn(14) || held.has(left)),
    backInput: held.has(usesChassis() ? lift : brake),
    brake: held.has(brake),
    lift: !!(held.has(lift) || btn(4)),
    padBrake: btn(6) > 0.12 ? btn(6) : 0,
    padGas: btn(7),
    padPitch: axis(1),
    forward: held.has(gas) && !p.grounded && !p.wasOnGas,
    reset: request && !p.resetHeld,
  };
  if (p.grounded || !held.has(gas)) p.wasOnGas = held.has(gas);
  p.resetHeld = request;
  return input;
}

function prepare(p, point, offset) {
  Object.assign(p, {
    x: point.x,
    d: point.d,
    speed: 0,
    health: 100,
    nitro: 100,
    attackTimer: 0,
    attackSide: 0,
    lean: 0,
    dead: false,
    downTime: 0,
    debris: null,
    stun: 0,
    splash: 0,
    islandTilt: null,
  });
  initSuspension(p);
  resetHeading(p);
  placeBike(p, point, offset, 0, island.map);
}
export function startLocals(point) {
  clearLocal();
  const n = island.players;
  island.localResults = [];
  if (n < 2) return;
  const lateral = (i) => (i - (n - 1) * 0.5) * 2.8;
  placeBike(race.p, point, lateral(0), 0, island.map);
  for (let i = 1; i < n; i++) {
    const p = {
      local: i,
      localRacer: true,
      color: palette[i],
      name: 'P' + (i + 1),
      trial: island.trial && trialAt(island.trial.course),
    };
    prepare(p, point, lateral(i));
    race.rivals.push(p);
  }
}

export function stepLocal(p, dt, ride) {
  const input = inputFor(p);
  if (p.debris) {
    p.downTime += dt;
    debrisStep(p, dt);
  } else if (!p.dead) {
    input.boosting = input.boosting && p.nitro > 0 && !input.padBrake && !input.brake;
    p.nitro = clamp(p.nitro + (input.boosting ? -29 : 3.8) * dt, 0, 100);
    ride(p, dt, input);
  }
  p.splash = p.alt < sea - 0.64 ? p.splash + dt : 0;
  if (input.reset || p.downTime > 5 || p.splash > 0.38 || !Number.isFinite(p.x + p.d + p.alt)) {
    if (p.debris) for (const piece of p.debris) if (!piece.doll) loose.debris.push(piece);
    const spot = Number.isFinite(p.x + p.d + p.heading) ? recovery(island.map, p, p.trial) : island.spawn;
    prepare(p, spot, p.local * 1.7);
    penalizeReset(p.trial);
    p.nextRoute = 0;
  }
  if (p.trial && !p.dead && advanceTrial(race, p.trial, p)) p.nextRoute = 0;
  if (!p.nextRoute || race.elapsed >= p.nextRoute) {
    p.nextRoute = race.elapsed + 0.1;
    p.route = guidanceFor(p, p.trial);
  }
}

// Scissor regions use bottom-left WebGL coordinates. Each viewport reuses
// the shared GPU tile cache, camera state and the very same simulation tick.
export function views(w, h, n) {
  const left = Math.floor(w / 2),
    top = Math.floor(h / 2);
  if (n === 2)
    return w / h > 1.45
      ? [
          [0, 0, left - 1, h],
          [left + 1, 0, w - left - 1, h],
        ]
      : [
          [0, h - top + 1, w, top - 1],
          [0, 0, w, h - top - 1],
        ];
  const upper =
    n === 3
      ? [[0, h - top + 1, w, top - 1]]
      : [
          [0, h - top + 1, left - 1, top - 1],
          [left + 1, h - top + 1, w - left - 1, top - 1],
        ];
  return [...upper, [0, 0, left - 1, h - top - 1], [left + 1, 0, w - left - 1, h - top - 1]];
}
