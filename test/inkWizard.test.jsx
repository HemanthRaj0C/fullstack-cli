import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import stringWidth from 'string-width';
import { Box, renderToString } from 'ink';
import { render } from 'ink-testing-library';
import { History } from '../src/ui/ink/App.jsx';
import { Wizard } from '../src/ui/ink/Wizard.jsx';

const UP = '\x1b[A', DOWN = '\x1b[B', ENTER = '\r', ESC = '\x1b', CLEAR = '\x15';
const strip = (value) => value.replace(/\x1B\[[0-9;]*m/g, '');

/** Press keys; returns the finished answers (or null) and what is on screen. */
async function run(keys, { given = {}, existing = [], width } = {}) {
  const done = [];
  const app = render(
    <Box width={width}>
      <Wizard given={given} folderExists={(name) => existing.includes(name)} onDone={(a) => done.push(a)} />
    </Box>
  );
  await wait(30);
  for (const key of keys) {
    app.stdin.write(key);
    await wait(key === ESC ? 80 : 15);
  }
  const frame = strip(app.lastFrame());
  app.unmount();
  assert.ok(done.length <= 1, 'finished more than once');
  return { answers: done[0] ?? null, frame };
}

const asking = (frame) => frame.split('\n').find((l) => l.includes('◆'))?.replace('◆', '').trim();

test('all questions in order', async () => {
  const { answers } = await run(['shop', ENTER, DOWN, ENTER, DOWN, ENTER, ENTER, DOWN, ENTER]);
  assert.deepEqual(answers, {
    projectName: 'shop', overwrite: false, frontend: 'react-vite', language: 'ts', backend: 'express', database: 'mongodb',
  });
});

test('answered questions shrink to one line each', async () => {
  const { frame } = await run(['shop', ENTER, ENTER, ENTER]);
  assert.match(frame, /● Project +shop\n.*● Frontend +Next\.js\n.*● Language +JavaScript\n/);
  assert.equal(asking(frame), 'Backend framework');
});

test('spaces around a typed name are dropped', async () => {
  const { frame } = await run([' shop ', ENTER], { existing: ['shop'] });
  assert.match(asking(frame), /shop.*already exists/);
});

test('name and language from the command line are not asked, but shown', async () => {
  const given = { projectName: 'shop', language: 'ts' };
  assert.equal(asking((await run([], { given })).frame), 'Frontend framework');
  const { frame } = await run([ENTER], { given });
  assert.equal(asking(frame), 'Backend framework');
  assert.match(frame, /● Language +TypeScript/);
});

test('with every answer given nothing is asked', async () => {
  const given = { projectName: 'shop', frontend: 'svelte', language: 'js', backend: 'fastapi', database: 'none' };
  assert.deepEqual((await run([], { given })).answers, { ...given, overwrite: false });
});

test('a given answer that does not fit the stack is asked instead', async () => {
  const given = { projectName: 'shop', frontend: 'svelte', language: 'js', backend: 'nextjs-api' };
  assert.equal(asking((await run([], { given })).frame), 'Backend framework');
});

test('the database is not asked when None is the only choice', async () => {
  const { answers } = await run([ENTER], { given: { projectName: 'shop', frontend: 'nextjs', language: 'js' } });
  assert.equal(answers.backend, 'nextjs-api');
  assert.equal(answers.database, 'none');
});

test('esc goes back one question at a time and keeps the answers', async () => {
  const toDatabase = ['shop', ENTER, DOWN, ENTER, DOWN, ENTER, DOWN, ENTER];
  const expected = ['Backend framework', 'Language', 'Frontend framework', 'Project name'];
  for (let n = 1; n <= 4; n++) {
    const { frame } = await run([...toDatabase, ...Array(n).fill(ESC)]);
    assert.equal(asking(frame), expected[n - 1]);
  }
  const { answers } = await run([...toDatabase, ESC, ESC, ESC, ESC, ENTER, ENTER, ENTER, ENTER, ENTER]);
  assert.deepEqual(answers, {
    projectName: 'shop', overwrite: false, frontend: 'react-vite', language: 'ts', backend: 'fastify', database: 'postgres',
  });
});

test('esc skips over answers from the command line', async () => {
  const { frame } = await run([ENTER, ESC], { given: { projectName: 'shop', language: 'ts' } });
  assert.equal(asking(frame), 'Frontend framework');
  assert.doesNotMatch(frame, /esc/, 'nothing to go back to');
});

test('changing the frontend after going back cannot leave an impossible backend', async () => {
  // Next.js + Express reached, back to frontend, switch to SvelteKit
  const { answers } = await run([ENTER, DOWN, ENTER, ESC, UP, ESC, DOWN, DOWN, ENTER, ENTER, ENTER],
    { given: { projectName: 'shop', language: 'js' } });
  assert.equal(answers.frontend, 'svelte');
  assert.notEqual(answers.backend, 'nextjs-api');
});

test('an existing folder is asked about, with No first', async () => {
  const opts = { existing: ['shop'] };
  const { frame } = await run(['shop', ENTER], opts);
  assert.match(asking(frame), /shop.*already exists/);
  assert.match(frame, /❯ No/);
  assert.equal(asking((await run(['shop', ENTER, ENTER], opts)).frame), 'Project name');
  const yes = await run(['shop', ENTER, DOWN, ENTER, ENTER, ENTER, ENTER], opts);
  assert.equal(yes.answers.overwrite, true);
});

test('after saying No, another name continues without overwriting', async () => {
  const given = { projectName: 'shop', frontend: 'svelte', language: 'js', backend: 'express', database: 'none' };
  const { answers } = await run([ENTER, CLEAR, 'store', ENTER], { given, existing: ['shop'] });
  assert.deepEqual(answers, { ...given, projectName: 'store', overwrite: false });
});

test('saying Yes, then going back to pick a new name, drops the Yes', async () => {
  const { answers } = await run(['shop', ENTER, DOWN, ENTER, ESC, ESC, CLEAR, 'store', ENTER, ENTER, ENTER, ENTER], { existing: ['shop'] });
  assert.equal(answers.projectName, 'store');
  assert.equal(answers.overwrite, false);
});

test('going back to the overwrite question selects No again', async () => {
  const { frame } = await run(['shop', ENTER, DOWN, ENTER, ESC], { existing: ['shop'] });
  assert.match(frame, /❯ No/);
});

test('overwrite given on the command line is not asked', async () => {
  const { frame } = await run([], { given: { projectName: 'shop', overwrite: true }, existing: ['shop'] });
  assert.equal(asking(frame), 'Frontend framework');
});

test('a command line name is cleaned up and says so; an unusable one is asked', async () => {
  const cleaned = await run([], { given: { projectName: 'My App' } });
  assert.match(cleaned.frame, /My App.*My-App/);
  assert.equal(asking(cleaned.frame), 'Frontend framework');
  const unusable = await run([], { given: { projectName: '!!!' } });
  assert.equal(asking(unusable.frame), 'Project name');
  assert.match(unusable.frame.replace(/\s+/g, ' '), /! .*!!!/);
});

test('every question fits 40, 80 and 120 columns', async () => {
  const name = 'a'.repeat(50);
  const steps = [name, ENTER, DOWN, ENTER, ENTER, ENTER, ENTER];
  for (const width of [40, 80, 120]) {
    for (let n = 0; n <= steps.length; n++) {
      const { frame } = await run(steps.slice(0, n), { width, existing: [name] });
      for (const line of frame.split('\n')) assert.ok(stringWidth(line.trimEnd()) <= width, `${width}: ${line}`);
    }
  }
});

test('a long notice wraps under its own text', async () => {
  const { frame } = await run([], { given: { projectName: 'My App' }, width: 40 });
  const [first, second] = frame.split('\n');
  assert.equal(second.search(/\S/), first.indexOf('"'), frame);
});

test('the welcome box, printed once at the top, fits narrow windows', () => {
  for (const columns of [30, 40, 44, 45, 80]) {
    for (const line of strip(renderToString(<History items={[{ kind: 'welcome' }]} />, { columns })).split('\n')) {
      assert.ok(stringWidth(line.trimEnd()) <= columns, `${columns}: ${line}`);
    }
  }
});

test('--overwrite only counts for a folder named exactly on the command line', async () => {
  const asks = /The folder "shop" already exists/;
  const changed = await run([], { given: { projectName: '../shop', overwrite: true }, existing: ['shop'] });
  assert.match(changed.frame, asks);
  const typed = await run(['shop', ENTER], { given: { overwrite: true }, existing: ['shop'] });
  assert.match(typed.frame, asks);
  const afterUnusable = await run(['shop', ENTER], { given: { projectName: '***', overwrite: true }, existing: ['shop'] });
  assert.match(afterUnusable.frame, asks);
});
