import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { buildIsland, landHeight } from '../src/island/terrain.js';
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
