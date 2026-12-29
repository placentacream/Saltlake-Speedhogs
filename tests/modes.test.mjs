import test from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

test('the home menu, twelve events and ten worlds fit in both phone orientations', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    phone: true,
  });
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [
    [320, 568],
    [568, 320],
    [390, 844],
    [844, 390],
    [390, 720],
    [1024, 768],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    for (const panel of ['home', 'wild', 'down']) {
      const seen = await page.evaluate((panel) => {
        menuTest.switchPanel(panel === 'home' ? '' : panel);
        const buttons = [...document.querySelectorAll('#' + panel + ' button')];
        if (panel !== 'home') buttons.push(document.getElementById('backHome'));
        const clipped = buttons.filter((button) => {
          const rect = button.getBoundingClientRect();
          return (
            rect.top < 0 ||
            rect.bottom > innerHeight ||
            rect.left < 0 ||
            rect.right > innerWidth ||
            rect.height < 24 ||
            (panel !== 'home' && button.scrollWidth > button.clientWidth + 1)
          );
        });
        return [buttons.length, clipped.map((button) => button.textContent.trim())];
      }, panel);
      assert.deepEqual(seen, [{ home: 10, wild: 13, down: 11 }[panel], []], [width, height, panel].join(' '));
    }
  }
  assertClean();
});

test('D-pad and keyboard select worlds, restart, cycle events and leave the result screen', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 844,
    height: 390,
  });
  await page.evaluate(async () => {
    await menuTest.engine();
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    const pad = { index: 0, buttons, axes: [0, 0, 0, 0], connected: true };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] });
    window.tapPad = (button) => {
      buttons[button].pressed = true;
      playtest.pollController(1 / 60);
      buttons[button].pressed = false;
      playtest.pollController(1 / 60);
    };
  });
  const pad = (button) => page.evaluate((button) => tapPad(button), button);
  const current = () =>
    page.evaluate(() => document.activeElement.dataset.route || document.activeElement.id);
  const result = () =>
    page.evaluate(() => {
      playtest.race.wild.over = { at: performance.now() - 2000, title: 'Finish', best: '', line: '' };
      playtest.render(1 / 60);
    });
  const active = () => page.evaluate(() => playtest.race.wild?.id);
  await pad(12); // Up wraps to Wild events
  await pad(0);
  assert.equal(await current(), 'wild-lava');
  await pad(13);
  await pad(13);
  assert.equal(await current(), 'wild-kraken');
  await pad(0);
  assert.equal(await active(), 'wild-kraken');
  await result();
  assert.equal(await current(), 'wildAgain');
  await pad(15);
  assert.equal(await current(), 'wildNext');
  await pad(0);
  assert.equal(await active(), 'wild-pirates');
  await result();
  await pad(1);
  assert.equal(await current(), 'wild-lava');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  assert.equal(await current(), 'only-down:0');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  assert.equal(await current(), 'only-down:4');
  await page.keyboard.press('Enter');
  assert.equal(await active(), 'only-down');
  const start = () => page.evaluate(() => [playtest.race.p.x, playtest.race.p.d, playtest.race.p.alt]);
  const initial = await start();
  await page.evaluate(() => {
    for (let i = 0; i < 120; i++) playtest.update(1 / 120);
  });
  await pad(9);
  await pad(13);
  assert.equal(await current(), 'restartRace');
  await pad(0);
  assert.deepEqual(await start(), initial);
  await result();
  await page.keyboard.press('ArrowRight');
  assert.equal(await current(), 'wildMenu');
  await page.keyboard.press('Enter');
  assert.equal(await current(), 'only-down:0');
  assert.equal(await active(), undefined);
  assertClean();
});
