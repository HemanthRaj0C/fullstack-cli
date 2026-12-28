import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import stringWidth from 'string-width';
import { Box } from 'ink';
import { render } from 'ink-testing-library';
import { Select } from '../src/ui/ink/components/Select.jsx';
import { TextInput } from '../src/ui/ink/components/TextInput.jsx';
import { glyphs } from '../src/ui/ink/theme.js';
import { getBackendChoices } from '../src/utils/stack.js';
import { describeProjectNameError } from '../src/utils/projectName.js';

const KEY = {
  up: '\x1b[A', down: '\x1b[B', right: '\x1b[C', left: '\x1b[D', enter: '\r', esc: '\x1b',
  backspace: '\x7f', del: '\x1b[3~', home: '\x1b[H', end: '\x1b[F', ctrlU: '\x15',
};
const paste = (value) => `\x1b[200~${value}\x1b[201~`;
const strip = (value) => value.replace(/\x1B\[[0-9;]*m/g, '');

async function drive(node, keys) {
  const app = render(node);
  await wait(20);
  for (const key of keys) {
    app.stdin.write(key);
    await wait(key === KEY.esc ? 80 : 5); // a lone esc could be the start of an arrow key
  }
  const frame = strip(app.lastFrame());
  app.unmount();
  return frame;
}

// ── Select ──
const choices = getBackendChoices('react-vite'); // Express, Fastify, FastAPI

async function select(keys, props = {}) {
  const calls = [];
  const frame = await drive(
    <Select label="Backend" choices={choices} onSelect={(v) => calls.push(v)} onBack={() => calls.push('BACK')} {...props} />,
    keys
  );
  return { calls, frame, pointed: frame.split('\n').find((l) => l.includes(glyphs.pointer))?.trim() };
}

test('Select: starts on the first choice and moves with the arrows', async () => {
  assert.equal((await select([])).pointed, `${glyphs.pointer} Express`);
  assert.equal((await select([KEY.down])).pointed, `${glyphs.pointer} Fastify`);
  assert.deepEqual((await select([KEY.down, KEY.down, KEY.up, KEY.enter])).calls, ['fastify']);
});

test('Select: goes around at both ends', async () => {
  assert.deepEqual((await select([KEY.up, KEY.enter])).calls, ['fastapi']);
  assert.deepEqual((await select([KEY.down, KEY.down, KEY.down, KEY.enter])).calls, ['express']);
});

test('Select: can start on an earlier answer, and ignores an unknown one', async () => {
  assert.deepEqual((await select([KEY.enter], { initialValue: 'fastapi' })).calls, ['fastapi']);
  assert.deepEqual((await select([KEY.enter], { initialValue: 'gone' })).calls, ['express']);
});

test('Select: esc goes back, and is only offered when there is somewhere to go', async () => {
  const withBack = await select([KEY.esc]);
  assert.deepEqual(withBack.calls, ['BACK']);
  assert.match(withBack.frame, /esc to go back/);
  const first = await select([KEY.esc, KEY.enter], { onBack: undefined });
  assert.deepEqual(first.calls, ['express']);
  assert.doesNotMatch(first.frame, /esc/);
});

test('Select: keys pressed quickly together all count, and enter answers only once', async () => {
  assert.deepEqual((await select([KEY.down + KEY.down + KEY.enter])).calls, ['fastapi']);
  assert.deepEqual((await select([KEY.enter + KEY.enter, KEY.enter])).calls, ['express']);
});

// ── TextInput ──
async function type(keys, props = {}) {
  const calls = [];
  const frame = await drive(
    <TextInput label="Project" onSubmit={(v) => calls.push(v)} validate={describeProjectNameError} {...props} />,
    keys
  );
  return { calls, frame };
}

test('TextInput: typing, editing in the middle and submitting', async () => {
  assert.deepEqual((await type(['s', 'h', 'o', 'p', KEY.enter])).calls, ['shop']);
  assert.deepEqual((await type(['shp', KEY.left, 'o', KEY.enter])).calls, ['shop']);
  assert.deepEqual((await type(['hopx', KEY.backspace, KEY.home, 's', KEY.end, 's', KEY.enter])).calls, ['shops']);
  assert.deepEqual((await type(['xshop', KEY.home, KEY.del, KEY.enter])).calls, ['shop']);
  assert.deepEqual((await type(['wrong', KEY.ctrlU, 'shop', KEY.enter])).calls, ['shop']);
});

test('TextInput: moving or deleting past either end is harmless', async () => {
  assert.deepEqual((await type([KEY.backspace, KEY.left, KEY.right, 'a', KEY.right, KEY.del, KEY.enter])).calls, ['a']);
});

test('TextInput: enter still counts when it arrives together with fast typing', async () => {
  assert.deepEqual((await type(['shop\r'])).calls, ['shop']);
});

test('TextInput: a paste is inserted as one line and never submits by itself', async () => {
  const pasted = await type([paste('  my-app\nrm -rf\n')]);
  assert.deepEqual(pasted.calls, []);
  assert.match(pasted.frame, /my-app/);
  assert.doesNotMatch(pasted.frame, /rm/);
  assert.deepEqual((await type(['x-', paste('app\r\n'), KEY.enter])).calls, ['x-app']);
});

test('TextInput: control characters are never inserted', async () => {
  assert.deepEqual((await type(['a', '\t', '\x01', paste('b\x07c'), KEY.home, KEY.end, KEY.enter])).calls, ['abc']);
});

test('TextInput: an invalid name shows why, stays editable, and the error goes away on edit', async () => {
  const bad = await type(['my app', KEY.enter]);
  assert.deepEqual(bad.calls, []);
  assert.ok(bad.frame.replace(/\s+/g, ' ').includes(describeProjectNameError('my app').replace(/\s+/g, ' ')), bad.frame);
  const edited = await type(['my app', KEY.enter, KEY.backspace]);
  assert.doesNotMatch(edited.frame, new RegExp(` ${glyphs.error} `));
  assert.deepEqual((await type(['my app', KEY.enter, KEY.ctrlU, 'my-app', KEY.enter])).calls, ['my-app']);
});

test('TextInput: enter on an empty input takes the suggestion', async () => {
  const empty = await type([KEY.enter], { placeholder: 'my-fullstack-app' });
  assert.deepEqual(empty.calls, ['my-fullstack-app']);
  assert.match(empty.frame, /my-fullstack-app/);
  assert.deepEqual((await type([KEY.enter], { initialValue: 'shop' })).calls, ['shop']);
});

test('TextInput: esc goes back when that is possible', async () => {
  const calls = [];
  await type([KEY.esc], { onBack: () => calls.push('BACK') });
  assert.deepEqual(calls, ['BACK']);
});

test('TextInput: the cursor is visible even without colour', () => {
  const app = render(<TextInput label="Project" initialValue="ab" onSubmit={() => {}} />);
  assert.match(app.lastFrame(), /ab\x1b\[7m \x1b\[27m/);
  app.unmount();
});

test('both fit a 40 column window with nothing cut off', async () => {
  const long = 'a-really-long-project-name-that-uses-all-50-chars';
  const frames = [
    await drive(<Box width={40}><TextInput label="Project" validate={() => 'A long explanation of what is wrong with this name'} onBack={() => {}} onSubmit={() => {}} /></Box>, [long, KEY.enter]),
    await drive(<Box width={40}><Select label="Backend" choices={[{ name: 'Next.js API Routes (integrated) and more words', value: 1 }, ...choices]} onBack={() => {}} onSelect={() => {}} /></Box>, []),
  ];
  for (const frame of frames) for (const line of frame.split('\n')) assert.ok(stringWidth(line.trimEnd()) <= 40, line);
  assert.ok(frames[0].replace(/\s+/g, '').includes(long));
  assert.match(frames[1].replace(/\s+/g, ' '), /integrated\) and more words/);
});
