import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

test('H launches from rest, steers and brakes, and chassis variants survive switches', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), { manual: true });
  page.on('pageerror', (e) => console.error(e.message));
  const results = await page.evaluate(async () => {
    await menuTest.engine();
    await menuTest.launch('pad');
    const { race, update } = playtest;
    const send = (key, down) =>
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
    const step = (n) => {
      for (let i = 0; i < n; i++) update(1 / 120);
    };
    const modes = [];
    for (let i = 0; i < 6; i++) {
      step(12);
      modes.push([speedhogsModeD.mode(), Number.isFinite(race.p.speed)]);
      document.getElementById('physicsRide').click();
    }
    send('Shift', true);
    step(240);
    const speed = race.p.speed;
    send('d', true);
    step(45);
    send('d', false);
    const turn = race.p.heading;
    send('Shift', false);
    send(' ', true);
    step(120);
    return { modes, speed, turn, after: race.p.speed, wreck: !!race.wreck, mode: speedhogsModeD.mode() };
  });

  assert.deepEqual(
    results.modes,
    ['H', 'A', 'C', 'D', 'F', 'G'].map((m) => [m, true])
  );
  assert.equal(results.mode, 'H');
  assert.ok(
    results.speed > 5 && Math.abs(results.turn) > 0.01 && results.after < results.speed && !results.wreck
  );
  assertClean();
});

test('default H clears all three Airpark rings and lands under throttle', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), { manual: true });
  const ride = await page.evaluate(async () => {
    await menuTest.launch('free');
    const { race, update } = playtest;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
    for (let i = 0; i < 2100 && !race.park.last; i++) update(1 / 120);
    return [
      race.physicsVariant,
      race.park.last?.gates,
      race.park.last?.meters,
      !!race.wreck,
      document.querySelector('.touch [data-k=" "]').textContent,
    ];
  });
  assert.equal(ride[0], 7);
  assert.equal(ride[1], 3);
  // The v0.3.486 H bike lands 136 m past the lip on full throttle.
  assert.ok(Math.abs(ride[2] - 136) < 1, JSON.stringify(ride));
  assert.equal(ride[3], false);
  assert.equal(ride[4], 'BRAKE');
  assertClean();
});

test('H recovers from a crash and can drive away in the Airpark', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), { manual: true });
  const state = await page.evaluate(async () => {
    await menuTest.launch('free');
    const { race, update } = playtest;
    const step = (n) => {
      for (let i = 0; i < n; i++) update(1 / 120);
    };
    step(20);
    race.p.health = 0;
    step(1);
    const crashed = !!race.wreck;
    step(860);
    const rest = [race.p.grounded, race.p.speed, race.p.vy, race.p.health];
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
    step(120);
    return { crashed, rest, speed: race.p.speed, wreck: !!race.wreck };
  });
  assert.ok(state.crashed && !state.wreck && state.rest[0] && state.rest[3] === 100, JSON.stringify(state));
  assert.ok(Math.hypot(state.rest[1], state.rest[2]) < 0.1 && state.speed > 2, JSON.stringify(state));
  assertClean();
});
