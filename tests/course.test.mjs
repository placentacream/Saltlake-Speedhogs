import { test } from 'node:test';
import assert from 'node:assert/strict';
import { track } from '../src/state.js';
import { makePath, localPoint, pathPoint, pathVertex, pathMatrix, unbend } from '../src/world/path.js';
import { model } from '../src/math.js';
import { validateEd } from '../src/editor/validate.js';
import { originalCourse } from '../src/world/terrain.js';

test('editor import keeps stock jumps and rejects out-of-range data', () => {
  const copy = structuredClone(originalCourse);
  assert.deepEqual(validateEd(copy), originalCourse);
  copy.items[0].d = 4000;
  assert.throws(() => validateEd(copy), /marker/);
  assert.throws(() => validateEd({ ...originalCourse, path: [[641, 0]] }), /road/);
});

test('drawn courses are measured by distance with a continuous heading', () => {
  assert.equal(
    makePath(
      [
        [1, 2],
        [1, 2],
      ],
      100
    ),
    null
  );
  const { table } = makePath(
    [
      [32, 122],
      [62, 54],
      [320, 89],
      [611, 326],
    ],
    500
  );
  assert.equal(table.length, 501);
  for (let i = 1; i < table.length; i++) {
    const a = table[i - 1],
      b = table[i];
    assert.ok(Math.abs(Math.hypot(b.x - a.x, b.z - a.z) - 1) < 0.01);
    assert.ok(Math.abs(a.h - b.h) < 0.2);
  }
});

test('swept vertices follow the same position and rotation as rigid parts on a drawn route', (t) => {
  const saved = track.path3;
  t.after(() => {
    track.path3 = saved;
  });
  const vertex = [1.3, 2.1, -3.4, 0.6, 0, 0.8, 0.42, 0.8];
  track.path3 = null;
  assert.deepEqual(pathVertex([...vertex]), vertex);
  track.path3 = makePath(
    [
      [22, 395],
      [250, 110],
      [488, 170],
      [420, 348],
    ],
    1000
  );
  for (const d of [-1, 0, 5, 77, 265.5, 590, 921, 1001]) {
    const input = [...vertex];
    input[2] = -d;
    const v = pathVertex([...input]);
    assert.deepEqual(v.slice(0, 3), pathPoint(input));
    assert.deepEqual(v.slice(6), input.slice(6));
    const m = pathMatrix(model(...input.slice(0, 3)));
    for (let k = 0; k < 3; k++) {
      const actual = m[k] * input[3] + m[k + 4] * input[4] + m[k + 8] * input[5];
      assert.ok(Math.abs(v[k + 3] - actual) < 1e-6);
    }
  }
});

test('picking a marker on a drawn bend recovers its lateral position and distance', (t) => {
  const saved = track.path3;
  t.after(() => {
    track.path3 = saved;
  });
  track.path3 = makePath(
    [
      [50, 360],
      [320, 230],
      [417, 129],
      [592, 24],
    ],
    500
  );
  for (const focus of [100, 225, 380]) {
    for (const p of [
      [-3, 0, -focus - 8],
      [2.8, 1.2, -focus + 9],
      [0, 0, -focus],
    ]) {
      const local = localPoint(pathPoint(p), focus);
      const picked = unbend(local, focus);
      assert.ok(
        p.every((v, i) => Math.abs(v - picked[i]) < 0.01),
        'placed ' + p + ' got ' + picked
      );
    }
  }
});
