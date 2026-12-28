import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';

// Colours are decided once, while Ink loads
process.env.FORCE_COLOR = '3';
const { render } = await import('ink-testing-library');
const { App } = await import('../src/ui/ink/App.jsx');
const { konamiDetector } = await import('../src/ui/eggs.js');
const { rainbow, styles } = await import('../src/ui/ink/theme.js');

const KEY = { up: '\x1b[A', down: '\x1b[B', right: '\x1b[C', left: '\x1b[D' };
const { up, down, left, right } = KEY;
const ARROWS = [up, up, down, down, left, right, left, right];
const strip = (value) => value.replace(/\x1B\[[0-9;]*m/g, '');
const paint = (hex) => `38;2;${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(';')}m`;
const ONLY_RAINBOW = rainbow.filter((hex) => hex !== styles.accent.color).map(paint);
const isRainbow = (frame) => ONLY_RAINBOW.filter((code) => frame.includes(code)).length >= 3;

const NO_SNOW = new Date(2026, 5, 10, 12); // it moves, and these tests compare whole screens

/** Start the app, send keys, and look at the last frame. */
async function play(keys, { given = {}, generate = () => new Promise(() => {}) } = {}) {
  const received = [];
  const app = render(<App given={given} folderExists={() => false} now={NO_SNOW}
    generate={(answers, options) => { received.push(answers); return generate(answers, options); }} />);
  await wait(30);
  for (const key of keys) {
    app.stdin.write(key);
    await wait(5);
  }
  await wait(30);
  const frame = app.lastFrame();
  app.unmount();
  return { rainbow: isRainbow(frame), text: strip(frame), received };
}
const AT_SELECT = { given: { projectName: 'shop' } };

// ── the detector ──
const press = (keys) => {
  const pressed = konamiDetector();
  const names = { u: 'upArrow', d: 'downArrow', l: 'leftArrow', r: 'rightArrow' };
  return keys.map((k) => pressed(names[k] ? '' : k, names[k] ? { [names[k]]: true } : {}));
};
const CODE = ['u', 'u', 'd', 'd', 'l', 'r', 'l', 'r'];

test('only the whole code counts, once, at its last key', () => {
  assert.deepEqual(press([...CODE, 'b', 'a']), [...Array(9).fill(false), true]);
  assert.equal(press([...CODE, 'ba']).at(-1), true, 'b and a in one piece');
  assert.equal(press(['u', ...CODE, 'b', 'a']).at(-1), true, 'one up too many');
  assert.equal(press([...CODE, 'B', 'A']).at(-1), true, 'caps lock');
  assert.equal(press([...CODE, 'b', 'a\r']).at(-1), true, 'together with enter');
});

test('a wrong order or another key in between does not count', () => {
  for (const keys of [[...CODE, 'a', 'b'], [...CODE, 'b', 'x', 'a'], [...CODE, 'bax'], ['b', 'a'],
    ['d', 'd', 'u', 'u', 'l', 'r', 'l', 'r', 'b', 'a'], CODE, [...CODE, 'b', '', 'a']]) {
    assert.ok(!press(keys).includes(true), keys.join(' '));
  }
  const pressed = konamiDetector();
  for (const name of ['upArrow', 'upArrow', 'downArrow', 'downArrow', 'leftArrow', 'rightArrow', 'leftArrow', 'rightArrow']) pressed('', { [name]: true });
  pressed('b', {});
  assert.equal(pressed('a', { ctrl: true }), false, 'ctrl+a');
});

// ── in the app ──
test('at the name question: rainbow, and "ba" is not in the name', async () => {
  assert.equal((await play([])).rainbow, false);
  const empty = await play([...ARROWS, 'b', 'a']);
  assert.equal(empty.rainbow, true);
  assert.match(empty.text, /❯ my-fullstack-app/);
  const typed = await play(['s', 'h', 'o', 'p', ...ARROWS, 'b', 'a']);
  assert.match(typed.text, /❯ shop *\n/);
});

test('pressed very fast, also with enter at the end', async () => {
  const fast = await play([ARROWS.join('') + 'ba']);
  assert.equal(fast.rainbow, true);
  assert.match(fast.text, /❯ my-fullstack-app/);
  const entered = await play(['shop', ...ARROWS, 'b', 'a\r']);
  assert.match(entered.text, /● Project +shop\n/);
});

test('at a list: rainbow, and the same choice stays selected', async () => {
  const before = await play([], AT_SELECT);
  const after = await play([...ARROWS, 'b', 'a'], AT_SELECT);
  assert.equal(before.rainbow, false);
  assert.equal(after.rainbow, true);
  assert.equal(after.text, before.text);
});

test('normal use never triggers it', async () => {
  assert.equal((await play([down, down, up, up, down, up, left, right], AT_SELECT)).rainbow, false);
  const name = await play([...'ba', left, left, right, right, ...'ba']);
  assert.equal(name.rainbow, false);
  assert.match(name.text, /❯ baba/);
});

test('a paste in the middle breaks the code and keeps the text', async () => {
  const run = await play([...ARROWS, 'b', '\x1b[200~x\x1b[201~', 'a']);
  assert.equal(run.rainbow, false);
  assert.match(run.text, /❯ bxa/);
});

test('it lasts for the rest of the run and does not change the project', async () => {
  const given = { frontend: 'nextjs', language: 'ts', backend: 'express', database: 'none' };
  const generate = (_a, { reporter }) => { reporter.stepStart('frontend'); return new Promise(() => {}); };
  const run = await play(['shop', ...ARROWS, 'b', 'a', '\r'], { given, generate });
  assert.equal(run.rainbow, true);
  assert.match(run.text, /the frontend…/);
  assert.deepEqual(run.received, [{ projectName: 'shop', ...given, overwrite: false }]);
});
