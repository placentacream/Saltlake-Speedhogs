import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

test('the garage saves a rider and keeps the chosen vehicle when leaving the live menu', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 800,
    height: 500,
  });
  await page.evaluate(async () => {
    menuTest.title.start(false);
    stepFrame(0);
    await menuTest.engine();
    stepFrame(100);
    document.querySelector('[data-go=garage]').click();
  });
  const click = (selector) => page.evaluate((s) => document.querySelector(s).click(), selector);
  await page.selectOption('#vehicleChoice', 'car');
  await click('#buildRider');
  const preview = await page.evaluate(() => {
    const height = document.querySelector('#riderFields [name=height]');
    height.value = 115;
    height.dispatchEvent(new Event('input'));
    stepFrame(200);
    const canvas = document.getElementById('riderPreview');
    return [canvas.toDataURL().length, document.getElementById('riderStatus').textContent];
  });
  assert.ok(preview[0] > 5000);
  assert.doesNotMatch(preview[1], /unavailable/i);
  await click('#saveRider');
  await page.waitForFunction(() => !document.getElementById('riderLab').open, null, { polling: 50 });
  assert.deepEqual(
    await page.evaluate(() => [
      JSON.parse(localStorage.getItem('speedhogs.rider.v1')).height,
      document.getElementById('characterChoice').value,
    ]),
    [115, 'custom']
  );
  await page.evaluate(() => {
    playtest.demoTest.roll(2);
    stepFrame(320);
  });
  assert.equal(await page.evaluate(() => !!playtest.race.driven), false);
  await click('#garageCourses');
  await click('[data-route=emerald]');
  const run = await page.evaluate(() => {
    const { race, track, update, render } = playtest;
    for (let i = 0; i < 30; i++) update(1 / 120);
    render(1 / 60);
    return [
      track.course.name,
      race.driven?.style,
      !!race.parkedBike,
      document.getElementById('characterChoice').value,
      document.getElementById('game').getContext('webgl').getError(),
    ];
  });
  assert.deepEqual(run, ['Emerald Pass', 4, true, 'custom', 0]);
  await page.keyboard.press('Escape');
  await click('#toTitle');
  assert.equal(
    await page.evaluate(() => document.body.matches('.walking,.driving,.supercar,.ejected')),
    false
  );
  await click('[data-go=garage]');
  await page.selectOption('#vehicleChoice', 'bike');
  await click('#garage [data-route=free]');
  assert.deepEqual(
    await page.evaluate(() => {
      const { race, render } = playtest;
      render(1 / 60);
      return [
        !!race.park,
        !!race.driven,
        document.getElementById('characterChoice').value,
        document.getElementById('game').getContext('webgl').getError(),
      ];
    }),
    [true, false, 'custom', 0]
  );
  assertClean();
});

test('the handling comparison link starts a clean Drift Pad session in Flow', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 568,
    height: 320,
    phone: true,
    search: '?mode=pad',
  });
  await page.waitForFunction(() => window.playtest?.race.mode === 'race', null, { polling: 100 });
  assert.deepEqual(
    await page.evaluate(() => {
      const { track, race } = playtest;
      return [track.course.name, race.physicsVariant, race.rivals.length, race.p.speed];
    }),
    ['Drift Pad', 3, 0, 0]
  );
  assertClean();
});

test('Flow resets beside a pile-up or behind a blocked road, with a clear run out', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
    reducedMotion: 'reduce',
  });
  const runs = await page.evaluate(async () => {
    const result = [];
    const key = (name, down) =>
      dispatchEvent(
        new KeyboardEvent(down ? 'keydown' : 'keyup', { key: name, bubbles: true, cancelable: true })
      );
    for (const [id, at] of [
      ['city', 285],
      ['emerald', 2000],
      ['emerald', 2161],
    ]) {
      await menuTest.launch(id);
      const { race, update, center } = playtest;
      const parked = race.traffic.find((t) => t.parked);
      race.rivals = [];
      function reset(lanes) {
        race.p.d = at;
        race.traffic = lanes.map((x) => ({ ...parked, d: at, x, X: center(at) + x, lane: x }));
        key('r', true);
        key('r', false);
        return { x: race.p.x, d: race.p.d };
      }
      const full = reset([-3.6, 0, 3.6]);
      const single = reset([0]);
      key('Shift', true);
      for (let i = 0; i < 165; i++) update(1 / 120);
      key('Shift', false);
      result.push({ at, full, single, d: race.p.d, wreck: !!race.wreck });
    }
    return result;
  });
  for (const row of runs) {
    const { at, full, single, d, wreck } = row;
    assert.ok(full.d < at - 8, JSON.stringify(row));
    if (at === 2161) {
      // The silverback starts at 2180 and can close a 19 m gap before the bike gets moving.
      assert.ok(2180 - single.d >= 44, JSON.stringify(row));
    } else {
      assert.ok(single.d === at && Math.abs(single.x) > 3, JSON.stringify(row));
    }
    assert.ok(!wreck && d > single.d + 5, JSON.stringify(row));
  }
  assertClean();
});

