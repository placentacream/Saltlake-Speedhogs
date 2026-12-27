import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { buildIsland, landHeight, size, step } from '../src/island/terrain.js';
import { tileLand } from '../src/island/geometry.js';
import { jumps, moonshot, parkHeight } from '../src/park/layout.js';
import { presets, tune } from '../src/garage/builds.js';
import { districts } from '../src/island/scenery.js';
import { sea } from '../src/island/network.js';
import { ids, eventCourse, loadProgress, saveProgress } from '../src/island/trips.js';
import {
  buildActivities,
  medalForTime,
  rampLift,
  showdownStandings,
  startShowdown,
  stepActivities,
  stepShowdown,
  stuntRamps,
  trapMedal,
  trialMedals,
} from '../src/island/activities.js';
import { freshStunt, stepStunts } from '../src/island/stunts.js';
import { fleet } from '../src/island/motoring.js';
import { shipping } from '../src/island/sea-lanes.js';

const copper = JSON.parse(await readFile(new URL('../examples/copper-pass.json', import.meta.url))).course;
const map = buildIsland(copper);
map.courses = Object.fromEntries(ids.map((id) => [id, eventCourse(map, id)]));
map.activities = buildActivities(map);
map.districts = districts(map);

test('the island keeps the park lips and draws the same surface the wheels ride', () => {
  const [x, d, y] = map.nodes.free;
  const near = (u, v) => map.heightAt(x + u, d + v) - y;
  const same = (u, v) => assert.ok(Math.abs(near(u, v) - parkHeight(u, v)) < 1e-5, [u, v].join(', '));
  for (let z = 0; z <= 730; z += 0.5) same(0, z);
  for (const [u, v, width, run, , top, sideways, landing = run] of jumps) {
    for (const side of [-width, 0, width]) {
      for (let a = -run - top; a <= landing + top; a += 0.5)
        same(u + (sideways ? a : side), v + (sideways ? side : a));
    }
  }
  assert.equal(near(0, moonshot.lip), moonshot.height);
  assert.equal(map.block(0, 0).length, (size / step + 1) ** 2);

  // Read the actual rendered triangles on both sides of a tile edge.
  for (const z of [530, 630]) {
    const i = Math.floor(x / size),
      j = Math.floor((d + z) / size);
    const mesh = tileLand(map, i, j, size, step),
      a = mesh.data;
    let area = 0;
    for (let k = 0; k < a.length; k += 30) {
      const width = a[k + 10] - a[k],
        depth = a[k + 12] - a[k + 2];
      const twice = Math.abs(width * (a[k + 22] - a[k + 2]) - depth * (a[k + 20] - a[k]));
      if (!twice) continue; // Vertical skirts.
      area += twice / 2;
      const X = mesh.x + (a[k] + a[k + 10] + a[k + 20]) / 3;
      const D = mesh.d - (a[k + 2] + a[k + 12] + a[k + 22]) / 3;
      const h = (a[k + 1] + a[k + 11] + a[k + 21]) / 3;
      assert.ok(Math.abs(map.heightAt(X, D) - h) < 1e-5);
    }
    assert.equal(area, size * size);
  }
});

test('stock and garage bikes clear all five jump rings with no extra launch impulse', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    phone: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
  });
  await page.evaluate(() => menuTest.engine().then(() => menuTest.launch('island')));
  for (const [i, [name, build]] of [['Stock', null], ...presets].entries()) {
    if (build) {
      await page.evaluate((index) => {
        const $ = (id) => document.getElementById(id);
        $('buildBike').click();
        $('bikePreset').value = String(index);
        $('bikePreset').dispatchEvent(new Event('change'));
        $('equipBike').click();
      }, i - 1);
    }
    for (const id of ['free', ...stuntRamps.map((r) => r.id)]) {
      const result = await page.evaluate(driveJump, id);
      const info = name + ' ' + id + ' ' + JSON.stringify(result);
      assert.equal(result.mass, build ? tune(build).mass : 245, info);
      assert.ok(result.landed && result.pickup <= 1 && result.gps !== id, info);
      assert.ok(result.miss < (build ? result.opening : 1.5) && result.error < 1e-7, info);
      if (id === 'free') {
        // Heavy bikes may bounce briefly after the giant. Keep the landing
        // clear of any additional jumps before the ordinary tabletop.
        const major = result.flights.filter((time) => time > 0.5);
        assert.equal(major.length, 2, info);
        const [giant, table] = major;
        assert.ok(giant > 4 && table > 1 && table < 2.6, info);
        if (!build) assert.ok(result.flights.length === 2 && giant > 6 && table > 1.3 && table < 2.3, info);
      } else {
        const [jump] = result.flights;
        assert.ok(result.flights.length === 1 && jump > 1 && jump < 2.7, info);
      }
    }
  }
  assertClean();
});

