import './wild.css';
import { clamp, lerp } from '../math.js';
import { $, canvas, gl, wildFog, wildTint } from '../render/context.js';
import { controller, graphics, race, track } from '../state.js';
import { center } from '../world/terrain.js';
import { contactHeight, resetHeading, WHEEL_RADIUS } from '../physics/suspension.js';
import { eject } from '../physics/ejection.js';
import { returnToRoad } from '../race/reset.js';
import { startRace, keys } from '../race/session.js';
import { installCourse } from '../race/courses.js';
import { setRiderStyle } from '../render/rider.js';
import { clear, drawSky, flush, glow, setUp } from './gfx.js';
import { fanfare, stopWind, trombone } from './sound.js';
import { lava } from './lava.js';
import { gnome } from './gnome.js';
import { hungry } from './hungry.js';
import { moon } from './moon.js';
import { disco } from './disco.js';
import { bowling } from './bowling.js';

import { classicPrograms } from './classic.js';
import { clock } from './clock.js';
import { twister } from './twister.js';
import { kraken } from './kraken.js';
import { pirates } from './pirates.js';
import { cat } from './cat.js';
import { coaster } from './coaster.js';

// Each event provides a course and hooks for the shared race loop.
const classic = {
  'wild-lava': lava,
  'wild-gnome': gnome,
  'wild-hungry': hungry,
  'wild-moon': moon,
  'wild-disco': disco,
  'wild-bowling': bowling,
};
export const wildCourses = {
  ...classic,
  'wild-clock': clock,
  'wild-twister': twister,
  'wild-kraken': kraken,
  'wild-pirates': pirates,
  'wild-cat': cat,
  'wild-coaster': coaster,
};
const order = Object.keys(wildCourses);
let current = null,
  popUntil = 0;

export const held = (...names) => names.some((k) => keys.has(k));
export const steering = () =>
  (__TEST__ && window.wildSteer) ||
  controller.padSteer || Number(held('d', 'arrowright')) - Number(held('a', 'arrowleft'));

// ---- Particles ------------------------------------------------------------
const sparks = [];
export function spark(x, y, z, vx, vy, vz, life, size, color, options) {
  if (sparks.length > 1100) sparks.splice(0, 60);
  sparks.push({ x, y, z, vx, vy, vz, life, max: life, size, color, fall: 9, ...options });
}
export function burst(x, y, z, count, speed, size, colors, options) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2,
      up = Math.random() * 1.6 - 0.35,
      v = speed * (0.35 + Math.random() * 0.8);
    spark(
      x,
      y,
      z,
      Math.cos(a) * v,
      up * v,
      Math.sin(a) * v,
      0.5 + Math.random() * 0.9,
      size * (0.5 + Math.random()),
      colors[i % colors.length],
      options
    );
  }
}

// ---- Moving the bike ------------------------------------------------------
// Slide the bike without upsetting its suspension.
export function nudge(dx, dd) {
  const p = race.p;
  const before = p.grounded ? contactHeight(p.worldX, p.d, p.alt + 0.5) : 0;
  p.worldX += dx;
  p.d += dd;
  p.x = p.worldX - center(p.d);
  if (p.grounded) p.alt += contactHeight(p.worldX, p.d, p.alt + 0.5) - before;
}
// Travel further each tick than the physics says, for speeds the tyres can't do.
export function stretchStride(k, dt) {
  const p = race.p;
  if (race.wreck || k <= 1) return;
  const s = Math.sin(p.heading),
    c = Math.cos(p.heading);
  nudge((p.speed * s + p.side * c) * (k - 1) * dt, (p.speed * c - p.side * s) * (k - 1) * dt);
}
export function placeBike(d, x = 0, speed = 0, heading = null) {
  const elapsed = race.elapsed;
  returnToRoad(true);
  race.elapsed = elapsed;
  const p = race.p;
  p.d = d;
  p.x = x;
  resetHeading();
  if (heading !== null) p.heading = p.camera = heading;
  p.alt = contactHeight(p.worldX, d);
  p.speed = speed;
  p.frontOmega = p.rearOmega = speed / WHEEL_RADIUS;
  graphics.camY = p.alt + 3;
  graphics.lookY = p.alt + 1;
}
export function crash(force = 14, side = Math.random() < 0.5 ? -1 : 1) {
  if (race.wreck || race.p.safeUntil > race.elapsed) return false;
  eject(race.p, side, force);
  return true;
}
// Where the player is: the bike, or the rider while they tumble.
export const playerX = () => center(race.p.d) + race.p.x;

