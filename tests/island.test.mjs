import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { buildIsland } from '../src/island/terrain.js';
import { roadAdvice } from '../src/island/advice.js';
import { districts } from '../src/island/scenery.js';
import { sea } from '../src/island/network.js';
import {
  eventCourse,
  ids,
  typeFor,
  trialAt,
  tickTrial,
  penalizeReset,
  recovery,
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
  assert.equal(ids.filter((id) => typeFor(id) === 'trial').length, 9);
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

test('the Grand Tour rides all four courses in order and recovery faces the next leg', () => {
  const tour = map.courses.metro;
  assert.equal(tour.gates.length, 119);
  assert.equal(tour.line[0], map.nodes.metro);
  assert.deepEqual(tour.line.at(-1), map.nodes.metro);
  const names = new Set();
  let previous = 0;
  for (const [index, gate] of tour.gates.entries()) {
    assert.ok(gate.length - previous > 60 && gate.length - previous < 180);
    previous = gate.length;
    const trial = { course: tour, index };
    const spot = recovery(map, { x: 2400, d: -1300, heading: 0 }, trial);
    const at = index === 0 ? 0 : tour.gates[index - 1].at;
    assert.equal(spot.x, tour.line[at][0]);
    assert.equal(spot.d, tour.line[at][1]);
    const [x, d] = tour.line[at + 1];
    assert.ok(Math.sin(spot.heading) * (x - spot.x) + Math.cos(spot.heading) * (d - spot.d) > 0);
    const road = map.nearest(x, d).r;
    if (road.kind === 'race') names.add(road.name);
  }
  assert.deepEqual([...names], ['City Circuit', 'Emerald Pass', 'Hill Country', 'Copper Pass']);
  assert.ok(Math.abs(tour.length - 16573) < 1);
});

test('braking advice scales with the approach speed and distinguishes turns from a crest', () => {
  const road = [
    [0, 0, 0],
    [0, 20, 0],
    [0, 40, 0],
  ];
  assert.equal(roadAdvice(road, 50), null);
  for (const [end, hazard] of [
    [[-12, 40, 0], 'Left'],
    [[12, 40, 0], 'Right'],
    [[0, 52, -8], 'Crest'],
  ]) {
    const approach = [...road, end];
    assert.equal(roadAdvice(approach, 10), null);
    assert.deepEqual(roadAdvice(approach, 40), { hazard, distance: 40 });
  }
  const { line, stages } = map.courses.metro;
  const beforeJump = stages.findIndex((s) => s > 9650);
  const cue = roadAdvice(line.slice(beforeJump), 40);
  assert.equal(cue?.hazard, 'Crest');
  assert.ok(cue.distance >= 80);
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
  const [avenue, start] = map.nodes.city;
  for (let block = start; block <= map.nodes.harbour[1]; block += 4) {
    assert.equal(map.heightAt(avenue - 8, block), map.heightAt(avenue, block));
    assert.equal(map.heightAt(avenue + 8, block), map.heightAt(avenue, block));
  }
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

test('the tour link keeps a missed checkpoint, map resume, restart and a solo win coherent', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    phone: true,
    width: 320,
    height: 568,
    reducedMotion: 'reduce',
    search: '?mode=tour',
  });
  await page.waitForFunction(() => window.playtest?.race?.mode === 'race', null, { polling: 100 });
  const tap = (id) => page.locator('#' + id).tap();
  await page.keyboard.down('Shift');
  const result = await page.evaluate(() => {
    const { race, island, update, updateHud } = playtest;
    for (let i = 0; i < 1200; i++) update(1 / 120);
    updateHud();
    return {
      gates: island.trial.index,
      road: island.road,
      points: island.route.line.length,
      offset: race.p.x - island.map.nodes.metro[0],
    };
  });
  await page.keyboard.up('Shift');
  assert.ok(result.gates > 0 && result.points < 125, JSON.stringify(result));
  assert.equal(result.road, 'City Circuit');
  assert.ok(Math.abs(result.offset) < 0.25, JSON.stringify(result));
  await tap('islandMapButton');
  assert.equal(await page.inputValue('#atlasPlaces'), 'metro');
  assert.equal(await page.textContent('#atlasRoute'), 'Resume');
  assert.match(await page.textContent('#atlasDetail'), /119.*left/);
  await tap('atlasRoute');
  const missed = await page.evaluate(() => {
    const { race, island, update, updateHud } = playtest;
    const gate = island.trial.course.gates[island.trial.index];
    // Start just beyond the gate without passing through its radius.
    // Rebuild the mounted joints at this position as on a normal spawn.
    race.p.d = gate.point[1] + 45;
    race.p.alt = island.map.heightAt(race.p.x, race.p.d);
    race.p.body = null;
    for (let i = 0; i < 16; i++) update(1 / 120);
    updateHud();
    return { label: document.getElementById('islandTurn').textContent, wreck: !!race.wreck };
  });
  assert.equal(missed.wreck, false);
  assert.match(missed.label, /Missed gate/);
  await page.keyboard.press('r');
  assert.deepEqual(
    await page.evaluate(() => {
      const {
        race,
        island: { trial },
      } = playtest;
      const [x, d] = trial.course.gates[trial.index - 1].point;
      return [trial.index, trial.penalty, Math.hypot(race.p.x - x, race.p.d - d)];
    }),
    [result.gates, 3, 0]
  );
  await tap('islandMapButton');
  assert.equal(await page.textContent('#atlasGo'), 'Restart trial');
  await tap('atlasGo');
  assert.deepEqual(
    await page.evaluate(() => {
      const { trial } = playtest.island;
      return [trial.index, trial.start, trial.penalty];
    }),
    [0, null, 0]
  );
  await tap('islandMapButton');
  await page.selectOption('#atlasPlaces', 'city');
  await tap('atlasStart');
  await page.evaluate(() => {
    const { race, track } = playtest;
    race.p.d = track.length - 5;
    race.traffic = [];
    race.rivals = [];
  });
  await page.keyboard.press('r');
  await page.keyboard.down('Shift');
  const win = await page.evaluate(() => {
    const { race, update } = playtest;
    for (let i = 0; i < 1800 && race.mode === 'race'; i++) update(1 / 120);
    return [
      race.mode,
      race.finishRun?.place,
      JSON.parse(localStorage.getItem('speedhogs.island.v1')).wins.city,
    ];
  });
  await page.keyboard.up('Shift');
  assert.deepEqual(win, ['finished', 1, true]);
  await tap('awardsIsland');
  assert.equal(await page.evaluate(() => playtest.island.here), 'harbour');
  assertClean();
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
          v: window.startupDrive?.steer,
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
  assert.equal(first.variant, 7);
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
