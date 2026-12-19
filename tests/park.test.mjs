import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage, inspectRider } from './harness.mjs';
import { moonshot, hoops, parkHeight } from '../src/park/layout.js';
import { newSession, ridePark, spawn } from '../src/park/ride.js';
import { startTricks, observeTricks, trickReadout, trickSummary } from '../src/park/tricks.js';
import { wrapAngle } from '../src/physics/rotation.js';

function close(value, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(value - expected) <= tolerance, value + ' differs from ' + expected);
}

function ride(dt = 1 / 120) {
  const bike = {},
    park = newSession();
  spawn(bike, park);
  function step(n, ...inputs) {
    const keys = new Set(inputs);
    for (let i = 0; i < n; i++) ridePark(bike, park, keys, dt);
  }
  return { bike, park, step };
}

test('spin judge only reads the bike, unwraps angles and cancels partial reversals', () => {
  let pitch = 170,
    yaw = -175;
  function pose(noHands = 0) {
    return Object.freeze({
      pitch: wrapAngle((pitch * Math.PI) / 180),
      heading: wrapAngle((yaw * Math.PI) / 180),
      noHands,
    });
  }
  const score = startTricks(pose());
  function advance(frames, dp, dy, hands) {
    for (let i = 0; i < frames; i++) {
      pitch += dp;
      yaw += dy;
      observeTricks(score, pose(hands));
    }
  }
  advance(1, 20, -20);
  close(score.pitch.degrees, 20);
  close(score.yaw.degrees, -20);
  for (let i = 0; i < 20; i++) {
    advance(16, 10, -10);
    advance(16, -10, 10);
  }
  assert.equal(score.count, 0);
  advance(33, 10, -10);
  assert.equal(score.count, 0);
  advance(1, 10, -10);
  assert.equal(score.count, 2);
  assert.equal(trickReadout(score), 'Back 360° + Left 360°');
  advance(36, 10, 10, 1);
  assert.equal(score.count, 5);
  assert.equal(trickSummary(score), '2 backflips · 1 right spin · 1 left spin · 1 no-hander');
  advance(120, 0, 0, 1);
  assert.equal(score.hands, 1);
  advance(1, 0, 0, 0);
  advance(1, 0, 0, 1);
  assert.equal(score.hands, 2);
});

test('tapping two axes keeps a partial rotation, with inertia and no auto-completion', () => {
  const { step, bike, park } = ride();
  step(480, 'shift');
  const { tricks } = park.air;
  step(13, 's', 'd');
  assert.ok(bike.pitchRate > 2 && bike.spinRate > 2);
  assert.ok(tricks.yaw.degrees > 5 && tricks.yaw.degrees < 15);
  step(210);
  close(tricks.pitch.degrees, 41, 2);
  close(tricks.yaw.degrees, 40, 2);
  const { pitch, heading } = bike;
  step(300);
  close(bike.pitch, pitch, 0.001);
  close(bike.heading, heading, 0.001);
  assert.equal(tricks.count, 0);
  assert.match(trickReadout(tricks), /Back 4\d° \+ Right 4\d°/);
  assert.equal(trickSummary(tricks), '');
});

test('a tap within a slow frame applies only the measured time, and pause clears it', () => {
  const actual = ride(),
    reference = ride();
  actual.step(480, 'shift');
  reference.step(480, 'shift');
  const { controls } = actual.park.air;
  controls.press('d', 1000);
  controls.press('w', 1000);
  controls.release('d', 1025);
  controls.release('w', 1025);
  actual.step(183);
  reference.step(3, 'd', 'w'); // exactly 25 ms
  reference.step(180);
  close(actual.bike.heading, reference.bike.heading);
  close(actual.bike.pitch, reference.bike.pitch);
  const turn = actual.park.air.tricks.yaw.degrees;
  assert.ok(turn > 9 && turn < 10);
  controls.press('a', 2000);
  controls.release('a', 2010);
  actual.step(180);
  close(actual.park.air.tricks.yaw.degrees, turn * 0.6, 0.02);
  controls.press('a', 3000);
  controls.release('a', 3050);
  controls.clear();
  actual.step(180);
  close(actual.park.air.tricks.yaw.degrees, turn * 0.6, 0.02);
  assert.equal(actual.park.air.tricks.count, 0);
});