// ---- Heads-up display -----------------------------------------------------
function text(id, value) {
  const el = $(id);
  if (el.textContent !== value) el.textContent = value;
}
export function pop(message, color = '#fff', seconds = 1.1) {
  const el = $('wildPop');
  el.textContent = message;
  el.style.color = color;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  popUntil = performance.now() + seconds * 1000;
}
export function hud({ score, label, bar = null, barLabel = '' }) {
  text('wildScore', String(score));
  text('wildLabel', label);
  $('wildMeter').hidden = bar === null;
  if (bar !== null) {
    $('wildBar').style.width = clamp(bar * 100, 0, 100) + '%';
    text('wildBarLabel', barLabel);
  }
}

// ---- Finishing ------------------------------------------------------------
// value is the number kept as the best; bigger is better unless low is set.
export function finish(won, title, line, value, format = String, low = false) {
  const w = race.wild;
  if (!w || w.over) return;
  const key = 'speedhogs.wild.' + w.id;
  let best = null;
  try {
    best = JSON.parse(localStorage.getItem(key));
  } catch {}
  const record = value !== null && (best === null || (low ? value < best : value > best));
  if (record)
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {}
  w.over = { at: performance.now(), title, line, won, shown: false };
  w.over.best = record ? 'New best!' : best === null ? '' : 'Best: ' + format(best);
  w.timeScale = 0.4;
  (won ? fanfare : trombone)();
}
function showEnd(over) {
  over.shown = true;
  text('wildEndTitle', over.title);
  text('wildEndLine', over.line);
  text('wildEndBest', over.best);
  $('wildEnd').hidden = false;
  $('wildAgain').focus();
}
$('wildAgain').onclick = () => startRace();
$('wildNext').onclick = () => startWild(order[(order.indexOf(race.wild.id) + 1) % order.length]);
$('wildMenu').onclick = () => {
  const detail = race.wild.id === 'only-down' ? 'down' : 'wild';
  $('raceMenu').click();
  window.dispatchEvent(new CustomEvent('wildmenu', { detail }));
};
function playing() {
  return race.wild && race.mode === 'race';
}
// Mouse and touch fire too. The buttons and pedals keep their own jobs.
canvas.addEventListener('pointerdown', () => {
  if (race.wild) race.wild.pointer = true;
});
for (const type of ['pointerup', 'pointercancel', 'blur'])
  window.addEventListener(type, () => {
    if (race.wild) race.wild.pointer = false;
  });
window.addEventListener(
  'keydown',
  (e) => {
    if (!playing() || !race.wild.over?.shown) return;
    const buttons = [$('wildAgain'), $('wildNext'), $('wildMenu')].filter((button) => !button.hidden);
    const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (move) buttons[(buttons.indexOf(document.activeElement) + move + buttons.length) % buttons.length].focus();
    else if (e.key === 'Escape') $('wildMenu').click();
    else if (e.key.toLowerCase() === 'r') $('wildAgain').click();
    // Someone still holding a riding key when the panel opens keeps it held.
    else if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Tab') return;
    else if (e.repeat) e.preventDefault();
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Tab') e.preventDefault();
    e.stopImmediatePropagation();
  },
  true
);
let padHeld = false;
function padAgain() {
  const down = Array.from(navigator.getGamepads?.() || []).some((g) => g?.buttons[0]?.pressed);
  if (down && !padHeld) $('wildAgain').click();
  padHeld = down;
}

