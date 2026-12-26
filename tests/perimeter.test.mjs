import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';
import { edge, lip, radius, radial, recoverOvershoot } from '../src/park/perimeter.js';
import { parkHeight } from '../src/park/layout.js';

test('the curved surface meets the floor and a vertical lip on every side', () => {
  for (const sample of [
    (r) => parkHeight(edge.left + radius - r, 420),
    (r) => parkHeight(edge.right - radius + r, 420),
    (r) => parkHeight(80, edge.far - radius + r),
    (r) => parkHeight(80, edge.near + radius - r),
  ]) {
    assert.equal(sample(0), 0);
    assert.equal(sample(radius), lip);
    for (const r of [1, 10, radius - 0.01])
      assert.ok(Math.abs(Math.hypot(r, radius - sample(r)) - radius) < 1e-8);
  }
});

test('overshoot uses horizontal distance to the lip and keeps vertical momentum', () => {
  const centreD = (edge.far + edge.near) / 2;
  for (const [x, d] of [
    [266, 180],
    [-266, 410],
    [100, -90],
    [-100, 762],
    [254, 756],
  ]) {
    const p = { x, d, heading: 0, speed: 3, side: 4, alt: 94, vy: -23 };
    const car = {};
    assert.equal(radial(x, d), radius + 10);
    recoverOvershoot(p, car);
    assert.deepEqual([p.x, p.d, p.alt, p.vy], [x, d, 94, -23]);
    assert.deepEqual([p.side, p.speed], [car.VX, car.v]);
    assert.ok(Math.abs(p.side * (centreD - d) + p.speed * x) < 1e-8);
    assert.ok(-p.side * x + p.speed * (centreD - d) > 0);
    assert.ok(Math.hypot(p.side, p.speed) > 40);
  }
  const inside = { x: 265.99, d: 300, heading: 0, speed: 9, side: 4, alt: 500 };
  const before = { ...inside };
  recoverOvershoot(inside);
  assert.deepEqual(inside, before);
});

test('bike rides up, leaves the wall and lands without a restart', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
    reducedMotion: 'reduce',
  });
  await page.evaluate(() => menuTest.engine());
  for (const [x, d, heading, speed, legacy = false] of [
    [80, 720, 0, 40],
    [75, -45, Math.PI, 35],
    [222, 420, Math.PI / 2, 45],
    [-221, 400, -Math.PI / 2, 46, true],
    [229, 725, Math.PI / 4, 38],
    [80, 720, 0.2, 42],
    [80, 720, 0, 14],
  ]) {
    const run = await page.evaluate(
      async ({ x, d, heading, speed, legacy }) => {
        await menuTest.launch('free');
        const { race, update } = playtest;
        race.legacyPhysics = legacy;
        race.physicsVariant = legacy ? 0 : 2;
        const p = race.p;
        Object.assign(p, {
          worldX: x,
          x,
          d,
          heading,
          camera: heading,
          speed,
          frontOmega: speed / 0.43,
          rearOmega: speed / 0.43,
        });
        let peak = 0,
          launch,
          landing,
          returned = false;
        for (let i = 0; i < 1900; i++) {
          update(1 / 120);
          if (race.wreck || race.p !== p) throw Error('Crashed or reset');
          peak = Math.max(p.alt, peak);
          if (!p.grounded && p.alt > 20 && !launch)
            launch = { x: p.x, d: p.d, alt: p.alt, vy: p.vy, horizontal: Math.hypot(p.speed, p.side) };
          if (launch && p.grounded && !landing) landing = { x: p.x, d: p.d, vy: p.vy };
          if (peak > 2 && p.grounded && p.alt < 0.1 && !p.wallContact) {
            returned = true;
            break;
          }
        }
        return { peak, launch, landing, returned };
      },
      { x, d, heading, speed, legacy }
    );
    assert.ok(run.returned, JSON.stringify(run));
    if (speed === 14) {
      assert.ok(run.peak < lip && !run.launch);
      continue;
    }
    const { launch, landing, peak } = run;
    assert.ok(launch?.vy > 10 && landing?.vy < -10, JSON.stringify(run));
    assert.ok(Math.abs(peak - launch.alt - launch.vy ** 2 / 19.62) < 0.3);
    if (heading === 0.2) {
      assert.ok(landing.x - launch.x > 20);
    } else {
      assert.ok(launch.horizontal < 0.1);
      assert.ok(Math.hypot(launch.x - landing.x, launch.d - landing.d) < 0.1);
    }
  }
  const overshoot = await page.evaluate(async () => {
    await menuTest.launch('free');
    const { race, update } = playtest;
    const p = race.p;
    Object.assign(p, {
      x: 264,
      worldX: 264,
      d: 465,
      alt: 50,
      vy: 15,
      speed: 25,
      heading: Math.PI / 2,
      grounded: false,
      frontLoad: 0,
      rearLoad: 0,
      airtime: 0.8,
    });
    let turn;
    for (let i = 0; i < 110; i++) {
      update(1 / 120);
      if (!turn && p.vx < 0) turn = { x: p.x, vy: p.vy };
      if (race.wreck || race.p !== p) throw Error('Lost rider during recovery');
    }
    return { turn, x: p.x, d: p.d, alt: p.alt, vy: p.vy };
  });
  assert.ok(overshoot.turn.x >= 266 && overshoot.turn.x < 266.3 && overshoot.turn.vy > 0);
  assert.ok(
    overshoot.x < 256 && overshoot.x > 220 && overshoot.d < 465 && overshoot.alt > 50 && overshoot.vy > 0
  );
  assertClean();
});
