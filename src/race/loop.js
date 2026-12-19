import { syncMusic } from '../music/player.js';
import { $, gl } from '../render/context.js';
import { graphics, race } from '../state.js';
import { noticeText, updateHud } from '../ui/hud.js';
import { returnToRoad } from './reset.js';
import { update } from './simulation.js';
import { render } from '../render/scene.js';
import { updateAudio } from './sound.js';
import { clearInputs } from './input.js';
import { render3, sayEd } from '../editor/studio.js';

let recovering = false;
let scheduled = false,
  lastStill;

// The title drives its own camera clock. Stop scheduling the game while
// that clock owns the canvas, even if a player has already started once.
function scheduleGame() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(loop);
}
function loop(t) {
  scheduled = false;
  if (race.mode === 'menu' || race.mode === 'demo') return;
  scheduleGame();
  if (race.mode === 'fault') return;
  const still = race.mode === 'paused' || race.mode === 'finished';
  if (
    still &&
    lastStill?.mode === race.mode &&
    lastStill.width === innerWidth &&
    lastStill.height === innerHeight
  )
    return;
  lastStill = still ? { mode: race.mode, width: innerWidth, height: innerHeight } : null;
  if (race.mode === 'editor') {
    try {
      render3(t);
    } catch (err) {
      console.error(err);
      sayEd('Preview error · ' + err.message);
    }
    return;
  }
  const dt = Math.min(0.05, Math.max(0.001, (t - race.lastTime) / 1000 || 0.016));
  race.lastTime = t;
  try {
    for (let n = Math.ceil(dt * 120), i = 0; i < n && race.mode === 'race'; i++) update(dt / n);
    render(dt);
    const refresh = race.frame++ % 4 === 0 || race.mode === 'finished';
    // Live spin angles and touch controls need to track the current pose.
    if (refresh || race.park) updateHud();
    if (refresh) updateAudio();
    recovering = false;
  } catch (err) {
    console.error('Speedhogs frame error', err);
    graphics.capture = null;
    graphics.shadowPass = false;
    graphics.bound = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!recovering && race.mode === 'race' && Number.isFinite(race.p.d)) {
      recovering = true;
      const clock = race.elapsed;
      returnToRoad();
      race.elapsed = clock;
      noticeText('RECOVERED · NO PENALTY');
      race.notice = 2;
      return;
    }
    race.mode = 'fault';
    syncMusic();
    clearInputs();
    $('eyebrow').textContent = 'RACE INTERRUPTED';
    $('title').textContent = 'RESTART';
    $('desc').textContent = String(err.message || err);
    $('start').textContent = 'RESTART RACE';
    $('overlay').classList.remove('hidden');
  }
}

export { scheduleGame };
