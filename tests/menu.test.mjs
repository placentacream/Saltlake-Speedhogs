import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';
import { readFile } from 'node:fs/promises';
import { documentFor } from '../tools/build.mjs';

const click = (page, selector) =>
  page.evaluate((selector) => document.querySelector(selector).click(), selector);
const mode = (page) => page.evaluate(() => playtest.race.mode);
const focused = (page) => page.evaluate(() => document.activeElement.id);
const phase = (page) => page.evaluate(() => document.getElementById('arcade').dataset.phase);

test('keyboard skip, controls, options, race, pause and fresh start', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), { manual: true });
  const press = (key) => page.keyboard.press(key);
  assert.equal(await phase(page), 'intro');
  await press('Enter');
  assert.equal(await phase(page), 'home');
  assert.equal(await page.locator('#courses').isVisible(), false);
  await press('ArrowDown');
  await press('ArrowDown');
  await press('ArrowDown');
  await press('ArrowDown');
  await press('Enter');
  assert.equal(await page.locator('#controls').isVisible(), true);
  await press('ArrowRight');
  assert.equal(await page.locator('[data-tab=walk]').getAttribute('aria-pressed'), 'true');
  await press('Escape');
  await press('ArrowDown');
  await press('Enter');
  await press('Enter'); // steering
  await press('ArrowDown');
  await press('Enter'); // motion
  assert.equal(await phase(page), 'static');
  // Simulate returning from a build that saved a mute preference.
  await page.evaluate(() => {
    const key = 'speedhogs.options.1';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), sound: false }));
  });
  await page.reload();
  assert.equal(await phase(page), 'static');
  assert.equal(await page.locator('[data-setting=sound], #speaker, #musicStart').count(), 0);
  await press('Enter');
  assert.equal(await page.locator('#courses').isVisible(), true);
  await press('ArrowRight');
  await press('ArrowRight');
  await press('Enter');
  await page.evaluate(() => window.menuTest.engine());
  assert.equal(await mode(page), 'race');
  const initial = () =>
    page.evaluate(() => {
      const { race, track } = playtest;
      return [
        track.course.name,
        race.p.d,
        race.p.speed,
        race.elapsed,
        race.rivals.length,
        race.sound,
        race.leanMode,
      ];
    });
  assert.deepEqual(await initial(), ['Hill Country', 0, 0, 0, 5, true, false]);
  await press('Escape');
  assert.equal(await mode(page), 'paused');
  assert.equal(await focused(page), 'start');
  await press('Tab');
  assert.equal(await focused(page), 'restartRace');
  await press('ArrowDown');
  assert.equal(await focused(page), 'pauseControls');
  await press('Enter');
  assert.equal(await page.locator('#controls').isVisible(), true);
  await press('Escape');
  assert.equal(await focused(page), 'pauseControls');
  assert.equal(await mode(page), 'paused');
  await press('Escape');
  assert.equal(await mode(page), 'race');
  await press('r');
  assert.equal(await page.evaluate(() => playtest.race.elapsed), 3);
  await page.evaluate(() => {
    const { race } = playtest;
    Object.assign(race.p, { d: 500, health: 45, nitro: 11 });
    race.rivals[0].d = 700;
  });
  await press('p');
  await press('ArrowUp');
  assert.equal(await focused(page), 'physicsAB');
  await press('s');
  await press('ArrowDown');
  assert.equal(await focused(page), 'restartRace');
  await press('Enter');
  assert.equal(await mode(page), 'race');
  assert.deepEqual(await initial(), ['Hill Country', 0, 0, 0, 5, true, false]);
  assert.deepEqual(
    await page.evaluate(() => {
      const { p, rivals } = playtest.race;
      return [p.health, p.nitro, rivals[0].d];
    }),
    [100, 100, 8]
  );
  await press('p');
  await click(page, '#toTitle');
  assert.equal(await phase(page), 'static');
  assert.equal(await mode(page), 'menu');
  await press('Enter');
  await press('ArrowRight');
  await press('Enter');
  assert.deepEqual(await initial(), ['City Circuit', 0, 0, 0, 5, true, false]);
  assertClean();
});

