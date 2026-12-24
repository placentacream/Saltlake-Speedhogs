import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

// The default handling has no spring holding the bike up. These rides check
// that the rider does it, and that losing the rider or the grip really matters.
async function riding(t) {
  const game = await gamePage(await browserFor(t), { manual: true, reducedMotion: 'reduce' });
  await game.page.evaluate(() => menuTest.engine());
  await game.page.evaluate(() => {
    window.key = (key, down = true) =>
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
    window.steps = (n, each) => {
      const { race, update } = playtest;
      for (let i = 0; i < n && !race.wreck; i++) {
        update(1 / 120);
        each?.(race.p, i);
      }
    };
    window.roll = async (speed) => {
      const { race, controller } = playtest;
      race.sound = false;
      await menuTest.launch('pad');
      for (const k of ['Shift', ' ', 's', 'a', 'd', 'n']) key(k, false);
      controller.padSteer = 0;
      race.p.speed = speed;
      race.p.frontOmega = race.p.rearOmega = speed / 0.43;
      steps(30);
      return race.p;
    };
  });
  return game;
}

test('the rider balances the bike, leans it into corners and catches a wobble', async (t) => {
  const { page, assertClean } = await riding(t);
  assert.equal(await page.evaluate(() => playtest.race.physicsVariant), 3);
  for (const speed of [8, 20, 40, 60]) {
    const ride = await page.evaluate(async (speed) => {
      const { race, controller } = playtest;
      const p = await roll(speed);
      key('Shift');
      controller.padSteer = 1;
      let first = 0;
      steps(180, (p) => {
        if (!first && Math.abs(p.lean) > 0.05) first = p.steer;
      });
      const turned = { lean: p.lean, heading: p.heading, hang: p.hang };
      controller.padSteer = 0;
      steps(240);
      const straight = p.lean;
      p.leanV += 3;
      let widest = 0;
      steps(300, (p) => (widest = Math.max(widest, Math.abs(p.lean))));
      return { ...turned, straight, widest, settled: p.lean, wreck: !!race.wreck };
    }, speed);
    const at = ' at ' + speed + ' m/s: ' + JSON.stringify(ride);
    assert.equal(ride.wreck, false, 'fell' + at);
    assert.ok(ride.lean < -0.6 && ride.lean > -1.1, 'lean' + at);
    assert.ok(ride.heading > 0.2, 'turn' + at);
    assert.ok(ride.hang > 0.05, 'rider hangs to the inside' + at);
    assert.ok(Math.abs(ride.straight) < 0.05, 'picks up' + at);
    assert.ok(ride.widest > 0.1, 'a shove moves the bike' + at);
    assert.ok(Math.abs(ride.settled) < 0.05, 'recovers' + at);
  }
  assertClean();
});

test('a turn starts with the bars going the other way', async (t) => {
  const { page, assertClean } = await riding(t);
  const steer = await page.evaluate(async () => {
    const p = await roll(35);
    playtest.controller.padSteer = 1;
    let least = 0;
    steps(30, () => (least = Math.min(least, p.steer)));
    return least;
  });
  assert.ok(steer < -0.004, 'countersteer ' + steer);
  assertClean();
});

test('a slow bike falls over without its rider', async (t) => {
  const { page, assertClean } = await riding(t);
  const lean = await page.evaluate(async () => {
    const { balance } = playtest;
    const leans = [];
    for (const rider of [true, false]) {
      const p = await roll(6);
      p.lean = 0.12;
      if (!rider)
        p.body = { joints: [0, 1, 2, 3, 4].map((index) => ({ index, disabled: true, free: true })) };
      // Only the balance solver runs, so nothing puts the rider back on.
      let fell = 0;
      for (let i = 0; i < 360 && !fell; i++) fell = balance(p, 1 / 120, 0, 1, false, true);
      leans.push(fell ? 9 : Math.abs(p.lean));
    }
    return leans;
  });
  assert.ok(lean[0] < 0.05, 'with a rider ' + lean[0]);
  assert.ok(lean[1] > 1, 'without a rider ' + lean[1]);
  assertClean();
});

