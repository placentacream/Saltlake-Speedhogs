import { canvas } from '../render/context.js';
import { race, track } from '../state.js';
import { diag, physicsBreakdown } from '../physics/metrics.js';

import { loose } from '../physics/bodywork.js';
import { playerBody } from '../race/walking.js';

const diagPanel = document.createElement('div');
diagPanel.style.cssText =
  'position:fixed;top:85px;right:12px;z-index:10050;background:#101820ef;color:white;padding:12px;font:12px monospace;display:none;max-width:340px';
diagPanel.innerHTML =
  '<b>PERFORMANCE RECORDER · F8</b><p id="diagReadout"></p><button id="diagRecord">Start new recording</button> <button id="diagSave">Export JSON</button> <button id="diagClose">Hide</button>';
document.body.append(diagPanel);
function diagStart(limit = 18000) {
  diag.limit = limit;
  diag.rows = [];
  diag.write = 0;
  diag.errors = [];
  diag.events = [];
  diag.started = Date.now();
  diag.active = true;
  document.getElementById('diagRecord').textContent = 'Stop recording';
}
// Bound background telemetry to about a minute at 60 Hz on a long ride.
diagStart(3600);
function diagToggle() {
  diagPanel.style.display = diagPanel.style.display === 'none' ? 'block' : 'none';
}
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'F8' && !e.repeat) {
      e.preventDefault();
      diagToggle();
    }
  },
  true
);
document.getElementById('diagRecord').onclick = () => {
  if (diag.active) {
    diag.active = false;
    document.getElementById('diagRecord').textContent = 'Start new recording';
  } else diagStart();
};
document.getElementById('diagClose').onclick = () => (diagPanel.style.display = 'none');
document.getElementById('diagSave').onclick = () => {
  const rows =
    diag.rows.length === diag.limit
      ? diag.rows.slice(diag.write).concat(diag.rows.slice(0, diag.write))
      : diag.rows.slice();
  const report = {
    version: __VERSION__,
    started: new Date(diag.started).toISOString(),
    userAgent: navigator.userAgent,
    hardwareConcurrency: navigator.hardwareConcurrency,
    deviceMemory: navigator.deviceMemory,
    screen: [screen.width, screen.height],
    pixelRatio: devicePixelRatio,
    notes:
      'CPU timings in milliseconds; nested routine timings overlap. Pass CPU times are inclusive. Draw counts are exclusive, queued instances draw at batchFlush. GPU time covers rendering only when gpuStatus is ready. Frame interval precedes work on that row. Raw frame interval includes scheduling delays. Frames are chronological, most recent up to capacity. Pair counts are per physics step, summed per frame; wreckFrames counts loose frame bodies, not all motorcycles.',
    errors: diag.errors,
    events: diag.events,
    capacity: diag.limit,
    frames: rows,
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Speedhogs-diagnostics-' + Date.now() + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};
function diagFrame(t, raw, steps, phys, renderMs, inputMs, hudMs, total, passes) {
  if (!diag.active || document.hidden) return;
  const debris = loose.debris;
  let sleeping = 0,
    bikes = 0;
  for (const q of debris) {
    if (q.sleepGroup) sleeping++;
    if (q.name === 'frame') bikes++;
  }
  let wreckParts = 0,
    wreckSleeping = 0,
    ragdolls = 0;
  for (const r of [race.p, ...race.rivals])
    for (const q of r.debris || []) {
      if (q.doll) ragdolls++;
      else {
        wreckParts++;
        if (q.sleepGroup) wreckSleeping++;
      }
    }
  const released = race.wreck && race.p.debris?.find((q) => q.doll);
  const pelvisNode = (released || playerBody())?.doll?.points?.[0];
  const motion = pelvisNode
    ? { released: !!released, pos: pelvisNode.pos.slice(), vel: pelvisNode.vel.slice() }
    : null;
  const row = {
    motion,
    physicsMode: ['A', 'B', 'C', 'F'][race.physicsVariant],
    flow: race.p.flow && {
      version: __VERSION__,
      x: race.p.worldX,
      d: race.p.d,
      alt: race.p.alt,
      speed: race.p.speed,
      side: race.p.side,
      heading: race.p.heading,
      travel: Math.atan2(race.p.flow.dx, race.p.flow.dd),
      yawRate: race.p.spinRate,
      roll: race.p.lean,
      pitch: race.p.pitch,
      input: race.p.flow.command,
      bar: race.p.bar,
      pitchRate: race.p.pitchRate,
      rollRate: race.p.leanV,
      throttle: race.p.throttle,
      brake: race.p.brakePressure,
      elapsed: race.elapsed,
      steer: race.p.steer,
      balanceTorque: race.p.flow.balance,
      grounded: race.p.grounded,
      front: { ...race.p.flow.front },
      rear: { ...race.p.flow.rear },
    },
    passes,
    wreckParts,
    wreckSleeping,
    ragdolls,
    t,
    mode: race.mode,
    frameMs: raw,
    fps: 1000 / Math.max(raw, 0.001),
    steps,
    physicsMs: phys,
    renderCpuMs: renderMs,
    inputAudioMs: inputMs,
    hudAudioMs: hudMs,
    totalCpuMs: total,
    unattributedMs: Math.max(0, raw - total),
    distance: race.p?.d,
    speed: race.p?.speed,
    course: track.course?.name,
    debris: debris.length,
    sleeping,
    bikeTaggedDebris: bikes,
    traffic: race.traffic?.length,
    rivals: race.rivals?.length,
    particles: race.particles.length,
    canvas: [canvas.width, canvas.height],
    heap: performance.memory?.usedJSHeapSize,
    breakdown: { ...physicsBreakdown },
    calls: { ...diag.calls },
  };
  row.stepTimes = diag.stepTimes.slice();
  row.wreckFrames = debris.filter((q) => q.name === 'frame').length;
  row.remountedParts = debris.filter((q) => q.crashSite).length;
  if (diag.rows.length < diag.limit) diag.rows.push(row);
  else {
    diag.rows[diag.write] = row;
    diag.write = (diag.write + 1) % diag.limit;
  }
  if (race.frame % 30 === 0 && diagPanel.style.display !== 'none')
    document.getElementById('diagReadout').textContent =
      `${diag.rows.length} frames | ${row.fps.toFixed(0)} FPS | physics ${phys.toFixed(1)} ms | render ${renderMs.toFixed(1)} ms | debris ${debris.length} (${sleeping} asleep)`;
}

export { diagFrame };
