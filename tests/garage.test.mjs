import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, gamePage } from './harness.mjs';
import { cleanBuild, parts, presets, tune } from '../src/garage/builds.js';
import { visitBike } from '../src/garage/model.js';
import { I } from '../src/math.js';

test('all parts work on all presets and optional parts can be stripped off', () => {
  for (const [, preset] of presets) {
    for (const [key, [, choices]] of Object.entries(parts)) {
      for (let value = 0; value < choices.length; value++) {
        const b = { ...preset, [key]: value };
        assert.deepEqual(cleanBuild(b), b);
        visitBike({ build: tune(b) }, I, (_, m) => assert.ok(m.every(Number.isFinite)));
      }
    }
    const bare = tune({
      ...preset,
      nose: 0,
      guards: 0,
      tank: 0,
      seat: 0,
      exhaust: 0,
      wing: 0,
      screen: 0,
      luggage: 0,
      lights: 0,
      protection: 0,
      graphic: 0,
      number: 0,
    });
    assert.ok(bare.mass < tune(preset).mass);
    const groups = new Set();
    visitBike({ build: bare }, I, (part) => groups.add(part.group));
    for (const group of ['tank', 'nose', 'seat', 'tail', 'frontguard', 'rearguard', 'exhaust'])
      assert.ok(!groups.has(group));
  }
});

test('mass, length and power have handling costs, paint has none', () => {
  const b = presets[0][1],
    regular = tune(b);
  for (const change of [{ size: 130 }, { length: 145 }, { fork: 3 }, { arm: 3 }, { engine: 3 }]) {
    const modified = tune({ ...b, ...change });
    assert.ok(modified.mass > regular.mass);
    assert.ok(modified.agility < regular.agility);
    assert.ok(modified.brake < regular.brake);
  }
  assert.equal(tune({ ...b, paint: '00aabb' }).mass, regular.mass);
  assert.ok(tune({ ...b, front: 0, rear: 0 }).grip < regular.grip);
  assert.equal(tune({ engine: -4, size: 999, length: 3, metal: 'invalid' }).scale, 1.35);
});

test('phone builder updates stats, persists mixed parts, cancels edits and restores stock', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
  });
  const open = () =>
    page.evaluate(() => {
      document.querySelector('[data-go=garage]').click();
      document.getElementById('buildBike').click();
    });
  await open();
  const result = await page.evaluate(() => {
    const $ = (s) => document.querySelector(s);
    const agility = () => parseInt($('#rating-agility').textContent);
    const before = agility();
    $('[data-key=fork][data-step="-1"]').click();
    $('[data-key=arm][data-step="-1"]').click();
    const after = agility();
    $('[data-section=Running]').click();
    $('[data-key=engine][data-step="1"]').click();
    $('[data-key=front][data-step="-1"]').click();
    $('[data-section=Body]').click();
    $('[data-key=tank][data-step="1"]').click();
    $('[data-key=tank][data-step="1"]').click();
    $('[data-section=Paint]').click();
    $('[data-key=paint][data-swatch="15d9ba"]').click();
    const preview = $('#noPreview').hidden && $('#bikePreview').width > 0;
    const stats = $('#bikeStats').textContent;
    $('#equipBike').click();
    return { before, after, preview, stats };
  });
  assert.ok(result.preview && result.after < result.before);
  assert.match(result.stats, /265 kW/);
  await page.reload();
  await open();
  const saved = await page.evaluate(async () => {
    document.getElementById('shuffleBike').click();
    document.getElementById('labClose').click();
    await menuTest.launch('free');
    return playtest.race.p.build.b;
  });
  assert.deepEqual(saved, {
    ...presets[0][1],
    fork: 3,
    arm: 3,
    engine: 3,
    front: 0,
    tank: 0,
    paint: '15d9ba',
  });
  await page.reload();
  await open();
  assert.equal(
    await page.evaluate(async () => {
      document.getElementById('factoryBike').click();
      await menuTest.launch('pad');
      return playtest.race.p.build;
    }),
    null
  );
  assertClean();
});

