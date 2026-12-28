import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import fs from 'fs-extra';
import { runPlain } from '../src/ui/plain.js';
import { createSandbox } from './helpers.js';

const GIVEN = { projectName: 'shop', frontend: 'react-vite', language: 'js', backend: 'express', database: 'none' };

async function plain(given, generate = async () => {}, { existing = [] } = {}) {
  let out = '', err = '';
  const result = await runPlain({
    given,
    folderExists: (name) => existing.includes(name),
    generate,
    print: (line) => { out += `${line}\n`; },
    printError: (line) => { err += `${line}\n`; },
  });
  return { result, out, err };
}

test('a run is simple lines: no colours, cursor moves or spinner', async () => {
  const { result, out } = await plain(GIVEN, async (answers, { reporter }) => {
    reporter.stepStart('frontend');
    const task = reporter.task('Scaffolding Vite...');
    task.output('noise');
    task.done();
    reporter.stepDone('frontend', 'React + Vite ready');
    reporter.stepStart('backend');
    reporter.task('Installing').warn('install did not finish');
    reporter.stepDone('backend', 'Express ready');
  });
  assert.equal(result.status, 'created');
  assert.doesNotMatch(out, /\x1b|[\u2800-\u28ff]|noise/);
  assert.match(out, /Project +shop\n[^]*Scaffolding Vite\.\.\.\n[^]*✓ Frontend +React \+ Vite ready\n[^]*! Backend +install did not finish\n/);
  assert.match(out, /shop is ready[^]*cd shop[^]*http:\/\/localhost:5173/);
});

test('every missing answer is named at once, with how to give it, and nothing is generated', async () => {
  const { result, out, err } = await plain({}, () => assert.fail('must not generate'));
  assert.equal(result.status, 'failed');
  assert.equal(out, '');
  for (const hint of [/project name/i, /js.*ts/, /--frontend/, /--backend/, /--database/]) assert.match(err, hint);
  const one = await plain({ ...GIVEN, backend: undefined }, () => assert.fail('must not generate'));
  assert.match(one.err, /--backend/);
  assert.doesNotMatch(one.err.split('Example')[0], /--frontend|--database/);
});

test('the database is not missing when None is the only choice', async () => {
  const { result } = await plain({ ...GIVEN, frontend: 'nextjs', backend: 'nextjs-api', database: undefined });
  assert.equal(result.answers.database, 'none');
});

test('--overwrite never replaces a folder whose name was not given exactly', async () => {
  for (const projectName of ['../shop', '/shop', 'sh.op', './shop']) {
    const run = await plain({ ...GIVEN, projectName, overwrite: true }, undefined, { existing: ['shop'] });
    assert.equal(run.result.status, 'failed', projectName);
    assert.match(run.err, /"shop".*already exists.*exact/s);
    assert.doesNotMatch(run.err, /Add --overwrite/);
  }
  const free = await plain({ ...GIVEN, projectName: 'sh.op', overwrite: true }, undefined, { existing: [] });
  assert.equal(free.result.status, 'created', 'nothing to replace');
});

test('an existing folder needs --overwrite', async () => {
  const refused = await plain(GIVEN, () => assert.fail('must not generate'), { existing: ['shop'] });
  assert.equal(refused.result.status, 'failed');
  assert.match(refused.err, /shop.*already exists.*--overwrite/s);
  const allowed = await plain({ ...GIVEN, overwrite: true }, undefined, { existing: ['shop'] });
  assert.equal(allowed.result.answers.overwrite, true);
});

test('a messy name is cleaned up and says so; an unusable one is an error', async () => {
  const cleaned = await plain({ ...GIVEN, projectName: 'My Shop' });
  assert.equal(cleaned.result.answers.projectName, 'My-Shop');
  assert.match(cleaned.out, /My Shop.*My-Shop/);
  const bad = await plain({ ...GIVEN, projectName: '!!!' }, () => assert.fail('must not generate'));
  assert.equal(bad.result.status, 'failed');
  assert.match(bad.err, /!!!/);
});

test('a failure prints the reason and, for the logs, the whole error', async () => {
  const message = `Failed to connect to registry\n${Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n')}`;
  const { result, err } = await plain(GIVEN, async () => { throw Object.assign(new Error(message), { cleanup: 'removed' }); });
  assert.equal(result.status, 'failed');
  assert.match(err, /Could not reach the internet[^]*line 19[^]*unfinished project was removed/);
});

// ── a real process without a terminal ──
let sandbox;
before(async () => { sandbox = await createSandbox(); });
after(() => sandbox.restore());

