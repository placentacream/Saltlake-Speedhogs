import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

// Measured in the published index.html at 4dd4334, with the stock bike.
// Each row starts with a zero-based 120 Hz tick. Include a rider joint so a
// regression in suspension loading can't hide behind a matching bike pose.
const fields = ['x', 'd', 'speed', 'alt', 'pitch', 'lean', 'heading', 'headY'];
const reference = {
  pad: [
    [240, 0.335206, 18.286869, 18.996021, -0.029181, 0.036747, -0.31346, 0.256983, 1.774297],
    [320, 3.904507, 32.250031, 22.935284, -0.007454, 0.006349, 0.320838, -0.082055, 1.788298],
    [600, -3.017833, 81.772052, 16.827508, 0.000082, -0.001076, 0.000052, -0.15743, 1.816266],
  ],
  air: [
    [100, 2.456559, 18.014767, 16.42267, 20.716607, 1.070887, 0.090241, -0.541085, 22.192763],
    [240, 5.688809, 41.717932, 15.835385, 7.781149, 0.629036, -0.180122, -0.523012, 9.49857],
    [300, 6.937813, 51.525959, 19.305916, 0.062248, -0.584427, -0.380648, 0.168643, 1.525335],
  ],
  scale: [[100, 5.5, 16.513084, 0.601649, 0.416922, -0.273704, -0.00001, 0, 1.807378]],
};

test('stock H matches the published turn, braking, flight, landing and Scale Test wall contact', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), { manual: true });
  for (const [run, samples] of Object.entries(reference)) {
    const result = await page.evaluate(
      async ({ run, ticks }) => {
        await menuTest.launch(run === 'scale' ? 'scale' : 'pad');
        const { race, update } = playtest;
        const p = race.p;
        if (run === 'scale')
          Object.assign(p, { worldX: 5.5, x: 5.5, speed: 22, frontOmega: 50, rearOmega: 50 });
        if (run === 'air')
          Object.assign(p, {
            alt: 20,
            pitch: 0.33,
            grounded: false,
            speed: 22,
            vy: 6,
            pitchRate: 1.8,
            spinRate: -0.95,
            side: 3,
          });
        const key = (key, down) =>
          window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key }));
        key('Shift', true);
        const frames = [];
        for (let tick = 0; tick <= ticks.at(-1); tick++) {
          if (tick === 194) key('d', true);
          if (tick === 251) key('d', false);
          if (tick === 260) key('a', true);
          if (tick === 323) key('a', false);
          if (tick === 389) {
            key('Shift', false);
            key(' ', true);
          }
          if (tick === 492) key(' ', false);
          update(1 / 120);
          if (ticks.includes(tick))
            frames.push([p.x, p.d, p.speed, p.alt, p.pitch, p.lean, p.heading, p.body.doll.points[2].pos[1]]);
        }
        for (const k of ['Shift', 'a', 'd', ' ']) key(k, false);
        return { frames, variant: race.physicsVariant, sameBike: race.p === p };
      },
      { run, ticks: samples.map(([tick]) => tick) }
    );
    assert.equal(result.variant, 7);
    assert.ok(result.sameBike);
    samples.forEach(([tick, ...expected], i) => {
      fields.forEach((field, j) => {
        const actual = result.frames[i][j];
        assert.ok(
          Math.abs(actual - expected[j]) < 1e-5,
          `${run} tick ${tick} ${field}: ${actual} vs ${expected[j]}`
        );
      });
    });
  }
  assertClean();
});
