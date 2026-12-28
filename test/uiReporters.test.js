import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Writable } from 'node:stream';
import { createClassicReporter } from '../src/ui/classic/reporter.js';
import { createBlessedReporter } from '../src/ui/blessed/reporter.js';
import { captureConsole } from './helpers.js';

const strip = (text) => text.replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '');

function captureStream() {
  let text = '';
  const stream = new Writable({ write(chunk, _enc, next) { text += chunk; next(); } });
  return { stream, read: () => strip(text) };
}

test('classic: a task is one spinner that ends with the final message', () => {
  const out = captureStream();
  const reporter = createClassicReporter({ stream: out.stream });
  const task = reporter.task('Cloning...');
  task.update('Installing...');
  task.done('Backend ready');
  // ora indents by moving the cursor, which only happens on a real terminal
  assert.match(out.read(), /✔ Backend ready\n$/);
});

test('classic: a warned or failed task shows its message', () => {
  const out = captureStream();
  const reporter = createClassicReporter({ stream: out.stream });
  reporter.task('a').warn('install timed out');
  reporter.task('b').fail('Backend setup failed');
  assert.match(out.read(), /⚠ install timed out\n/);
  assert.match(out.read(), /✖ Backend setup failed\n/);
});

test('classic: warnings and logs are printed as indented lines', async () => {
  const lines = await captureConsole(async () => {
    const reporter = createClassicReporter();
    reporter.warn('Python packages missing');
    reporter.log('Next.js project created', 'success');
    reporter.log('Running create-vite');
  });
  assert.deepEqual(lines.map(strip), [
    '  ⚠ Python packages missing\n',
    '  ✔ Next.js project created',
    '  › Running create-vite',
  ]);
});

function fakeProgress() {
  const logs = [];
  const steps = [];
  return { logs, steps, addLog: (...args) => logs.push(args), updateStep: (...args) => steps.push(args) };
}

test('tui: events go to the panel of the step they belong to', () => {
  const ui = fakeProgress();
  const reporter = createBlessedReporter(ui);
  reporter.stepStart('frontend');
  reporter.task('Adding badge').done('Badge added');
  reporter.stepDone('frontend');
  reporter.stepStart('backend');
  reporter.log('hello');
  reporter.warn('careful');
  assert.deepEqual(ui.logs, [
    ['Adding badge', 'info', 'frontend'],
    ['Badge added', 'success', 'frontend'],
    ['Frontend setup complete', 'success', 'frontend'],
    ['hello', 'info', 'backend'],
    ['careful', 'warning', 'backend'],
  ]);
});

test('tui: warnings are collected, so the completion screen can repeat them', () => {
  const ui = fakeProgress();
  const reporter = createBlessedReporter(ui);
  reporter.warn('careful');
  reporter.stepStart('backend');
  reporter.task('Installing').warn('timed out');
  assert.deepEqual(ui.logs.at(-1), ['timed out', 'warning', 'backend']);
  assert.deepEqual(reporter.warnings, ['careful', 'timed out']);
});

test('tui: only meaningful tool output reaches the log', () => {
  const ui = fakeProgress();
  const reporter = createBlessedReporter(ui);
  const task = reporter.task('Scaffolding');
  for (const line of ['npm warn deprecated creating', 'npm notice done', '⠋ creating', 'random chatter', 'Creating project', 'some error']) task.output(line);
  assert.deepEqual(ui.logs.slice(1).map((l) => l[0]), ['Creating project', 'some error']);
});

test('classic: output updates the spinner, and a quiet slow task shows elapsed time', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'] });
  let spinner;
  const createSpinner = ({ text }) => (spinner = { text, start() { return this; }, succeed() {} });
  const reporter = createClassicReporter({ createSpinner });
  const texts = [];
  const task = reporter.task('Scaffolding Vite...', { slow: true });
  task.output('random chatter');
  texts.push(spinner.text);
  task.output(`Creating ${'x'.repeat(200)}`);
  texts.push(spinner.text);
  t.mock.timers.tick(8000);
  texts.push(spinner.text);
  task.done('ok');
  t.mock.timers.tick(8000);
  assert.equal(spinner.text, texts[2], 'the timer must stop with the task');
  assert.equal(texts[0], 'Scaffolding Vite...');
  assert.equal(texts[1].length, 96);
  assert.equal(texts[2], 'Scaffolding Vite... (8s elapsed)');
});

test('classic: steps print a header and a result line; finalize only shows its tasks', async () => {
  const lines = await captureConsole(async () => {
    const reporter = createClassicReporter();
    reporter.stepStart('frontend', 'SvelteKit (TypeScript)');
    reporter.stepDone('frontend', 'SvelteKit (TypeScript) ready');
    reporter.stepStart('folder');
    reporter.stepDone('folder', 'my-app');
    reporter.stepDone('backend', 'integrated with Next.js');
    reporter.stepStart('finalize');
    reporter.stepDone('finalize');
  });
  assert.deepEqual(lines.map(strip).filter((l) => !/─/.test(l)), [
    '\n  ▸ Frontend Setup · SvelteKit (TypeScript)',
    '  ✔ Frontend Setup · SvelteKit (TypeScript) ready',
    '  ✔ Project Directory · my-app',
    '  ✔ Backend Setup · integrated with Next.js',
  ]);
});

test('tui: steps move the timeline and log their result', () => {
  const ui = fakeProgress();
  const reporter = createBlessedReporter(ui);
  reporter.stepStart('preflight');
  reporter.stepDone('preflight');
  reporter.stepDone('backend', 'integrated with Next.js');
  reporter.stepStart('finalize');
  reporter.stepFail('finalize', 'disk full');
  assert.deepEqual(ui.steps, [
    ['preflight', 'running'], ['preflight', 'done'],
    ['backend', 'done'],
    ['finalize', 'running'], ['finalize', 'failed'],
  ]);
  assert.deepEqual(ui.logs, [
    ['Checking prerequisites...', 'info', 'frontend'],
    ['All prerequisites available', 'success', 'frontend'],
    ['Backend setup complete: integrated with Next.js', 'success', 'backend'],
    ['Finishing up...', 'info', 'backend'],
    ['Final setup failed: disk full', 'error', 'backend'],
  ]);
});
