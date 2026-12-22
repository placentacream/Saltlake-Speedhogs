import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';
import { presets, taglines, tune } from '../src/garage/builds.js';
import { inLava, lavaBridge, lavaEdge, lavaLevel, routes } from '../src/world/routes.js';
import { themes } from '../src/render/theme-data.js';

const wild = ['salt', 'arches', 'frost', 'inferno'];

test('new roads are smooth, level at the start line and join the ground beside them', () => {
  for (const [id, course] of Object.entries(routes)) {
    assert.ok(themes[course.look], id);
    assert.ok(Math.abs(course.line(0)) < 0.01 && Math.abs(course.rise(0)) < 0.2, id);
    for (let d = 0; d <= course.distance; d += 1) {
      const slope = course.line(d + 0.5) - course.line(d - 0.5),
        climb = course.rise(d + 0.5) - course.rise(d - 0.5);
      assert.ok(Math.abs(slope) < 0.8, id + ' bends too sharply at ' + d);
      assert.ok(Math.abs(climb) < 0.62, id + ' is too steep at ' + d);
      const road = course.rise(d);
      for (const side of [-1, 1])
        assert.ok(Math.abs(course.ground(d, 6, side, road) - road) < 0.25, id + ' has a kerb at ' + d);
    }
  }
});

test('lava stays off the road and below it', () => {
  const course = routes.inferno;
  for (let d = 0; d <= course.distance; d += 2) {
    assert.ok(lavaEdge(d) > 6.4, 'edge at ' + d);
    assert.ok(!inLava(d, 5.9));
    assert.ok(lavaLevel(d) < course.rise(d) - 1);
  }
  assert.ok(inLava((lavaBridge[0] + lavaBridge[1]) / 2, 12));
});

test('every bike has a showroom line', () => {
  for (const [name, build] of presets) {
    assert.ok(taglines[name], name);
    assert.ok(tune(build).drive > 0);
  }
});

test('new courses draw, keep the road clear, stop bikes at scenery and end at the line', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 480,
    height: 270,
  });
  for (const id of [...wild, 'neon']) {
    const result = await page.evaluate(async (id) => {
      await menuTest.launch(id);
      const { race, track, update, render, wildNearby, center, contactHeight } = playtest;
      const out = { name: track.course.name, blocked: [], solids: 0, frames: 0 };
      if (track.course.wild) {
        const seen = new Set();
        for (let d = 0; d <= track.length; d += 2) {
          const y = contactHeight(center(d), d);
          wildNearby(center(d), d, 60, (a) => seen.add(a));
          wildNearby(center(d), d, 5.4, (a) => {
            const low = a.box ? a.minY : Math.min(a.y - a.r, a.y + a.v - a.s);
            const X = a.box
              ? 0
              : Math.min(Math.abs(a.x - center(d)), Math.abs(a.x + a.u - center(d))) - Math.max(a.r, a.s);
            if (low < y + 3 && !(X > 5.4) && a.maxX > center(d) - 5.4 && a.minX < center(d) + 5.4)
              out.blocked.push(Math.round(d));
          });
        }
        out.solids = seen.size;
      }
      for (const d of [0, track.length * 0.45, track.length - 60]) {
        race.p.d = d;
        race.p.worldX = center(d);
        race.p.alt = contactHeight(center(d), d);
        for (let i = 0; i < 6; i++) update(1 / 120);
        render(1 / 60);
        out.frames++;
      }
      await menuTest.launch(id);
      race.traffic.length = 0;
      race.p.d = track.length - 4;
      race.p.x = 0;
      race.p.heading = -playtest.yaw(race.p.d);
      race.p.alt = contactHeight(center(race.p.d), race.p.d);
      race.p.speed = 30;
      for (let i = 0; i < 90 && !race.finishRun; i++) update(1 / 120);
      out.finished = !!race.finishRun;
      return out;
    }, id);
    assert.equal(result.frames, 3);
    assert.deepEqual([...new Set(result.blocked)], [], result.name + ' has something in the road');
    if (id !== 'neon') assert.ok(result.solids > 60, result.name + ' ' + result.solids);
    assert.ok(result.finished, result.name + ' finish');
    assertClean();
  }
});

test('a bike in the lava is cooked, then put back on the road', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 480,
    height: 270,
  });
  const result = await page.evaluate(async () => {
    await menuTest.launch('inferno');
    const { race, update, center, contactHeight } = playtest;
    race.rivals.length = race.traffic.length = 0;
    const d = 700;
    Object.assign(race.p, { d, x: 21, worldX: center(d) + 21, speed: 0 });
    race.p.alt = contactHeight(race.p.worldX, d);
    let lowest = 100;
    for (let i = 0; i < 240; i++) {
      update(1 / 120);
      lowest = Math.min(lowest, race.p.health);
    }
    return { x: race.p.x, lowest, penalty: race.elapsed };
  });
  assert.ok(Math.abs(result.x) < 1);
  assert.ok(result.lowest < 85 && result.lowest > 40);
  assert.ok(result.penalty > 4.5);
  assertClean();
});

test('Salty rides, crashes and finishes under his own name, and the showroom equips bikes', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
  });
  const result = await page.evaluate(async () => {
    const $ = (id) => document.getElementById(id);
    document.querySelector('[data-go=garage]').click();
    $('nextBike').click();
    const bike = $('bikeName').textContent;
    $('characterChoice').value = 'hog';
    $('characterChoice').dispatchEvent(new Event('change', { bubbles: true }));
    await menuTest.launch('salt');
    const { race, track, update, render } = playtest;
    for (let i = 0; i < 80; i++) update(1 / 120);
    window.stepFrame(performance.now());
    window.stepFrame(performance.now() + 17);
    render(1 / 60);
    const heckle = !$('salty').hidden && $('saltySays').textContent.length > 0;
    await menuTest.launch('salt');
    race.traffic.length = race.rivals.length = 0;
    Object.assign(race.p, { d: track.length - 4, x: 0, heading: 0, speed: 30 });
    race.p.alt = playtest.contactHeight(playtest.center(race.p.d), race.p.d);
    for (let i = 0; i < 60; i++) update(1 / 120);
    return {
      bike,
      snout: race.p.build.b.nose,
      heckle,
      name: playtest.results.order.find((r) => r.player)?.name,
    };
  });
  assert.deepEqual(result, { bike: 'Road Hog', snout: 5, heckle: true, name: 'Salty' });
  assertClean();
});

test('fast graphics skip the extra passes and are remembered', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 480,
    height: 270,
  });
  await page.evaluate(() => document.querySelector('[data-setting=fullGraphics]').click());
  await page.reload();
  const quality = await page.evaluate(async () => {
    await menuTest.launch('frost');
    playtest.render(1 / 60);
    return playtest.graphics.quality;
  });
  assert.equal(quality, 'fast');
  assertClean();
});
