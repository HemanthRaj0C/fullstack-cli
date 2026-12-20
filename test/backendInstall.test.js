import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import { installBackendDependencies } from '../src/generators/backend.js';

// A stand-in for npm: a node script that behaves as the test needs.
async function fakeNpm(body) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fscli-npm-'));
  const file = path.join(dir, 'fake-npm.mjs');
  await fs.writeFile(file, body);
  return { dir, command: process.execPath, args: [file] };
}

test('a hanging npm install times out with a warning instead of hanging forever', async () => {
  const npm = await fakeNpm('setInterval(() => {}, 1000);');
  const started = Date.now();
  const result = await installBackendDependencies(npm.dir, { timeoutMs: 500, command: npm.command, args: npm.args });
  assert.equal(result.status, 'timed-out');
  assert.match(result.message, /npm install/);
  assert.ok(Date.now() - started < 8000, 'must stop the hanging process promptly');
  await fs.remove(npm.dir);
});

test('a successful install reports installed', async () => {
  const npm = await fakeNpm('process.exit(0);');
  const result = await installBackendDependencies(npm.dir, { timeoutMs: 5000, command: npm.command, args: npm.args });
  assert.equal(result.status, 'installed');
  await fs.remove(npm.dir);
});

test('a failing install still fails the run', async () => {
  const npm = await fakeNpm('console.error("ERESOLVE"); process.exit(1);');
  await assert.rejects(
    installBackendDependencies(npm.dir, { timeoutMs: 5000, command: npm.command, args: npm.args }),
    /ERESOLVE|exit code 1|failed/i
  );
  await fs.remove(npm.dir);
});
