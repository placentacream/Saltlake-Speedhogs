import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserFor, openingPage } from './harness.mjs';

test('the painted stripe passes toward the rear tyre in the actual opening shader', async (t) => {
  const page = await openingPage(await browserFor(t));
  const edges = await page.evaluate(() => {
    const gl = document.querySelector('canvas').getContext('webgl');
    // Follow the left end of the light-coloured dash under the orange bike.
    // These frames have a nearly stationary camera, the bike faces right and
    // one metre of asphalt passes beneath its wheels over two frames.
    const width = 480,
      rows = 62;
    const pixels = new Uint8Array(width * rows * 4);
    return [0, 1, 2].map((i) => {
      window.draw(3 + i / 60, 960, 540);
      gl.readPixels(0, 70, width, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let left = width;
      for (let y = 0; y < rows; y++) {
        let run = 0;
        for (let x = 0; x < width; x++) {
          const p = (y * width + x) * 4;
          run = pixels[p] > 157 && pixels[p + 1] > 114 && pixels[p + 2] > 91 ? run + 1 : 0;
          if (run >= 12) left = Math.min(left, x - run + 1);
        }
      }
      return left;
    });
  });
  assert.ok(
    edges[0] < 480 && edges[2] > 0 && edges[0] - edges[1] > 10 && edges[1] - edges[2] > 10,
    'dash x positions ' + edges
  );
});