const SCRIPT = `
  import { runProject } from ${JSON.stringify(new URL('../src/runProject.js', import.meta.url).href)};
  process.exitCode = await runProject({ given: JSON.parse(process.env.GIVEN) });
`;
async function start(given, stdio = ['ignore', 'pipe', 'pipe'], prepare = async () => {}) {
  const cwd = await fs.mkdtemp(path.join(sandbox.root, 'plain-'));
  await prepare(cwd);
  const child = spawn(process.execPath, ['--import', new URL('../scripts/jsx.js', import.meta.url).href, '--input-type=module', '-e', SCRIPT], {
    cwd, stdio, env: { ...process.env, GIVEN: JSON.stringify(given) },
  });
  const seen = { out: '', err: '' };
  child.stdout?.on('data', (d) => { seen.out += d; });
  child.stderr?.on('data', (d) => { seen.err += d; });
  return { cwd, child, seen, closed: once(child, 'close') };
}

test('without a terminal: creates the project and exits with 0', async () => {
  await sandbox.setBin('npx', sandbox.viteScaffold);
  await sandbox.setBin('npm', 'exit 0');
  const run = await start(GIVEN);
  const [code] = await run.closed;
  assert.equal(code, 0, run.seen.err);
  assert.ok(await fs.pathExists(path.join(run.cwd, 'shop', 'README.md')));
});

test('without a terminal and without answers: exits with 1 instead of waiting, even if stdin stays open', async () => {
  const run = await start({}, ['pipe', 'pipe', 'pipe']);
  const [code] = await run.closed;
  assert.equal(code, 1);
  assert.match(run.seen.err, /--frontend/);
});

test('a reader that goes away (like "| head -1") does not break the project', async () => {
  await sandbox.setBin('npx', `sleep 0.3; ${sandbox.viteScaffold}`);
  await sandbox.setBin('npm', 'exit 0');
  const run = await start(GIVEN);
  await once(run.child.stdout, 'data');
  run.child.stdout.destroy();
  const [code] = await run.closed;
  assert.equal(code, 0, run.seen.err);
  assert.ok(await fs.pathExists(path.join(run.cwd, 'shop', 'README.md')));
});

for (const [signal, expected] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  test(`${signal} stops the install, cleans up and exits with ${expected}`, async () => {
    await sandbox.setBin('npx', 'exec sleep 30');
    const run = await start(GIVEN);
    while (!run.seen.out.includes('Scaffolding')) await once(run.child.stdout, 'data');
    run.child.kill(signal);
    const [code] = await run.closed;
    assert.equal(code, expected, run.seen.err);
    assert.deepEqual(await fs.readdir(run.cwd), []);
    assert.match(run.seen.err, /Stopped/);
  });
}

test('SIGTERM while npm runs inside the scaffolder: npm stops too, and the original folder comes back', async () => {
  // Like create-next-app: exits with 0 when stopped, but its npm install goes on writing
  await sandbox.setBin('npx', `trap 'exit 0' TERM INT; sh -c 'while true; do mkdir -p frontend/node_modules; date > frontend/node_modules/x; sleep 0.02; done' & echo busy; wait`);
  const run = await start({ ...GIVEN, overwrite: true }, undefined, async (cwd) => {
    await fs.outputFile(path.join(cwd, 'shop', 'mine.txt'), 'mine');
  });
  const project = path.join(run.cwd, 'shop');
  while (!await fs.pathExists(path.join(project, 'frontend', 'node_modules', 'x'))) await new Promise((r) => { setTimeout(r, 20); });
  const startedAt = Date.now();
  run.child.kill('SIGTERM');
  const [code] = await run.closed;
  assert.equal(code, 143);
  assert.ok(Date.now() - startedAt < 5000, 'without waiting for the time limit');
  await new Promise((r) => { setTimeout(r, 200); });
  assert.deepEqual(await fs.readdir(run.cwd), ['shop']);
  assert.deepEqual(await fs.readdir(project), ['mine.txt']);
});

test('stopped twice, so without waiting: no half project is left behind', async () => {
  await sandbox.setBin('npx', `trap '' TERM INT; while true; do mkdir -p frontend/node_modules; date > frontend/node_modules/x; sleep 0.02; done`);
  const run = await start(GIVEN);
  while (!await fs.pathExists(path.join(run.cwd, 'shop', 'frontend', 'node_modules', 'x'))) await new Promise((r) => { setTimeout(r, 20); });
  const startedAt = Date.now();
  run.child.kill('SIGTERM');
  await new Promise((r) => { setTimeout(r, 300); });
  run.child.kill('SIGTERM');
  const [code] = await run.closed;
  assert.equal(code, 143);
  assert.ok(Date.now() - startedAt < 2500, 'must not wait for the install');
  assert.deepEqual(await fs.readdir(run.cwd), []);
});
