import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { buildIsland, landHeight } from '../src/island/terrain.js';
import { ids, eventCourse } from '../src/island/trips.js';
import { districts } from '../src/island/scenery.js';
import { sea } from '../src/island/network.js';
import { onLane, project } from '../src/island/lanes.js';
import { fleet, schedule } from '../src/island/motoring.js';
import { meetTeam, teamGuide } from '../src/island/crews.js';
import { neighbourhoods, activeResidents, walkStreet } from '../src/island/residents.js';
import { shipping, vesselAt } from '../src/island/sea-lanes.js';
import { launchBoat, steerBoat } from '../src/island/boating.js';

const copper = JSON.parse(await readFile(new URL('../examples/copper-pass.json', import.meta.url))).course;
const map = buildIsland(copper);
map.courses = Object.fromEntries(ids.map((id) => [id, eventCourse(map, id)]));
map.districts = districts(map);
const distance = (a, b) => Math.hypot(a.x - b.x, a.d - b.d);

test('traffic follows legal lanes in both directions and cannot jump legs across the lap seam', () => {
  const { drivers } = fleet(map);
  const tracks = new Set(drivers.map((a) => a.route));
  const roads = new Set();
  for (const route of tracks) {
    const { length, path } = route;
    const end = onLane(route, length - 0.25),
      start = onLane(route, 0.25);
    assert.ok(distance(end, start) < 0.51);
    const a = { route, at: length - 0.25 };
    assert.ok(project(a, start.x, start.d) < 1e-6);
    assert.ok(Math.abs(a.at - length - 0.25) < 1e-6);
    for (const q of path) {
      const p = onLane(route, q.at);
      assert.ok(p.limit > 0 && Number.isFinite(p.heading + p.alt));
      const near = map.nearest(p.x, p.d, 32);
      assert.ok(near && near.dist < near.r.width, route.id);
      assert.equal(!!map.districts.visit(p.x, p.d, null, 0.35), false, route.id + ' ' + p.x + ',' + p.d);
      if (p.turn && Math.abs(p.range) < 24 && route.lane > 4) {
        // The centre of the path can be legal while a bumper clips the verge.
        const sn = Math.sin(p.heading),
          cs = Math.cos(p.heading);
        for (const x of [-1.1, 1.1])
          for (const z of [-2.2, 2.2]) {
            const corner = map.nearest(p.x + x * cs + z * sn, p.d - x * sn + z * cs, 32);
            assert.ok(corner && corner.dist < corner.r.width, route.id + ' at ' + p.turn.node);
          }
      }
      roads.add(q.road);
    }
  }
  for (const road of map.roads) if (road.kind !== 'dock') assert.ok(roads.has(road), road.name);
});

function approach(life, node, id, reverse, kind, range, speed = 0, wait = 0) {
  const a = life.drivers.find((v) => v.kind === kind && v.route.id === id && v.route.reverse === reverse);
  const apex = a.route.path.find((p) => p.turn?.node === node && p.range === 0);
  return Object.assign(a, { at: apex.at - range, speed, wait });
}

test('a tight inside turn cannot take a car through a bike waiting in front of it', () => {
  const life = fleet(map);
  const bike = approach(life, 'mine', 'express', false, 'bike', 19);
  const car = approach(life, 'mine', 'ridge', false, 'car', 18.4);
  life.drivers = [car, bike];
  life.teams = [];
  for (let i = 0; i < 130; i++) {
    life.clock += 0.1;
    schedule(life, [], 0.1);
    assert.ok(distance(car, bike) > 4);
    if (i === 0) {
      assert.equal(car.speed, 0);
      assert.ok(bike.speed > 0);
    }
  }
  assert.ok(car.range < -22 || !car.turn);
});

test('a crossing stays clear for the last car in a convoy, then lets a waiting street through', () => {
  const life = fleet(map);
  const leaving = approach(life, 'city', 'express', true, 'car', 14, 6);
  const waiting = approach(life, 'city', 'dunes', false, 'car', 27, 0, 12);
  life.drivers = [waiting, leaving];
  life.teams = [];
  function advance() {
    life.clock += 0.1;
    schedule(life, [], 0.1);
  }
  advance();
  assert.equal(life.priority.get('city')?.id, leaving.id);
  assert.equal(waiting.speed, 0);
  for (let i = 0; i < 180; i++) {
    advance();
    assert.ok(distance(leaving, waiting) > 5);
  }
  assert.ok(leaving.range < -22 || !leaving.turn);
  assert.ok(waiting.range < -22 || !waiting.turn);
});

