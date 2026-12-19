import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makePath } from '../src/world/path.js';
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
