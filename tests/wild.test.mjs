import test from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, checkEventHud, gamePage } from './harness.mjs';

test('each of the twelve wild events starts, runs, draws and hands the game back', async (t) => {
  const browser = await browserFor(t);
  const { page } = await gamePage(browser, { manual: true, width: 640, height: 360 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(() => window.menuTest.engine());
  await page.evaluate(() => {
    document.getElementById('vehicleChoice').value = 'car';
  });
  for (const id of [
    'lava',
    'gnome',
    'hungry',
    'moon',
    'disco',
    'bowling',
    'clock',
    'twister',
    'kraken',
    'pirates',
    'cat',
    'coaster',
  ]) {
    const seen = await page.evaluate(async (id) => {
      await menuTest.launch('wild-' + id);
      const { race, update, render } = playtest;
      for (let i = 0; i < 360; i++) update(1 / 120);
      render(1 / 60);
      return {
        mode: race.mode,
        id: race.wild.id,
        car: !!race.driven,
        time: race.wild.time,
        body: !!race.p.body,
        at: [race.p.worldX, race.p.alt, race.p.d].every(Number.isFinite),
        score: document.getElementById('wildScore').textContent,
        gl: document.getElementById('game').getContext('webgl').getError(),
      };
    }, id);
    assert.equal(seen.mode, 'race', id);
    assert.equal(seen.id, 'wild-' + id);
    assert.equal(seen.car, false, id);
    assert.ok(seen.time > 2.9, id + ' ran for its three seconds');
    assert.ok(seen.body && seen.at, id + ' kept its rider');
    assert.notEqual(seen.score, '', id);
    assert.equal(seen.gl, 0, id);
    await checkEventHud(page);
  }
  const after = await page.evaluate(async () => {
    document.getElementById('wildAgain').click();
    const retryInCar = !!playtest.race.driven;
    document.getElementById('wildNext').click();
    const next = playtest.race.wild.id;
    await menuTest.launch('free');
    return {
      wild: playtest.race.wild,
      mark: document.body.dataset.wild,
      retryInCar,
      next,
      car: !!playtest.race.driven,
    };
  });
  assert.equal(after.wild, null);
  assert.equal(after.mark, undefined);
  assert.equal(after.retryInCar, false);
  assert.equal(after.next, 'wild-lava');
  assert.equal(after.car, true);
  assert.deepEqual(errors, []);
});
