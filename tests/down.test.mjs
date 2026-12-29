import test from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, checkEventHud, gamePage } from './harness.mjs';

test('Only Down starts in every world, can be finished, and hands the game back', async (t) => {
  const browser = await browserFor(t);
  const { page } = await gamePage(browser, { manual: true, width: 640, height: 360 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluate(() => window.menuTest.engine());
  for (let zone = 0; zone < 10; zone++) {
    const seen = await page.evaluate(async (zone) => {
      await menuTest.launch('only-down:' + zone);
      const { race, update, render, down } = playtest;
      for (let i = 0; i < 240; i++) update(1 / 120);
      render(1 / 60);
      const start = down.stage.zones[zone].check;
      return {
        mode: race.mode,
        body: !!race.p.body,
        off: Math.abs(race.p.alt - start.y) + Math.hypot(race.p.worldX - start.x, race.p.d - start.d),
        falls: down.peek().falls,
        gl: document.getElementById('game').getContext('webgl').getError(),
      };
    }, zone);
    assert.equal(seen.mode, 'race');
    assert.ok(seen.body, 'the rider is on the bike in world ' + zone);
    assert.ok(seen.off < 30, `world ${zone} starts on its first deck, ${seen.off} m off`);
    assert.equal(seen.falls, 0);
    assert.equal(seen.gl, 0);
    await checkEventHud(page);
    if (zone === 7) {
      // The Boneyard mirror only appears after the rider starts moving.
      await page.keyboard.down('Shift');
      const chase = await page.evaluate(() => {
        const { down, update, render } = playtest;
        for (let i = 0; i < 460 && !down.peek().chase?.on; i++) update(1 / 120);
        render(1 / 60);
        return !!down.peek().chase?.on;
      });
      await page.keyboard.up('Shift');
      assert.ok(chase);
      await checkEventHud(page);
    }
  }

  // Straight off the last edge: the castle catches it.
  const end = await page.evaluate(() => {
    const { race, update, down } = playtest,
      { from } = down.stage.T.leaps.at(-1),
      p = race.p;
    Object.assign(p, {
      worldX: from.x + Math.sin(from.a) * 3,
      d: from.d + Math.cos(from.a) * 3,
      alt: from.y,
    });
    Object.assign(p, { x: p.worldX, heading: from.a, speed: 17, side: 0, vy: 0, grounded: false });
    down.snap();
    for (let i = 0; i < 1800 && !race.wild.over; i++) update(1 / 120);
    return { won: race.wild.over?.won, falls: down.peek().falls };
  });
  assert.deepEqual(end, { won: true, falls: 0 });

  // Nothing underneath at all goes back to the last checkpoint.
  const missed = await page.evaluate(async () => {
    await menuTest.launch('only-down:4');
    const { race, update, down } = playtest,
      p = race.p,
      { y } = down.stage.zones[4].check;
    Object.assign(p, { worldX: 400, x: 400, grounded: false, vy: 0 });
    for (let i = 0; i < 1200 && !down.peek().falls; i++) update(1 / 120);
    return { falls: down.peek().falls, back: Math.abs(p.alt - y) < 1, wreck: !!race.wreck };
  });
  assert.deepEqual(missed, { falls: 1, back: true, wreck: false });

  const after = await page.evaluate(async () => {
    await menuTest.launch('free');
    return { wild: playtest.race.wild, mark: document.body.dataset.wild };
  });
  assert.equal(after.wild, null);
  assert.equal(after.mark, undefined);
  assert.deepEqual(errors, []);
});
