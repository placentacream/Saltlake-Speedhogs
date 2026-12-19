import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

// Captured from f97f179. Five seconds holding Shift, one sample per second.
// Each row is distance down the road, lateral position, speed in m/s and health.
const traces = {
  'City Circuit': [
    [5.05003950688, 0, 10.6583979738, 100],
    [21.2611548513, 0, 21.3910204911, 100],
    [47.2754050679, 0, 30.2132492779, 100],
    [81.0404713948, 0, 36.9148613012, 100],
    [120.511495813, 0, 41.698316728, 100],
  ],
  'Hill Country': [
    [4.17730924094, 0.00159834180732, 9.41505704187, 100],
    [17.8985287396, 0.12584731193, 18.8826135461, 100],
    [39.8814343742, 1.32112360494, 26.5914710844, 100],
    [68.3293418445, 5.85341864381, 32.3821921125, 100],
    [97.0618122889, 12.2264966507, 28.498134743, 100],
  ],
};

test('stock races preserve acceleration, steering drift and health', async (t) => {
  const browser = await browserFor(t);
  const { page, assertClean } = await gamePage(browser, { manual: true });
  assertClean();
  for (const [course, expected] of Object.entries(traces)) {
    await page.evaluate((id) => window.menuTest.launch(id), course === 'City Circuit' ? 'city' : 'hills');
    await page.keyboard.down('Shift');
    const actual = await page.evaluate(() => {
      const { race, update } = window.playtest;
      const trace = [];
      for (let i = 1; i <= 600; i++) {
        update(1 / 120);
        const p = race.p;
        if (i % 120 === 0) trace.push([p.d, p.x, p.speed, p.health]);
      }
      return trace;
    });
    await page.keyboard.up('Shift');
    actual.forEach((row, i) =>
      row.forEach((value, j) => {
        assert.ok(
          Math.abs(value - expected[i][j]) < 0.0001,
          course + ' step ' + i + ' field ' + j + ' was ' + value
        );
      })
    );
    assertClean();
  }
});
