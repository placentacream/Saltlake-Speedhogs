import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserFor, gamePage } from './harness.mjs';

// The same keys, the same fixed ticks, and only the handling differs.
async function pad(t) {
  const game = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
    reducedMotion: 'reduce',
  });
  await game.page.evaluate(async () => {
    await menuTest.engine();
    window.key = (key, down = true) =>
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
    window.tick = (n) => {
      for (let i = 0; i < n && !playtest.race.wreck; i++) playtest.update(1 / 120);
    };
    window.roll = async (variant, speed) => {
      const { race } = playtest;
      race.sound = false;
      race.physicsVariant = variant;
      race.legacyPhysics = variant === 0;
      for (const k of ['Shift', 'a', 'd', 's', 'w']) key(k, false);
      await menuTest.launch('pad');
      Object.assign(race.p, { speed, frontOmega: speed / 0.43, rearOmega: speed / 0.43 });
      key('Shift');
      tick(60);
      return race.p;
    };
    // Angle between where the bike points and where it is going, added up.
    window.watch = (p, ticks) => {
      const seen = { turned: 0, brisk: 0, at: {} };
      let last = Math.atan2(p.side, p.speed);
      for (let i = 1; i <= ticks && !playtest.race.wreck; i++) {
        tick(1);
        const now = Math.atan2(p.side, p.speed);
        seen.turned += Math.atan2(Math.sin(last - now), Math.cos(last - now));
        seen.brisk = Math.max(seen.brisk, Math.abs(p.spinRate));
        for (const a of [15, 45, 360]) if (seen.turned > a / 57.3) seen.at[a] ??= i / 120;
        last = now;
      }
      return { ...seen, fell: !!playtest.race.wreck };
    };
  });
  return game;
}

test('a short turn answers as quickly as Carve, and only a long one slides', async (t) => {
  const { page, assertClean } = await pad(t);
  for (const speed of [20, 30, 45]) {
    const [carve, slide] = await page.evaluate(async (speed) => {
      const out = [];
      for (const variant of [2, 3]) {
        const p = await roll(variant, speed),
          x = p.worldX;
        key('d');
        tick(12);
        const early = p.spinRate;
        tick(84);
        out.push({ early, moved: p.worldX - x, slip: Math.abs(Math.atan2(p.side, p.speed)) });
      }
      return out;
    }, speed);
    assert.ok(slide.early > 0.9 * carve.early, JSON.stringify({ speed, carve, slide }));
    assert.ok(Math.abs(slide.moved / carve.moved - 1) < 0.1, JSON.stringify({ speed, carve, slide }));
    assert.ok(slide.slip < 0.2);
  }
  assertClean();
});

test('holding a turn at speed builds slowly into a full spin the rider can stop', async (t) => {
  const { page, assertClean } = await pad(t);
  for (const speed of [20, 30, 45]) {
    const [held, caught] = await page.evaluate(async (speed) => {
      let p = await roll(3, speed);
      key('d');
      const held = watch(p, 960);
      p = await roll(3, speed);
      key('d');
      for (let i = 0; i < 960 && Math.abs(Math.atan2(p.side, p.speed)) < 0.7; i++) tick(1);
      key('d', false);
      const pace = Math.hypot(p.speed, p.side);
      tick(1);
      const jump = Math.abs(Math.hypot(p.speed, p.side) - pace);
      tick(180);
      return [
        held,
        { jump, slip: Math.atan2(p.side, p.speed), rate: p.spinRate, fell: !!playtest.race.wreck },
      ];
    }, speed);
    assert.equal(held.fell, false);
    assert.ok(held.at[15] > 1.5, JSON.stringify(held));
    assert.ok(held.at[45] - held.at[15] > 0.4, 'the slide grows gradually ' + JSON.stringify(held));
    assert.ok(held.at[360] > 4 && held.at[360] < 8, JSON.stringify(held));
    assert.ok(held.brisk < 4.8, 'no faster than about 275 degrees a second ' + held.brisk);
    assert.equal(caught.fell, false);
    assert.ok(
      caught.jump < 0.5 && Math.abs(caught.slip) < 0.12 && Math.abs(caught.rate) < 0.3,
      JSON.stringify(caught)
    );
  }
  assertClean();
});

test('a jump keeps the turn it started with, and spinning never tips the bike', async (t) => {
  const { page, assertClean } = await pad(t);
  const [launch, spin, plain, both] = await page.evaluate(async () => {
    const out = [];
    for (const [ground, air] of [
      ['d', ''],
      ['', 'd'],
      ['', ''],
      ['', 'dw'],
    ]) {
      const p = await roll(3, 26);
      if (ground) key(ground);
      tick(60);
      if (ground) key(ground, false);
      const travel = () => [
        p.speed * Math.sin(p.heading) + p.side * Math.cos(p.heading),
        p.speed * Math.cos(p.heading) - p.side * Math.sin(p.heading),
      ];
      p.vy = 11;
      p.alt += 0.4;
      const before = { rate: p.spinRate, going: travel(), heading: p.heading };
      for (const k of air) key(k);
      let most = 0;
      for (let i = 0; i < 150; i++) {
        tick(1);
        most = Math.max(most, Math.abs(p.pitch));
      }
      const after = travel();
      out.push({
        before: before.rate,
        rate: p.spinRate,
        turned: p.heading - before.heading,
        most,
        lean: p.lean,
        drifted: Math.hypot(after[0] - before.going[0], after[1] - before.going[1]),
        grounded: p.grounded,
      });
    }
    return out;
  });
  assert.equal(launch.grounded, false);
  assert.ok(launch.before > 0.7 && launch.rate > 0.2 && launch.turned > 0.4, JSON.stringify(launch));
  assert.ok(launch.drifted < 1, 'the flight path does not bend');
  assert.ok(spin.turned > 2 && spin.turned < 5, JSON.stringify(spin));
  assert.ok(Math.abs(spin.most - plain.most) < 0.03 && Math.abs(spin.lean) < 0.35, JSON.stringify(spin));
  assert.ok(Math.abs(both.turned - spin.turned) < 0.1 && both.most > 2, JSON.stringify(both));
  assertClean();
});
