import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { webBuild } from '../tools/build.mjs';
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
  {
    manual = false,
    width = 1024,
    height = 640,
    phone = false,
    reducedMotion = 'no-preference',
    search = '',
    html,
  } = {}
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
  const web = html ? null : await webBuild({ test: true });
  await page.route('**/*', (r) => {
    if (r.request().isNavigationRequest())
      return r.fulfill({ contentType: 'text/html', body: html ?? web.page });
    const song = web?.songs.get(new URL(r.request().url()).pathname.slice(1));
    return song ? r.fulfill({ contentType: 'audio/mpeg', body: song }) : r.abort();
  });
  await page.goto('http://localhost:3209/' + search);
  return { page, assertClean: () => assert.deepEqual(errors, []) };
}

// Run inside the browser with page.evaluate. The simulation can have a
// perfectly intact rider while an independently drawn mesh travels away.
// Check the actual WebGL uploads against each joint in world coordinates.
export function inspectRider(poster = false) {
  const { race, render, riderBuffers, pathPoint } = window.playtest;
  const canvas = document.getElementById('game');
  const gl = canvas.getContext('webgl');
  const upload = gl.bufferData;
  const meshes = new Map();
  gl.bufferData = function (target, data, usage) {
    if (target === gl.ARRAY_BUFFER && usage === gl.DYNAMIC_DRAW) {
      const index = riderBuffers.indexOf(gl.getParameter(gl.ARRAY_BUFFER_BINDING));
      if (index >= 0) meshes.set(index, data.slice());
    }
    return upload.apply(this, arguments);
  };
  try {
    render(1 / 60);
  } finally {
    gl.bufferData = upload;
  }
  const { doll, hair } = race.p.body;
  const names = ['left arm', 'right arm', 'left leg', 'right leg', 'hair'];
  const gaps = names.map((name, index) => {
    const data = meshes.get(index);
    if (!data?.length) throw Error('Missing rider mesh for ' + name);
    const start = [3, 9, 6, 12][index];
    const nodes = index === 4 ? hair.flat() : doll.points.slice(start, start + 3);
    const stride = index === 4 ? 6 : 8;
    let gap = 0;
    for (const node of nodes) {
      const [x, y, z] = pathPoint(node.pos);
      let nearest = Infinity;
      for (let i = 0; i < data.length; i += stride) {
        nearest = Math.min(nearest, Math.hypot(data[i] - x, data[i + 1] - y, data[i + 2] - z));
      }
      gap = Math.max(gap, nearest);
    }
    // Each joint lies inside its own ring of skin or hair.
    if (!(gap < (index === 4 ? 0.09 : 0.19))) {
      throw Error(name + ' detached at ' + race.p.d.toFixed(1) + ' m, gap ' + gap + ' m');
    }
    return gap;
  });
  return { gaps, glError: gl.getError(), poster: poster ? canvas.toDataURL('image/webp', 0.9) : null };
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
