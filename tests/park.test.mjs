import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage, inspectRider } from './harness.mjs';
import { moonshot, hoops, parkHeight } from '../src/park/layout.js';
import { startTricks, observeTricks, trickReadout, trickSummary } from '../src/park/tricks.js';
const wrapAngle = (n) => Math.atan2(Math.sin(n), Math.cos(n));

function close(value, expected, tolerance = 1e-6) {
  assert.ok(Math.abs(value - expected) <= tolerance, value + ' differs from ' + expected);
}

test('spin judge only reads the bike, unwraps angles and cancels partial reversals', () => {
  let pitch = 170,
    yaw = -175;
  function pose() {
    return Object.freeze({
      pitch: wrapAngle((pitch * Math.PI) / 180),
      heading: wrapAngle((yaw * Math.PI) / 180),
    });
  }
  const score = startTricks(pose());
  function advance(frames, dp, dy) {
    for (let i = 0; i < frames; i++) {
      pitch += dp;
      yaw += dy;
      observeTricks(score, pose());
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
  advance(36, 10, 10);
  assert.equal(score.count, 4);
  assert.equal(trickSummary(score), '2 backflips · 1 right spin · 1 left spin');
});
test('ramp crest is part of the same rideable terrain as the approach and runout', () => {
  close(parkHeight(0, moonshot.start), 0);
  close(parkHeight(0, moonshot.lip), 64);
  close(parkHeight(0, moonshot.end), 0);
  // Slower garage builds can touch down just beyond the ramp's back face.
  for (const x of [-12, 0, 12]) {
    for (let d = moonshot.end; d < 440; d += 2) close(parkHeight(x, d), 0);
  }
});
test('the opening ramp and gates work with normal throttle on both physics settings and the supercar', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 720,
    height: 400,
    reducedMotion: 'reduce',
  });
  await page.evaluate(() => menuTest.engine());
  for (const [vehicle, legacy] of [
    ['bike', false],
    ['bike', true],
    ['car', false],
  ]) {
    const landed = await page.evaluate(
      async ({ vehicle, legacy }) => {
        document.getElementById('vehicleChoice').value = vehicle;
        const { race, update, raceCamera, contactHeight } = playtest;
        race.legacyPhysics = legacy;
        race.physicsVariant = legacy ? 0 : 2;
        await menuTest.launch('free');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
        let apex = 0;
        for (let i = 0; i < 2100 && !race.park.last; i++) {
          update(1 / 120);
          apex = Math.max(apex, race.p.alt);
          // Both vehicles must stay in frame through approach, launch and descent,
          // even after a frame stalls. The camera must also clear the ramp.
          if (i % 6 === 0) {
            const { eye, target } = raceCamera(1 / 20);
            const { p } = race;
            if (
              !eye.every(Number.isFinite) ||
              !(eye[1] > contactHeight(eye[0], -eye[2], eye[1])) ||
              !(Math.hypot(target[0] - p.x, target[1] - p.alt - 1, target[2] + p.d) < 0.5)
            ) {
              throw Error(vehicle + ' camera lost its target at ' + p.d + ' m');
            }
          }
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
        const { park, p } = race;
        return {
          apex,
          gates: park.last?.gates,
          metres: park.last?.meters,
          time: park.last?.time,
          car: !!race.driven,
          wreck: !!race.wreck,
          health: p.health,
          d: p.d,
        };
      },
      { vehicle, legacy }
    );
    assert.equal(landed.car, vehicle === 'car');
    assert.equal(landed.wreck, false);
    assert.ok(landed.health > 0);
    // The clear centre lane lets A land on the floor instead of the
    // old 13 m obstacle at 268 m. C and the car already cleared it.
    const [peak, distance, seconds] =
      vehicle === 'car' ? [111, 269, 7.83] : legacy ? [80, 115, 5.82] : [94, 187, 6.83];
    assert.ok(Math.abs(landed.apex - peak) < 1, JSON.stringify(landed));
    assert.ok(Math.abs(landed.metres - distance) < 1.5, JSON.stringify(landed));
    assert.ok(Math.abs(landed.time - seconds) < 0.1, JSON.stringify(landed));
    assert.ok(Math.abs(landed.d - moonshot.lip - distance) < 2, JSON.stringify(landed));
    assert.equal(landed.gates, hoops.length, JSON.stringify(landed));
  }
  assertClean();
});

test('an obstacle far under a flying bike cannot change its wheel speed or pitch', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 640,
    height: 360,
  });
  const result = await page.evaluate(async () => {
    await menuTest.engine();
    const { race, track, update } = playtest;
    async function flight(ground) {
      await menuTest.launch('free');
      const p = race.p,
        park = track.course.heightAt;
      dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
      const samples = [];
      try {
        for (let i = 0; i < 1800 && p.d < 180; i++) update(1 / 120);
        track.course.heightAt = ground;
        for (let i = 0; i < 360; i++) {
          update(1 / 120);
          if (p.grounded || p.alt - ground(p.x, p.d) < 30) throw Error('Expected free flight');
          samples.push([p.speed, p.vy, p.pitch, p.pitchRate, p.rearOmega, window.startupDrive.drive]);
        }
      } finally {
        track.course.heightAt = park;
        dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
      }
      return samples;
    }
    const flat = await flight(() => 0);
    const rolling = await flight((x, d) => 7 * Math.sin((d - 220) / 6));
    const i = flat.findIndex((row, i) => row.some((n, j) => n !== rolling[i][j]));
    return { i, flat: flat[i], rolling: rolling[i] };
  });
  assert.equal(result.i, -1, JSON.stringify(result));
  assertClean();
});

