import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCleanupFooter, getStepName } from '../src/ui/blessed/screens/ErrorScreen.js';

test('error footer only claims a cleanup that actually happened', () => {
  assert.match(getCleanupFooter('none'), /Nothing was changed on disk/);
  assert.match(getCleanupFooter('removed'), /cleaned up the partially generated project/i);
  assert.match(getCleanupFooter('restored'), /original folder was restored/i);
  assert.match(getCleanupFooter('restore-failed'), /could not restore/i);
});

test('a failed cleanup is not reported as "nothing changed"', () => {
  assert.match(getCleanupFooter('cleanup-failed'), /could not remove/i);
});

test('a failed restore names the folder where the original was kept', () => {
  const footer = getCleanupFooter('restore-failed', '/home/u/shop.fs-cli-backup-1700000000000');
  assert.match(footer, /shop\.fs-cli-backup-1700000000000/);
  assert.doesNotMatch(footer, /log above/);
});

test('every engine step has a readable name', () => {
  for (const step of ['preflight', 'folder', 'frontend', 'backend', 'finalize']) {
    assert.notEqual(getStepName(step), step);
  }
  assert.equal(getStepName('unknown'), 'unknown');
});
