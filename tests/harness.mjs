import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { documentFor } from '../tools/build.mjs';
import assert from 'node:assert/strict';

export async function browserFor(t) {
  const executablePath =
    process.env.CHROMIUM || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
  const browser = await chromium.launch({
    executablePath,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  t.after(() => browser.close());
  return browser;
}

export async function gamePage(
  browser,
  { manual = false, width = 1024, height = 640, phone = false, html } = {}
) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
  const errors = [];
  page.setDefaultTimeout(30000);
  page.on('pageerror', (err) => errors.push(err.stack));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  if (manual)
    await page.addInitScript(() => {
      // Feed the physics loop fixed steps independently of software GL frame time.
      window.requestAnimationFrame = (fn) => {
        window.nextFrame = fn;
        return 1;
      };
      let seed = 33;
      Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    });
  const body = html ?? (await documentFor({ test: true }));
  await page.route('**/*', (r) =>
    r.request().isNavigationRequest() ? r.fulfill({ contentType: 'text/html', body }) : r.abort()
  );
  await page.goto('http://localhost:3209/');
  return { page, assertClean: () => assert.deepEqual(errors, []) };
}
