import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

// Feed the real keyboard handlers a steering, throttle and brake decision
// twelve times a second. The test never writes to the bike, roads or gates.
function rideTour() {
  const { race, island, update, diag } = window.playtest;
  const trial = island.trial;
  const { line, stages, length, gates } = trial.course;
  const held = new Set();
  function key(value, down) {
    if (held.has(value) === down) return;
    if (down) held.add(value);
    else held.delete(value);
    dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: value, cancelable: true }));
  }
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);
  let point = 0,
    slowUntil = 0,
    peak = 0,
    wide = 0;
  // Interpolate by distance, since the roads have different sampling intervals.
  function at(distance) {
    let i = Math.min(point, line.length - 2);
    while (i < line.length - 2 && stages[i + 1] < distance) i++;
    const a = line[i],
      b = line[i + 1];
    const t = Math.max(0, Math.min(1, (distance - stages[i]) / (stages[i + 1] - stages[i])));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  for (let tick = 0; tick < 120 * 900 && island.trial && !race.wreck; tick++) {
    const p = race.p;
    if (tick % 10 === 0) {
      const speed = Math.hypot(p.speed, p.side);
      peak = Math.max(peak, speed);
      let gap = Infinity;
      const last = Math.min(point + 11, line.length);
      for (let i = Math.max(0, point - 3); i < last; i++) {
        const distance = Math.hypot(p.x - line[i][0], p.d - line[i][1]);
        if (distance < gap) {
          gap = distance;
          point = i;
        }
      }
      wide = Math.max(wide, gap);
      if (gap > 85 || point === line.length - 1) break;
      const pos = stages[point];
      const target = at(Math.min(length, pos + Math.max(9, speed * 0.65)));
      const error = wrap(heading([p.x, p.d], target) - p.heading - 0.16 * p.spinRate - 0.012 * p.side);
      if (island.route?.advice?.hazard === 'Crest') slowUntil = tick + 65;
      let pace = tick < slowUntil ? 27 : 40;
      // Look ahead for a change of direction and allow braking distance.
      for (let s = 0; s < 92 && pos + s + 14 < length; s += 10) {
        const a = at(pos + s),
          b = at(pos + s + 7),
          c = at(pos + s + 14);
        const turn = Math.abs(wrap(heading(a, b) - heading(b, c)));
        const limit = Math.sqrt((7 * 6.7) / Math.max(0.015, turn));
        pace = Math.min(pace, Math.sqrt(15 * Math.max(0, s - 10) + limit * limit));
      }
      pace = Math.max(9, Math.min(pace, 43 - Math.abs(error) * 48));
      key('Shift', speed < pace);
      key('s', p.grounded && speed > pace + 2);
      key('d', p.grounded && error > 0.041);
      key('a', p.grounded && error < -0.041);
    }
    update(1 / 120);
  }
  for (const k of held) key(k, false);
  return {
    time: trial.elapsed,
    passed: trial.index,
    gates: gates.length,
    best: island.progress.best.metro,
    penalty: trial.penalty,
    done: trial.done,
    peak,
    wide,
    wreck: !!race.wreck,
    errors: diag.errors.length,
  };
}

test('a keyboard rider can complete the Grand Tour in one run with no resets', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 720,
    height: 400,
    search: '?mode=tour',
  });
  await page.waitForFunction(() => window.playtest?.race?.mode === 'race', null, { polling: 100 });
  const lap = await page.evaluate(rideTour);
  t.diagnostic(JSON.stringify(lap));
  assert.equal(lap.done, true);
  assert.equal(lap.wreck, false);
  assert.equal(lap.penalty, 0);
  assert.equal(lap.passed, lap.gates);
  assert.equal(lap.best, lap.time);
  assert.equal(lap.errors, 0);
  assertClean();
});
