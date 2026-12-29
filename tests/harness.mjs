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

// Exercise the real event labels. Their widths vary with ring counts,
// distance, the active world and the current score.
export async function checkEventHud(page) {
  const original = page.viewportSize();
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
    [960, 600],
  ]) {
    await page.setViewportSize({ width, height });
    const overlap = await page.evaluate(() => {
      const ids = ['wildTally', 'wildMeter', 'downKit', 'downMirror', 'downGauge', 'pause'];
      const boxes = ids.map((id) => document.getElementById(id).getBoundingClientRect());
      for (const [i, a] of boxes.entries()) {
        if (!a.width || !a.height) continue;
        for (let j = 0; j < i; j++) {
          const b = boxes[j];
          if (
            b.width &&
            b.height &&
            a.left < b.right &&
            b.left < a.right &&
            a.top < b.bottom &&
            b.top < a.bottom
          )
            return [document.body.dataset.wild, ids[i], ids[j]];
        }
      }
      return null;
    });
    assert.equal(overlap, null, width + '×' + height + ' ' + JSON.stringify(overlap));
  }
  await page.setViewportSize(original);
}

// Run inside the browser with page.evaluate. The simulation can have a
// perfectly intact rider while an independently drawn mesh travels away.
// Check the actual WebGL uploads against each joint in world coordinates.
export function inspectRider(poster = false) {
  const { race, render, pathPoint, graphics } = window.playtest;
  const canvas = document.getElementById('game');
  const gl = canvas.getContext('webgl');
  const { drawArrays, uniformMatrix4fv, bufferData } = gl;
  const previous = graphics.passStats;
  const body = (pass = 'main') =>
    graphics.activePass && graphics.activePass === graphics.passStats[pass + '.bodyMesh'];
  let pose,
    model,
    skin,
    draws = 0;
  graphics.passStats = {};
  gl.uniformMatrix4fv = function (location, transpose, data) {
    if (body() && data.length === 160) pose = data.slice();
    return uniformMatrix4fv.apply(this, arguments);
  };
  gl.bufferData = function (target, data, usage) {
    // The CPU path can reuse the shadow pass's upload for the main draw.
    if ((body() || body('shadow')) && usage === gl.DYNAMIC_DRAW && data instanceof Float32Array)
      skin = data.slice();
    return bufferData.apply(this, arguments);
  };
  gl.drawArrays = function (mode, first, count) {
    if (body()) {
      const program = gl.getParameter(gl.CURRENT_PROGRAM);
      model = gl.getUniform(program, gl.getUniformLocation(program, 'modelSingle'));
      draws++;
    }
    return drawArrays.apply(this, arguments);
  };
  try {
    render(1 / 60);
  } finally {
    graphics.passStats = previous;
    Object.assign(gl, { drawArrays, uniformMatrix4fv, bufferData });
  }
  if (draws !== 1 || !model || !(pose || skin))
    throw Error(
      'Incomplete skin draw ' + JSON.stringify({ draws, model: !!model, pose: !!pose, skin: !!skin })
    );
  function transform(m, [x, y, z]) {
    return [0, 1, 2].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12]);
  }
  // The v0.3.243 rider uses one skinned mesh. Check the centre and the
  // origins of all four lower limbs in the actual pose sent to WebGL.
  const joints = [
    [0, 0, 0, 0],
    [4, 3, -0.45, 0.31],
    [10, 7, 0.45, 0.31],
    [7, 5, -0.16, -0.41],
    [13, 9, 0.16, -0.41],
  ];
  const gaps = joints.map(([joint, bone, x, y]) => {
    const expected = pathPoint(race.p.body.doll.points[joint].pos);
    function gap(point) {
      const world = transform(model, point);
      return Math.hypot(...expected.map((v, i) => v - world[i]));
    }
    let closest = Infinity;
    if (pose) closest = gap(transform(pose.subarray(bone * 16), [x, y, 0]));
    else for (let i = 0; i < skin.length; i += 8) closest = Math.min(closest, gap(skin.subarray(i, i + 3)));
    if (!(closest < (pose ? 0.13 : 0.22)))
      throw Error('Detached joint ' + joint + ' at ' + race.p.d + ' m, gap ' + closest + ' m');
    return closest;
  });
  return {
    gaps,
    skinning: pose ? 'gpu' : 'cpu',
    glError: gl.getError(),
    poster: poster ? canvas.toDataURL('image/webp', 0.9) : null,
  };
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
