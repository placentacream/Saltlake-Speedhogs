import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { editionFor } from '../tools/edition.mjs';
import { originalCourse } from '../src/world/terrain.js';
import { browserFor, gamePage, inspectRider } from './harness.mjs';

const sample = JSON.parse(await readFile('examples/copper-pass.json', 'utf8'));
test('the skinned rider stays on Copper Pass from the live menu to the finish', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
  });
  await page.evaluate(async () => {
    menuTest.title.start(false);
    stepFrame(0);
    await menuTest.engine();
    stepFrame(1000);
  });
  assert.equal(await page.evaluate(() => playtest.race.mode), 'demo');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.deepEqual(
    await page.evaluate(() => [playtest.track.course.name, playtest.race.p.d, playtest.race.p.color]),
    ['Copper Pass', 0, sample.bike.paint]
  );
  // Drive with key events. No teleporting or directly changing bike state.
  await page.evaluate(() => {
    const { race, track, update } = playtest;
    const held = new Set();
    function hold(key, down) {
      if (held.has(key) === down) return;
      if (down) held.add(key);
      else held.delete(key);
      window.dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { key, bubbles: true, cancelable: true })
      );
    }
    const heading = (d) => track.path3.table[Math.max(0, Math.min(track.length, Math.round(d)))].h;
    window.drive = (ticks) => {
      for (let i = 0; i < ticks && race.mode === 'race'; i++) {
        if (race.wreck) throw Error('Crashed on Copper Pass at ' + race.p.d);
        const p = race.p;
        if (i % 4 === 0) {
          const bend = heading(p.d + Math.max(5, p.speed * 0.53)) - heading(p.d);
          const target = bend * 0.7 - Math.atan2(p.x * 0.85 + 0.16 * p.vx, Math.max(6, p.speed * 0.6));
          // Like a rider, start picking the bike up before the corner is finished.
          const turn = target - p.heading - 0.14 * p.spinRate - 0.012 * p.side + 0.5 * p.lean;
          const speed = 23 - Math.min(7, Math.abs(bend) * 24);
          hold('a', turn < -0.025);
          hold('d', turn > 0.025);
          hold('Shift', p.speed < speed);
          hold('s', p.speed > speed + 3 && p.grounded);
        }
        update(1 / 120);
      }
      return { mode: race.mode, d: race.p.d };
    };
  });
  let step;
  for (const ticks of [120, 240, 840, 1800, 1800, 1200, 1200, 1200, 1200, 1200, 1200, 1200]) {
    step = await page.evaluate((n) => drive(n), ticks);
    if (step.mode === 'finished') break;
    assert.ok(step.d > 0);
    const { gaps, glError } = await page.evaluate(inspectRider);
    assert.equal(gaps.length, 5);
    assert.equal(glError, 0);
  }
  assert.equal(step.mode, 'finished');
  assert.ok(step.d >= 1000);
  assertClean();
});
test('the edition builder accepts ordinary editor exports and optional rider and vehicle colours', () => {
  assert.deepEqual(editionFor(originalCourse).course, originalCourse);
  const edition = editionFor({ ...sample, bike: { paint: '#AB12cd' } });
  assert.equal(edition.bike.paint, 'ab12cd');
  assert.deepEqual(edition.rider, sample.rider);
  assert.deepEqual(edition.course, sample.course);
  assert.deepEqual(edition.traffic, sample.traffic);
});
test('invalid editions fail before the game is bundled', () => {
  for (const [key, value] of [
    ['version', 0],
    ['bike', { paint: 'f09' }],
    ['rider', { name: '<markup>' }],
    ['traffic', ['fff']],
    [
      'course',
      {
        ...sample.course,
        path: [
          [0, 1],
          [0, 1],
        ],
      },
    ],
    ['course', { ...sample.course, items: [{ kind: 'car', x: 0, d: 120, speed: 400, style: 3 }] }],
    ['course', { ...sample.course, items: [{ kind: 'jump', d: 150, height: 2, width: 7, extra: 'x' }] }],
    ['course', { ...sample.course, city: true }],
    ['script', 'x'],
  ])
    assert.throws(() => editionFor({ ...sample, [key]: value }), Error, key);
});

test('the CPU renderer also keeps the Copper Pass rider together on a bend', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 540,
    height: 310,
    phone: true,
  });
  await page.evaluate(async () => {
    // The fallback is selected when a device lacks the vertex inputs to skin
    // on the GPU. Keep the real WebGL context and all of its drawing calls.
    const get = WebGLRenderingContext.prototype.getParameter;
    WebGLRenderingContext.prototype.getParameter = function (id) {
      return id === this.MAX_VERTEX_ATTRIBS ? 8 : get.apply(this, arguments);
    };
    await menuTest.launch('custom');
  });
  await page.keyboard.down('Shift');
  for (const ticks of [180, 550]) {
    await page.evaluate((n) => {
      for (let i = 0; i < n; i++) playtest.update(1 / 120);
    }, ticks);
    const result = await page.evaluate(inspectRider);
    assert.equal(result.skinning, 'cpu');
    assert.equal(result.glError, 0);
  }
  await page.keyboard.up('Shift');
  assert.ok(await page.evaluate(() => playtest.race.p.d > 95 && !playtest.race.wreck));
  assertClean();
});