// Runs in the game page with a fresh map start and full throttle.
function driveJump(id) {
  const { race, island, update } = playtest;
  const $ = (id) => document.getElementById(id);
  $('islandMapButton').click();
  $('atlasPlaces').value = id;
  $('atlasPlaces').dispatchEvent(new Event('change'));
  const hint = $('localHint').textContent;
  $('atlasGo').click();
  if (id !== 'free') {
    const ramp = island.map.activities.ramps.find((r) => r.id === id);
    const distance = Math.hypot(race.p.x - ramp.x, race.p.d - ramp.d);
    if (Math.abs(distance - ramp.runup) > 0.01 || !hint.includes(' ' + ramp.runup + ' m '))
      throw Error(id + ' started ' + distance + ' m from the ramp. ' + hint);
  }
  const ringId = id === 'free' ? 'ring-airpark' : id.replace('ramp-', 'ring-') + '-jump';
  const ring = island.map.activities.rings.find((q) => q.id === ringId);
  delete island.progress.rings[ringId];
  const sn = Math.sin(ring.heading),
    cs = Math.cos(ring.heading);
  const finish = id === 'free' ? island.map.nodes.free[1] + 700 : 0;
  const flights = [];
  const p = race.p,
    dt = 1 / 120;
  let miss,
    pickup,
    error = 0,
    time = 0,
    runout = 0;
  dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
  for (let i = 0; i < 4600 && race.p === p && !race.wreck; i++) {
    if (finish ? p.d >= finish : runout >= 90) break;
    const { x, d, alt, vy } = p;
    update(dt);
    // Include the last loaded tick so a scripted kick at the lip also fails.
    const { front, rear, mass } = p.flow;
    const support = (front.y + rear.y) / mass;
    error = Math.max(error, Math.abs((p.vy - vy) / dt - (support - 9.81)));
    // Interpolate the rider's centre at the ring plane. A pickup
    // alone does not prove the rider passed through the visible hole.
    const before = (x - ring.x) * sn + (d - ring.d) * cs;
    const after = (p.x - ring.x) * sn + (p.d - ring.d) * cs;
    if (pickup === undefined && island.progress.rings[ringId]) {
      pickup = Math.abs(after);
      if (id === 'ramp-apron' && !p.build) {
        playtest.updateHud();
        const panel = $('islandStunt');
        if (panel.hidden || /wheelie/i.test(panel.textContent)) throw Error(panel.textContent);
        const score = panel.getBoundingClientRect();
        for (const el of document.querySelectorAll('.actions button, #islandMapButton')) {
          const r = el.getBoundingClientRect();
          const across = r.width && r.right > score.left && r.left < score.right;
          if (across && r.bottom > score.top && r.top < score.bottom)
            throw Error('Stunt score overlaps ' + el.id);
        }
      }
    }
    if (before < 0 && after >= 0 && !p.grounded) {
      const u = -before / (after - before);
      miss = Math.hypot(
        x + u * (p.x - x) - ring.x,
        d + u * (p.d - d) - ring.d,
        alt + u * (p.alt - alt) + 1 - ring.y
      );
    }
    if (!p.grounded) {
      error = Math.max(error, Math.abs(support));
      time += dt;
      runout = 0;
    } else {
      if (time > 0.1) flights.push(time);
      time = 0;
      if (flights.length) runout++;
    }
  }
  dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
  const landed = race.p === p && !race.wreck && runout >= 90 && (!finish || p.d >= finish);
  return {
    miss,
    opening: ring.r - 0.48,
    mass: p.flow.mass,
    error,
    flights,
    landed,
    gps: island.gps?.id,
    pickup,
  };
}

test('stunt ramps stay clear of roads and boat lanes while lifting off-road terrain smoothly', () => {
  const boats = shipping();
  assert.equal(stuntRamps.length, 4);
  for (const r of stuntRamps) {
    const sn = Math.sin(r.heading),
      cs = Math.cos(r.heading);
    const lipX = r.x + sn * r.length,
      lipD = r.d + cs * r.length;
    assert.ok(rampLift(lipX, lipD) > r.height * 0.9, r.id + ' lip height');
    assert.ok(landHeight(r.x, r.d, map.grade(r.x, r.d)) > sea + 1, r.id + ' above sea');
    for (let s = 0; s <= r.length; s += 4) {
      const x = r.x + sn * s,
        d = r.d + cs * s;
      const near = map.nearest(x, d, 30);
      assert.ok(!near || near.dist > near.r.width + 8, r.id + ' overlaps road ' + near?.r?.name);
    }
    for (const b of boats) {
      for (const pt of b.path.points) {
        assert.ok(Math.hypot(pt.x - r.x, pt.d - r.d) > 45, r.id + ' near boat lane');
      }
    }
  }
});

