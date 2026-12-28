import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { generateFrontend } from '../src/generators/frontend.js';
import { createRecordingReporter } from '../src/engine/reporter.js';

// No network: fake `npx` and `npm` come first on PATH.
const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const makeVite = `mkdir -p frontend/src && cp "${fixtures}/vite-react/App.jsx" frontend/src/ && echo '{}' > frontend/package.json`;
const savedPath = process.env.PATH;
let root;

async function setBin(name, script) {
  await fs.outputFile(path.join(root, 'bin', name), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
}

before(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'fscli-frontend-'));
  process.env.PATH = `${path.join(root, 'bin')}${path.delimiter}${savedPath}`;
});

after(async () => {
  process.env.PATH = savedPath;
  await fs.remove(root);
});

async function run(answers = { frontend: 'react-vite', language: 'js', backend: 'express' }) {
  const projectPath = await fs.mkdtemp(path.join(root, 'project-'));
  const { reporter, events } = createRecordingReporter();
  let error = null;
  try {
    await generateFrontend(answers, projectPath, reporter);
  } catch (err) {
    error = err;
  }
  return { error, events, messages: events.map((e) => [e.type, e.message]) };
}

test('reports scaffolding, tool output, install and badge in order', async () => {
  await setBin('npx', `${makeVite}; printf '\\033[32mCreating project\\033[0m\\n\\n'`);
  await setBin('npm', 'exit 0');
  const { error, messages } = await run();
  assert.equal(error, null);
  assert.deepEqual(messages, [
    ['log', 'Running create-vite (JavaScript) in non-interactive mode...'],
    ['task:start', 'Scaffolding Vite...'],
    ['task:output', 'Creating project'],
    ['task:done', 'Vite scaffold complete'],
    ['log', 'React + Vite project created'],
    ['task:start', 'Installing frontend dependencies...'],
    ['task:done', 'Frontend dependencies installed'],
    ['task:start', 'Adding BackendStatus component...'],
    ['task:done', 'BackendStatus component added'],
  ]);
});

test('skips the install when the scaffold already installed packages', async () => {
  await setBin('npx', `${makeVite}; mkdir frontend/node_modules`);
  await setBin('npm', 'exit 1'); // would fail the run if it were called
  const { error, messages } = await run();
  assert.equal(error, null);
  assert.ok(messages.some(([type, text]) => type === 'log' && text === 'Frontend dependencies already installed by scaffold'));
});

test('a failed first attempt is reported, then the fallback runs', async () => {
  await setBin('npx', `case "$*" in *--template*) exit 1;; esac; ${makeVite}`);
  await setBin('npm', 'exit 0');
  const { error, events } = await run();
  assert.equal(error, null);
  assert.deepEqual(
    events.filter((e) => /scaffold/i.test(e.message) && e.type.startsWith('task:')).map((e) => e.type),
    ['task:start', 'task:fail', 'task:start', 'task:done']
  );
});

test('a scaffold that starts a dev server fails its task and the run', async () => {
  await setBin('npx', `echo '  VITE v7.1.3  ready in 312 ms'; ${makeVite}`);
  const { error, events } = await run();
  assert.match(error.message, /^Vite setup failed: .*unexpectedly started a dev server/s);
  assert.ok(!events.some((e) => e.type === 'task:done'), 'must not claim the scaffold completed');
});

test('a failed install fails its task and the run', async () => {
  await setBin('npx', makeVite);
  await setBin('npm', 'exit 1');
  const { error, events } = await run();
  assert.match(error.message, /Failed to install frontend dependencies/);
  assert.deepEqual([events.at(-1).type, events.at(-1).message], ['task:fail', 'Frontend dependency installation failed']);
});

test('the engine and generators know nothing about the UI', async () => {
  const src = path.join(path.dirname(fixtures), '..', 'src');
  for (const dir of ['engine', 'generators']) {
    for (const file of await fs.readdir(path.join(src, dir))) {
      const code = await fs.readFile(path.join(src, dir, file), 'utf8');
      assert.doesNotMatch(code, /from '(ora|chalk|inquirer|blessed|boxen)'|CREATE_FS_TUI|__log/, `${dir}/${file}`);
    }
  }
});
