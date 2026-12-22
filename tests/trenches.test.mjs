import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';

// The hosted standalone file contains additional game modes. Inject a test
// hook into the in-memory copy only, and exercise both versions of the game.
test('grenade and dynamite cuts, rider contact and controls', async (t) => {
  const browser = await browserFor(t);
  for (const shipped of [true, false]) {
    await t.test(shipped ? 'standalone game' : 'source build', async () => {
      const html = shipped
        ? (await readFile('index.html', 'utf8')).replace(
            'function KD(){',
            `function KD(){window.inspectGame=()=>({
      race:r,track:w,render:At,launch:HP,dynamics:Pe,contactHeight:L1,blastSites,scar,grenadeStep,center:u0
    });`
          )
        : undefined;
      const { page, assertClean } = await gamePage(browser, {
        html,
        manual: true,
        phone: true,
        search: '?mode=free',
        width: 720,
        height: 405,
      });
      try {
        assertClean();
        await page.evaluate((shipped) => {
          if (shipped) window.playtest = inspectGame();
          if (playtest.race.mode !== 'race') throw Error('Failed to start');
          playtest.render(1 / 60);
        }, shipped);
        const tap = async (selector) => {
          const b = await page.locator(selector).boundingBox();
          await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
        };
        await tap('#dynamiteBtn');
        assert.equal(await page.getAttribute('#dynamiteBtn', 'aria-pressed'), 'true');
        await page.touchscreen.tap(360, 199);
        await page.keyboard.press('5');
        const thrown = await page.evaluate(() => {
          const { race, blastSites, grenadeStep, render } = playtest;
          for (let i = 0; i < 200; i++) grenadeStep(1 / 120);
          render(1 / 60);
          return [race.p.grenade, race.p.dynamite, blastSites.length, blastSites[0]?.wide];
        });
        assert.deepEqual(thrown, [true, false, 1, true]);
        await page.keyboard.press('6');
        assert.equal(await page.evaluate(() => playtest.race.p.dynamite), true);
        await page.keyboard.press('g');
        assert.equal(await page.evaluate(() => playtest.race.p.dynamite), false);
        const maps = ['free', 'city', 'hills', 'emerald', 'custom', 'pad', 'physics'];
        if (shipped) maps.push('long');
        for (const route of maps) {
          const result = await page.evaluate((route) => {
            const { race, launch, contactHeight, center, scar, blastSites, render, dynamics } = playtest;
            launch(route);
            if (blastSites.length) throw Error('Sites carried over');
            const d = route === 'free' ? 105 : 24,
              x = center(d);
            const floor = () => contactHeight(x, d);
            const h = floor();
            const small = scar(x, h + 0.15, d, 12);
            const g = floor();
            const large = scar(x, g + 0.15, d, 22, true);
            const first = floor();
            scar(x, first + 0.15, d, 22, true);
            const second = floor();
            scar(x, second + 0.15, d, 22, true);
            const third = floor();
            const count = blastSites.length;
            const { p, rivals } = race;
            const drops = [];
            for (const bike of [p, rivals[0]].filter(Boolean)) {
              Object.assign(bike, { d, x: 0, alt: h, vy: 0, speed: 0, grounded: true });
              for (let j = 0; j < 80; j++) dynamics(bike, 1 / 120, d, 0, bike === p);
              drops.push(h - bike.alt);
            }
            render(1 / 60);
            return {
              depths: [h - g, g - first, first - second, second - third],
              radii: [small.radius, large.radius],
              drops,
              count,
              gl: document.querySelector('#game').getContext('webgl').getError(),
            };
          }, route);
          const detail = route + ' ' + JSON.stringify(result);
          assert.ok(result.depths[0] > 0.4 && result.depths.slice(1).every((d) => d > 5.4), detail);
          assert.ok(result.radii[1] > result.radii[0] * 2, detail);
          assert.equal(result.count, 2, detail);
          assert.ok(
            result.drops.every((v) => v > 1.8),
            detail
          );
          if (route === 'city' || route === 'hills') assert.equal(result.drops.length, 2, detail);
          assert.equal(result.gl, 0, detail);
        }
        assertClean();
      } finally {
        await page.close();
      }
    });
  }
});