test('riding uphill earns no wheelie points or nitro until the front wheel lifts above the grade', () => {
  for (const heading of [0, Math.PI / 2]) {
    const heightAt = (x, d) => 0.4 * (x * Math.sin(heading) + d * Math.cos(heading));
    const state = { map: { heightAt }, players: 1, stunt: freshStunt() };
    const p = {
      worldX: 0,
      d: 0,
      speed: 18,
      heading,
      pitch: Math.atan(0.4),
      grounded: true,
      frontLoad: 1100,
      rearLoad: 1300,
      nitro: 0,
    };
    const race = { elapsed: 0, p };
    function ride() {
      for (let i = 0; i < 120; i++) {
        race.elapsed += 1 / 120;
        stepStunts(state, race, 1 / 120);
      }
    }
    ride();
    p.frontLoad = 0;
    ride();
    p.pitch += 0.25;
    p.frontLoad = 1100;
    ride();
    assert.equal(state.stunt.points, 0);
    assert.equal(p.nitro, 0);
    p.frontLoad = 0;
    ride();
    assert.match(state.stunt.live, /Wheelie 1\.0 s/);
    assert.ok(state.stunt.points > 0 && p.nitro > 0);
  }
});

test('speed traps, golden rings, stunt combos and trial medals all score and persist', () => {
  const { traps, rings } = map.activities;
  assert.equal(traps.length, 10);
  assert.equal(rings.length, 16);
  assert.equal(rings.filter((r) => r.kind === 'water').length, 4);
  for (const t of traps) {
    assert.ok(t.targets[0] < t.targets[1] && t.targets[1] < t.targets[2]);
    assert.equal(trapMedal(t, t.targets[2] + 2), 'Gold');
    assert.equal(trapMedal(t, t.targets[1]), 'Silver');
    assert.equal(trapMedal(t, t.targets[0]), 'Bronze');
    assert.equal(trapMedal(t, 40), '');
  }
  for (const id of ids.filter((k) => map.courses[k])) {
    const m = trialMedals(map.courses[id]);
    assert.ok(m.gold > 0 && m.silver > m.gold && m.bronze > m.silver);
    assert.equal(medalForTime(map.courses[id], m.gold), 'Gold');
    assert.equal(medalForTime(map.courses[id], m.silver), 'Silver');
    assert.equal(medalForTime(map.courses[id], m.bronze), 'Bronze');
  }

  const saved = [];
  const notices = [];
  const state = {
    map,
    players: 1,
    boat: null,
    trial: null,
    stunt: freshStunt(),
    progress: { visited: {}, best: {}, wins: {}, traps: {}, rings: {}, crews: {}, bestCombo: 0 },
  };
  const trap = traps[0];
  const fakeRace = {
    elapsed: 10,
    wreck: false,
    foot: null,
    driven: null,
    crash: 0,
    knockouts: 0,
    particles: [],
    p: { x: trap.x, d: trap.d, alt: trap.y, speed: 46, side: 0, grounded: true, pitch: 0, heading: trap.heading, nitro: 20 },
  };
  stepActivities(state, fakeRace, 1 / 60, (msg) => notices.push(msg), (p) => saved.push(p));
  assert.ok(state.progress.traps[trap.id] >= 165);
  assert.ok(fakeRace.p.nitro > 35);
  assert.ok(notices.some((m) => /GOLD/.test(m)));

  // Collect a Salt Lake water ring in a boat.
  const waterRing = rings.find((r) => r.kind === 'water');
  state.boat = { x: waterRing.x, d: waterRing.d, alt: sea, speed: 12, heading: 0 };
  stepActivities(state, fakeRace, 1 / 60, (msg) => notices.push(msg), (p) => saved.push(p));
  assert.equal(state.progress.rings[waterRing.id], true);
  assert.ok(notices.some((m) => /SPEEDHOG RING/.test(m)));

  // Freestyle stunt loop: power drift + big air + banking.
  state.boat = null;
  state.stunt = freshStunt();
  fakeRace.p.side = 5.5;
  fakeRace.p.speed = 24;
  for (let i = 0; i < 60; i++) {
    fakeRace.elapsed += 1 / 60;
    stepStunts(state, fakeRace, 1 / 60, () => false);
  }
  assert.ok(state.stunt.points > 100);
  fakeRace.p.side = 0;
  for (let i = 0; i < 240; i++) {
    fakeRace.elapsed += 1 / 60;
    stepStunts(state, fakeRace, 1 / 60, (total) => {
      state.progress.bestCombo = Math.max(state.progress.bestCombo, total);
      return true;
    });
  }
  assert.ok(state.stunt.session > 0 && state.progress.bestCombo === state.stunt.session);
});

