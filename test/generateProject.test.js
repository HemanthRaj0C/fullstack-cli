import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'fs-extra';
import { generateProject } from '../src/engine/generateProject.js';
import { createReporter } from '../src/engine/reporter.js';
import { restorePendingBackupsSync } from '../src/utils/safeOverwrite.js';
import { createSandbox } from './helpers.js';

const asRoot = process.getuid?.() === 0 && 'root ignores permissions';
const VITE_EXPRESS = { frontend: 'react-vite', language: 'js', backend: 'express', database: 'none' };
// Fake npm runs inside frontend/ or backend/, so ../ is the project folder
const IN_BACKEND = 'case "$PWD" in */backend)';
const LOCK_PROJECT = 'mkdir ../locked && touch ../locked/x && chmod 555 ../locked';

let sandbox;
before(async () => { sandbox = await createSandbox(); });
after(() => sandbox.restore());
beforeEach(async () => {
  await sandbox.setBin('npx', sandbox.viteScaffold);
  await sandbox.setBin('npm', 'exit 0');
});

async function run({ answers = VITE_EXPRESS, existing = false, overwrite = existing, cancelOn } = {}) {
  const cwd = await fs.mkdtemp(path.join(sandbox.root, 'run-'));
  const projectPath = path.join(cwd, 'app');
  if (existing) await fs.outputFile(path.join(projectPath, 'old', 'mine.txt'), 'mine');
  if (typeof existing === 'function') await existing(projectPath);

  const events = [];
  const controller = new AbortController();
  const reporter = createReporter((event) => {
    events.push(event);
    if (cancelOn?.(event)) controller.abort();
  });
  let error = null;
  try {
    await generateProject({ projectName: 'app', ...answers }, { projectPath, overwrite, reporter, signal: controller.signal });
  } catch (err) {
    error = err;
  }
  return {
    cwd, projectPath, error, events,
    steps: events.filter((e) => e.type.startsWith('step:')).map((e) => `${e.type.slice(5)} ${e.step}`),
    exists: (...parts) => fs.pathExists(path.join(projectPath, ...parts)),
    siblings: () => fs.readdir(cwd),
  };
}

test('a successful run reports every step in order and leaves a committed project', async () => {
  const r = await run();
  assert.equal(r.error, null);
  assert.deepEqual(r.steps, [
    'start preflight', 'done preflight',
    'start folder', 'done folder',
    'start frontend', 'done frontend',
    'start backend', 'done backend',
    'start finalize', 'done finalize',
  ]);
  for (const file of ['frontend/package.json', 'backend/.env', 'README.md', '.gitignore', '.git/refs/heads']) {
    assert.ok(await r.exists(file), file);
  }
  assert.ok(r.events.some((e) => e.type === 'task:done' && e.message === 'Git repository initialized'));
});

test('an integrated Next.js backend has nothing to start, only a done event', async () => {
  await sandbox.setBin('npx', "mkdir -p frontend/app && echo '{}' > frontend/package.json && echo 'export default function P() { return (<main></main>) }' > frontend/app/page.js");
  const r = await run({ answers: { frontend: 'nextjs', language: 'js', backend: 'nextjs-api', database: 'none' } });
  assert.equal(r.error, null);
  assert.deepEqual(r.steps.filter((s) => s.endsWith('backend')), ['done backend']);
  assert.equal(await r.exists('backend'), false);
  assert.ok(await r.exists('frontend/app/api/health/route.js'));
});

test('overwrite: the old folder is replaced and its copy deleted', async () => {
  const r = await run({ existing: true });
  assert.equal(r.error, null);
  assert.equal(await r.exists('old'), false);
  assert.deepEqual(await r.siblings(), ['app']);
});

test('an existing folder is refused, untouched, unless overwrite was confirmed', async () => {
  const r = await run({ existing: true, overwrite: false });
  assert.match(r.error.message, /already exists/);
  assert.equal(r.error.step, 'folder');
  assert.equal(r.error.cleanup, 'none');
  assert.ok(await r.exists('old/mine.txt'));
  assert.deepEqual(await r.siblings(), ['app']);
});