test('on the drift pad the V8 pulls harder and a longer bike turns less', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 640,
    height: 360,
    reducedMotion: 'reduce',
  });
  const [single, v8, short, long] = await page.evaluate(async () => {
    document.querySelector('[data-go=garage]').click();
    await menuTest.engine();
    const runs = [];
    for (const [slot, value] of [
      ['engine', 0],
      ['engine', 3],
      ['length', 85],
      ['length', 145],
    ]) {
      const $ = (id) => document.getElementById(id);
      $('buildBike').click();
      $('bikePreset').value = '1';
      $('bikePreset').dispatchEvent(new Event('change'));
      if (slot === 'engine') document.querySelector('[data-section=Running]').click();
      $('part-' + slot).value = value;
      $('part-' + slot).dispatchEvent(new Event('input', { bubbles: true }));
      $('equipBike').click();
      await menuTest.launch('pad');
      const { race, update } = playtest,
        p = race.p;
      const turn = slot === 'length',
        key = turn ? 'd' : 'Shift',
        start = p.heading;
      if (turn) Object.assign(p, { speed: 22, frontOmega: 22 / 0.43, rearOmega: 22 / 0.43 });
      window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      for (let i = 0; i < (turn ? 60 : 480); i++) update(1 / 120);
      window.dispatchEvent(new KeyboardEvent('keyup', { key }));
      if (race.wreck) throw Error('bike crashed during comparison');
      runs.push(turn ? Math.abs(p.heading - start) : p.speed);
    }
    return runs;
  });
  assert.ok(single > 0 && v8 > single * 1.1, JSON.stringify({ single, v8 }));
  assert.ok(long > 0 && short > long * 1.1, JSON.stringify({ short, long }));
  assertClean();
});

test('older bikes keep their original parts and final drive, upgrades work independently', () => {
  const old = { frame: 2, engine: 3, front: 0, rear: 4, rim: '11cc22', size: 105 };
  const street = tune(old);
  for (const key in old) assert.equal(street.b[key], old[key]);
  for (const k of ['gearing', 'wing', 'screen', 'luggage', 'protection', 'lights', 'graphic', 'number'])
    assert.equal(street.b[k], 0);
  const short = tune({ ...old, gearing: 1 }),
    tall = tune({ ...old, gearing: 2 });
  assert.ok(short.drive > street.drive && street.drive > tall.drive);
  assert.ok(short.gearing < street.gearing && street.gearing < tall.gearing);
  assert.equal(tune({ ...old, graphic: 1, number: 56 }).mass, street.mass);
  assert.equal(tune({ ...old, engine: 4 }).electric, true);
  assert.equal(tune({ ...old, engine: 5 }).kw, 360);
  const kit = tune({ ...old, nose: 0, seat: 0, screen: 2, wing: 2, luggage: 2 });
  const groups = new Set();
  visitBike({ build: kit }, I, (p) => groups.add(p.group));
  assert.ok(groups.has('nose') && groups.has('tail') && !groups.has('seat'));
  assert.ok(kit.mass > street.mass);
});

test('named presets keep kit, paint, gearing and race numbers on reload and can be deleted', async (t) => {
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 390,
    height: 844,
    reducedMotion: 'reduce',
  });
  const open = () =>
    page.evaluate(() => {
      document.querySelector('[data-go=garage]').click();
      document.getElementById('buildBike').click();
    });
  await open();
  await page.selectOption('#bikePreset', '6');
  await page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    const panel = (name) => document.querySelector('[data-section=' + name + ']').click();
    const set = (k, v) => {
      const input = $('part-' + k);
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    panel('Kit');
    set('wing', 3);
    set('protection', 2);
    set('lights', 1);
    panel('Running');
    set('gearing', 1);
    panel('Detail');
    set('lamp', '#33bb77');
    set('number', 83);
    $('savePreset').click();
    $('presetName').value = 'Electric 83';
    $('writePreset').click();
    $('shuffleBike').click();
    $('equipBike').click();
  });
  await page.reload();
  await open();
  await page.selectOption('#bikePreset', { label: 'Electric 83' });
  const build = await page.evaluate(async () => {
    document.getElementById('equipBike').click();
    await menuTest.launch('free');
    return playtest.race.p.build.b;
  });
  assert.deepEqual(build, {
    ...presets[6][1],
    wing: 3,
    protection: 2,
    lights: 1,
    gearing: 1,
    lamp: '33bb77',
    number: 83,
  });
  await page.reload();
  await open();
  const remaining = await page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    $('savePreset').click();
    $('presetSlot').value = '0';
    $('presetSlot').dispatchEvent(new Event('change'));
    $('deletePreset').click();
    $('deletePreset').click();
    return $('myPresets').children.length;
  });
  assert.equal(remaining, 0);
  assertClean();
});
