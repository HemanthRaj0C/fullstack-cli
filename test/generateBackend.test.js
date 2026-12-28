import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import { execa } from 'execa';
import { generateBackend } from '../src/generators/backend.js';
import { createRecordingReporter } from '../src/engine/reporter.js';

// No network: git is told to swap the GitHub template URLs for a local repo,
// and a fake `npm` comes first on PATH.
const savedEnv = { ...process.env };
let root;

async function setNpm(script) {
  await fs.outputFile(path.join(root, 'bin', 'npm'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
}

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'fscli-backend-'));
  const template = path.join(root, 'template');
  await fs.outputFile(path.join(template, '.env.example'), 'PORT=5000\n');
  await fs.outputFile(path.join(template, 'package.json'), '{}\n');
  const git = (...args) => execa('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: template });
  await git('init', '-b', 'main');
  await git('add', '.');
  await git('commit', '-m', 'template');

  Object.assign(process.env, {
    PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}`,
    GIT_CONFIG_COUNT: '2',
    GIT_CONFIG_KEY_0: `url.file://${template}.insteadOf`,
    GIT_CONFIG_VALUE_0: 'https://github.com/HemanthRaj0C/express-template',
    GIT_CONFIG_KEY_1: `url.file://${template}.insteadOf`,
    GIT_CONFIG_VALUE_1: 'https://github.com/HemanthRaj0C/fastapi-template',
  });
});

after(async () => {
  for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
  Object.assign(process.env, savedEnv);
  await fs.remove(root);
});

async function run(answers, options) {
  const projectPath = await fs.mkdtemp(path.join(root, 'project-'));
  const { reporter, events } = createRecordingReporter();
  reporter.stepStart('backend');
  let error = null;
  try {
    await generateBackend(answers, projectPath, reporter, options);
  } catch (err) {
    error = err;
  }
  return { projectPath, error, events: events.slice(1) };
}

const summary = (events) => events.map((e) => [e.type, e.message]);

test('a Node backend reports cloning, installing, then ready', async () => {
  await setNpm('exit 0');
  const { projectPath, error, events } = await run({ backend: 'express', database: 'none' });
  assert.equal(error, null);
  assert.deepEqual(summary(events), [
    ['task:start', 'Cloning express template (main branch)...'],
    ['task:update', 'Installing backend dependencies...'],
    ['task:done', 'Backend ready (dependencies installed)'],
  ]);
  assert.equal(await fs.readFile(path.join(projectPath, 'backend', '.env'), 'utf8'), 'PORT=5000\n');
  assert.equal(await fs.pathExists(path.join(projectPath, 'backend', '.git')), false);
});

test('FastAPI is ready without an install, and warns that packages are still needed', async () => {
  await setNpm('exit 1'); // would fail the run if it were called
  const { error, events } = await run({ backend: 'fastapi', database: 'none' });
  assert.equal(error, null);
  assert.deepEqual(events.map((e) => e.type), ['task:start', 'task:done', 'warn']);
  assert.match(events[2].message, /Python packages are not installed yet/);
});

test('an install timeout ends as a warning and keeps the project', async () => {
  await setNpm('exec sleep 30');
  const { projectPath, error, events } = await run({ backend: 'express', database: 'none' }, { installTimeoutMs: 300 });
  assert.equal(error, null);
  assert.equal(events.at(-1).type, 'task:warn');
  assert.match(events.at(-1).message, /cd backend && npm install/);
  assert.ok(await fs.pathExists(path.join(projectPath, 'backend', 'package.json')));
});

test('a failed install fails the task and the run', async () => {
  await setNpm('echo ERESOLVE; exit 1');
  const { error, events } = await run({ backend: 'express', database: 'none' });
  assert.match(error.message, /^Failed to setup backend: .*[\s\S]*ERESOLVE/);
  assert.equal(events.at(-1).type, 'task:fail');
});
