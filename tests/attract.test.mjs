import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';

test('the six camera shots follow moving bikes through two full course cycles', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
  });
  const stats = await page.evaluate(async () => {
    await menuTest.engine();
    const { race, track, demoTest } = playtest;
    const { shots, roll, step } = demoTest;
    const stats = [];
    for (const lean of [true, false]) {
      race.leanMode = lean;
      roll(0);
      for (const shot of shots) {
        let speed = Infinity,
          offset = 0,
          airborne = 0,
          minDistance = Infinity;
        const start = race.p.d;
        for (let i = 0; i < Math.round(shot.seconds * 30); i++) {
          const view = step(i === 0 ? 0 : 1 / 30);
          if (![...view.eye, ...view.target, view.fov].every(Number.isFinite))
            throw Error(shot.name + ' invalid camera');
          minDistance = Math.min(minDistance, Math.hypot(...view.target.map((v, i) => v - view.eye[i])));
          for (const rider of [race.p, ...race.rivals]) {
            if (
              rider.dead ||
              ![
                rider.d,
                rider.x,
                rider.heading,
                rider.speed,
                rider.alt,
                rider.lean,
                rider.frontSpin,
                rider.rearSpin,
              ].every(Number.isFinite)
            )
              throw Error(shot.name + ' unstable rider ' + rider.name);
            speed = Math.min(speed, rider.speed);
            offset = Math.max(offset, Math.abs(rider.x));
          }
          if (!race.p.grounded) airborne++;
        }
        stats.push({
          lean,
          name: shot.name,
          course: track.course.name,
          expected: shot.route,
          start,
          expectedStart: shot.start,
          progress: race.p.d - start,
          speed,
          offset,
          airborne,
          minDistance,
          riders: 1 + race.rivals.length,
        });
        // Cross the cut without landing right on a floating-point boundary.
        step(1 / 30 + 1e-6);
      }
      if (Math.abs(race.p.d - shots[0].start) > 0.01) throw Error('Did not wrap to first camera');
    }
    return stats;
  });
  assert.equal(stats.length, 12);
  assert.equal(new Set(stats.map((s) => s.name)).size, 6);
  for (const s of stats) {
    const context = JSON.stringify(s);
    assert.equal(s.riders, 6, context);
    assert.equal(s.course, s.expected === 'city' ? 'City Circuit' : 'Hill Country', context);
    assert.equal(s.start, s.expectedStart, context);
    assert.ok(s.speed > 12 && s.progress > 40 && s.offset < 6 && s.minDistance > 2, context);
    if (s.name === 'jump') assert.ok(s.airborne > 0, context);
  }
  assertClean();
});

test('the live menu renders to the game canvas and relinquishes it on race start', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
  });
  const result = await page.evaluate(async () => {
    const arcade = document.getElementById('arcade');
    const logo = document.getElementById('logo');
    const phases = [];
    let centered = false,
      interactive = false;
    // Step a cold start with large gaps. Each phase must still be presented.
    for (let i = 0; i < 28; i++) {
      stepFrame(i * 320);
      const phase = arcade.dataset.phase;
      if (phases.at(-1) !== phase) phases.push(phase);
      if (phase === 'title') {
        for (const animation of document.getAnimations()) animation.finish();
        const box = logo.getBoundingClientRect();
        centered =
          Math.abs(box.x + box.width / 2 - innerWidth / 2) < 2 &&
          Math.abs(box.y + box.height / 2 - innerHeight / 2) < 2 &&
          box.width > innerWidth * 0.7;
      }
      if (phase === 'home') interactive = !document.getElementById('home').inert;
      if (phase === 'waiting') break;
    }
    const game = await menuTest.engine();
    const { race, track, demoTest } = playtest;
    stepFrame(10000);
    const gl = document.getElementById('game').getContext('webgl');
    const shots = [];
    for (let i = 0; i < demoTest.shots.length; i++) {
      demoTest.roll(i);
      const name = game.playDemo(shotTime(i));
      const pixel = new Uint8Array(4);
      gl.readPixels(450, 200, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      shots.push([name, gl.getError(), pixel[0] + pixel[1] + pixel[2]]);
    }
    function shotTime(i) {
      return demoTest.shots[i].seconds * 0.5;
    }
    const before = [
      race.mode,
      document.body.dataset.view,
      arcade.dataset.phase,
      arcade.dataset.shot,
      getComputedStyle(document.getElementById('hud')).display,
    ];
    await menuTest.launch('city');
    stepFrame(performance.now());
    return {
      shots,
      phases,
      centered,
      interactive,
      before,
      after: [
        race.mode,
        track.course.name,
        document.body.dataset.view,
        arcade.hidden,
        race.elapsed,
        race.p.d,
        race.traffic.length,
      ],
    };
  });
  assert.deepEqual(result.phases, ['intro', 'title', 'home', 'waiting']);
  assert.ok(
    result.centered && result.interactive,
    'the centered title should settle into an interactive menu'
  );
  assert.deepEqual(result.before, ['demo', 'demo', 'demo', 'chase', 'none']);
  assert.deepEqual(
    result.shots.map((s) => s[0]),
    ['chase', 'bend', 'front', 'jump', 'aerial', 'pass']
  );
  for (const [name, err, brightness] of result.shots) {
    assert.equal(err, 0, name + ' raised a WebGL error');
    assert.ok(brightness > 0, name + ' produced a black frame');
  }
  assert.deepEqual(result.after.slice(0, 4), ['race', 'City Circuit', 'play', true]);
  assert.ok(result.after[4] < 0.06 && result.after[5] < 0.1 && result.after[6] > 0);
  assertClean();
});
