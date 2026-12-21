import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('package, source and shipped game agree on the displayed and diagnostic versions', async () => {
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  for (const file of ['src/index.html', 'src/ui/diagnostics.js', 'src/race/input.js', 'index.html']) {
    const source = await readFile(file, 'utf8');
    const versions = source.match(/\d+\.\d+\.\d{3}\b/g);
    assert.ok(versions?.includes(version), file);
    const labels = [
      ...source.matchAll(/(?:Game version |Version |[vV]|version:\s*['"])(\d+\.\d+\.\d{3})\b/g),
    ];
    for (const [, label] of labels) assert.equal(label, version, file);
  }
});
