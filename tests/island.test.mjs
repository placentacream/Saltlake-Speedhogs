import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { buildIsland } from '../src/island/terrain.js';
import { districts } from '../src/island/scenery.js';
import { sea } from '../src/island/network.js';
import {
  eventCourse,
  ids,
  typeFor,
  trialAt,
  tickTrial,
  penalizeReset,
  spawnAt,
  nearPlace,
  loadProgress,
  saveProgress,
} from '../src/island/trips.js';

const copper = JSON.parse(await readFile(new URL('../examples/copper-pass.json', import.meta.url))).course;
const map = buildIsland(copper);
map.courses = Object.fromEntries(ids.map((id) => [id, eventCourse(map, id)]));

test('every destination can be reached from every junction and all four race roads are continuous', () => {
  assert.equal(ids.filter((id) => typeFor(id) === 'race').length, 4);
  assert.equal(ids.filter((id) => typeFor(id) === 'trial').length, 8);
  for (const id of ids) {
    const spawn = spawnAt(map, id);
    assert.equal(nearPlace(map, spawn), id);
    const tree = map.pathsTo(id);
    for (const [key, [x, d]] of Object.entries(map.nodes)) {
      const route = map.route(map.nearest(x, d), tree);
      assert.ok(Math.abs(route.length - tree.costs[key]) < 0.01, key + ' to ' + id);
      const [X, D] = route.line.at(-1);
      assert.ok(Math.hypot(X - spawn.x, D - spawn.d) < 0.01);
    }
  }
  for (const [id, end] of [
    ['city', 'harbour'],
    ['hills', 'south'],
    ['custom', 'mine'],
    ['emerald', 'beach'],
  ]) {
    assert.deepEqual(map.courses[id].line.at(-1), map.nodes[end]);
  }
});

test('the streamed surface matches road grades and no solid blocks the centre line', () => {
  const { visit } = districts(map);
  let samples = 0;
  for (const road of map.roads) {
    let last;
    for (const [x, d, y] of road.points) {
      const h = map.heightAt(x, d);
      assert.ok(h > sea + 1 && Math.abs(h - y) < 0.4, JSON.stringify([road.name, x, d, y, h]));
      assert.ok(!visit(x, d, null, 0.7), JSON.stringify([road.name, x, d]));
      if (last) assert.ok(Math.abs(h - last.h) < 0.46 * Math.hypot(x - last.x, d - last.d));
      last = { x, d, h };
      samples++;
    }
  }
  assert.ok(samples > 6000 && map.blocks.size <= 256);
  const [x, d, h] = map.nodes.free;
  assert.ok(Math.abs(map.heightAt(x, d + 156) - h - 64) < 0.01);
  for (let i = 0; i < 225; i += 3) assert.equal(map.heightAt(x + 1, d + i), map.heightAt(x - 1, d + i));
});

test('checkpoints are ordered, single-use and preserve the best times between sessions', () => {
  const stores = new Map();
  const keep = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (key) => stores.get(key), setItem: (key, data) => stores.set(key, data) },
    });
    const progress = loadProgress();
    for (const id of ids.filter((k) => typeFor(k) === 'trial')) {
      const course = map.courses[id];
      const trial = trialAt(course);
      let clock = 0;
      tickTrial(trial, spawnAt(map, id), clock);
      assert.equal(trial.start, null);
      assert.equal(penalizeReset(trial), 0);
      const [x, d] = course.line[1];
      tickTrial(trial, { x, d }, ++clock);
      assert.equal(trial.start, clock);
      assert.equal(penalizeReset(trial), 3);
      const [endX, endD] = course.line.at(-1);
      tickTrial(trial, { x: endX, d: endD }, ++clock);
      assert.equal(trial.index, 0);
      for (const {
        point: [x, d],
      } of course.gates)
        assert.ok(tickTrial(trial, { x, d }, ++clock));
      assert.equal(trial.done, true);
      assert.equal(trial.elapsed, clock - 1 + 3);
      assert.equal(penalizeReset(trial), 0);
      progress.best[id] = trial.elapsed;
    }
    saveProgress(progress);
    assert.deepEqual(loadProgress(), progress);
  } finally {
    if (keep === undefined) delete globalThis.localStorage;
    else Object.defineProperty(globalThis, 'localStorage', keep);
  }
});

