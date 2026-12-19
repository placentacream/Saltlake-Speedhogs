import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { browserFor, gamePage } from './harness.mjs';
import { shuffled } from '../src/music/playlist.js';

const theme = 'Saltlake Speedhogs';
const tracks = [theme, 'Backlog Speedhog', 'Bogged in Saltlake', 'Brooklyn Saltlake'];

test('each shuffle plays the complete soundtrack with no repeats at the boundaries', () => {
  const source = Object.freeze(tracks.slice());
  for (const random of [() => 0, () => 0.99999, Math.random]) {
    let previous = theme;
    for (let i = 0; i < 30; i++) {
      const songs = shuffled(source, previous, random);
      assert.notEqual(songs[0], previous);
      assert.deepEqual(songs.slice().sort(), tracks.slice().sort());
      previous = songs.at(-1);
    }
  }
  assert.deepEqual(shuffled([theme], theme), [theme]);
  assert.deepEqual(shuffled([], theme), []);
});

test('the standalone game plays real MP3s through the intro, race, pause, shuffle and park', async (t) => {
  // Allow only the standalone document. The browser decodes the embedded
  // songs in real time while the renderer waits for manual frames.
  const { page, assertClean } = await gamePage(await browserFor(t), {
    manual: true,
    width: 680,
    height: 390,
    html: await readFile('index.html', 'utf8'),
  });
  page.setDefaultTimeout(90000);
  const click = (id) => page.evaluate((id) => document.getElementById(id).click(), id);
  const press = (key) => page.keyboard.press(key);
  const state = () =>
    page.evaluate(() => {
      const a = document.getElementById('music');
      return { track: a.title, time: a.currentTime, paused: a.paused, loop: a.loop, volume: a.volume };
    });
  const playing = async (previous = '') => {
    await page.waitForFunction(
      (previous) => {
        const a = document.getElementById('music');
        return (
          !a.paused &&
          !a.error &&
          a.title !== previous &&
          a.duration > 90 &&
          a.currentTime > 0.06 &&
          a.currentSrc.startsWith('data:audio/mpeg;') &&
          a.webkitAudioDecodedByteCount > 0
        );
      },
      previous,
      { polling: 100 }
    );
    return state();
  };
  assert.equal((await state()).track, theme);
  await press('Enter'); // skip intro, unlocking sound under the browser autoplay policy
  const opening = await playing();
  assert.equal(opening.track, theme);
  assert.ok(opening.loop);
  await click('speaker');
  assert.ok((await state()).paused);
  await click('speaker');
  assert.equal((await playing()).track, theme);
  await press('Enter');
  await press('Enter');
  const first = await playing(theme);
  assert.ok(!first.loop && first.volume < opening.volume);
  await press('Escape');
  const pause = await state();
  assert.ok(pause.paused);
  await press('Escape');
  const resume = await playing();
  assert.equal(resume.track, pause.track);
  assert.ok(resume.time >= pause.time);
  await click('sound');
  assert.ok((await state()).paused);
  await click('sound');
  assert.equal((await playing()).track, first.track);

  const order = [first.track];
  for (let i = 0; i < 4; i++) {
    // Seek near the end, then let Chromium issue its own ended event.
    await page.evaluate(() => {
      const a = document.getElementById('music');
      a.currentTime = a.duration - 0.2;
    });
    order.push((await playing(order.at(-1))).track);
  }
  assert.deepEqual(order.slice(0, 4).sort(), tracks.slice().sort());
  assert.notEqual(order[3], order[4]);
  await press('p');
  await click('toTitle');
  const menu = await playing();
  assert.equal(menu.track, theme);
  assert.ok(menu.loop);
  await click('freeMenu');
  const park = await playing(theme);
  assert.ok(!park.loop);
  await press('r');
  assert.equal((await playing()).track, park.track);
  assertClean();
});