test('countersteering reverses both rotations midway through a turn', () => {
  const { step, bike, park } = ride();
  step(480, 'shift');
  step(52, 'arrowdown', 'arrowright');
  assert.ok(bike.pitchRate > 5 && bike.spinRate > 5);
  step(52, 'arrowup', 'arrowleft');
  assert.ok(bike.pitchRate < -4 && bike.spinRate < -4);
  step(180);
  const { tricks } = park.air;
  assert.equal(tricks.count, 0);
  close(tricks.pitch.degrees, 0, 2);
  close(tricks.yaw.degrees, 30, 2);
});

test('continuous compound rotations leave the flight path and ring checks alone', () => {
  const { step, bike, park } = ride();
  const reference = ride();
  step(480, 'shift');
  step(480, 's', 'a');
  const { tricks } = park.air;
  assert.equal(tricks.pitch.positive, 3);
  assert.equal(tricks.yaw.negative, 3);
  step(450, 's', 'a');
  assert.equal(tricks.count, 14);
  assert.equal(trickSummary(tricks), '7 backflips · 7 left spins');
  reference.step(1410, 'shift');
  for (const key of ['x', 'd', 'alt', 'vy']) close(bike[key], reference.bike[key]);
  assert.equal(park.air.gates, hoops.length);
  step(150);
  assert.equal(park.last.tricks, tricks);
  // The pitch stops just shy of an eighth flip. Yaw passes 2880 degrees.
  assert.ok(tricks.pitch.degrees < 2880 && tricks.yaw.degrees < -2880);
  assert.equal(tricks.count, 15);
  assert.ok(bike.grounded);
  const best = park.best;
  spawn(bike, park);
  assert.equal(park.best, best);
  assert.equal(park.last, null);
  assert.equal(park.air, null);
  for (const key of ['pitch', 'heading', 'spinRate', 'pitchRate', 'speed', 'side'])
    assert.equal(bike[key], 0);
});

test('a spin started just before touchdown changes the landing and carries lateral momentum', () => {
  const { step, bike, park } = ride();
  step(480, 'shift');
  step(1038);
  step(25, 'd');
  assert.ok(!bike.grounded && bike.spinRate > 4);
  const heading = bike.heading;
  step(15);
  assert.ok(bike.grounded && bike.heading > heading && bike.side < -10);
  assert.equal(park.last.tricks.count, 0);
  assert.ok(park.last.tricks.yaw.degrees > 30 && park.last.tricks.yaw.degrees < 60);
});

test('the opening jump reaches all rings across display refresh rates, then riding continues', () => {
  assert.equal(parkHeight(0, moonshot.lip), moonshot.height);
  for (const hz of [30, 60, 90, 120, 144, 240]) {
    const rate = hz * Math.ceil(120 / hz);
    const { step, bike, park } = ride(1 / rate);
    step(14 * rate, 'shift');
    assert.equal(park.last.gates, hoops.length);
    close(park.last.peak, 141, 0.5);
    close(park.last.meters, 253.5, 0.5);
    close(park.last.time, 9.37, 0.02);
    assert.equal(park.last.tricks.count, 0);
    assert.ok(bike.grounded);
    step(4 * rate, 'shift');
    assert.ok(bike.d > 470 && park.air);
  }
});

test('a standing hop allows the same two-axis control at different frame rates', () => {
  for (const hz of [30, 60, 90, 120, 144, 240]) {
    const rate = hz * Math.ceil(120 / hz);
    const { step, bike, park } = ride(1 / rate);
    step(1, ' ');
    step(Math.ceil(1.2 * rate) - 1, 'a', 's');
    step(rate / 2);
    assert.ok(bike.grounded);
    close(park.last.meters, 0);
    close(park.last.tricks.pitch.degrees, 425, 1);
    close(park.last.tricks.yaw.degrees, -428, 1);
    assert.equal(trickSummary(park.last.tricks), '1 backflip · 1 left spin');
  }
});

async function simulate(page, steps) {
  await page.evaluate((n) => {
    const { race, update } = playtest;
    for (let i = 0; i < n; i++) update(1 / 120);
    race.lastTime = 1000;
    stepFrame(1001);
  }, steps);
}

