import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';

// Recorded against the untouched index.html in d6aec84, before splitting
// v0.3.243 into modules. Each row is a half second at 120 simulation ticks/s.
// These values must never be generated from the game being tested.
const { fields, runs } = JSON.parse(await readFile(new URL('./fixtures/main-243.json', import.meta.url)));

test('stock race, test pad, riding, driving and walking match main v0.3.243', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 640,
    height: 400,
  });
  await page.evaluate(() => menuTest.engine());
  for (const [id, expected] of Object.entries(runs)) {
    const actual = await page.evaluate(
      async ({ id, fields }) => {
        const [route, vehicle, rider, variant] = id.split('-');
        let seed = 33;
        Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
        const el = (id) => document.getElementById(id);
        el('vehicleChoice').value = vehicle;
        el('characterChoice').value = rider;
        el('characterChoice').onchange();
        const { race, update } = playtest;
        race.legacyPhysics = variant === 'legacy';
        race.leanMode = variant !== 'classic';
        await menuTest.launch(route);
        const key = (k, down = true) =>
          window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, cancelable: true }));
        key(variant === 'walk' ? 'f' : 'Shift');
        const trace = [];
        for (let i = 1; i <= 840; i++) {
          if (variant === 'walk') {
            if (i === 145) key('w');
            if (i === 260) key('a');
            if (i === 340) key('a', false);
            if (i === 411) key('Shift');
            if (i === 695) key('c');
          }
          if (variant === 'boost' && i === 90) key('n');
          if (variant === 'turn' || variant === 'tilt') {
            if (i === 228) key('a');
            if (i === 278) key('a', false);
            if (i === 432) key('d');
            if (i === 505) key('d', false);
            if (i === 625) key('s');
            if (i === 694) key('s', false);
          }
          update(1 / 120);
          if (i % 60) continue;
          const state = { ...race.p, car: race.driven, foot: race.foot, wreck: !!race.wreck };
          trace.push(fields.map((path) => path.split('.').reduce((v, k) => v?.[k], state) ?? null));
        }
        return trace;
      },
      { id, fields }
    );
    assert.equal(actual.length, expected.length);
    for (const [i, row] of actual.entries())
      for (const [j, value] of row.entries()) {
        const baseline = expected[i][j];
        const where = id + ' at ' + (i + 1) / 2 + ' s, ' + fields[j];
        if (typeof baseline === 'number') {
          assert.ok(
            Number.isFinite(value) && Math.abs(value - baseline) < 1e-5,
            where + ' was ' + value + ', expected ' + baseline
          );
        } else assert.equal(value, baseline, where);
      }
    assertClean();
  }
});

// Use the stock test course's spawn command so the impact goes through the
// normal tyre, vehicle, rider, damage and recovery code. Timings and expected
// motion were captured from d6aec84, like the driving traces above.
test('parked car impacts, ejection, vehicle damage and recovery match v0.3.243', async (t) => {
  const scenarios = JSON.parse(await readFile(new URL('./fixtures/impacts-243.json', import.meta.url)));
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    reducedMotion: 'reduce',
    width: 480,
    height: 300,
  });
  await page.evaluate(() => menuTest.engine());
  for (const [vehicle, { spawn, frames, ejection }] of Object.entries(scenarios)) {
    const trace = await page.evaluate(
      async ({ vehicle, spawn, ticks }) => {
        let seed = 808;
        Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
        document.getElementById('vehicleChoice').value = vehicle;
        await menuTest.launch('physics');
        const { race, update } = playtest;
        const key = (key, down = true) =>
          window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, cancelable: true }));
        const press = (k) => {
          key(k);
          key(k, false);
        };
        key('Shift');
        key('n');
        const frames = {};
        let ejection = null;
        for (let i = 1; i <= ticks.at(-1); i++) {
          if (i === spawn) press('3');
          if (i === 1010) {
            press('r');
            key('Shift');
          }
          update(1 / 120);
          if (race.wreck) ejection ??= i;
          if (!ticks.includes(i)) continue;
          const { p, traffic, driven, wreck } = race;
          const other = traffic.at(-1);
          frames[i] = [
            p.d,
            p.speed,
            p.health,
            !!wreck,
            driven?.damage ?? null,
            other?.d ?? null,
            other?.damage ?? null,
          ];
        }
        return { ejection, frames };
      },
      { vehicle, spawn, ticks: Object.keys(frames).map(Number) }
    );
    assert.equal(trace.ejection, ejection, vehicle + ' ejection');
    for (const [tick, row] of Object.entries(frames)) {
      const actual = trace.frames[tick];
      for (const [i, v] of row.entries()) {
        const where = vehicle + ' at tick ' + tick + ' field ' + i;
        if (typeof v === 'number')
          assert.ok(
            Number.isFinite(actual[i]) && Math.abs(v - actual[i]) < 1e-5,
            where + ' got ' + actual[i] + ', expected ' + v
          );
        else assert.equal(actual[i], v, where);
      }
    }
    assertClean();
  }
});
