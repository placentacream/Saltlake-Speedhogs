import { island } from '../island/runtime.js';
import { updateIslandHud } from '../island/atlas.js';
import { updateParkHud } from '../park/mode.js';
import { $ } from '../render/context.js';
import { clamp } from '../math.js';
import { race, telemetry, track } from '../state.js';
import { testCableAngle, testCableGap, testCableStatus } from '../physics/cables.js';
import { debugOn } from '../race/test-course.js';
import { raceDistance, rank } from '../race/results.js';
import { BIKE_MASS } from '../physics/suspension.js';
import { gradient } from '../physics/contact.js';
import { updateMountButton } from '../race/walking.js';

function noticeText(t) {
  $('prompt').classList.toggle('airtime', String(t).endsWith(' AIRTIME'));
  $('prompt').textContent = t;
  $('prompt').classList.add('show');
  race.notice = 1.25;
}

function updateHud() {
  if (track.course?.island) updateIslandHud();
  if (race.park) updateParkHud();
  const debug = $('physicsDebug');
  const testActive = !!track.course?.physicsTest && race.mode === 'race';
  $('debugToggle').hidden = !testActive;
  $('testSpawns').hidden = !testActive;
  debug.hidden = !testActive || !debugOn;
  if (testActive) {
    telemetry.testPeak = Math.max(telemetry.testPeak, race.p.alt || 0);
    const h = Math.hypot(race.p.speed || 0, race.p.side || 0),
      v = race.p.vy || 0;
    if (debugOn)
      debug.textContent = `PHYSICS TEST · R restart\nHorizontal ${h.toFixed(2)} m/s · Vertical ${v.toFixed(2)} m/s\nTranslational KE ${((BIKE_MASS * (h * h + v * v)) / 2000).toFixed(2)} kJ\nHeight ${(race.p.alt || 0).toFixed(2)} m · Peak ${telemetry.testPeak.toFixed(2)} m\nWheel loads ${Math.round(race.p.frontLoad || 0)} / ${Math.round(race.p.rearLoad || 0)} N\nGrind ${telemetry.grindTime.toFixed(2)} s\nRail gap ${Number.isFinite(testCableGap) ? testCableGap.toFixed(3) + ' m' : '—'} · Angle ${testCableAngle.toFixed(0)}°\n${testCableStatus}\nLast rail impulse ${Math.round(telemetry.testImpulse)} N·s`;
    telemetry.testMag = 0;
  }
  const gt = $('grindTimer');
  gt.hidden = race.mode !== 'race' || race.elapsed - telemetry.grindLast > 1.1;
  gt.textContent =
    (race.elapsed - telemetry.grindLast <= 0.1 ? 'GRIND · ' : 'GRIND FINISHED · ') +
    telemetry.grindTime.toFixed(2) +
    ' s';
  updateMountButton();
  let label = $('spring');
  label.style.display =
    race.mode === 'race' &&
    !race.foot &&
    !race.wreck &&
    race.p.rearLoad > 0 &&
    race.p.frontLoad < 10 &&
    race.p.pitch - Math.atan(gradient(race.p)) > 0.14
      ? 'block'
      : 'none';
  label.textContent = 'WHEELIE';
  if (race.mode === 'race' && !race.wreck && race.p.body?.hanging) {
    label.style.display = 'block';
    label.textContent = race.p.body.hangSide > 0 ? 'A / ←  PULL LEFT' : 'D / →  PULL RIGHT';
  }
  const vertical = race.p.wallContact || race.p.wallAir ? race.p.vy : 0;
  $('speed').innerHTML =
    Math.round((island.boat?.speed ?? Math.hypot(race.p.speed, race.p.side, vertical)) * 3.6) +
    '<span>KM/H</span>';
  $('rank').textContent = track.course?.openGround ? '∞' : rank();
  $('distance').textContent = track.course?.openGround
    ? Math.round(Math.hypot(race.p.x, race.p.d)) + ' m from start'
    : Math.min(track.length, Math.floor(raceDistance())).toLocaleString() + ' m';
  $('track').style.width = track.course?.openGround
    ? '0%'
    : clamp((raceDistance() / track.length) * 100, 0, 100) + '%';
  $('hp').style.width = race.p.health + '%';
  $('hptext').textContent = Math.ceil(race.p.health) + '%';
  $('nitro').style.width = race.p.nitro + '%';
  $('nitrotext').textContent = Math.ceil(race.p.nitro) + '%';
  const time = race.finishRun?.time ?? race.elapsed;
  $('timer').textContent =
    Math.floor(time / 60)
      .toString()
      .padStart(2, '0') +
    ':' +
    (time % 60).toFixed(1).padStart(4, '0');
  let rival = race.rivals.find(
    (r) =>
      !r.dead &&
      Math.abs(r.d - race.p.d) < 0.75 &&
      Math.abs(r.x - race.p.x) < 1.45 &&
      Math.abs(r.x - race.p.x) > 0.25
  );
  $('nearby').textContent =
    !race.foot && rival && race.mode === 'race'
      ? rival.name + '  •  STRIKE ' + (rival.x < race.p.x ? 'LEFT [J]' : 'RIGHT [K]')
      : '';
}

export { noticeText, updateHud };