test('unobserved traffic keeps moving, racers change places and every crew has a safe rendezvous', () => {
  const life = fleet(map);
  neighbourhoods(map, life);
  const moving = life.drivers.filter((a) => !a.parked);
  const seen = new Set();
  const away = teamGuide(life.teams[0], { x: -928, d: 16 }, map);
  assert.ok(away.joining && away.line.length > 30 && away.length > 300);
  assert.ok(
    life.teams[0].route.stops.some(
      (id) =>
        map.nodes[id] === away.point ||
        Math.hypot(map.nodes[id][0] - away.point[0], map.nodes[id][1] - away.point[1]) < 0.01
    )
  );
  assert.ok(moving.filter((a) => a.kind === 'car').length > 100);
  assert.ok(moving.filter((a) => a.kind === 'bike').length >= 30);
  assert.equal(life.teams.length, 8);
  for (let i = 0; i < 7200; i++) {
    life.clock += 0.1;
    schedule(life, [], 0.1);
    if (i % 40 !== 0) continue;
    for (const a of moving)
      assert.ok(a.wait < 45, 'Vehicle ' + a.id + ' blocked near ' + a.to + ' at ' + life.clock);
    for (const t of life.teams) {
      const leader = t.riders[0];
      seen.add(leader.name);
      assert.ok(t.riders.every((a, k) => a.rank === k + 1 && leader.at >= a.at));
      const meet = meetTeam(map, life, t);
      assert.ok(life.drivers.every((q) => distance(meet, q) > 14));
      const guide = teamGuide(t, meet, map);
      assert.equal(guide.label, leader.name);
      assert.ok(guide.line.length > 20 && Number.isFinite(guide.length));
    }
  }
  assert.ok(seen.size > life.teams.length);
  assert.ok(life.racers.some((a) => a.lap >= 2));
  assert.ok(moving.every((a) => a.at - a.origin > 800 && Number.isFinite(a.x + a.d + a.heading + a.speed)));
  assert.ok(life.bays.every((a) => !a.speed && !a.body));
});

test('people use local paths, wave at the rider and move out of a collision course', () => {
  const life = fleet(map);
  neighbourhoods(map, life);
  const rider = { x: -600, d: -840, heading: 0, speed: 0 };
  activeResidents(life, [rider]);
  assert.ok(life.residents.length > 450 && life.nearby.length < 40);
  for (const w of life.nearby) walkStreet(w, 0, 1 / 30, [rider], map.grade);
  const fan = life.nearby.find((w) => w.wave > 0);
  assert.ok(fan);
  const runner = life.nearby.find((w) => w.role === 'run');
  const cyclist = life.nearby.find((w) => w.role === 'cycle');
  assert.ok(runner && cyclist);
  const start = { ...cyclist };
  const x = fan.x;
  Object.assign(rider, { x: x - 0.25, d: fan.d - 6, speed: 20 });
  for (let i = 1; i <= 20; i++)
    for (const w of [fan, cyclist, runner]) walkStreet(w, i / 30, 1 / 30, [rider], map.grade);
  assert.ok(fan.x - x > 1);
  assert.ok(cyclist.steps > 0 && distance(cyclist, start) > 2);
  assert.ok(Math.abs(runner.stride) > 0.001);
  activeResidents(life, [{ x: -928, d: 16 }]);
  assert.ok(!life.nearby.includes(fan));
  assert.ok(life.nearby.length > 4);
});

test('seagoing traffic clears the shore and the rental steers beneath the bridge, stops and reverses', () => {
  const boats = shipping();
  assert.deepEqual(new Set(boats.map((q) => q.kind)), new Set(['cargo', 'sail', 'speed', 'ferry']));
  for (const path of new Set(boats.map((q) => q.path))) {
    for (const p of path.points)
      for (const [x, d] of [
        [0, 6],
        [0, -6],
        [6, 0],
        [-6, 0],
      ]) {
        const h = map.grade(p.x + x, p.d + d);
        assert.ok(h < sea - 0.3);
      }
  }
  for (const q of boats) {
    const start = vesselAt(q, 1, {});
    assert.ok(distance(start, vesselAt(q, 3)) >= 7.9);
    assert.ok(Math.abs(start.alt - sea) < 0.1);
  }
  const boat = launchBoat(),
    life = { boats, clock: 0 };
  function ride(n, gas, turn = 0, backInput = false) {
    for (let i = 0; i < n; i++) {
      life.clock += 1 / 120;
      steerBoat(boat, 1 / 120, { gas, turn, backInput }, map, life);
      assert.ok(landHeight(boat.x, boat.d, map.grade(boat.x, boat.d)) < sea);
    }
  }
  ride(2700, true);
  assert.ok(boat.x > -550 && boat.speed > 16);
  const h = boat.heading;
  ride(120, true, -1);
  assert.ok(boat.heading < h - 0.7 && boat.roll > 0.05);
  ride(600, false, 0, true);
  assert.ok(boat.vx * Math.sin(boat.heading) + boat.vd * Math.cos(boat.heading) < -1);
  ride(7200, true);
  assert.ok(Math.abs(boat.alt - sea) < 0.09);
});

