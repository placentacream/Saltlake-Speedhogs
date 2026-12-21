import { edition } from '../edition.js';
import { addCourse } from './edition.js';
import './edition.css';
import { race } from '../state.js';
import { titleMusic } from '../music/player.js';
import { cue } from './cues.js';
import { showGuide } from './guide.js';
import { titleLoop } from './intro.js';
import mark from './mark.svg';
const $ = (id) => document.getElementById(id);
const arcade = $('arcade'),
  home = $('home'),
  sub = $('subscreen');
const picks = Array.from(document.querySelectorAll('.pick'));
const slot = 'speedhogs.options.1';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const options = { leanMode: true, motion: !reduce.matches };
try {
  const prefs = JSON.parse(localStorage.getItem(slot));
  for (const key of Object.keys(options)) if (typeof prefs?.[key] === 'boolean') options[key] = prefs[key];
} catch {}
if (reduce.matches) options.motion = false;
let panel = '',
  busy = false,
  fromPause = false,
  enginePromise,
  selection = 0;
const engine = () => (enginePromise ??= import('../game.js'));
const title = titleLoop({ options, engine });
// Gamepad cursor and button mapping are shared with the pause screen.
// Only load the game for a static title when a pad is actually connected.
let polling = false;
async function menuController() {
  if (polling || arcade.hidden || !Array.from(navigator.getGamepads?.() || []).some((p) => p?.connected))
    return;
  polling = true;
  try {
    const { pollController } = await engine();
    let last = performance.now();
    function frame(now) {
      if (arcade.hidden || fromPause) {
        polling = false;
        return;
      }
      pollController(Math.min(0.05, Math.max(0, now - last) / 1000));
      last = now;
      if (Array.from(navigator.getGamepads?.() || []).some((p) => p?.connected)) requestAnimationFrame(frame);
      else polling = false;
    }
    requestAnimationFrame(frame);
  } catch {
    polling = false;
  }
}
window.addEventListener('gamepadconnected', menuController);
window.addEventListener('titlemenu', () => queueMicrotask(menuController));
menuController();
$('logo').innerHTML = mark;
if (edition) addCourse(edition);
function sync() {
  race.leanMode = options.leanMode;
  for (const btn of document.querySelectorAll('[data-setting]')) {
    const key = btn.dataset.setting;
    const value = key === 'leanMode' ? (options[key] ? 'Lean' : 'Classic') : options[key] ? 'On' : 'Off';
    btn.querySelector('b').textContent = value;
    btn.setAttribute('aria-pressed', options[key]);
  }
}
function save() {
  try {
    localStorage.setItem(slot, JSON.stringify(options));
  } catch {}
}
function toggle(option) {
  options[option] = !options[option];
  sync();
  save();
  if (option === 'motion') title.start(false);
}
for (const btn of document.querySelectorAll('[data-setting]'))
  btn.onclick = () => toggle(btn.dataset.setting);
