import { workshopKey } from '../garage/workshop.js';
import { edition } from '../edition.js';
import { addCourse } from './edition.js';
import './edition.css';
import { race, usesChassis } from '../state.js';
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
  // Deep links and the results screen can enter these grids directly.
  if (id === 'wild' || id === 'down') highlight(picks.findIndex((pick) => pick.dataset.go === id));
  sub.hidden = !id;
  home.hidden = !!id;
  $('instructions').hidden = !!id;
  for (const el of document.querySelectorAll('.sheet')) el.hidden = el.id !== id;
  if (id === 'courses')
    $('courseBrake').textContent = usesChassis() && $('vehicleChoice').value !== 'car' ? 'Space' : 'S';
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
    await game.launch(destination);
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
  btn.onpointermove = (e) => {
    if (e.pointerType === 'mouse' && selection !== i) {
      cue('move');
      highlight(i);
    }
  };
  btn.onfocus = () => highlight(i);
  btn.onclick = () => {
    highlight(i);
    if (btn.dataset.go) switchPanel(btn.dataset.go);
    else if (btn.id === 'islandMenu') launch('island');
    else if (btn.id === 'quadStart') launch('local4');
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
// Return to the event grid after a run.
window.addEventListener('wildmenu', ({ detail }) => {
  title.start(false);
  switchPanel(detail);
});
arcade.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (button) cue(button.id === 'backHome' ? 'back' : button.dataset.route ? 'start' : 'select');
});
const directions = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };
const wasd = { w: 'ArrowUp', a: 'ArrowLeft', s: 'ArrowDown', d: 'ArrowRight' };

function activeMenu() {
  if ($('riderLab').open || document.getElementById('bikeLab')?.open) return null;
  if ($('islandAtlas').open) return $('islandAtlas');
  if (!arcade.hidden) return panel ? $(panel) : home;
  if (!$('wildEnd').hidden) return $('wildEnd');
  if (!$('overlay').classList.contains('hidden')) return $('overlay');
  if (!$('awards').hidden) return $('awards');
  return null;
}

// Keyboard and gamepad use the same selection and activate the same buttons as touch.
export function navigateMenu(key, menu = activeMenu()) {
  if (workshopKey(key) || !menu || busy) return;
  const move = directions[key];
  if (menu === $('islandAtlas') && key === 'Escape') {
    $('atlasClose').click();
    return;
  }
  if (!arcade.hidden && title.skipIntro() && !move) {
    cue('select');
    return;
  }
  if (key === 'Escape') {
    if (!arcade.hidden && panel) {
      cue('back');
      back();
    } else if (menu === $('overlay') && race.mode === 'paused') $('start').click();
    else if (menu === $('awards')) $('raceMenu').click();
    else if (menu === $('wildEnd')) $('wildMenu').click();
    return;
  }
  if (key === 'e') {
    if (menu === home) {
      cue('select');
      launch('editor');
    }
    return;
  }
  const buttons =
    menu === home ? picks : [...menu.querySelectorAll('button:enabled:not([hidden]), select:enabled')];
  if (!arcade.hidden && panel) buttons.push($('backHome'));
  const index = menu === home ? selection : buttons.indexOf(document.activeElement);
  const current = buttons[index] ?? buttons[0];
  if (current instanceof HTMLSelectElement && !['ArrowUp', 'ArrowDown'].includes(key)) {
    // Keep up/down available to leave a garage selector.
    const count = current.options.length;
    current.selectedIndex = (current.selectedIndex + (move || 1) + count) % count;
    current.dispatchEvent(new Event('change', { bubbles: true }));
    cue('move');
  } else if (move) {
    let step = move;
    if (menu === home) {
      // Pair each riding option with the button beside it. Keep vertical
      // moves in the same column, including a wrap from the last row.
      step = key === 'ArrowUp' || key === 'ArrowDown' ? 2 * move : index % 2 ? -1 : 1;
    } else if ((menu === $('wild') || menu === $('down')) && (key === 'ArrowUp' || key === 'ArrowDown')) {
      // Both grids change column count when the screen rotates. Only Down
      // also has a full-size start button before its checkpoint grid.
      const grid = menu.querySelector('.tracks, nav');
      if (grid.contains(current)) {
        const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
        step = move * columns;
        if (menu === $('down') && index + step < 1) step = -index;
        else if (index + step < 0 || index + step >= buttons.length - 1) step = buttons.length - 1 - index;
      }
    }
    const next = buttons[((index < 0 ? 0 : index + step) + buttons.length) % buttons.length];
    cue('move');
    next.focus();
    if (menu === home) highlight(picks.indexOf(next));
    if (next.dataset.tab) showGuide(next.dataset.tab);
  } else current.click();
}

window.addEventListener(
  'keydown',
  (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const menu = activeMenu();
    if (!menu) return;
    const lower = e.key.toLowerCase();
    if (menu === $('wildEnd')) {
      e.stopImmediatePropagation();
      if (lower === 'r') {
        if (!e.repeat) $('wildAgain').click();
        return;
      }
      if (e.repeat) return e.preventDefault();
    }
    const closeMap = menu === $('islandAtlas') && (lower === 'p' || lower === 'i' || e.key === 'Tab');
    const key = closeMap ? 'Escape' : wasd[lower] || (lower === 'e' ? 'e' : e.key);
    if (!directions[key] && !['Enter', ' ', 'Escape', 'e'].includes(key)) {
      if (!arcade.hidden) e.stopImmediatePropagation();
      return;
    }
    e.stopImmediatePropagation();
    e.preventDefault();
    if (!e.repeat || directions[key]) navigateMenu(key, menu);
  },
  true
);

export function startTitle() {
  sync();
  const mode =
    new URLSearchParams(location.search).get('mode') ||
    location.hash.slice(1) ||
    document.documentElement.dataset.start;
  if (['free', 'island', 'pad', 'tour', 'marina'].includes(mode)) launch(mode);
  else if (mode === 'only-down') launch('only-down:0');
  else if (mode === 'wild' || mode === 'down') {
    titleMusic();
    title.start(false);
    switchPanel(mode);
  } else {
    titleMusic();
    title.start();
  }
}
if (__TEST__) window.menuTest = { title, engine, launch, switchPanel, options };
