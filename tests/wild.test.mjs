import test from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

test('each of the six wild things starts, runs, draws and hands the game back', async (t) => {
  const browser = await browserFor(t);
  const { page } = await gamePage(browser, { manual: true, width: 640, height: 360 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(() => window.menuTest.engine());
  for (const id of ['clock', 'twister', 'kraken', 'pirates', 'cat', 'coaster']) {
    const seen = await page.evaluate(async (id) => {
      await menuTest.launch('wild-' + id);
      const { race, update, render } = playtest;
      for (let i = 0; i < 360; i++) update(1 / 120);
      render(1 / 60);
      return {
        mode: race.mode,
        id: race.wild.id,
        time: race.wild.time,
        body: !!race.p.body,
        at: [race.p.worldX, race.p.alt, race.p.d].every(Number.isFinite),
        score: document.getElementById('wildScore').textContent,
        gl: document.getElementById('game').getContext('webgl').getError(),
      };
    }, id);
    assert.equal(seen.mode, 'race', id);
    assert.equal(seen.id, 'wild-' + id);
    assert.ok(seen.time > 2.9, id + ' ran for its three seconds');
    assert.ok(seen.body && seen.at, id + ' kept its rider');
    assert.notEqual(seen.score, '', id);
    assert.equal(seen.gl, 0, id);
  }
  const after = await page.evaluate(async () => {
    await menuTest.launch('free');
    return { wild: playtest.race.wild, mark: document.body.dataset.wild };
  });
  assert.equal(after.wild, null);
  assert.equal(after.mark, undefined);
  assert.deepEqual(errors, []);
});
