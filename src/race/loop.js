import { syncMusic } from '../music/player.js';
import { $, gl } from '../render/context.js';
import { graphics, race } from '../state.js';
import { diag, physicsBreakdown } from '../physics/metrics.js';

import { loose } from '../physics/bodywork.js';
import { partGroups } from '../render/batching.js';
import { audio, updateAudio } from './sound.js';
import { noticeText, updateHud } from '../ui/hud.js';
import { returnToRoad } from './reset.js';
import { pileTick } from '../physics/fragments.js';
import { update } from './simulation.js';
import { render, tuneCityScale } from '../render/scene.js';
import { gpuTimers } from '../render/profiling.js';
import { clearInputs } from './input.js';
import { pollController } from './controller.js';
import { resetBeat, arcadeTick } from '../music/synth.js';
import { diagFrame } from '../ui/diagnostics.js';
import { render3, sayEd } from '../editor/studio.js';

let suspendedByVisibility = false,
  resumeGameAudio = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    race.physicsCarry = 0;
    suspendedByVisibility = true;
    clearInputs();
    resumeGameAudio = !!audio && audio.state === 'running';
    if (resumeGameAudio) audio.suspend().catch(() => {});
    if (diag.active) diag.events.push({ type: 'hidden', t: performance.now() });
  } else {
    race.lastTime = performance.now();
    fpsStart = 0;
    fpsFrames = 0;
    suspendedByVisibility = false;
    resetBeat();
    if (resumeGameAudio && audio) audio.resume().catch(() => {});
    resumeGameAudio = false;
    if (diag.active) diag.events.push({ type: 'visible', t: race.lastTime });
  }
});
let recovering = false;
let fpsStart = 0,
  fpsFrames = 0,
  blendParts = 1;
const previousPart = new WeakMap();
// Enough ticks for the longest frame counted, so a slow phone rides at full
// speed instead of in slow motion.
const LONGEST_FRAME = 0.05,
  MAX_STEPS = 6;
let scheduled = false;
export function scheduleGame() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(loop);
}
function loop(t) {
  scheduled = false;
  if (race.mode === 'menu' || race.mode === 'demo' || race.mode === 'fault') return;
  scheduleGame();
  if (document.hidden || suspendedByVisibility) {
    race.lastTime = t;
    return;
  }
  if ($('riderLab').open || document.getElementById('bikeLab')?.open) {
    race.lastTime = t;
    return;
  }
  // Sample the actual frame timestamps before the simulation clamps long frames.
  if (race.mode !== 'race' || document.hidden || !fpsStart || t - fpsStart > 2000) {
    fpsStart = t;
    fpsFrames = 0;
  } else {
    fpsFrames++;
    if (t - fpsStart >= 500) {
      const fps = Math.round((1000 * fpsFrames) / (t - fpsStart));
      $('fps').textContent = fps + ' FPS';
      tuneCityScale(fps);
      fpsStart = t;
      fpsFrames = 0;
    }
  }
  if (race.mode === 'editor') {
    try {
      render3(t);
    } catch (err) {
      console.error(err);
      sayEd('Preview error · ' + err.message);
    }
    return;
  }
  const rawFrameMs = t - race.lastTime;
  const dt = Math.min(LONGEST_FRAME, Math.max(0.001, rawFrameMs / 1000 || 0.016));
  race.lastTime = t;
  const diagBegin = performance.now();
  try {
    pollController(dt);
    arcadeTick();
    for (const k in physicsBreakdown) physicsBreakdown[k] = 0;
    diag.calls = {};
    diag.stepTimes = [];
    const perfStart = performance.now();
    const tick = 1 / 120;
    let actualSteps = 0;
    race.physicsCarry = race.mode === 'race' ? race.physicsCarry + dt : 0;
    while (race.physicsCarry + 1e-9 >= tick && actualSteps < MAX_STEPS && race.mode === 'race') {
      if (actualSteps >= 2 && performance.now() - perfStart >= 12) break;
      diag.pairSeen.clear();
      const stepStart = performance.now();
      for (const q of loose.debris)
        if (!q.sleepGroup) {
          let v = previousPart.get(q);
          if (!v) previousPart.set(q, (v = []));
          v[0] = q.x;
          v[1] = q.y;
          v[2] = q.z;
          v[3] = pileTick;
        }
      race.physicsCarry -= tick;
      update(tick);
      actualSteps++;
      diag.stepTimes.push(performance.now() - stepStart);
    }
    const dropped = Math.max(0, Math.floor(race.physicsCarry / tick) - 1);
    race.physicsCarry = Math.max(0, race.physicsCarry - dropped * tick);
    diag.calls.droppedTicks = dropped;
    blendParts = Math.min(1, race.physicsCarry / tick);
    const perfPhysics = performance.now() - perfStart;
    const statsRow = diag.active && race.mode === 'race' ? {} : null;
    if (statsRow) gpuTimers.begin(statsRow);
    graphics.passStats = statsRow;
    graphics.activePass = statsRow ? (statsRow.other = { ms: 0, draws: 0, triangles: 0, queued: 0 }) : null;
    try {
      render(dt);
    } finally {
      graphics.passStats = graphics.activePass = null;
      if (statsRow) gpuTimers.end();
    }
    const perfRender = performance.now() - perfStart - perfPhysics;
    const stats = window.speedhogsPerf ?? (window.speedhogsPerf = { physics: 0, render: 0, frames: 0 });
    stats.physics = stats.frames ? stats.physics * 0.95 + perfPhysics * 0.05 : perfPhysics;
    stats.render = stats.frames ? stats.render * 0.95 + perfRender * 0.05 : perfRender;
    stats.frames++;
    stats.breakdown = { ...physicsBreakdown };
    if (race.frame % 30 === 0 && race.mode === 'race')
      $('fps').title =
        'CPU physics ' +
        stats.physics.toFixed(1) +
        ' ms | render submission ' +
        stats.render.toFixed(1) +
        ' ms (GPU time not included) | ' +
        Object.entries(physicsBreakdown)
          .map(([k, v]) => k + ' ' + v.toFixed(1) + ' ms')
          .join(' | ');
    const hudStart = performance.now();
    if (race.frame++ % 4 === 0) {
      updateHud();
      updateAudio();
    }
    const diagEnd = performance.now();
    diagFrame(
      t,
      rawFrameMs,
      actualSteps,
      perfPhysics,
      perfRender,
      perfStart - diagBegin,
      diagEnd - hudStart,
      diagEnd - diagBegin,
      statsRow
    );
    recovering = false;
  } catch (err) {
    console.error('Speedhogs frame error', err);
    if (diag.active && diag.errors.length < 100)
      diag.errors.push({ t, message: String(err), stack: err.stack });
    graphics.capture = null;
    graphics.shadowPass = false;
    graphics.batchCity = false;
    graphics.bound = null;
    for (const batch of partGroups.values()) batch.count = 0;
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
    updateAudio();
    $('eyebrow').textContent = 'RACE INTERRUPTED';
    $('title').textContent = 'RESTART';
    $('desc').textContent = String(err.message || err);
    $('start').textContent = 'RESTART RACE';
    $('restartRace').hidden = true;
    $('overlay').classList.remove('hidden');
  }
}

export { blendParts, previousPart };