test('a City reset costs time without skipping the helicopter warning', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
    reducedMotion: 'reduce',
  });
  const result = await page.evaluate(async () => {
    await menuTest.launch('city');
    const { race, update, targetHelicopter } = playtest;
    race.p.d = 3260; // The last pursuit always starts at 3200.
    race.rivals = [];
    race.traffic = [];
    function reset() {
      for (const type of ['keydown', 'keyup']) dispatchEvent(new KeyboardEvent(type, { key: 'r' }));
    }
    reset();
    update(1 / 120);
    let helicopter;
    targetHelicopter((pos, radius, kind, h) => {
      helicopter = h;
    });
    const before = race.elapsed;
    reset();
    const penalty = race.elapsed - before;
    for (let i = 0; i < 120; i++) update(1 / 120);
    const first = { healthy: race.p.health === 100, aim: !!helicopter.aim, flash: !!helicopter.flash };
    for (let i = 0; i < 230; i++) update(1 / 120);
    return { penalty, first, acquired: !!helicopter.aim };
  });
  assert.ok(Math.abs(result.penalty - 3) < 1e-6);
  assert.deepEqual(result.first, { healthy: true, aim: false, flash: false });
  assert.equal(result.acquired, true);
  assertClean();
});

test('test spawns, debug instruments, weapon keys, four physics options, gamepad and drift pad remain accessible', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 720,
    height: 400,
    reducedMotion: 'reduce',
  });
  await page.evaluate(async () => {
    await menuTest.launch('physics');
    stepFrame(performance.now());
  });
  assert.equal(await page.locator('#physicsDebug').isVisible(), true);
  await page.keyboard.press('p');
  assert.equal(await page.locator('#physicsDebug').isVisible(), false);
  for (const key of ['Shift+6', 'Shift+7', '8', '9']) await page.keyboard.press(key);
  const counts = () => page.evaluate(() => [playtest.race.traffic.length, playtest.race.rivals.length]);
  assert.deepEqual(await counts(), [2, 2]);
  await page.keyboard.press('0');
  assert.deepEqual(await counts(), [0, 0]);
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.getElementById('physicsAB').click());
  assert.equal(await page.evaluate(() => playtest.race.legacyPhysics), true);
  assert.equal(await page.locator('#physicsAB').textContent(), 'Physics A · Original');
  await page.evaluate(() => document.getElementById('physicsRide').click());
  assert.equal(await page.locator('#physicsAB').textContent(), 'Physics C · Carve');
  await page.evaluate(() => document.getElementById('toTitle').click());
  assert.equal(await page.locator('#testSpawns').isVisible(), false);
  await page.evaluate(() => menuTest.launch('pad'));
  const pad = await page.evaluate(() => {
    const { race, track, pollController, update, render } = playtest;
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }));
    const gamepad = { index: 0, buttons, axes: [0, 0, 0, 0], connected: true };
    Object.defineProperty(navigator, 'getGamepads', { value: () => [gamepad] });
    buttons[7] = { pressed: true, value: 0.85 };
    pollController(1 / 60);
    for (let j = 0; j < 180; j++) update(1 / 120);
    buttons[7] = { pressed: false, value: 0 };
    buttons[8] = { pressed: true, value: 1 };
    pollController(1 / 60);
    pollController(1 / 60);
    render(1 / 60);
    return [
      race.p.speed,
      track.course.name,
      race.legacyPhysics,
      document.getElementById('game').getContext('webgl').getError(),
    ];
  });
  assert.ok(pad[0] > 3);
  assert.deepEqual(pad.slice(1), ['Drift Pad', false, 0]);
  assert.equal(await page.locator('#physicsAB').textContent(), 'Physics B · Classic');
  for (const [label, legacy] of [
    ['F · Flow', false],
    ['A · Original', true],
  ]) {
    await page.evaluate(() => document.getElementById('physicsRide').click());
    assert.equal(await page.locator('#physicsAB').textContent(), 'Physics ' + label);
    assert.equal(await page.evaluate(() => playtest.race.legacyPhysics), legacy);
  }
  assertClean();
});

test('touch displays leave the race actions and the throttle accessible', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    phone: true,
    manual: true,
    width: 320,
    height: 568,
    reducedMotion: 'reduce',
  });
  async function checkTouchLayout(hud) {
    await page.evaluate(() => document.fonts.ready);
    const issues = await page.evaluate((hud) => {
      const issues = [];
      const instruments = Array.from(document.querySelectorAll(hud));
      for (const b of document.querySelectorAll(
        '.actions button, .touch button, #mountBike, #testSpawns button'
      )) {
        const r = b.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const name = b.id || b.dataset.k || b.dataset.spawn;
        const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!b.contains(target)) issues.push(name + ' obstructed');
        for (const panel of instruments) {
          const m = panel.getBoundingClientRect();
          if (
            m.width &&
            m.height &&
            m.left < r.right &&
            m.right > r.left &&
            m.top < r.bottom &&
            m.bottom > r.top
          )
            issues.push(name + ' overlaps ' + (panel.id || panel.className));
        }
      }
      return issues;
    }, hud);
    assert.deepEqual(issues, []);
  }
  for (const [place, hud] of [
    ['free', '#parkStats, #speed, .meters'],
    ['physics', '#physicsDebug'],
  ]) {
    await page.evaluate((place) => menuTest.launch(place), place);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [568, 320],
      [740, 335],
    ]) {
      await page.setViewportSize({ width, height });
      await checkTouchLayout(hud);
      // Phones have different system fonts. Leave room for a wide one.
      const wide = await page.addStyleTag({
        content: '.actions button { font-family: "DejaVu Sans", Verdana !important }',
      });
      await checkTouchLayout(hud);
      await wide.evaluate((style) => style.remove());
    }
  }
  const target = await page.locator('#testSpawns [data-spawn="2"]').boundingBox();
  await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
  assert.equal(await page.evaluate(() => playtest.race.traffic.length), 1);
  assertClean();
});
