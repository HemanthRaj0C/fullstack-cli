import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { render as inkRender } from 'ink';
import { render } from 'ink-testing-library';
import { App } from '../src/ui/ink/App.jsx';
import { snow } from '../src/ui/ink/theme.js';

const strip = (value) => value.replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '');
const DECEMBER = new Date(2026, 11, 24, 12), NOVEMBER = new Date(2026, 10, 24, 12);
const isSnow = (line) => /^[ *·]+$/.test(line) && /[*·]/.test(line);
const snowIn = (frame) => frame.split('\n').filter(isSnow);
const boxes = (frame) => frame.split('╭').length - 1;
const FLAKES = 3; // moves to wait for

function start(props = {}) {
  const app = render(<App given={{}} folderExists={() => false} generate={() => new Promise(() => {})} now={DECEMBER} {...props} />);
  return { app, last: () => strip(app.lastFrame()) };
}
async function until(condition, what) {
  for (let waited = 0; !condition(); waited += 5) {
    if (waited > 5000) assert.fail(`timed out waiting for ${what}`);
    await wait(5);
  }
}
/** Every different picture of the snow until it moved a few times. */
async function moves(ui) {
  const seen = new Set();
  await until(() => seen.add(snowIn(ui.last()).join('\n')).size > FLAKES, 'the snow to move');
  return [...seen];
}
const assertStill = async (ui) => {
  const before = ui.last();
  await wait(snow.intervalMs * 2 + 50);
  assert.equal(ui.last(), before);
};

test('the snow drifts at the first question, and only the snow moves', async () => {
  const ui = start();
  const others = (frame) => frame.split('\n').filter((line) => !isSnow(line)).join('\n');
  const first = ui.last();
  for (const picture of await moves(ui)) {
    assert.equal(picture.split('\n').length, 2, 'one row above the box, one below');
    assert.equal(picture.match(/[*·]/g).length, snowIn(first).join('').match(/[*·]/g).length, 'no flake is lost');
  }
  assert.equal(others(ui.last()), others(first));
  assert.match(ui.last(), /Project name/);
  ui.app.unmount();
});

/** Right after a move, so the next one is a whole interval away. */
async function justMoved(ui) {
  const before = snowIn(ui.last()).join('\n');
  await until(() => snowIn(ui.last()).join('\n') !== before, 'the snow to move');
}

test('typing works while it snows; after the answer it pauses where it was, and the box is there once', async () => {
  const ui = start();
  await moves(ui);
  ui.app.stdin.write('shop');
  await until(() => /❯ shop/.test(ui.last()), 'the name');
  await justMoved(ui);
  const before = snowIn(ui.last());
  ui.app.stdin.write('\r');
  await until(() => /● Project +shop/.test(ui.last()), 'the next question');
  assert.deepEqual(snowIn(ui.last()), before);
  assert.equal(boxes(ui.last()), 1);
  await assertStill(ui);
  ui.app.unmount();
});

test('esc back to the first question: the snow goes on from where it paused, every time', async () => {
  const ui = start();
  ui.app.stdin.write('shop');
  await until(() => /❯ shop/.test(ui.last()), 'the name');
  for (let time = 0; time < 2; time++) {
    await justMoved(ui);
    ui.app.stdin.write('\r');
    await until(() => /◆ Frontend/.test(ui.last()), 'the second question');
    const paused = snowIn(ui.last());
    ui.app.stdin.write('\x1b');
    await until(() => /◆ Project name/.test(ui.last()), 'the first question');
    assert.deepEqual(snowIn(ui.last()), paused, 'no jump');
    await justMoved(ui);
    assert.equal(boxes(ui.last()), 1);
  }
  ui.app.unmount();
});

test('going back only one question does not start it: that is not the first one', async () => {
  const ui = start({ given: { projectName: 'shop' } });
  await until(() => /◆ Frontend/.test(ui.last()), 'the first question asked');
  await justMoved(ui);
  ui.app.stdin.write('\r');
  await until(() => /◆ Language/.test(ui.last()), 'the second');
  ui.app.stdin.write('\r');
  await until(() => /◆ Backend/.test(ui.last()), 'the third');
  ui.app.stdin.write('\x1b');
  await until(() => /◆ Language/.test(ui.last()), 'the second again');
  await assertStill(ui);
  ui.app.unmount();
});