test('a preflight failure changes nothing on disk', async () => {
  await fs.outputFile(path.join(sandbox.root, 'bin', 'npx'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const r = await run({ existing: true });
  assert.equal(r.error.message, 'Missing required tools: npx.');
  assert.equal(r.error.step, 'preflight');
  assert.equal(r.error.cleanup, 'none');
  assert.ok(await r.exists('old/mine.txt'));
});

const failures = [
  { step: 'frontend', npx: 'exit 1', message: /^Vite setup failed/ },
  { step: 'backend', npm: `${IN_BACKEND} exit 1;; esac`, message: /^Failed to setup backend/ },
  { step: 'finalize', npm: 'mkdir -p ../README.md', message: /EISDIR/ },
];
for (const { step, npx, npm, message } of failures) {
  for (const existing of [false, true]) {
    test(`${step} failure ${existing ? 'restores the original folder' : 'removes the partial project'}`, async () => {
      if (npx) await sandbox.setBin('npx', npx);
      if (npm) await sandbox.setBin('npm', npm);
      const r = await run({ existing });
      assert.match(r.error.message, message);
      assert.equal(r.error.step, step);
      assert.equal(r.error.cleanup, existing ? 'restored' : 'removed');
      assert.equal(r.steps.at(-1), `fail ${step}`);
      assert.deepEqual(await r.siblings(), existing ? ['app'] : []);
      if (existing) assert.deepEqual(await fs.readdir(r.projectPath), ['old']);
    });
  }
}

test('a failed restore keeps the original safe and says where it is', { skip: asRoot }, async () => {
  await sandbox.setBin('npm', `${LOCK_PROJECT}; exit 1`);
  const r = await run({ existing: true });
  assert.equal(r.error.cleanup, 'restore-failed');
  assert.match(r.error.message, /Failed to install frontend dependencies/, 'the real cause stays the message');
  assert.ok(r.error.cleanupError instanceof Error);
  assert.equal(await fs.readFile(path.join(r.error.backupPath, 'old', 'mine.txt'), 'utf8'), 'mine');
});

/** A failed overwrite whose original could not be put back; then `retry` runs in the same folder. */
async function afterFailedRestore(retry) {
  await sandbox.setBin('npm', `${LOCK_PROJECT}; exit 1`);
  const first = await run({ existing: true });
  assert.equal(first.error.cleanup, 'restore-failed');
  await fs.chmod(path.join(first.projectPath, 'locked'), 0o755); // e.g. the program that locked it was closed
  await sandbox.setBin('npm', 'exit 0');
  const events = [];
  const again = (options) => generateProject({ projectName: 'app', ...VITE_EXPRESS }, {
    projectPath: first.projectPath, overwrite: true, reporter: createReporter((e) => events.push(e)), ...options,
  });
  return retry({ first, again, events, backup: first.error.backupPath });
}

test('try again after a failed restore: the finished project stays, and the original is kept', { skip: asRoot }, () =>
  afterFailedRestore(async ({ first, again, events, backup }) => {
    await again();
    restorePendingBackupsSync(); // what happens when the program exits
    assert.ok(await first.exists('README.md'), 'the finished project');
    assert.equal(await first.exists('old'), false);
    assert.equal(await fs.readFile(path.join(backup, 'old', 'mine.txt'), 'utf8'), 'mine');
    assert.deepEqual((await first.siblings()).sort(), ['app', path.basename(backup)]);
    assert.equal(events.at(-1).type, 'warn');
    assert.ok(events.at(-1).message.includes(backup));
  }));

test('try again that fails too puts back the original, not the leftovers', { skip: asRoot }, () =>
  afterFailedRestore(async ({ first, again }) => {
    await sandbox.setBin('npm', 'exit 1');
    await assert.rejects(again(), (error) => error.cleanup === 'restored');
    assert.equal(await fs.readFile(path.join(first.projectPath, 'old', 'mine.txt'), 'utf8'), 'mine');
    assert.deepEqual(await first.siblings(), ['app']);
  }));

test('exiting in the middle of trying again puts back the original', { skip: asRoot }, () =>
  afterFailedRestore(async ({ first, again }) => {
    let atExit;
    await again({ reporter: createReporter((e) => {
      if (e.type !== 'step:start' || e.step !== 'backend') return;
      restorePendingBackupsSync();
      atExit = fs.readFileSync(path.join(first.projectPath, 'old', 'mine.txt'), 'utf8');
    }) }).catch(() => {});
    assert.equal(atExit, 'mine');
  }));

test('try again after the user moved the original back by hand backs it up again', { skip: asRoot }, () =>
  afterFailedRestore(async ({ first, again, backup }) => {
    await fs.remove(first.projectPath);
    await fs.move(backup, first.projectPath);
    await sandbox.setBin('npm', 'exit 1');
    await assert.rejects(again(), (error) => error.cleanup === 'restored');
    assert.equal(await fs.readFile(path.join(first.projectPath, 'old', 'mine.txt'), 'utf8'), 'mine');
  }));

test('a partial project that cannot be removed is reported', { skip: asRoot }, async () => {
  await sandbox.setBin('npm', `${LOCK_PROJECT}; exit 1`);
  const r = await run();
  assert.equal(r.error.cleanup, 'cleanup-failed');
  assert.ok(r.error.cleanupError instanceof Error);
});

test('if the old copy cannot be deleted, the finished project is kept with a warning', { skip: asRoot }, async () => {
  const r = await run({ existing: (dir) => fs.chmod(path.join(dir, 'old'), 0o555), overwrite: true });
  assert.equal(r.error, null);
  assert.ok(await r.exists('README.md'));
  assert.match(r.events.at(-1).message, /Could not delete the old copy/);
  assert.equal(r.events.at(-1).type, 'warn');
});

const cancels = [
  { during: 'the scaffold', npx: 'echo busy; exec sleep 30', on: (e) => e.type === 'task:output' },
  { during: 'the frontend install', npm: 'exec sleep 30', on: (e) => /^Installing frontend/.test(e.message) },
  { during: 'the backend install', npm: `${IN_BACKEND} exec sleep 30;; esac`, on: (e) => /^Installing backend/.test(e.message) },
  { during: 'the last step', on: (e) => e.message === 'Git repository initialized' },
];
for (const { during, npx, npm, on } of cancels) {
  test(`cancelling during ${during} stops quickly and puts the disk back`, async () => {
    if (npx) await sandbox.setBin('npx', npx);
    if (npm) await sandbox.setBin('npm', npm);
    const startedAt = Date.now();
    for (const existing of [false, true]) {
      const r = await run({ existing, cancelOn: on });
      assert.equal(r.error?.cancelled, true, r.error?.message);
      assert.equal(r.error.cleanup, existing ? 'restored' : 'removed');
      assert.deepEqual(await r.siblings(), existing ? ['app'] : []);
      assert.equal(r.events.filter((e) => /^Scaffolding/.test(e.message)).length, 1, 'must not try the fallback');
    }
    assert.ok(Date.now() - startedAt < 10_000);
  });
}

test('an ordinary failure is not marked as cancelled', async () => {
  await sandbox.setBin('npx', 'exit 1');
  assert.equal((await run()).error.cancelled, false);
});

test('slow cleanups are announced, so a UI never looks frozen', async () => {
  const cleaning = (r) => r.events.filter((e) => e.step === null && e.type.startsWith('task:')).map((e) => [e.type, e.message]);
  const once = (message) => [['task:start', message], ['task:done', message]];

  assert.deepEqual(cleaning(await run()), [], 'nothing to clean up');
  assert.deepEqual(cleaning(await run({ existing: true })), once('Deleting the old copy of your folder...'));
  await sandbox.setBin('npx', 'exit 1');
  assert.deepEqual(cleaning(await run()), once('Removing the unfinished project...'));
  assert.deepEqual(cleaning(await run({ existing: true })), once('Putting your original folder back...'));
});

test('a finished project stays when the program exits; one that could not be removed is not reported twice', { skip: asRoot }, async () => {
  const done = await run();
  restorePendingBackupsSync();
  assert.ok(await done.exists('README.md'));

  await sandbox.setBin('npm', `${LOCK_PROJECT}; exit 1`);
  const failed = await run();
  assert.equal(failed.error.cleanup, 'cleanup-failed');
  await fs.chmod(path.join(failed.projectPath, 'locked'), 0o755);
  restorePendingBackupsSync();
  assert.ok(await failed.exists('locked/x'), 'the user was told it is still there');
});
