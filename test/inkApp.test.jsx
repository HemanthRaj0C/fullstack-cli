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
function start(generate, { given = GIVEN, folderExists = () => false } = {}) {
  const results = [];
  let stopped = 0;
  const app = render(
    <App
      given={given}
      folderExists={folderExists}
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

const DOWN = '\x1b[B', ENTER = '\r', UP = '\x1b[A';

/** An engine that fails its first `times` runs. Records the answers it got. */
function flaky(times, details = {}) {
  const calls = [];
  const generate = async (answers, { reporter }) => {
    calls.push(answers);
    reporter.stepStart('frontend');
    if (calls.length > times) {
      reporter.stepDone('frontend', 'ready');
      return;
    }
    reporter.stepFail('frontend', 'boom');
    throw Object.assign(new Error(`boom ${calls.length}`), { cancelled: false, cleanup: 'removed', ...details });
  };
  return { calls, generate };
}
const press = async (ui, ...keys) => { for (const key of keys) { ui.app.stdin.write(key); await wait(20); } };
const failedOnce = (ui) => shows(ui, /What now\?/);

test('a failure says what failed, why, and what happened to the folder', async () => {
  const ui = start(flaky(1, { cleanup: 'restored' }).generate);
  await failedOnce(ui);
  assert.match(ui.frame(), /✗ Frontend +failed[^]*boom 1[^]*original folder is back[^]*❯ Try again/);
  assert.equal(ui.results.length, 0, 'the user decides what happens next');
  ui.app.unmount();
});

test('quit after a failure returns the error', async () => {
  const ui = start(flaky(1).generate);
  await failedOnce(ui);
  await press(ui, UP, ENTER);
  await ended(ui);
  assert.equal(ui.results[0].status, 'failed');
  assert.equal(ui.results[0].error.message, 'boom 1');
});

test('try again runs the same answers without asking, as often as needed', async () => {
  const { calls, generate } = flaky(2);
  const ui = start(generate);
  await failedOnce(ui);
  await press(ui, ENTER);
  await until(() => calls.length === 2, 'the second run');
  await until(() => /boom 2/.test(ui.frame()), 'the second error');
  await failedOnce(ui);
  await press(ui, ENTER);
  await ended(ui);
  assert.equal(ui.results[0].status, 'created');
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2], calls[0]);
  assert.equal(ui.app.lastFrame().includes('What now'), false);
});

test('try again asks about a folder that could not be removed', async () => {
  const { calls, generate } = flaky(1, { cleanup: 'cleanup-failed', cleanupError: new Error('busy') });
  const ui = start(generate, { folderExists: () => calls.length > 0 });
  await failedOnce(ui);
  await press(ui, ENTER);
  await shows(ui, /already exists/);
  await press(ui, DOWN, ENTER);
  await ended(ui);
  assert.equal(calls[1].overwrite, true);
});

test('change my answers asks again, with the old answers selected', async () => {
  const { calls, generate } = flaky(1);
  const ui = start(generate);
  await failedOnce(ui);
  await press(ui, DOWN, ENTER);
  await shows(ui, /❯ shop/);
  await press(ui, ENTER);
  assert.match(ui.last(), /❯ SvelteKit/);
  await press(ui, UP, ENTER, ENTER, ENTER, ENTER);
  await ended(ui);
  assert.deepEqual(calls[1], { ...GIVEN, frontend: 'react-vite', overwrite: false });
});

test('ctrl+c at the error screen quits', async () => {
  const ui = start(flaky(1).generate);
  await failedOnce(ui);
  await press(ui, CTRL_C);
  await ended(ui);
  assert.equal(ui.results[0].status, 'interrupted');
});

test('ctrl+c also works during a second run', async () => {
  let runs = 0;
  const ui = start(async (_a, { reporter, signal }) => {
    reporter.stepStart('frontend');
    if (++runs === 1) throw Object.assign(new Error('boom'), { cancelled: false, cleanup: 'removed' });
    return untilAborted(signal, Promise.resolve(), Object.assign(new Error('x'), { cancelled: true, cleanup: 'removed' }));
  });
  await failedOnce(ui);
  await press(ui, ENTER);
  await shows(ui, /the frontend…/);
  await press(ui, CTRL_C);
  await ended(ui);
  assert.equal(ui.results[0].status, 'interrupted');
});

const finish = (answers, columns = 80) => strip(renderToString(<History items={[{ kind: 'finish', answers }]} />, { columns }));
const FULL = { projectName: 'shop', frontend: 'nextjs', language: 'ts', backend: 'fastapi', database: 'postgres' };

test('the finish screen: next steps, database settings and the right ports', () => {
  const out = finish(FULL);
  assert.match(out, /shop is ready/);
  assert.match(out, /cd shop[^]*pip install -r requirements\.txt[^]*DB_HOST=localhost[^]*uvicorn main:app/);
  assert.match(out, /Frontend +http:\/\/localhost:3000/);
  assert.match(out, /Backend +http:\/\/localhost:5000/);
  assert.match(finish({ ...FULL, frontend: 'svelte' }), /Frontend +http:\/\/localhost:5173/);
});

test('the finish screen: an integrated backend has one app and one address', () => {
  const out = finish({ ...FULL, backend: 'nextjs-api', database: 'none' });
  assert.doesNotMatch(out, /5000|terminal 2|\.env/);
});

test('every command is on a line of its own, so it can be copied', () => {
  const lines = finish(FULL, 50).split('\n').map((l) => l.trim());
  for (const command of ['cd shop', 'cd backend', 'python3 -m venv venv', 'source venv/bin/activate', 'pip install -r requirements.txt', 'uvicorn main:app --reload --port 5000', 'npm run dev']) {
    assert.ok(lines.includes(command), `${command}\n${lines.join('\n')}`);
  }
});

test('finish and error screens fit 40, 80 and 120 columns', () => {
  const long = 'https://github.com/HemanthRaj0C/'.repeat(5);
  for (const columns of [40, 80, 120]) {
    const out = [
      finish({ ...FULL, projectName: 'a'.repeat(50), database: 'supabase' }, columns),
      strip(renderToString(<History items={[{ kind: 'failure', error: Object.assign(new Error(`fatal: unable to access ${long}`), { cleanup: 'restore-failed', backupPath: `/home/me/${'x'.repeat(60)}` }) }]} />, { columns })),
    ].join('\n');
    for (const line of out.split('\n')) assert.ok(stringWidth(line.trimEnd()) <= columns, `${columns}: ${line}`);
  }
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

test('while cleaning up there is a spinner, not an empty screen', async () => {
  const ui = start((_a, { reporter }) => {
    reporter.stepStart('frontend');
    reporter.stepFail('frontend', 'boom');
    reporter.task('Removing the unfinished project...');
    return new Promise(() => {});
  });
  await shows(ui, /Cleaning up… \(0s\)[^]*Removing the unfinished project/);
  ui.app.unmount();
});
