import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReporter, createRecordingReporter, silentReporter } from '../src/engine/reporter.js';

test('step, log and warn events arrive in order and carry the current step', () => {
  const { reporter, events } = createRecordingReporter();
  reporter.stepStart('frontend', 'Setting up Next.js');
  reporter.log('Running create-next-app');
  reporter.warn('Badge was not added');
  reporter.stepDone('frontend', 'Next.js ready');
  assert.deepEqual(events, [
    { type: 'step:start', step: 'frontend', message: 'Setting up Next.js' },
    { type: 'log', step: 'frontend', message: 'Running create-next-app', level: 'info' },
    { type: 'warn', step: 'frontend', message: 'Badge was not added' },
    { type: 'step:done', step: 'frontend', message: 'Next.js ready' },
  ]);
});

test('events outside any step have a null step', () => {
  const { reporter, events } = createRecordingReporter();
  reporter.log('before');
  reporter.stepStart('backend');
  reporter.stepFail('backend', 'clone failed');
  reporter.log('after', 'success');
  assert.deepEqual(events.map((e) => [e.type, e.step]), [
    ['log', null],
    ['step:start', 'backend'],
    ['step:fail', 'backend'],
    ['log', null],
  ]);
  assert.equal(events[3].level, 'success');
});

test('tasks have their own id and keep the step they started in', () => {
  const { reporter, events } = createRecordingReporter();
  reporter.stepStart('backend');
  const clone = reporter.task('Cloning template');
  const install = reporter.task('Installing');
  clone.update('Cloning template (main)');
  clone.done('Cloned');
  reporter.stepDone('backend');
  install.warn('Install timed out');

  const tasks = events.filter((e) => e.type.startsWith('task:'));
  assert.deepEqual(tasks.map((e) => e.type), [
    'task:start', 'task:start', 'task:update', 'task:done', 'task:warn',
  ]);
  assert.ok(tasks.every((e) => e.step === 'backend'));
  assert.notEqual(tasks[0].taskId, tasks[1].taskId);
  assert.equal(tasks[3].taskId, tasks[0].taskId);
  assert.equal(tasks[4].message, 'Install timed out');
});

test('a finished task ignores later calls, so a catch block cannot report it twice', () => {
  const { reporter, events } = createRecordingReporter();
  const task = reporter.task('Installing');
  task.done('Installed');
  task.fail('Backend setup failed');
  task.update('still going');
  assert.deepEqual(events.map((e) => e.type), ['task:start', 'task:done']);
});

test('the silent reporter accepts every call', () => {
  silentReporter.stepStart('frontend');
  silentReporter.log('x');
  silentReporter.warn('x');
  silentReporter.task('x').fail('y');
  silentReporter.stepFail('frontend', 'x');
  assert.doesNotThrow(() => createReporter().log('no listener'));
});

test('task output is reported line by line; only slow tasks are marked slow', () => {
  const { reporter, events } = createRecordingReporter();
  const slow = reporter.task('Scaffolding', { slow: true });
  reporter.task('Cloning');
  slow.output('Creating project');
  slow.done();
  slow.output('late line');
  assert.deepEqual(events.map((e) => [e.type, e.slow]), [
    ['task:start', true], ['task:start', undefined], ['task:output', undefined], ['task:done', undefined],
  ]);
});