reduce.addEventListener('change', () => {
  if (reduce.matches) {
    options.motion = false;
    sync();
    if (!arcade.hidden && !fromPause) title.start(false);
  }
});
function highlight(i) {
  selection = i;
  picks.forEach((btn, j) => btn.classList.toggle('active', i === j));
}
function switchPanel(id) {
  $('loadError').hidden = true;
  panel = id;
  sub.hidden = !id;
  home.hidden = !!id;
  $('instructions').hidden = !!id;
  for (const el of document.querySelectorAll('.sheet')) el.hidden = el.id !== id;
  if (id === 'controls')
    showGuide(fromPause && race.driven ? 'drive' : fromPause && race.foot ? 'walk' : 'ride');
  if (id === 'garage') {
    $('buildRider').disabled = true;
    engine()
      .then(() => {
        $('buildRider').disabled = false;
      })
      .catch(() => {
        $('loadError').textContent = 'Rider preview needs WebGL.';
        $('loadError').hidden = false;
      });
  }
  if (id)
    (
      $(id).querySelector('[data-tab][aria-pressed=true]') ||
      $(id).querySelector('button:not(:disabled), select')
    ).focus();
}
function back() {
  switchPanel('');
  if (fromPause) {
    fromPause = false;
    arcade.hidden = true;
    arcade.classList.remove('guide-only');
    $('overlay').inert = false;
    $('pauseControls').focus();
  } else picks[selection].focus({ preventScroll: true });
}
async function launch(destination) {
  if (busy) return;
  busy = true;
  title.stop();
  $('loading').hidden = false;
  $('loadError').hidden = true;
  try {
    const game = await engine();
    document.body.dataset.view = 'play';
    arcade.hidden = true;
    game.launch(destination);
  } catch (error) {
    arcade.hidden = false;
    document.body.dataset.view = 'menu';
    const needsGL = String(error.message).includes('WebGL');
    $('loadError').textContent = needsGL
      ? 'Racing needs WebGL. Enable graphics acceleration in your browser to play.'
      : 'Could not start the race. Reload the page to try again.';
    $('loadError').hidden = false;
    if (!needsGL) console.error(error);
  } finally {
    busy = false;
    $('loading').hidden = true;
  }
}
for (const [i, btn] of picks.entries()) {
  btn.onpointerenter = (e) => {
    if (e.pointerType === 'mouse' && selection !== i) {
      cue('move');
      highlight(i);
    }
  };
  btn.onfocus = () => highlight(i);
  btn.onclick = () => {
    highlight(i);
    if (btn.dataset.go) switchPanel(btn.dataset.go);
    else launch(btn.id === 'freeMenu' ? 'free' : 'editor');
  };
}
for (const btn of document.querySelectorAll('[data-route]')) btn.onclick = () => launch(btn.dataset.route);
for (const btn of document.querySelectorAll('[data-tab]')) btn.onclick = () => showGuide(btn.dataset.tab);
$('backHome').onclick = back;
$('courseGarage').onclick = () => switchPanel('garage');
$('garageCourses').onclick = () => switchPanel('courses');

$('replay').onclick = () => {
  switchPanel('');
  if (!options.motion) {
    options.motion = true;
    sync();
  }
  titleMusic();
  title.start();
};
$('pauseControls').onclick = () => {
  fromPause = true;
  $('overlay').inert = true;
  arcade.hidden = false;
  arcade.classList.add('guide-only');
  switchPanel('controls');
};
window.addEventListener('titlemenu', () => {
  options.leanMode = race.leanMode;
  sync();
  save();
  switchPanel('');
  highlight(0);
  arcade.hidden = false;
  titleMusic();
  title.start(false);
});
arcade.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button) cue(button.id === 'backHome' ? 'back' : button.dataset.route ? 'start' : 'select');
});
window.addEventListener(
  'keydown',
  (e) => {
    if (
      $('riderLab').open ||
      (e.target.tagName === 'SELECT' && e.key !== 'Escape') ||
      arcade.hidden ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    e.stopImmediatePropagation();
    const key = e.key;
    if (busy || (e.repeat && ['Enter', ' ', 'Escape'].includes(key))) {
      e.preventDefault();
      return;
    }
    if (key === 'Tab') return;
    if (!['Enter', ' ', 'Escape', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'e', 'E'].includes(key))
      return;
    e.preventDefault();
    if (title.skipIntro()) {
      cue('select');
      return;
    }
    if (key === 'Escape') {
      if (panel) {
        cue('back');
        back();
      }
      return;
    }
    if (key.toLowerCase() === 'e') {
      if (!panel) {
        cue('select');
        launch('editor');
      }
      return;
    }
    const buttons = panel ? [...$(panel).querySelectorAll('button,select'), $('backHome')] : picks;
    if (key === 'Enter' || key === ' ') {
      const focused = document.activeElement;
      if (panel && buttons.includes(focused)) focused.click();
      else buttons[panel ? 0 : selection].click();
      return;
    }
    const i = panel ? buttons.indexOf(document.activeElement) : selection;
    const move = ['ArrowDown', 'ArrowRight'].includes(key) ? 1 : -1;
    const next = buttons[(i + move + buttons.length) % buttons.length];
    cue('move');
    next.focus({ preventScroll: false });
    if (next.dataset.tab) showGuide(next.dataset.tab);
  },
  true
);

export function startTitle() {
  sync();
  if (new URLSearchParams(location.search).get('mode') === 'free') launch('free');
  else {
    titleMusic();
    title.start();
  }
}
if (__TEST__) window.menuTest = { title, engine, launch, switchPanel, options };
