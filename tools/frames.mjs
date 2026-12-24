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

  // Open-country courses: a pack on the road, framed from beside the leader.
  const places = [
    ['city', 'city', 1010, 'human', 0.42, 6.2, 1.5],
    ['hill', 'hills', 838, 'human', 0.5, 7, 1.7],
    ['neon', 'neon', 318, 'skye', 0.35, 5.2, 1.1],
    ['salt', 'salt', 1000, 'human', 0.42, 5.4, 1.1],
    ['arches', 'arches', 300, 'human', 0.4, 6.4, 1.2],
    ['frost', 'frost', 163, 'human', 0.4, 6, 1.6],
    ['inferno', 'inferno', 720, 'human', -0.4, 6, 1.4],
  ];
  for (const place of places) {
    if (process.argv[2] && !process.argv.slice(2).includes(place[0])) continue;
    const frame = await page.evaluate(async ([, course, d, rider, swing, back, up]) => {
      const { race, center, yaw, contactHeight, update, render } = playtest;
      const choice = document.getElementById('characterChoice');
      choice.value = rider;
      choice.onchange?.();
      document.body.dataset.view = 'demo';
      await menuTest.launch(course);
      document.body.dataset.view = 'demo';
      race.traffic.length = 0;
      const place = (r, at, x) => {
        Object.assign(r, { d: at, x, speed: 34, vy: 0, heading: -yaw(at), worldX: center(at) + x });
        r.alt = contactHeight(r.worldX, at);
        r.frontOmega = r.rearOmega = 34 / 0.43;
      };
      place(race.p, d, 0.6);
      race.rivals.forEach((r, i) => place(r, d + 5 + i * 6, [-2.6, 2.9, -0.6, -3.1, 2.4][i]));
      for (let i = 0; i < 14; i++) update(1 / 120);
      const p = race.p,
        h = -yaw(p.d),
        x = center(p.d) + p.x,
        z = -p.d;
      const at = (side, y, ahead) => [
        x + Math.cos(h) * side + Math.sin(h) * ahead,
        p.alt + y,
        z + Math.sin(h) * side - Math.cos(h) * ahead,
      ];
      const eye = at(-swing * back, up, -back),
        target = at(1.6 * Math.sign(swing), 1.75, 7);
      eye[1] = Math.max(eye[1], contactHeight(eye[0], -eye[2]) + 0.6);
      render(1 / 60, { d: p.d, x, baseY: p.alt, dir: 0, forward: 1, eye, target, fov: 52 });
      return document.querySelector('#game').toDataURL('image/webp', 0.86);
    }, place);
    await saveFrame(place[0], frame);
    assertClean();
  }
} finally {
  await browser.close();
}
