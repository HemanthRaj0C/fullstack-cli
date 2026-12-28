import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';
import { runCommand } from '../src/utils/run.js';

const skip = process.platform === 'win32' && 'uses sh';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/**
 * Like create-next-app: starts npm (here a sleep), and when stopped it exits
 * with 0 at once without stopping npm. `npm`: what the inner program runs.
 */
function scaffolder(npm = 'exec sleep 60') {
  const pidFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'fscli-run-')), 'pid');
  const script = `trap 'exit 0' TERM INT; sh -c '${npm}' & echo $! > ${pidFile}.new; mv ${pidFile}.new ${pidFile}; echo started; wait`;
  return {
    args: ['sh', ['-c', script]],
    async npmPid() {
      while (!fs.existsSync(pidFile)) await wait(10);
      return Number(fs.readFileSync(pidFile, 'utf8'));
    },
  };
}

test('a finished command gives its output; a failed one rejects', { skip }, async () => {
  assert.equal((await runCommand('sh', ['-c', 'echo hi'], { all: true, timeout: 5000 })).all, 'hi');
  await assert.rejects(runCommand('sh', ['-c', 'echo no; exit 3'], { all: true }), (e) => e.exitCode === 3 && e.all === 'no' && !e.timedOut);
  await assert.rejects(runCommand('no-such-program-here', []), /ENOENT/);
});

test('a timeout also stops what the command started, and is never a success', { skip }, async () => {
  const fake = scaffolder();
  const command = runCommand(...fake.args, { all: true, timeout: 400 });
  const pid = await fake.npmPid();
  await assert.rejects(command, (error) => error.timedOut === true);
  assert.equal(alive(pid), false);
});

test('cancelling also stops what the command started', { skip }, async () => {
  const fake = scaffolder();
  const controller = new AbortController();
  const command = runCommand(...fake.args, { all: true, signal: controller.signal });
  const pid = await fake.npmPid();
  controller.abort();
  await assert.rejects(command, (error) => !error.timedOut);
  assert.equal(alive(pid), false);
  assert.throws(() => runCommand(...fake.args, { signal: controller.signal }), 'nothing starts after cancelling');
});

test('stop() ends a command that ignores being asked nicely', { skip }, async () => {
  const fake = scaffolder('trap "" TERM INT; while true; do sleep 0.1; done');
  const command = runCommand(...fake.args, { all: true });
  const pid = await fake.npmPid();
  const startedAt = Date.now();
  command.stop();
  await assert.rejects(command);
  assert.equal(alive(pid), false);
  assert.ok(Date.now() - startedAt < 6000);
});

test('when our program exits, nothing it started keeps running', { skip }, async () => {
  const fake = scaffolder('trap "" TERM INT HUP; while true; do sleep 0.1; done');
  const src = new URL('../src/utils/run.js', import.meta.url).href;
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { runCommand } from ${JSON.stringify(src)};
    process.on('SIGTERM', () => process.exit(7));
    await runCommand(...${JSON.stringify(fake.args)}, { all: true });
  `]);
  const pid = await fake.npmPid();
  child.kill('SIGTERM');
  const code = await new Promise((resolve) => { child.on('exit', resolve); });
  assert.equal(code, 7);
  for (let i = 0; alive(pid) && i < 50; i++) await wait(20);
  assert.equal(alive(pid), false);
});