test('hard braking in a corner, wheelies and rough steering are all rideable', async (t) => {
  const { page, assertClean } = await riding(t);
  const result = await page.evaluate(async () => {
    const { race, controller } = playtest;
    let p = await roll(40);
    controller.padSteer = 1;
    steps(90);
    key('s');
    steps(420);
    const braking = { wreck: !!race.wreck, speed: p.speed };
    p = await roll(20);
    key(' ');
    let nose = 0;
    steps(180, () => (nose = Math.max(nose, p.pitch)));
    controller.padSteer = 0.6;
    steps(180);
    key(' ', false);
    controller.padSteer = 0;
    steps(120);
    const wheelie = { wreck: !!race.wreck, nose };
    p = await roll(40);
    key('Shift');
    let turn = 1;
    steps(1200, (_, i) => {
      if (i % 45 === 0) turn = [1, -1, 0, -1, 1, 1, 0, -1][(i / 45) % 8];
      controller.padSteer = turn;
    });
    return { braking, wheelie, slalom: !!race.wreck };
  });
  assert.equal(result.braking.wreck, false);
  assert.ok(result.braking.speed < 8, 'slowed to ' + result.braking.speed);
  assert.equal(result.wheelie.wreck, false);
  assert.ok(result.wheelie.nose > 0.15, 'nose ' + result.wheelie.nose);
  assert.equal(result.slalom, false);
  assertClean();
});

test('rivals ride the hills and forest with the same physics', async (t) => {
  const { page, assertClean } = await riding(t);
  for (const route of ['hills', 'emerald']) {
    const rivals = await page.evaluate(async (route) => {
      const { race, update } = playtest;
      race.sound = false;
      await menuTest.launch(route);
      race.traffic = [];
      race.p.d = -40;
      for (let i = 0; i < 1800; i++) update(1 / 120);
      return race.rivals.map((r) => ({ name: r.name, dead: !!r.dead, d: r.d, x: r.x }));
    }, route);
    const riding = rivals.filter((r) => !r.dead && r.d > 300 && Math.abs(r.x) < 9);
    assert.ok(riding.length >= rivals.length - 1, route + ' ' + JSON.stringify(rivals));
  }
  assertClean();
});

test('the bike answers the bars quickly and keeps pulling through a string of turns', async (t) => {
  const { page, assertClean } = await riding(t);
  const ride = await page.evaluate(async () => {
    const { race, raceCamera, controller } = playtest;
    let p = await roll(30);
    key('Shift');
    steps(12);
    const x = p.worldX,
      view = p.camera;
    const out = {};
    const leaned = (sign) => {
      let n = 0;
      while (p.lean * sign < 0.52 && n < 240) {
        steps(1);
        n++;
      }
      return n / 120;
    };
    controller.padSteer = 1;
    let moved = 0;
    steps(120, (p, i) => {
      if (i % 2) raceCamera(1 / 60);
      if (!out.lean && p.lean < -0.52) out.lean = (i + 1) / 120;
      moved = p.worldX - x;
    });
    Object.assign(out, { moved, turned: p.heading, looked: p.camera - view });
    controller.padSteer = -1;
    out.flip = leaned(1);
    controller.padSteer = 0;
    // Full left and right for five seconds, with the gas held.
    p = await roll(14);
    key('Shift');
    for (let i = 0; i < 14; i++) {
      controller.padSteer = [1, 0, -1, 0][i % 4];
      steps(42);
    }
    controller.padSteer = 0;
    return { ...out, gained: Math.hypot(p.speed, p.side) - 14, wreck: !!race.wreck };
  });
  const at = JSON.stringify(ride);
  assert.equal(ride.wreck, false, at);
  assert.ok(ride.lean < 0.36, 'tips in ' + at);
  assert.ok(ride.flip < 0.7, 'changes direction ' + at);
  assert.ok(ride.moved > 2.5, 'moves over ' + at);
  assert.ok(ride.looked > 0.7 * ride.turned, 'camera follows ' + at);
  assert.ok(ride.gained > 13, 'accelerates ' + at);
  assertClean();
});

test('a slow screen keeps the race at full speed', async (t) => {
  const { page, assertClean } = await riding(t);
  const elapsed = await page.evaluate(async () => {
    await roll(20);
    let now = playtest.race.lastTime + 45;
    stepFrame(now);
    const from = playtest.race.elapsed;
    for (let i = 0; i < 20; i++) stepFrame((now += 45));
    return playtest.race.elapsed - from;
  });
  assert.ok(Math.abs(elapsed - 0.9) < 0.03, String(elapsed));
  assertClean();
});