// ---- Lifecycle ------------------------------------------------------------
export function startWild(id, option, game = wildCourses[id]) {
  stopWild();
  game.prepare?.();
  game.start?.(option);
  current = game;
  $('wildNext').hidden = id === 'only-down';
  text('wildMenu', id === 'only-down' ? 'Choose world' : 'All events');
  track.edition = null;
  setRiderStyle(undefined);
  installCourse({ curves: 0, hills: 0, crowd: false, cars: false, rails: false, items: [], ...game.course, wild: true });
  race.wild = {
    id,
    stop: stopWild,
    pause: stopWind,
    far: game.far || 470,
    ownGround: !!game.ownGround,
    ownMusic: !!game.ownMusic,
    unbreakable: !!game.unbreakable,
    timeScale: 1,
    time: 0,
    begin,
    step,
    camera,
    sky,
    draw,
    steady() {
      if (!race.wild.unbreakable) return false;
      Object.assign(race.p, { lean: 0, pitch: 0, leanV: 0, pitchRate: 0, spinRate: 0, side: race.p.side * 0.2, health: 100, rollTarget: 0 });
      return true;
    },
    reset() {
      if (!race.wild.over) game.respawn();
    },
  };
  document.body.dataset.wild = id;
  startRace();
}
export function stopWild() {
  if (!race.wild) return;
  race.wild = null;
  current = null;
  stopWind();
  document.body.classList.remove('mirrored');
  delete document.body.dataset.wild;
  $('wildEnd').hidden = true;
  $('wildPop').classList.remove('show');
  $('wildHeat').style.opacity = 0;
}
function begin() {
  const w = race.wild, game = current;
  Object.assign(w, { over: null, timeScale: 1, time: 0, giant: null, view: null, size: 1, shake: 0, pointer: false });
  stopWind();
  sparks.length = 0;
  $('wildEnd').hidden = true;
  $('wildHeat').style.opacity = 0;
  intro(game.name, game.goal, matchMedia('(pointer: coarse)').matches ? game.touch : game.keys);
  game.begin(w);
}
export function intro(name, goal, keys) {
  text('wildName', name);
  text('wildGoal', goal);
  text('wildKeys', keys);
  const el = $('wildIntro');
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}
function step(dt) {
  const w = race.wild, game = current;
  w.time += dt;
  w.shake *= Math.exp(-dt * 5);
  // Get back on sooner than in a race. Every event is short.
  if (race.wreck && !w.over && race.wreck.time > (game.downTime ?? 1.7)) {
    game.respawn();
    race.p.safeUntil = race.elapsed + 1.6;
  }
  game.step(dt, w);
  for (const s of sparks) {
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    s.vy -= s.fall * dt;
  }
  let n = 0;
  for (const s of sparks) if (s.life > 0) sparks[n++] = s;
  sparks.length = n;
}
export function shake(amount) {
  race.wild.shake = Math.max(race.wild.shake, amount);
}
function camera(view, dt) {
  const w = race.wild, game = current;
  const out = game.camera?.(view, dt, w) || view;
  setUp(out.up);
  if (w.shake > 0.01) {
    const t = performance.now() * 0.06;
    out.eye[0] += Math.sin(t) * w.shake;
    out.eye[1] += Math.sin(t * 1.31 + 2) * w.shake * 0.7;
  }
  return out;
}
const look = {};
function sky(eye, target, fov, aspect) {
  const game = current;
  look.programs = Object.hasOwn(classic, race.wild.id) ? classicPrograms() : game.programs?.();
  Object.assign(look, { set: null, deep: null, ring: 0, ringCol: null, under: null, stars: 0, kind: 0, fog: null, pulse: 0, sun: null, sunCol: null, ambient: null, cloud: null, fogStart: null, tint: [1, 1, 1] });
  Object.assign(look, { glow: [0, 0, 0], glowDir: [0, 0.3, -1], fogEnd: 400 }, game.look(race.wild));
  look.time = race.wild.time;
  look.fog ??= look.horizon;
  drawSky(look, eye, target, fov, aspect);
  gl.uniform4f(wildFog, ...look.fog, look.fogEnd);
  gl.uniform3fv(wildTint, look.tint);
}
function draw(vp, eye, target) {
  const w = race.wild, game = current;
  clear();
  game.draw(w, eye);
  for (const s of sparks) {
    const age = s.life / s.max;
    glow(s.x, s.y, s.z, s.size * (s.grow ? 1 + (1 - age) * s.grow : age), s.color, Math.min(1, age * 1.6), s.smoke);
  }
  flush(look, vp, eye, target);
  game.after?.(w, look, vp, eye);
  // The page parts change at the same rate as the picture.
  if (popUntil && performance.now() > popUntil) {
    popUntil = 0;
    $('wildPop').classList.remove('show');
  }
  if (w.over && !w.over.shown && performance.now() - w.over.at > 1700) showEnd(w.over);
  if (w.over?.shown) padAgain();
  else padHeld = true;
}
export { lerp };