test('keyboard play from the title through a compound stunt, pause, restart and a normal race', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    width: 800,
    height: 450,
    manual: true,
    reducedMotion: 'reduce',
  });
  const click = (id) => page.evaluate((id) => document.getElementById(id).click(), id);
  const press = (key) => page.keyboard.press(key);
  await click('speaker');
  await press('ArrowDown');
  await press('Enter');
  await page.evaluate(() => menuTest.engine());
  assert.deepEqual(
    await page.evaluate(() => {
      const { race, track } = playtest;
      return [track.course.name, race.mode, race.rivals.length, race.traffic.length, race.p.d];
    }),
    ['Skyline Airpark', 'race', 0, 0, 0]
  );
  await page.keyboard.down('Shift');
  await simulate(page, 480);
  await page.keyboard.up('Shift');
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  await page.keyboard.down('Space');
  await simulate(page, 145);
  for (const k of ['w', 'a', 'Space']) await page.keyboard.up(k);
  assert.match(await page.locator('#parkTrick').textContent(), /Front\s3\d\d° \+ Left\s3\d\d° \+ No-hander/);
  assert.match(await page.locator('#parkLabel').textContent(), /3 tricks/);
  assert.equal((await page.evaluate(inspectRider)).glError, 0);
  await press('Escape');
  await click('pauseControls');
  assert.equal(await page.locator('[data-tab=park]').getAttribute('aria-pressed'), 'true');
  await press('Escape');
  await press('Escape');
  assert.equal(await page.evaluate(() => playtest.race.mode), 'race');
  await simulate(page, 940);
  assert.match(await page.locator('#parkDetails').textContent(), /1 front flip · 1 left spin · 1 no-hander/);
  const elapsed = await page.evaluate(() => playtest.race.elapsed);
  await press('r');
  assert.deepEqual(
    await page.evaluate(() => {
      const { race } = playtest;
      return [race.elapsed, race.park.air, race.p.pitch, race.p.heading, race.p.d];
    }),
    [elapsed, null, 0, 0, 0]
  );
  assert.equal(await page.locator('#parkCall').isVisible(), false);
  assert.equal(await page.locator('#parkBest').textContent(), '254 m');
  await press('p');
  await click('toTitle');
  await press('Enter');
  await press('Enter');
  assert.deepEqual(
    await page.evaluate(() => {
      const { race, track } = playtest;
      return [track.course.name, race.mode, race.park, document.body.hasAttribute('data-park'), race.p.d];
    }),
    ['Copper Pass', 'race', null, false, 0]
  );
  assert.equal(await page.locator('.touch [data-k="w"]').textContent(), 'NOSE ↓');
  assert.equal(await page.locator('.touch [data-k=" "]').textContent(), 'VAULT');
  assert.equal((await page.evaluate(inspectRider)).glError, 0);
  await press('p');
  await click('toTitle');
  await click('freeMenu');
  assert.equal(await page.locator('#parkBest').textContent(), '254 m');
  assertClean();
});

test('the Free Mode link accepts two-finger input and restores the ground controls', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    phone: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
    search: '?mode=free',
  });
  await page.waitForFunction(() => document.body.hasAttribute('data-park'), null, { polling: 100 });
  await page.evaluate(() => document.getElementById('sound').click());
  const button = (k) => page.locator('.touch [data-k="' + k + '"]');
  const cdp = await page.context().newCDPSession(page);
  async function touch(...keys) {
    const points = [];
    for (const k of keys) {
      const { x, y, width, height } = await button(k).boundingBox();
      points.push({ x: x + width / 2, y: y + height / 2, id: points.length + 1 });
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: points.length ? 'touchStart' : 'touchEnd',
      touchPoints: points,
    });
  }
  assert.equal(await button('w').isVisible(), false);
  assert.equal(await button('shift').isVisible(), true);
  assert.equal(await page.locator('#speed').isVisible(), true);
  await touch('shift');
  await simulate(page, 480);
  await touch();
  assert.equal(await button('w').isVisible(), true);
  assert.equal(await button('s').textContent(), 'BACK');
  await touch('s', 'd');
  await simulate(page, 13);
  await touch();
  await simulate(page, 210);
  assert.match(await page.locator('#parkTrick').textContent(), /Back\s4\d° \+ Right\s4\d°/);
  assert.equal(await page.evaluate(() => playtest.race.park.air.tricks.count), 0);
  // An entire press and release can occur before the next animation frame.
  await page.keyboard.press('a', { delay: 25 });
  await simulate(page, 180);
  const adjusted = await page.evaluate(() => playtest.race.park.air.tricks.yaw.degrees);
  assert.ok(adjusted > 18 && adjusted < 38);
  assert.match(await page.locator('#parkTrick').textContent(), /Right\s[23]\d°/);
  const r = await page.locator('#resetJump').boundingBox();
  await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  assert.equal(await button('w').isVisible(), false);
  assert.equal(await button('s').textContent(), 'BRAKE');
  assert.equal(await page.evaluate(() => playtest.race.p.d), 0);
  assertClean();
});
