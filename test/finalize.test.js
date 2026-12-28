import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import { removeNestedGit, writeRootFiles, initGit } from '../src/generators/finalize.js';

const ANSWERS = {
  projectName: 'demo-app',
  frontend: 'react-vite',
  language: 'ts',
  backend: 'express',
  database: 'postgres',
};

async function tempProject() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-finalize-'));
  await fs.outputFile(path.join(dir, 'frontend', 'index.html'), '<html></html>');
  return dir;
}

/** Run fn with env vars temporarily set (undefined = unset). */
async function withEnv(vars, fn) {
  const saved = {};
  for (const [key, value] of Object.entries(vars)) {
    saved[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await fn();
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test('writeRootFiles writes README and .gitignore', async () => {
  const dir = await tempProject();
  await writeRootFiles(ANSWERS, dir);

  const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
  const gitignore = await fs.readFile(path.join(dir, '.gitignore'), 'utf8');
  assert.match(readme, /^# demo-app/);
  assert.match(gitignore, /^node_modules\/$/m);
});

test('removeNestedGit removes frontend/.git and backend/.git', async () => {
  const dir = await tempProject();
  await fs.ensureDir(path.join(dir, 'frontend', '.git'));
  await fs.ensureDir(path.join(dir, 'backend', '.git'));

  await removeNestedGit(dir);

  assert.equal(await fs.pathExists(path.join(dir, 'frontend', '.git')), false);
  assert.equal(await fs.pathExists(path.join(dir, 'backend', '.git')), false);
  assert.equal(await fs.pathExists(path.join(dir, 'frontend', 'index.html')), true);
});

test('initGit commits with identity', async () => {
  const dir = await tempProject();
  const result = await withEnv(
    {
      GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com',
    },
    () => initGit(dir)
  );
  assert.equal(result.status, 'committed');
});

test('initGit reports no-commit without identity', async () => {
  const dir = await tempProject();
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-home-'));
  const result = await withEnv(
    {
      HOME: home,
      XDG_CONFIG_HOME: home,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: undefined, GIT_AUTHOR_EMAIL: undefined,
      GIT_COMMITTER_NAME: undefined, GIT_COMMITTER_EMAIL: undefined,
      EMAIL: undefined,
    },
    () => initGit(dir)
  );

  assert.equal(result.status, 'no-commit');
  assert.match(result.message, /user\.name and user\.email/);
  assert.equal(await fs.pathExists(path.join(dir, '.git')), true);
});

// Git translates the message, but every language keeps the literal
// "git config --global user.email" hint, which the check relies on.
test('initGit recognizes the missing identity when git speaks German', async () => {
  const dir = await tempProject();
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-home-'));
  const result = await withEnv(
    {
      HOME: home,
      XDG_CONFIG_HOME: home,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: undefined, GIT_AUTHOR_EMAIL: undefined,
      GIT_COMMITTER_NAME: undefined, GIT_COMMITTER_EMAIL: undefined,
      EMAIL: undefined,
      LANGUAGE: 'de', LC_ALL: 'de_DE.UTF-8',
    },
    () => initGit(dir)
  );

  assert.equal(result.status, 'no-commit');
  assert.match(result.message, /user\.name and user\.email/);
});

test('generated README uses the Vite port and proper database name', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-readme-'));
  await writeRootFiles(ANSWERS, dir);
  const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
  assert.match(readme, /localhost:5173/);
  assert.doesNotMatch(readme, /localhost:3000/);
  assert.match(readme, /PostgreSQL/);
});

test('README install block can be pasted as-is (each line starts from the project folder)', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-readme-'));
  await writeRootFiles({ ...ANSWERS, backend: 'fastapi', database: 'none' }, dir);
  const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
  const install = readme.split('### Install Dependencies')[1].split('```')[1];
  const lines = install.trim().split('\n').slice(1); // skip the ```bash language tag
  assert.ok(lines.length >= 2);
  for (const line of lines) assert.match(line, /^\(cd (frontend|backend) && .+\)$/);
});

test('a git hook that hangs does not hang the run: the project stays, without the first commit', async () => {
  const dir = await tempProject();
  const hooks = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-hooks-'));
  await fs.outputFile(path.join(hooks, 'pre-commit'), '#!/bin/sh\nsleep 60\n', { mode: 0o755 });
  const result = await withEnv(
    {
      GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 't@example.com',
      GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 't@example.com',
      GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.hooksPath', GIT_CONFIG_VALUE_0: hooks,
    },
    () => initGit(dir, { timeoutMs: 500 })
  );
  assert.equal(result.status, 'no-commit');
  assert.match(result.message, /took too long/);
});

test('the README also has the commands for Windows', async () => {
  const read = async (answers) => {
    const dir = await tempProject();
    await writeRootFiles({ ...ANSWERS, ...answers }, dir);
    return fs.readFile(path.join(dir, 'README.md'), 'utf8');
  };
  const python = await read({ backend: 'fastapi' });
  assert.match(python, /### On Windows[^]*python -m venv venv\nvenv\\Scripts\\python -m pip install -r requirements\.txt/);
  assert.match(python, /venv\\Scripts\\python -m uvicorn main:app/);
  assert.match(python, /source venv\/bin\/activate/);
  const node = await read({ backend: 'express' });
  assert.match(node, /### On Windows/);
  assert.doesNotMatch(node, /python/);
});