test('a phone can leave a bike, drive a parked car, join a live crew and pilot the rental', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    phone: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
    search: '?mode=island',
  });
  await page.waitForFunction(() => window.playtest?.island?.life, null, { polling: 100 });
  async function run(n, keys = [], render = false) {
    for (const k of keys) await page.keyboard.down(k);
    const state = await page.evaluate(
      ({ n, render: draw }) => {
        const { island, race, update, render, updateHud, diag } = playtest;
        for (let i = 0; i < n; i++) update(1 / 120);
        updateHud();
        if (draw) render(1 / 60);
        const { life, boat, team } = island;
        const p = boat || race.p;
        return {
          speed: p.speed,
          x: p.x,
          d: p.d,
          heading: p.heading,
          hp: race.p.health,
          clock: life.clock,
          boat: !!boat,
          driver: race.driven?.driverId,
          foot: !!race.foot,
          team: team?.id,
          crew: life.racers.filter((a) => a.body).map((a) => a.name),
          closed: life.closed,
          cars: race.traffic.length,
          bikes: race.rivals.length,
          people: life.nearby.length,
          mount: document.getElementById('mountText').textContent,
          errors: diag.errors.length,
          gl: document.getElementById('game').getContext('webgl').getError(),
        };
      },
      { n, render }
    );
    for (const k of keys) await page.keyboard.up(k);
    assert.equal(state.errors + state.gl, 0);
    return state;
  }
  const tap = (id) => page.locator('#' + id).tap();
  const map = async (id, button = 'atlasGo') => {
    await tap('islandMapButton');
    await page.selectOption('#atlasPlaces', id);
    await tap(button);
  };
  const start = await run(15);
  const touchBrake = () => page.textContent('.touch [data-k="s"]');
  assert.equal(await touchBrake(), 'BACK ↑');
  assert.equal(await page.textContent('#islandBrake'), 'Space');
  assert.ok(start.people >= 10 && start.cars >= 3 && start.cars < 20);
  assert.deepEqual(start.crew, ['JUNO', 'KITE', 'NOVA']);
  assert.ok((await page.locator('#islandCrew').boundingBox()).height < 64);
  await tap('mountBike');
  assert.ok((await run(65)).foot);
  await run(62, ['a']);
  const atCar = await run(116, ['Shift', 'w']);
  assert.equal(atCar.mount, 'GET IN');
  await tap('mountBike');
  const driving = await run(196, ['Shift']);
  assert.equal(await touchBrake(), 'BRAKE');
  assert.equal(await page.textContent('#islandBrake'), 'S');
  assert.ok(driving.driver >= 0 && driving.speed > 5);
  const stopped = await run(215, ['s']);
  assert.ok(Math.abs(stopped.speed) < 0.2);
  await tap('mountBike');
  assert.ok((await run(8)).foot);
  await map('bay');
  await run(10);
  await map('pier');
  const restored = await page.evaluate((id) => {
    const c = playtest.race.traffic.find((t) => t.driverId === id);
    return c && { x: c.x, d: c.d, parked: c.parked };
  }, driving.driver);
  assert.ok(restored?.parked && distance(stopped, restored) < 0.05, JSON.stringify(restored));
  await tap('islandMapButton');
  await page.selectOption('#atlasPlaces', 'crew-lagoon');
  assert.equal(await page.textContent('#atlasGo'), 'Ride along');
  assert.match(await page.textContent('#atlasDetail'), /JUNO/);
  await tap('atlasGo');
  const join = await run(516, [], true);
  assert.equal(join.team, 'crew-lagoon');
  assert.ok(join.crew.length > 0 && join.clock > driving.clock);
  assert.equal(join.hp, 100);
  await map('marina');
  const dock = await run(4);
  assert.ok(dock.people > 4 && dock.cars === 0 && !dock.foot);
  assert.equal(await page.textContent('#islandActionName'), 'Take a boat');
  await tap('islandAction');
  assert.ok((await run(2)).boat);
  await tap('pause');
  await tap('restartRace');
  assert.ok((await run(2)).boat);
  assert.equal(await touchBrake(), 'BRAKE');
  assert.equal(await page.textContent('#islandBrake'), 'S');
  const client = await page.context().newCDPSession(page);
  async function point(k, id) {
    const b = await page.locator('.touch [data-k="' + k + '"]').boundingBox();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, id };
  }
  const gas = await point('shift', 1),
    right = await point('d', 2);
  const touch = (type, ...touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', gas);
  const lake = await run(2700, [], true);
  assert.ok(lake.boat && lake.x > -590 && lake.speed > 12, JSON.stringify(lake));
  assert.ok(await page.locator('#speed').isVisible());
  await touch('touchStart', gas, right);
  const turn = await run(90);
  assert.ok(turn.heading > lake.heading + 0.5);
  await touch('touchEnd');
  await tap('islandAction');
  const back = await run(3);
  assert.ok(!back.boat && back.x === dock.x && back.d === dock.d);
  assert.equal(await touchBrake(), 'BACK ↑');
  await map('pier', 'atlasStart');
  const trial = await run(12);
  assert.ok(trial.closed && !trial.cars && !trial.bikes);
  assertClean();
});
