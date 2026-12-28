import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import stringWidth from 'string-width';
import { renderToString } from 'ink';
import { render } from 'ink-testing-library';
import { App, History } from '../src/ui/ink/App.jsx';
import { Running } from '../src/ui/ink/components/Running.jsx';

const strip = (value) => value.replace(/\x1B\[[0-9;]*m/g, '');
const GIVEN = { projectName: 'shop', frontend: 'svelte', language: 'js', backend: 'express', database: 'none' };
const CTRL_C = '\x03';

/** Start the app with every answer given, and a fake engine. */
function start(generate, { given = GIVEN } = {}) {
  const results = [];
  let stopped = 0;
  const app = render(
    <App
      given={given}
      folderExists={() => false}
      generate={generate}
      stopChildren={() => { stopped++; }}
      onResult={(result) => results.push(result)}
    />
  );
  return { app, results, stopped: () => stopped, frame: () => strip(app.frames.join('\n')), last: () => strip(app.lastFrame()) };
}

/** Wait until something is true, instead of guessing how long it takes. */
async function until(condition, what) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 5000) assert.fail(`timed out waiting for ${what}`);
    await wait(5);
  }
}
const ended = (ui) => until(() => ui.results.length > 0, 'the result');
const shows = (ui, pattern) => until(() => pattern.test(ui.last()), pattern);

/** An engine that fails once it was cancelled and its cleanup is done. */
const untilAborted = (signal, cleanup, error) => new Promise((_, reject) => {
  signal.addEventListener('abort', () => cleanup.then(() => reject(error)));
});

test('answers, then finished steps, stay printed in order', async () => {
  let received;
  const ui = start(async (answers, { reporter }) => {
    received = answers;
    reporter.stepStart('frontend');
    reporter.stepDone('frontend', 'SvelteKit ready');
    reporter.stepStart('backend');
    reporter.stepDone('backend', 'Express ready');
  });
  await ended(ui);
  assert.deepEqual(received, { ...GIVEN, overwrite: false });
  assert.match(ui.frame(), /● Project +shop[^]*● Database +None[^]*✓ Frontend +SvelteKit ready[^]*✓ Backend +Express ready/);
  assert.deepEqual(ui.results.map((r) => r.status), ['created']);
});

test('the running step shows a spinner, its task and output', async () => {
  const ui = start((_a, { reporter }) => {
    reporter.stepStart('frontend');
    reporter.task('Scaffolding SvelteKit...').output('hello from sv');
    return new Promise(() => {});
  });
  await shows(ui, /hello from sv/);
  assert.match(ui.last(), /the frontend… \(0s\)[^]*Scaffolding SvelteKit[^]*hello from sv[^]*ctrl\+c to quit/);
  ui.app.unmount();
});

test('ctrl+c while asking quits without generating', async () => {
  const ui = start(() => assert.fail('must not generate'), { given: {} });
  await shows(ui, /Project name/);
  ui.app.stdin.write(CTRL_C);
  await ended(ui);
  assert.deepEqual(ui.results.map((r) => r.status), ['interrupted']);
});

test('ctrl+c while generating stops the installs, waits for the cleanup, and says what happened', async () => {
  let cleanedUp;
  const cleanup = new Promise((resolve) => { cleanedUp = resolve; });
  const ui = start((_a, { reporter, signal }) => {
    reporter.stepStart('frontend');
    return untilAborted(signal, cleanup, Object.assign(new Error('killed'), { cancelled: true, cleanup: 'restored' }));
  });
  await shows(ui, /the frontend…/);
  ui.app.stdin.write(CTRL_C);
  await shows(ui, /Stopping/);
  assert.equal(ui.stopped(), 1);
  assert.equal(ui.results.length, 0, 'must wait for the cleanup');
  cleanedUp();
  await ended(ui);
  assert.deepEqual(ui.results.map((r) => r.status), ['interrupted']);
  assert.match(ui.frame(), /! Stopped +.*original folder/);
});

test('a second ctrl+c does not wait', async () => {
  const ui = start((_a, { reporter }) => { reporter.stepStart('frontend'); return new Promise(() => {}); });
  await shows(ui, /the frontend…/);
  ui.app.stdin.write(CTRL_C);
  await shows(ui, /Stopping/);
  ui.app.stdin.write(CTRL_C);
  await ended(ui);
  assert.deepEqual(ui.results.map((r) => r.status), ['interrupted']);
});

test('a failure is returned with its error', async () => {
  const error = Object.assign(new Error('boom'), { cancelled: false, cleanup: 'removed' });
  const ui = start(async (_a, { reporter }) => {
    reporter.stepStart('frontend');
    reporter.stepFail('frontend', 'boom');
    throw error;
  });
  await ended(ui);
  assert.deepEqual(ui.results, [{ status: 'failed', error, answers: { ...GIVEN, overwrite: false } }]);
  assert.match(ui.frame(), /✗ Frontend/);
});

test('progress fits 40, 80 and 120 columns; long output is cut, not wrapped', () => {
  const long = 'https://registry.npmjs.org/'.repeat(8);
  for (const columns of [40, 80, 120]) {
    const live = strip(renderToString(
      <Running progress={{ lines: [], stopping: false, current: { step: 'frontend', startedAt: Date.now(), task: `Scaffolding ${long}`, output: [long, long, long] } }} />,
      { columns }
    ));
    const done = strip(renderToString(
      <History items={[{ kind: 'line', status: 'warning', label: 'Backend', detail: 'npm install did not finish within 8 min. Run it yourself: cd backend && npm install' }]} />,
      { columns }
    ));
    for (const line of `${live}\n${done}`.split('\n')) assert.ok(stringWidth(line.trimEnd()) <= columns, `${columns}: ${line}`);
    assert.equal(live.split('\n').filter((l) => l.includes('https')).length, 4);
  }
});