test('the same controls drive the same bike on identical terrain, including pitch, spin, nitro, braking and landing', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 640,
    height: 360,
  });
  const result = await page.evaluate(async () => {
    await menuTest.engine();
    const { track, race, update } = playtest;
    race.physicsVariant = 2; // Compare the original Carve trajectory on both courses.
    let surface;
    async function run(route) {
      let seed = 11;
      Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
      await menuTest.launch(route);
      if (route === 'free') surface = track.course.heightAt;
      else track.course.heightAt = surface;
      const send = (key, down = true) =>
        window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
      const { p } = race;
      const samples = [];
      const step = (n) => {
        for (let i = 0; i < n; i++) {
          update(1 / 120);
          if (i % 12 === 0)
            samples.push([
              p.d,
              p.x,
              p.speed,
              p.side,
              p.alt,
              p.vy,
              p.heading,
              p.spinRate,
              p.pitch,
              p.pitchRate,
              p.nitro,
              p.frontOmega,
              p.rearOmega,
              p.grounded,
              p.health,
              !!race.wreck,
            ]);
        }
      };
      send(' ');
      step(80);
      send(' ', false);
      send('w');
      step(60);
      send('w', false);
      const rest = [p.grounded, p.d, p.alt];
      send('Shift');
      step(980);
      const launch = p.grounded;
      send('d');
      send('s');
      step(150);
      send('d', false);
      send('s', false);
      step(38);
      const spin = race.park?.air?.tricks;
      const trick = spin && [spin.yaw.degrees, spin.pitch.degrees, spin.count];
      step(635);
      send('Shift', false);
      send('n');
      step(66);
      send('n', false);
      send('s');
      step(80);
      send('s', false);
      if (route === 'pad') delete track.course.heightAt;
      return { samples, rest, launch, trick };
    }
    const free = await run('free'),
      normal = await run('pad');
    const mismatch = free.samples.findIndex((sample, i) => sample.some((v, j) => v !== normal.samples[i][j]));
    return {
      rest: free.rest,
      launch: free.launch,
      trick: free.trick,
      mismatch,
      free: free.samples[mismatch],
      pad: normal.samples[mismatch],
    };
  });
  assert.equal(result.mismatch, -1, JSON.stringify(result));
  assert.equal(result.rest[0], true);
  close(result.rest[1], 0, 0.05);
  close(result.rest[2], 0, 0.1);
  assert.equal(result.launch, false);
  assert.ok(result.trick[0] > 360 && result.trick[1] > 360 && result.trick[2] >= 2, JSON.stringify(result));
  assertClean();
});

async function simulate(page, steps) {
  await page.evaluate((n) => {
    const { race, update } = playtest;
    for (let i = 0; i < n; i++) update(1 / 120);
    race.frame = 0;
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
  // The 187 m personal best below is the Carve reference jump.
  await click('physicsRide');
  await click('physicsRide');
  assert.equal(await page.evaluate(() => playtest.race.physicsVariant), 2);
  await page.keyboard.down('Shift');
  await simulate(page, 980);
  await page.keyboard.up('Shift');
  await page.keyboard.down('w');
  await page.keyboard.down('a');
  await simulate(page, 75);
  for (const k of ['w', 'a']) await page.keyboard.up(k);
  assert.match(await page.locator('#parkTrick').textContent(), /Front\s\d+° \+ Left\s\d+°/);
  assert.equal((await page.evaluate(inspectRider)).glError, 0);
  await press('Escape');
  await click('pauseControls');
  assert.equal(await page.locator('[data-tab=ride]').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('[data-tab=park]').count(), 0);
  await press('Escape');
  await press('Escape');
  await press('r');
  assert.deepEqual(
    await page.evaluate(() => [playtest.race.p.d, playtest.race.park.air, playtest.race.elapsed]),
    [0, null, 0]
  );
  await page.keyboard.down('Shift');
  await simulate(page, 1780);
  await page.keyboard.up('Shift');
  assert.match(await page.locator('#parkLabel').textContent(), /3 rings/);
  const best = await page.locator('#parkBest').textContent();
  assert.ok(parseInt(best) > 175, best);
  assert.equal(await page.locator('#prompt').isVisible(), false);
  await press('Escape');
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
  assert.equal(await page.locator('#parkBest').textContent(), best);
  assertClean();
});

test('the Free Mode link accepts two-finger input using ordinary race buttons', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    phone: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
    search: '?mode=free',
  });
  await page.waitForFunction(() => document.body.hasAttribute('data-park'), null, { polling: 100 });
  // Exercise the original Carve two-finger rotation trace.
  await page.evaluate(() => {
    document.getElementById('physicsRide').click();
    document.getElementById('physicsRide').click();
  });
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
  const labels = () => page.locator('.touch [data-k]').allTextContents();
  const original = await labels();
  assert.equal(await button('shift').isVisible(), true);
  await touch('shift');
  await simulate(page, 980);
  await touch();
  await touch('s', 'd');
  await simulate(page, 40);
  await touch();
  const [pitch, yaw] = await page.evaluate(() => {
    const { pitch, yaw } = playtest.race.park.air.tricks;
    return [pitch.degrees, yaw.degrees];
  });
  assert.ok(pitch > 20 && yaw > 20, JSON.stringify({ pitch, yaw }));
  assert.deepEqual(await labels(), original);
  const r = await page.locator('#resetRoad').boundingBox();
  await page.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2);
  assert.equal(await page.evaluate(() => playtest.race.p.d), 0);
  await page.evaluate(() => menuTest.launch('city'));
  assert.deepEqual(await labels(), original);
  assertClean();
});