test('after the last answer the box is printed once, above the answers', async () => {
  const ui = start({ given: { projectName: 'shop', frontend: 'svelte', language: 'js', backend: 'express' } });
  await until(() => /◆ Database/.test(ui.last()), 'the only question');
  await justMoved(ui);
  const before = snowIn(ui.last());
  ui.app.stdin.write('\r');
  await until(() => /● Database/.test(ui.last()), 'the answers');
  assert.match(ui.last(), /╭[^]*╯[^]*● Project[^]*● Database/);
  assert.equal(boxes(ui.last()), 1);
  assert.deepEqual(snowIn(ui.last()), before);
  ui.app.unmount();
});

/** The app as it runs for real: the test library's debug mode prints finished lines twice at the end. */
function startReal({ rows = 24, ...props } = {}) {
  const written = [];
  const stdout = Object.assign(new EventEmitter(), {
    isTTY: true, columns: 80, rows, write(data, ...rest) { written.push(strip(String(data))); rest.at(-1)?.call?.(); return true; },
  });
  let typed = null;
  const stdin = Object.assign(new EventEmitter(), {
    isTTY: true, setEncoding() {}, setRawMode() {}, resume() {}, pause() {}, ref() {}, unref() {},
    read() { const data = typed; typed = null; return data; },
    type(data) { typed = data; stdin.emit('readable'); },
  });
  const app = inkRender(
    <App given={{}} folderExists={() => false} generate={async () => {}} now={DECEMBER} {...props} />,
    { stdout, stdin, interactive: true, exitOnCtrlC: false, patchConsole: false }
  );
  return { app, written, stdin };
}

test('all questions fit under the box in the lowest window it moves in', async () => {
  const ui = start({ now: new Date(2026, 11, 24, 3), given: { projectName: 'my app', frontend: 'svelte' }, folderExists: () => true });
  await until(() => /already exists/.test(ui.last()), 'the folder question');
  ui.app.stdin.write('\x1b[B');
  await wait(20);
  ui.app.stdin.write('\r');
  for (const question of [/◆ Language/, /◆ Backend/, /◆ Database/]) {
    await until(() => question.test(ui.last()), question);
    assert.ok(ui.last().split('\n').length < snow.minRows, ui.last());
    ui.app.stdin.write('\r');
  }
  ui.app.unmount();
});

test('ctrl+c at the first question leaves the box on screen, once', async () => {
  const ui = startReal();
  await wait(snow.intervalMs + 100);
  ui.written.length = 0;
  ui.stdin.type('\x03');
  assert.deepEqual(await ui.app.waitUntilExit(), { status: 'interrupted' });
  const drawn = ui.written.join('');
  assert.equal(boxes(drawn), 1);
  assert.doesNotMatch(drawn, /Project name/);
});

test('nothing to ask: the box is above the answers, once, and stands still', async () => {
  const given = { projectName: 'shop', frontend: 'svelte', language: 'js', backend: 'express', database: 'none' };
  const ui = start({ given });
  await until(() => /● Database/.test(ui.last()), 'the answers');
  assert.match(ui.last(), /╭[^]*╯[^]*● Project/);
  assert.equal(boxes(ui.last()), 1);
  const before = snowIn(ui.last());
  await wait(snow.intervalMs * 2 + 50);
  assert.deepEqual(snowIn(ui.last()), before);
  ui.app.unmount();
});

test('where moving snow would make a mess (tmux), it stands still', async () => {
  const ui = start({ movingSnow: false });
  await until(() => /Project name/.test(ui.last()), 'the question');
  assert.equal(snowIn(ui.last()).length, 2);
  await assertStill(ui);
  ui.app.unmount();
});

test('in other months nothing moves', async () => {
  const ui = start({ now: NOVEMBER });
  await until(() => /Project name/.test(ui.last()), 'the question');
  assert.deepEqual(snowIn(ui.last()), []);
  await assertStill(ui);
  ui.app.unmount();
});

for (const [rows, moving] of [[24, true], [23, false]]) {
  test(`a window of ${rows} rows: the snow ${moving ? 'moves' : 'stands still'}`, async () => {
    const { app, written } = startReal({ rows });
    await wait(150);
    written.length = 0;
    await wait(snow.intervalMs * 3);
    assert.equal(written.some((data) => snowIn(data).length > 0), moving);
    app.unmount();
    await app.waitUntilExit();
  });
}
