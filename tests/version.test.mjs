import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('package, lockfile and shipped game agree on the displayed and diagnostic versions', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  // The race corner, its toggles, the menu and saved diagnostics.
  const game = await readFile('index.html', 'utf8');
  for (const label of [/Game version ([\d.]+)"/, /V([\d.]+)<\/div>/, /version:\s*"(\d+\.[\d.]+)",\s*started:/])
    assert.equal(game.match(label)?.[1], version, String(label));
  assert.ok(game.includes('v' + version), 'race label');
  assert.ok(!game.includes('__VERSION__'));
});
