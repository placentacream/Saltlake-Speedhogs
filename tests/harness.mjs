import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { documentFor } from '../tools/build.mjs';
import { build } from 'esbuild';
import assert from 'node:assert/strict';

export async function browserFor(t) {
  const executablePath =
    process.env.CHROMIUM || ['/usr/bin/chromium', '/usr/bin/google-chrome'].find(existsSync);
  const browser = await chromium.launch({
    executablePath,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  });
  t?.after(() => browser.close());
  return browser;
}

export async function gamePage(
  browser,
  { manual = false, width = 1024, height = 640, phone = false, reducedMotion = 'no-preference', html } = {}
) {
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: phone,
    hasTouch: phone,
    reducedMotion,
  });
  const errors = [];
  page.setDefaultTimeout(60000);
  page.on('pageerror', (err) => errors.push(err.stack));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  if (manual)
    await page.addInitScript(() => {
      // Feed the physics loop fixed steps independently of software GL frame time.
      let next = 0;
      const handlers = new Map();
      window.requestAnimationFrame = (fn) => {
        handlers.set(++next, fn);
        return next;
      };
      window.cancelAnimationFrame = (id) => handlers.delete(id);
      window.stepFrame = (time) => {
        for (const [id, fn] of [...handlers]) if (handlers.delete(id)) fn(time);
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

// Sample the opening independently so tests can check motion without racing
// the wall clock. The still artwork is generated with the same renderer.
export async function openingPage(browser) {
  const { outputFiles } = await build({
    stdin: {
      contents:
        "import {createChase} from './src/title/render.js';window.draw=createChase(document.querySelector('canvas'))",
      resolveDir: process.cwd(),
    },
    write: false,
    format: 'iife',
    bundle: true,
    minify: true,
  });
  const page = await browser.newPage();
  await page.setContent('<canvas></canvas>');
  await page.addScriptTag({ content: outputFiles[0].text });
  return page;
}
