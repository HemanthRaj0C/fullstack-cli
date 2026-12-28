import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReporter } from '../src/engine/reporter.js';
import { initialProgress, updateProgress } from '../src/ui/progress.js';

/** Play a run through the real reporter; returns the resulting progress. */
function play(script) {
  let state = initialProgress;
  const reporter = createReporter((event) => { state = updateProgress(state, { ...event, at: 1000 }); });
  script(reporter, (event) => { state = updateProgress(state, event); });
  return state;
}

test('a finished step becomes one line; nothing is running after it', () => {
  const state = play((r) => {
    r.stepStart('frontend', 'Next.js');
    r.task('Scaffolding').done();
    r.stepDone('frontend', 'Next.js (TypeScript) ready');
  });
  assert.deepEqual(state.lines, [{ status: 'done', label: 'Frontend', detail: 'Next.js (TypeScript) ready' }]);
  assert.equal(state.current, null);
});

test('a step that had a warning shows the warning, not "ready"', () => {
  const state = play((r) => {
    r.stepStart('backend');
    r.task('Installing').warn('npm install did not finish');
    r.stepDone('backend', 'Express ready');
  });
  assert.deepEqual(state.lines, [{ status: 'warning', label: 'Backend', detail: 'npm install did not finish' }]);
});

test('every warning is shown, also one after the last step', () => {
  const state = play((r) => {
    r.stepStart('finalize');
    r.warn('one');
    r.task('git').warn('two');
    r.stepDone('finalize');
    r.warn('old copy not deleted');
  });
  assert.deepEqual(state.lines.map((l) => [l.status, l.detail]), [['warning', 'one'], ['warning', 'two'], ['warning', 'old copy not deleted']]);
  assert.ok(state.lines.every((l) => l.label));
});

test('without its own message, a step shows what its last task did', () => {
  const state = play((r) => {
    r.stepStart('finalize');
    r.task('git').done('Git repository initialized');
    r.stepDone('finalize');
  });
  assert.equal(state.lines[0].detail, 'Git repository initialized');
});

test('the folder step is not worth a line, unless it fails', () => {
  const ok = play((r) => { r.stepStart('folder'); r.stepDone('folder', 'my-app'); });
  assert.deepEqual(ok.lines, []);
  const failed = play((r) => { r.stepStart('folder'); r.stepFail('folder', 'already exists'); });
  assert.deepEqual(failed.lines.map((l) => [l.status, l.label]), [['failed', 'Folder']]);
});

test('a retried task that failed first is not a warning', () => {
  const state = play((r) => {
    r.stepStart('frontend');
    r.task('Scaffolding').fail('first try failed');
    r.task('Scaffolding').done('ok');
    r.stepDone('frontend', 'ready');
  });
  assert.equal(state.lines[0].status, 'done');
});

test('while running: the task, and the last 3 lines of its output', () => {
  const state = play((r) => {
    r.stepStart('frontend');
    const task = r.task('Scaffolding Next.js...');
    for (const line of ['a', 'b', 'c', 'd']) task.output(line);
  });
  assert.equal(state.current.step, 'frontend');
  assert.equal(state.current.startedAt, 1000);
  assert.equal(state.current.task, 'Scaffolding Next.js...');
  assert.deepEqual(state.current.output, ['b', 'c', 'd']);
});

test('a new task starts with empty output; an update renames it', () => {
  const state = play((r) => {
    r.stepStart('backend');
    r.task('Cloning').output('x');
    r.task('Second').update('Installing');
  });
  assert.equal(state.current.task, 'Installing');
  assert.deepEqual(state.current.output, []);
});

test('output cannot move the cursor, and spinner frames and npm notices are left out', () => {
  const state = play((r) => {
    r.stepStart('frontend');
    const task = r.task('t');
    for (const line of ['\x1b[?25l\x1b[2Kfine\x07', '⠋ installing', 'npm warn deprecated x', 'npm notice y', '\x1b[?25h', '│']) task.output(line);
  });
  assert.deepEqual(state.current.output, ['fine']);
});

test('while stopping, the cancelled step is not reported as failed', () => {
  const state = play((r, send) => {
    r.stepStart('frontend');
    send({ type: 'stopping', at: 2000 });
    r.task('late').warn('late');
    r.stepFail('frontend', 'killed');
  });
  assert.equal(state.stopping, true);
  assert.deepEqual(state.lines, []);
});

test('work after the last step is shown while it runs, and leaves no line', () => {
  const during = play((r) => {
    r.stepStart('frontend');
    r.stepFail('frontend', 'boom');
    r.task('Removing the unfinished project...');
  });
  assert.deepEqual(during.cleaning, { task: 'Removing the unfinished project...', startedAt: 1000 });
  const after = play((r) => {
    r.stepStart('frontend');
    r.stepFail('frontend', 'boom');
    r.task('Removing...').done();
  });
  assert.equal(after.cleaning, null);
  assert.equal(after.lines.length, 1);
});