test('direct island link, two thumbs, moving steering, map, timed bridge, race return and four local riders', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    phone: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
    search: '?mode=island',
  });
  await page.waitForFunction(() => window.playtest?.race?.mode === 'race', null, { polling: 100 });
  const run = (n, keys = [], draw = false) =>
    page.evaluate(
      ({ n, keys, draw }) => {
        const { race, island, update, render, updateHud, track } = playtest;
        const key = (k, down) =>
          window.dispatchEvent(
            new KeyboardEvent(down ? 'keydown' : 'keyup', {
              key: k,
              code: k.length === 1 ? 'Key' + k.toUpperCase() : k,
              cancelable: true,
            })
          );
        keys.forEach((k) => key(k, true));
        for (let i = 0; i < n; i++) update(1 / 120);
        keys.forEach((k) => key(k, false));
        updateHud();
        if (draw) render(1 / 60);
        const riders = [race.p, ...race.rivals.filter((r) => r.local)].map((p) => ({
          speed: p.speed,
          x: p.x,
          d: p.d,
          v: p.flow?.command,
          heading: p.heading,
          down: !!p.debris,
          start: (p.local ? p.trial : island.trial)?.start,
          penalty: (p.local ? p.trial : island.trial)?.penalty,
        }));
        return {
          riders,
          mode: race.mode,
          track: track.course.name,
          variant: race.physicsVariant,
          route: island.gps?.id,
          record: island.progress.best.pier,
          here: island.here,
          gl: document.getElementById('game').getContext('webgl').getError(),
        };
      },
      { n, keys, draw }
    );
  const first = await run(5, [], true);
  assert.equal(first.variant, 3);
  assert.equal(first.here, 'pier');
  assert.equal(first.gl, 0);
  const cdp = await page.context().newCDPSession(page);
  const point = async (k, id) => {
    const { x, y, width, height } = await page.locator('.touch [data-k="' + k + '"]').boundingBox();
    return { x: x + width / 2, y: y + height / 2, id };
  };
  const [gas, left, right] = await Promise.all([point('shift', 1), point('a', 2), point('d', 2)]);
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', gas, right);
  const steering = (await run(65)).riders[0];
  const activeArrow = () =>
    page.locator('.touch .steer.held').evaluateAll((buttons) => buttons.map((b) => b.dataset.k));
  assert.ok(steering.speed > 2 && steering.v > 0.92);
  assert.deepEqual(await activeArrow(), ['d']);
  await touch('touchMove', gas, { ...right, x: right.x * 0.32 + left.x * 0.68 });
  const feather = (await run(20)).riders[0];
  assert.ok(feather.speed > steering.speed && feather.v < -0.2 && feather.v > -0.6);
  assert.deepEqual(await activeArrow(), ['a']);
  await touch('touchEnd');
  assert.equal((await run(10)).riders[0].v, 0);
  assert.deepEqual(await activeArrow(), []);
  // Starting in the seam should capture the thumb, once centred and then through a slide.
  await touch('touchStart', gas, { ...left, x: (left.x + right.x) / 2 });
  assert.equal((await run(2)).riders[0].v, 0);
  await touch('touchMove', gas, right);
  assert.ok((await run(2)).riders[0].v > 0.92);
  assert.deepEqual(await activeArrow(), ['d']);
  await touch('touchCancel');
  assert.equal((await run(2)).riders[0].v, 0);
  assert.deepEqual(await activeArrow(), []);
  const tap = (id) => page.locator('#' + id).tap();
  const select = (value) => page.selectOption('#atlasPlaces', value);
  await tap('islandMapButton');
  assert.equal(await page.locator('#islandAtlas').isVisible(), true);
  // A narrow phone should still fit the legend and last map control.
  await page.setViewportSize({ width: 320, height: 568 });
  const layout = await page.evaluate(() => {
    const box = (q) => document.querySelector(q).getBoundingClientRect();
    const legend = box('.atlasLegend');
    const title = box('#islandMapTitle');
    return {
      fits: box('#riderCount').bottom <= innerHeight && legend.right <= innerWidth,
      clear: title.width <= 1 || title.right <= legend.left || title.bottom <= legend.top,
    };
  });
  assert.deepEqual(layout, { fits: true, clear: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await select('city');
  await tap('atlasRoute');
  assert.equal((await run(24)).route, 'city');
  await tap('islandMapButton');
  await select('pier');
  await tap('atlasStart');
  const finish = await run(5100, ['Shift'], true);
  assert.ok(finish.record > 27 && finish.record < 42, JSON.stringify(finish));
  assert.equal(finish.gl, 0);
  await tap('islandMapButton');
  await select('custom');
  await tap('atlasStart');
  assert.equal((await run(12)).track, 'Copper Pass');
  await tap('pause');
  await tap('returnIsland');
  assert.equal((await run(10)).here, 'custom');

  await page.setViewportSize({ width: 960, height: 540 });
  await page.keyboard.press('Tab');
  await page.keyboard.press('p');
  assert.equal((await run(0)).mode, 'race');
  assert.equal(await page.locator('#islandAtlas').isVisible(), false);
  await page.keyboard.press('Tab');
  await select('pier');
  await page.selectOption('#riderCount', '4');
  await run(4);
  await page.keyboard.press('Enter');
  const start = await run(220, ['Shift', 'ArrowUp', 't', 'i'], true);
  assert.equal(start.riders.length, 4);
  assert.ok(
    start.riders.every((p) => p.speed > 7 && !p.down && p.start > 0 && p.start === start.riders[0].start)
  );
  const turned = await run(32, ['a', 'ArrowRight', 't', 'i']);
  assert.ok(turned.riders[0].heading < -0.05 && turned.riders[1].heading > 0.05);
  assert.ok(turned.riders[2].speed > turned.riders[0].speed);
  await page.keyboard.press('r');
  const reset = await run(5);
  assert.deepEqual(
    reset.riders.map((p) => p.penalty),
    [3, 0, 0, 0]
  );
  assert.equal(start.gl, 0);
  assertClean();
});
