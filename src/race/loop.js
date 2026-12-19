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
function loop(t) {
  requestAnimationFrame(loop);
  if (race.mode === 'fault') return;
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
    if (race.frame++ % 4 === 0) {
      updateHud();
      updateAudio();
    }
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
    clearInputs();
    $('eyebrow').textContent = 'RACE INTERRUPTED';
    $('title').textContent = 'RESTART';
    $('desc').textContent = String(err.message || err);
    $('start').textContent = 'RESTART RACE';
    $('overlay').classList.remove('hidden');
  }
}

export { loop };
