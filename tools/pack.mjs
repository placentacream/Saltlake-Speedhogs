// Example: npm run pack -- examples/copper-pass.json
// Materialize a separate playable file only after a real browser has loaded
// the course, moved the bike and rendered the thumbnail without GL errors.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import assert from 'node:assert/strict';
import { browserFor, gamePage, inspectRider } from '../tests/harness.mjs';
import { documentFor } from './build.mjs';
import { editionFor } from './edition.mjs';

const input = process.argv[2] || 'examples/copper-pass.json';
const source = await readFile(input);
if (source.length > 65536) throw Error('The game editor accepts files up to 64 KiB.');
const edition = editionFor(JSON.parse(source));
const stem = basename(input, extname(input)).replace(/[^a-z0-9_-]+/gi, '-') || 'custom';
const output = join('.artifacts', stem);
const browser = await browserFor();
try {
  const preview = await gamePage(browser, {
    width: 720,
    height: 350,
    manual: true,
    reducedMotion: 'reduce',
    html: await documentFor({ test: true, edition }),
  });
  const { page } = preview;
  await page.evaluate(() => document.getElementById('speaker').click());
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.evaluate(() => window.menuTest.engine());
  await page.keyboard.down('Shift');
  const run = await page.evaluate(() => {
    const { race, track, update } = window.playtest;
    if (race.mode !== 'race') throw Error('Could not enter the custom race');
    for (let i = 0; i < 120; i++) update(1 / 120);
    return {
      distance: race.p.d,
      speed: race.p.speed,
      name: track.course.name,
      paint: race.p.color,
      route: !!track.path3,
      rivals: race.rivals.length,
    };
  });
  await page.keyboard.up('Shift');
  assert.equal(run.name, edition.course.name);
  assert.equal(run.route, !!edition.course.path);
  assert.equal(run.rivals, edition.course.crowd ? 5 : 0);
  assert.equal(run.paint, edition.bike.paint ?? 'e9b42f');
  assert.ok(
    Number.isFinite(run.distance) && run.distance > 0 && Number.isFinite(run.speed) && run.speed > 0,
    'Throttle test failed at the start line'
  );
  const { poster, glError } = await page.evaluate(inspectRider, true);
  assert.equal(glError, 0);
  assert.match(poster, /^data:image\/webp;base64,.{1000}/);
  preview.assertClean();
  await page.close();

  const html = await documentFor({ edition: { ...edition, poster } });
  const release = await gamePage(browser, { manual: true, reducedMotion: 'reduce', html });
  await release.page.keyboard.press('Enter');
  const card = release.page.locator('[data-route=custom]');
  assert.equal(await card.locator('strong').textContent(), run.name);
  await release.page.keyboard.press('Enter');
  await release.page.waitForFunction(() => document.body.dataset.view === 'play', null, { polling: 100 });
  assert.ok((await release.page.locator('#courseMeta').textContent()).startsWith(run.name + ' ·'));
  release.assertClean();

  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'course.json'), JSON.stringify(edition.course, null, 2) + '\n');
  await writeFile(join(output, 'index.html'), html);
  console.log('Verified ' + run.name + ' and built ' + join(output, 'index.html'));
} finally {
  await browser.close();
}
