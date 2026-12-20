import { $ } from '../render/context.js';
import { race, telemetry, track } from '../state.js';
import { initSuspension, palette } from './rivals.js';
import { mounted } from './combat.js';
import { carColors } from '../physics/bodywork.js';
import { noticeText } from '../ui/hud.js';
import { playerDistance } from './results.js';
import { initCar } from '../physics/car.js';
import { parkedCar } from './driving.js';

let debugOn = true;
function toggleDebug() {
  debugOn = !debugOn;
  const b = $('debugToggle');
  b.textContent = debugOn ? 'DEBUG ON' : 'DEBUG OFF';
  b.setAttribute('aria-pressed', String(debugOn));
  $('physicsDebug').hidden = !debugOn || !track.course?.physicsTest || race.mode !== 'race';
}

function testSpawn(kind) {
  if (!track.course?.physicsTest || race.mode !== 'race') return;
  if (kind === 5) {
    race.rivals = race.rivals.filter((r) => !r.testSpawn);
    race.traffic = race.traffic.filter((t) => !t.testSpawn || t === race.driven);
    noticeText('SPAWNS CLEARED');
  } else {
    let spot = null;
    for (const gap of [18, 26, 34, 42, 50, 58]) {
      for (const x of [0, -3.5, 3.5]) {
        const d = playerDistance() + gap;
        if (d > track.length - 6) continue;
        if (
          race.rivals.some((r) => Math.abs(r.d - d) < 5 && Math.abs(r.x - x) < 2.5) ||
          race.traffic.some((t) => Math.abs(t.d - d) < 6 && Math.abs(t.x - x) < 2.5)
        )
          continue;
        spot = { x, d };
        break;
      }
      if (spot) break;
    }
    if (!spot) {
      noticeText('NO CLEAR SPAWN SPACE');
      return;
    }
    const { x, d } = spot,
      i = ++telemetry.testSpawnSerial;
    if (kind === 1 || kind === 4) {
      const r = {
        x,
        d,
        speed: kind === 1 ? 15 : 0,
        base: 24,
        offset: x,
        phase: i,
        health: 100,
        color: palette[1 + (i % 5)],
        lean: 0,
        attackTimer: 0,
        attackSide: 0,
        dead: false,
        name: 'TEST RIDER ' + i,
        testSpawn: true,
        testStopped: kind === 4,
      };
      initSuspension(r);
      r.heading = 0;
      r.worldX = x;
      mounted(r, 0);
      race.rivals.push(r);
    } else if (kind === 2) {
      const t = {
        x,
        d,
        v: 15,
        targetV: 15,
        style: i % 4,
        color: carColors[i % carColors.length],
        testSpawn: true,
      };
      initCar(t);
      race.traffic.push(t);
    } else if (kind === 3) {
      parkedCar(x, d, i % 4, carColors[i % carColors.length]).testSpawn = true;
    }
    noticeText('TEST TARGET SPAWNED');
  }
  $('placeCount').textContent = track.course?.openGround
    ? 'DRIFT PAD'
    : 'POSITION / ' + (1 + race.rivals.length);
}
$('testSpawns').addEventListener('click', (e) => {
  const b = e.target.closest('[data-spawn]');
  if (b) testSpawn(Number(b.dataset.spawn));
});

export { debugOn, testSpawn, toggleDebug };
