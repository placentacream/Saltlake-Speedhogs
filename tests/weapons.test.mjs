import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

test('number keys and the grenade button choose weapons, and a blast leaves a crater until the next race', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 400,
    reducedMotion: 'reduce',
  });
  await page.evaluate(() => menuTest.launch('hills'));
  const held = () =>
    page.evaluate(() => {
      const { machete, bat, gun, grenade } = playtest.race.p;
      return [machete, bat, gun, grenade].map(Boolean);
    });
  for (const [key, expected] of [
    ['2', [true, false, false, false]],
    ['3', [false, true, false, false]],
    ['4', [false, false, true, false]],
    ['5', [false, false, false, true]],
    ['1', [false, false, false, false]],
  ]) {
    await page.keyboard.press(key);
    assert.deepEqual(await held(), expected, 'key ' + key);
  }
  await page.locator('#grenadeBtn').click();
  assert.deepEqual(await held(), [false, false, false, true]);

  // Sample the road ahead of a parked bike before and after one throw.
  const blast = await page.evaluate(() => {
    const { race, update, render, contactHeight } = playtest;
    const { d, x, alt } = race.p;
    const ground = () => {
      const heights = [];
      for (let i = 0; i <= 60; i++)
        for (let j = -12; j <= 12; j++)
          heights.push(contactHeight((race.p.worldX ?? x) + j / 2, d + i / 2, alt));
      return heights;
    };
    const before = ground();
    dispatchEvent(new KeyboardEvent('keydown', { key: 'q', cancelable: true }));
    for (let i = 0; i < 260; i++) update(1 / 120);
    render(1 / 60);
    const after = ground();
    const error = document.getElementById('game').getContext('webgl').getError();
    const depth = Math.max(...before.map((h, i) => h - after[i]));
    playtest.launch('hills');
    const reset = ground();
    return { depth, error, mended: before.every((h, i) => Math.abs(h - reset[i]) < 1e-9) };
  });
  assert.ok(blast.depth > 0.4, 'crater depth ' + blast.depth);
  assert.equal(blast.error, 0, 'WebGL error');
  assert.equal(blast.mended, true, 'a new race has a new road');
  assertClean();
});

test('the 100 km Straight opens from the race menu and stays level', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
  });
  await page.evaluate(() => document.querySelector('[data-route="long"]').click());
  await page.waitForFunction(() => window.playtest?.race.mode === 'race');
  const [length, ...heights] = await page.evaluate(() => {
    const { track, contactHeight } = playtest;
    return [track.length, ...[0, 25000, 50000, 99000].map((d) => contactHeight(0, d, 0))];
  });
  assert.equal(length, 100000);
  for (const h of heights) assert.ok(Math.abs(h) < 0.05, 'height ' + h);
  assertClean();
});