test('live crew showdown tracks player rank and records a win across a full lap', () => {
  const life = fleet(map);
  const team = life.teams[0];
  const leader = team.riders[0];
  const state = {
    map,
    life,
    players: 1,
    boat: null,
    trial: null,
    stunt: freshStunt(),
    position: { x: leader.x, d: leader.d, alt: leader.alt },
    progress: { visited: {}, best: {}, wins: {}, traps: {}, rings: {}, crews: {}, bestCombo: 0 },
  };
  const fakeRace = {
    elapsed: 5,
    wreck: false,
    p: { x: leader.x, d: leader.d, alt: leader.alt, nitro: 40 },
  };
  const sd = startShowdown(state, team, fakeRace);
  assert.equal(sd.team, team);
  assert.match(showdownStandings(sd), /YOU/);
  // Simulate advancing cleanly to the end of the lap ahead of the crew.
  sd.progress = sd.lap - 10;
  sd.at = sd.startAt + sd.lap - 10;
  let winMsg = '';
  stepShowdown(state, fakeRace, (m) => (winMsg = m), () => {});
  assert.equal(state.showdown, null);
  assert.equal(state.progress.crews[team.id], true);
  assert.match(winMsg, /SHOWDOWN WON/);
});

test('island UI supports sky mood cycling, speed trap fast travel and crew showdown launch', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 960,
    height: 600,
    reducedMotion: 'reduce',
    search: '?mode=island',
  });
  await page.waitForFunction(() => window.playtest?.island?.life, null, { polling: 100 });
  await page.keyboard.press('l');
  assert.equal(await page.evaluate(() => playtest.island.mood), 1);
  await page.keyboard.press('l');
  assert.equal(await page.evaluate(() => playtest.island.mood), 2);
  await page.keyboard.press('Tab');
  await page.selectOption('#skyMood', '1');
  assert.equal(await page.evaluate(() => playtest.island.mood), 1);
  await page.selectOption('#atlasPlaces', 'trap-bridge');
  assert.match(await page.textContent('#atlasType'), /Speed trap/);
  await page.click('#atlasGo');
  const afterTrapTravel = await page.evaluate(() => {
    const { island, update, updateHud } = playtest;
    for (let i = 0; i < 12; i++) update(1 / 120);
    updateHud();
    return island.gps?.id;
  });
  assert.equal(afterTrapTravel, 'trap-bridge');
  await page.keyboard.press('Tab');
  await page.selectOption('#atlasPlaces', 'crew-lagoon');
  assert.equal(await page.textContent('#atlasStart'), 'Challenge crew');
  await page.click('#atlasStart');
  const sd = await page.evaluate(() => {
    const { island, update, updateHud } = playtest;
    for (let i = 0; i < 12; i++) update(1 / 120);
    updateHud();
    return {
      active: !!island.showdown,
      ranks: document.getElementById('crewRanks').textContent,
      time: document.getElementById('islandTime').textContent,
    };
  });
  assert.equal(sd.active, true);
  assert.match(sd.ranks, /YOU/);
  assert.match(sd.time, /#1/);

  // Verify narrow desktop layout keeps GET OFF clear of the minimap and W prompts Shift.
  await page.setViewportSize({ width: 733, height: 804 });
  await page.keyboard.press('Tab');
  await page.selectOption('#atlasPlaces', 'ramp-dunes');
  assert.match(await page.textContent('#atlasType'), /Stunt ramp.*Red Rock Dunes/);
  await page.click('#atlasGo');
  const ux = await page.evaluate(() => {
    const { update, updateHud } = playtest;
    for (let i = 0; i < 6; i++) update(1 / 120);
    updateHud();
    const map = document.getElementById('islandMapButton').getBoundingClientRect();
    const mount = document.getElementById('mountBike').getBoundingClientRect();
    const overlaps =
      mount.width > 0 &&
      mount.left < map.right &&
      mount.right > map.left &&
      mount.top < map.bottom &&
      mount.bottom > map.top;
    return { overlaps, mountLeft: mount.left, mapRight: map.right, gps: playtest.island.gps?.id };
  });
  assert.equal(ux.overlaps, false, JSON.stringify(ux));
  assert.equal(ux.gps, 'ramp-dunes');
  await page.keyboard.press('w');
  assert.match(await page.textContent('#prompt'), /HOLD SHIFT FOR GAS/);
  assertClean();
});
