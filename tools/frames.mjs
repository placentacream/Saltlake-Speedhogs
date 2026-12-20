// Re-render the fallback artwork and course thumbnails using the real game.
// Run after changing the opening models, title lighting or stock courses.
import { writeFile } from 'node:fs/promises';
import { browserFor, gamePage, openingPage, inspectRider } from '../tests/harness.mjs';

const browser = await browserFor();
async function saveFrame(name, url) {
  if (!url.startsWith('data:image/webp;base64,')) throw Error('Missing WebP for ' + name);
  await writeFile('src/title/' + name + '.webp', Buffer.from(url.split(',')[1], 'base64'));
}
try {
  const opening = await openingPage(browser);
  for (const [name, w, h] of [
    ['start', 1600, 940],
    ['portrait', 1280, 1280],
  ]) {
    const frame = await opening.evaluate(
      ([w, h]) => {
        draw(0, w, h);
        return document.querySelector('canvas').toDataURL('image/webp', 0.87);
      },
      [w, h]
    );
    await saveFrame(name, frame);
  }
  await opening.close();
  const { page, assertClean } = await gamePage(browser, { manual: true, width: 720, height: 350 });
  await page.evaluate(async () => {
    window.game = await window.menuTest.engine();
    document.body.dataset.view = 'demo';
  });
  for (const [n, name, dt] of [
    [0, 'city', 2.8],
    [1, 'hill', 1.6],
  ]) {
    const frame = await page.evaluate(
      ([n, dt]) => {
        window.playtest.demoTest.roll(n);
        game.playDemo(dt);
        return document.querySelector('#game').toDataURL('image/webp', 0.9);
      },
      [n, dt]
    );
    await saveFrame(name, frame);
    assertClean();
  }
  await saveFrame(
    'emerald',
    await page.evaluate(async () => {
      await window.menuTest.launch('emerald');
      document.getElementById('resetRoad').click();
      for (let i = 0; i < 60; i++) playtest.update(1 / 120);
      playtest.render(1);
      return document.querySelector('#game').toDataURL('image/webp', 0.91);
    })
  );
  assertClean();
  await page.evaluate(async () => {
    await window.menuTest.launch('custom');
  });
  await page.keyboard.down('Shift');
  await page.evaluate(() => {
    for (let i = 0; i < 120; i++) window.playtest.update(1 / 120);
  });
  await page.keyboard.up('Shift');
  await saveFrame('copper', (await page.evaluate(inspectRider, true)).poster);
  assertClean();
} finally {
  await browser.close();
}
