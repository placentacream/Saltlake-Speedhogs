import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';
import { parkHeight } from '../src/park/layout.js';
import { parkSpawn } from '../src/park/respawn.js';

test('the Airpark remount has space for the vehicle and avoids wreckage', () => {
  for (const [x, d] of [
    [255, 150],
    [-255, 630],
    [0, 751],
    [0, -110],
    [249, 745],
    [0, 156],
    [131, 482],
    [-186, 86],
    [0, 530],
  ]) {
    const race = { wreck: { origin: [x, -d] }, traffic: [] };
    const first = parkSpawn(race, parkHeight, []);
    const debris = [{ x: first.x, z: -first.d }];
    const second = parkSpawn(race, parkHeight, debris);
    race.traffic.push({ X: second.x, d: second.d });
    const third = parkSpawn(race, parkHeight, debris);
    assert.ok(Math.hypot(third.x - first.x, third.d - first.d) >= 7);
    assert.ok(Math.hypot(third.x - second.x, third.d - second.d) >= 9);
    for (const site of [first, second, third]) {
      assert.ok(Math.hypot(site.x - x, site.d - d) < 110);
      for (let i = -6; i <= 6; i++)
        for (let j = -6; j <= 6; j++) assert.equal(parkHeight(site.x + i, site.d + j), 0);
    }
  }
});

for (const variant of [2, 7])
  test(`repeated half-pipe crashes remount safely in ${variant === 7 ? 'H' : 'Carve'}`, async (t) => {
    const { page, assertClean } = await gamePage(await browserFor(t), {
      manual: true,
      width: 640,
      height: 360,
      reducedMotion: 'reduce',
    });
    await page.evaluate(() => menuTest.engine());
    for (const [x, d, heading, height] of [
      [221, 150, Math.PI / 2, 10],
      [-221, 630, -Math.PI / 2, 8],
      [80, 720, 0, 12],
      [80, -45, Math.PI, 10],
      [220, 716, Math.PI / 4, 10],
      [221, 115, Math.PI / 2, 30],
    ]) {
      await page.evaluate(
        async ({ x, d, heading, height, variant }) => {
          const custom = height === 30;
          if (custom) {
            const $ = (id) => document.getElementById(id);
            $('buildBike').click();
            for (const [part, value] of Object.entries({ fork: 3, arm: 3, length: 145, size: 135 })) {
              const input = $('part-' + part);
              input.value = value;
              input.dispatchEvent(new Event('input', { bubbles: true }));
            }
            $('equipBike').click();
          }
          await menuTest.launch('free');
          // This trace checks Carve-specific wallContact and wallAir flags.
          playtest.race.physicsVariant = variant;
          const { race, track, update } = playtest,
            p = race.p;
          const tick = () => update(1 / 120);
          if (custom && !(p.build.wheelbase > 4)) throw Error('long bike not equipped');
          const speed = 40;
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
          for (let i = 0; i < 360 && p.alt < height && !race.wreck; i++) tick();
          // H resolves wheel contacts against the 3D surface without setting Carve wall flags.
          const reached = variant === 7 ? p.alt >= height : height > 22 ? p.wallAir : p.wallContact;
          if (race.wreck || !reached) throw Error('missed wall test position');
          // Remove health to trigger the real ejection, ragdoll and five-second remount.
          for (let attempt = 0; attempt < (custom ? 3 : 1); attempt++) {
            p.health = 0;
            tick();
            if (!race.wreck) throw Error('expected a crash');
            for (let i = 0; i < 620 && race.wreck; i++) tick();
            if (
              race.wreck ||
              race.p !== p ||
              p.health !== 100 ||
              p.wallAir ||
              p.wallContact ||
              p.alt !== track.course.heightAt(p.x, p.d)
            )
              throw Error('invalid remount');
            for (let i = 0; i < 240; i++) {
              tick();
              if (race.wreck || !p.grounded || !(Math.hypot(p.vy, p.speed, p.side, p.alt) < 0.05))
                throw Error('unstable respawn ' + JSON.stringify({ x, d, attempt, i, vy: p.vy, alt: p.alt }));
            }
          }
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
          for (let i = 0; i < 120; i++) tick();
          window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
          if (race.wreck || !(p.speed > 2)) throw Error('could not ride away');
        },
        { x, d, heading, height, variant }
      );
    }
    assertClean();
  });