test('directions navigate from the intro through the garage, free mode and pause with a controller', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 568,
    height: 320,
  });
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'freeMenu');
  await page.evaluate(async () => {
    await menuTest.engine();
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    const axes = [0, 0, 0, 0];
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => [{ index: 0, buttons, axes, connected: true }],
    });
    window.padPress = (button) => {
      if (button === 'stickDown') axes[1] = 0.85;
      else buttons[button].pressed = true;
      for (let i = 0; i < 6; i++) playtest.pollController(1 / 60);
      axes[1] = 0;
      if (button !== 'stickDown') buttons[button].pressed = false;
      playtest.pollController(1 / 60);
    };
  });
  const pad = (button) => page.evaluate((button) => padPress(button), button);
  await pad(13); // Down
  await pad(0); // A
  assert.equal(await focused(page), 'bikeChoice');
  await pad(15);
  assert.equal(await page.locator('#bikeName').textContent(), 'Road Hog');
  await pad(14);
  assert.equal(await page.locator('#bikeName').textContent(), 'Club Stock');
  await pad(13);
  assert.equal(await focused(page), 'vehicleChoice');
  await pad(15);
  assert.equal(await page.locator('#vehicleChoice').inputValue(), 'car');
  await pad('stickDown');
  assert.equal(await focused(page), 'characterChoice');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#characterChoice').inputValue(), 'hog');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('#characterChoice').inputValue(), 'bunny');
  await page.keyboard.press('ArrowDown');
  assert.equal(await focused(page), 'buildRider');
  await pad(1); // B
  await pad(12);
  await pad(0);
  assert.equal(await mode(page), 'race');
  await pad(9); // Start
  assert.equal(await focused(page), 'start');
  assert.equal(await page.locator('#restartRace').textContent(), 'Restart jump');
  assert.ok(await page.locator('#overlay .panel').evaluate((el) => el.scrollHeight <= el.clientHeight));
  await pad(13);
  await pad(13);
  await pad(0);
  assert.equal(await page.locator('#controls').isVisible(), true);
  await pad(1);
  assert.equal(await focused(page), 'pauseControls');
  await pad(12);
  await page.evaluate(() => {
    playtest.race.elapsed = 10;
  });
  await pad(0);
  assert.deepEqual(
    await page.evaluate(() => {
      const { race } = playtest;
      return [
        race.mode,
        !!race.park,
        !!race.driven,
        race.elapsed,
        document.getElementById('characterChoice').value,
      ];
    }),
    ['race', true, true, 0, 'bunny']
  );
  await pad(9);
  await pad(1);
  assert.equal(await mode(page), 'race');
  assertClean();
});

