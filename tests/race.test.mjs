import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { drive, impact } from './traces.mjs';

const fixture = async (name) => JSON.parse(await readFile(new URL('./fixtures/' + name, import.meta.url)));
const setup = async (t) => {
  const game = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 640,
    height: 400,
  });
  await game.page.evaluate(() => menuTest.engine());
  return game;
};
function matches(actual, expected, where) {
  if (typeof expected === 'number')
    assert.ok(
      Number.isFinite(actual) && Math.abs(actual - expected) < 1e-5,
      where + ' was ' + actual + ', expected ' + expected
    );
  else assert.equal(actual, expected, where);
}

// These values were recorded from finished games, using their untouched
// index.html, and must never be generated from the game being tested.
//   main-243, impacts-243: d6aec84, before v0.3.243 was split into modules.
//   live-290: 5af7251, the reference for Carve riding and collisions.
//   blasts-486: 4dd4334, the six grenade and dynamite runs which changed
//   with the published blast and crater handling. The other 17 rides and
//   both impact sequences still match the earlier release.
// Each row is a half second at 120 simulation ticks/s.
const old = await fixture('main-243.json');
const oldImpacts = await fixture('impacts-243.json');
const live = await fixture('live-290.json');
const blasts = await fixture('blasts-486.json');

// v0.3.288 raised the handlebars and rebuilt the bodywork. These old runs
// touch another bike, so they only match until then. live-290 has them whole.
const contact = {
  'city-bike-human': 3,
  'emerald-bike-bunny': 3,
  'hills-car-human': 3.5,
  'hills-bike-human-classic': 3.5,
  'hills-car-human-turn': 2,
};

test('stock race, test pad, riding, driving and walking match main v0.3.243', async (t) => {
  const { page, assertClean } = await setup(t);
  for (const [id, expected] of Object.entries(old.runs)) {
    const actual = await page.evaluate(drive, { id, fields: old.fields, handling: 1 });
    assert.equal(actual.length, expected.length);
    for (const [i, row] of expected.entries()) {
      const time = (i + 1) / 2;
      if (time > (contact[id] ?? Infinity)) break;
      for (const [j, v] of row.entries())
        matches(actual[i][j], v, id + ' at ' + time + ' s, ' + old.fields[j]);
    }
    assertClean();
  }
});

test('Carve matches the published handling, bike contact and v0.3.486 blasts and craters', async (t) => {
  const { page, assertClean } = await setup(t);
  for (const [id, expected] of Object.entries({ ...live.runs, ...blasts })) {
    const actual = await page.evaluate(drive, { id, fields: live.fields, handling: 2 });
    assert.equal(actual.length, expected.length);
    for (const [i, row] of expected.entries())
      for (const [j, v] of row.entries())
        matches(actual[i][j], v, id + ' at ' + (i + 1) / 2 + ' s, ' + live.fields[j]);
    assertClean();
  }
});

// Use the stock test course's spawn command so the impact goes through the
// normal tyre, vehicle, rider, damage and recovery code.
test('parked car impacts, ejection, vehicle damage and recovery match', async (t) => {
  const { page, assertClean } = await setup(t);
  for (const [version, handling, scenarios] of [
    ['v0.3.243', 1, oldImpacts],
    ['v0.3.290', 2, live.impacts],
  ])
    for (const [vehicle, { spawn, frames, ejection }] of Object.entries(scenarios)) {
      const trace = await page.evaluate(impact, {
        vehicle,
        spawn,
        handling,
        ticks: Object.keys(frames).map(Number),
      });
      assert.equal(trace.ejection, ejection, vehicle + ' ejection in ' + version);
      for (const [tick, row] of Object.entries(frames)) {
        // The rider falls differently from the current handlebars.
        if (vehicle === 'bike' && handling === 1 && tick > ejection && tick < 1010) continue;
        for (const [i, v] of row.entries())
          matches(trace.frames[tick][i], v, vehicle + ' at tick ' + tick + ' field ' + i + ' in ' + version);
      }
      assertClean();
    }
});
