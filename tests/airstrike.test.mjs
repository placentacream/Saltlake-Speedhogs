import { browserFor, gamePage } from './harness.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
test('driver touch targeting, falling roofs, cumulative damage and Hill Country rocks', async () => {
  const browser = await browserFor();
  try {
    const { page, assertClean } = await gamePage(browser, {
      manual: true,
      width: 906,
      height: 511,
      phone: true,
      search: '?mode=free',
    });
    assertClean();
    await page.evaluate(() => {
      const { render, launch, graphics } = playtest;
      window.project = (x, y, d) => {
        const m = graphics.gunMatrix,
          at = (i) => m[i] * x + m[i + 4] * y - m[i + 8] * d + m[i + 12];
        return [(1 + at(0) / at(3)) * 0.5, (1 - at(1) / at(3)) * 0.5];
      };
      document.getElementById('vehicleChoice').value = 'car';
      launch('city');
      render(1 / 60);
    });
    const point = await page.evaluate(() => {
      const p = project(11.36, 8, 45);
      return [p, !!playtest.race.driven];
    });
    assert.ok(point[1]);
    const b = await page.locator('#airstrikeBtn').boundingBox();
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await page.touchscreen.tap(906 * point[0][0], 511 * point[0][1]);

    const state = (ticks) =>
      page.evaluate((ticks) => {
        const { render, update, City, blastSites, strikes, contactHeight } = playtest;
        for (let i = 0; i < ticks; i++) update(1 / 120);
        render(1 / 60);
        return {
          strikes,
          radius: blastSites[0]?.radius,
          roof: City.platform(18, 45),
          wall: !!City.solidWall(18, 45, 1, 0.2),
          ground: contactHeight(11.5, 45),
        };
      }, ticks);
    const aim = await state(0);
    assert.equal(aim.strikes.length, 1);
    assert.ok(Math.abs(aim.strikes[0].x - 11.36) < 0.5 && Math.abs(aim.strikes[0].d - 45) < 0.5);
    assert.ok(aim.wall && aim.roof > 0);
    const impact = await state(195);
    assert.ok(impact.radius > 23 && impact.ground < -12);
    const fall = await state(171);
    assert.ok(fall.roof > 0 && fall.roof < aim.roof);
    const settled = await state(305);
    assert.equal(settled.roof, 0);
    assert.equal(settled.wall, false);
    assert.deepEqual(
      await page.evaluate(() => {
        const { launch, City, blastWave } = playtest;
        launch('city');
        return [1, 2].map(() => {
          blastWave(11.35, 1, -45, 22, { dynamite: true });
          return !!City.collapsingAt(18, 45);
        });
      }),
      [false, true]
    );
    assert.equal(
      await page.evaluate(() => {
        const { launch, rockTarget, stone, broken, update, strikes } = playtest;
        launch('hills');
        for (let i = 1; i < 20; i++)
          for (const side of [-1, 1]) {
            const f = stone(i, side),
              [x, y, z] = f.mid;
            if (!rockTarget(x, y, -z)) continue;
            strikes.push({ x, d: -z, y, remaining: 0 });
            update(1 / 120);
            return broken.has(f) && !rockTarget(x, y, -z);
          }
      }),
      true
    );
    assertClean();
  } finally {
    await browser.close();
  }
});