test('racing, walking, editor cancel, section testing and race completion survive menu transitions', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
  });
  const press = (key) => page.keyboard.press(key);
  await press('e');
  await page.evaluate(() => menuTest.engine());
  assert.equal(await mode(page), 'editor');
  assert.equal(await page.locator('#viewport3 #game').count(), 1);
  await page.evaluate(() => window.stepFrame(performance.now()));
  await click(page, '#cancelEdit');
  assert.equal(await mode(page), 'menu');
  assert.equal(await page.locator('body > #game').count(), 1);
  await click(page, '#editMenu');
  await click(page, '#blankEd');
  await click(page, '#trySection');
  assert.equal(await mode(page), 'race');
  assert.equal(await page.evaluate(() => playtest.race.rivals.length), 0);
  await press('e');
  assert.equal(await mode(page), 'editor');
  await press('Escape');
  assert.equal(await mode(page), 'race');
  await press('Escape');
  await click(page, '#toTitle');
  await page.evaluate(() => menuTest.launch('city'));
  const step = () =>
    page.evaluate(() => {
      for (let i = 0; i < 60; i++) playtest.update(1 / 120);
      return !!playtest.race.foot;
    });
  await press('f');
  assert.equal(await step(), true);
  await press('f');
  assert.equal(await step(), false);
  // Respawn five metres before the line so the tyres, doll and vehicle
  // are in sync, then cross the finish under normal throttle.
  await page.evaluate(() => {
    playtest.race.p.d = playtest.track.length - 5;
  });
  await press('r');
  await page.keyboard.down('Shift');
  await page.evaluate(() => {
    for (let i = 0; i < 200 && playtest.race.mode === 'race'; i++) playtest.update(1 / 120);
  });
  await page.keyboard.up('Shift');
  // Main records the crossing, lets the racers roll to a stop and then
  // presents the podium. The result time must stay at the crossing.
  const timing = await page.evaluate(() => {
    const { race, update, render } = playtest;
    const time = race.finishRun?.time;
    for (let i = 0; i < 1600 && race.mode === 'race'; i++) update(1 / 120);
    render(1 / 60);
    return [time, race.finishRun?.time, race.elapsed];
  });
  assert.equal(timing[0], timing[1]);
  assert.ok(timing[0] < timing[2]);
  assert.equal(await mode(page), 'finished');
  assert.equal(await page.locator('#awards').isVisible(), true);
  assert.match(await page.locator('#resultCourse').textContent(), /City Circuit/);
  assert.equal(await page.locator('#rostrum #game').count(), 1);
  assert.equal(await focused(page), 'again');
  await press('ArrowRight');
  assert.equal(await focused(page), 'raceMenu');
  await press('ArrowLeft');
  await press('Enter');
  assert.equal(await mode(page), 'race');
  assert.deepEqual(await page.evaluate(() => [playtest.race.p.d, playtest.race.p.health]), [0, 100]);
  assertClean();
});

test('the shipped single file works offline by touch with reduced motion', async (t) => {
  const html = await readFile('index.html', 'utf8');
  assert.ok(html === (await documentFor()), 'Run npm run build to update the distributable');
  const { page, assertClean } = await gamePage(await browserFor(t), {
    phone: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
    html,
  });
  assert.equal(await phase(page), 'static');
  assert.equal(await page.evaluate(() => !!window.playtest || !!window.menuTest), false);
  assert.equal(
    await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map((el) => el.id);
      return ids.length === new Set(ids).size;
    }),
    true
  );
  const tap = (selector) => page.locator(selector).tap({ timeout: 60000 });
  await tap('[data-go=controls]');
  assert.ok((await page.locator('#guide').textContent()).includes('Gas'));
  await tap('#backHome');
  await page.waitForFunction(() => document.getElementById('music').currentTime > 0);
  await tap('[data-go=courses]');
  await tap('[data-route=city]');
  await page.waitForSelector('body[data-view=play]');
  assert.equal(await page.locator('#sound').count(), 0);
  assert.equal(await page.locator('.touch .gas').isVisible(), true);
  await tap('#pause');
  await tap('#restartRace');
  assert.equal(await page.locator('#overlay').isVisible(), false);
  await tap('#pause');
  await tap('#toTitle');
  assert.equal(await phase(page), 'static');
  assert.equal(await page.locator('#choices').isVisible(), true);
  assertClean();
});

test('an unavailable WebGL context leaves a usable menu and explains why a race cannot start', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), { manual: true });
  await page.evaluate(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === 'webgl') return null;
      return getContext.call(this, kind, ...args);
    };
    stepFrame(0);
  });
  assert.equal(await phase(page), 'static');
  assert.equal(await page.locator('#choices').isVisible(), true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  assert.ok((await page.locator('#loadError').textContent()).includes('WebGL'));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#loadError').isVisible(), false);
  await click(page, '[data-go=controls]');
  assert.equal(await page.locator('#controls').isVisible(), true);
  assertClean();
});
