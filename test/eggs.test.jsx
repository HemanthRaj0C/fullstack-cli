import { test } from 'node:test';
import assert from 'node:assert/strict';
import stringWidth from 'string-width';
import { renderToString } from 'ink';
import { render } from 'ink-testing-library';
import { App, History } from '../src/ui/ink/App.jsx';
import { Coffee } from '../src/ui/ink/components/Coffee.jsx';
import { Answers } from '../src/ui/ink/Wizard.jsx';
import { drift, isSnowing, nameRemark, nightRemark, spinnerVerb, thankYou } from '../src/ui/eggs.js';
import { Running } from '../src/ui/ink/components/Running.jsx';
import { spinner, text } from '../src/ui/ink/theme.js';
import { runPlain } from '../src/ui/plain.js';

const strip = (value) => value.replace(/\x1B\[[0-9;]*m/g, '');
const draw = (node, columns = 80) => strip(renderToString(node, { columns }));
const STACK = { overwrite: false, frontend: 'nextjs', language: 'ts', backend: 'express', database: 'none' };

// ── project names ──
test('hello-world and sudo get a remark, however they are written', () => {
  for (const name of ['hello-world', 'Hello_World', 'helloworld', 'sudo', 'SUDO']) assert.ok(nameRemark(name), name);
  assert.notEqual(nameRemark('hello-world'), nameRemark('sudo'));
});

test('other names get none, also names that mean something to JavaScript', () => {
  for (const name of ['shop', 'hello-world-2', 'my-sudo', 'constructor', 'toString', '__proto__', '', undefined]) {
    assert.equal(nameRemark(name), null, String(name));
  }
});

test('the remark is under the name, in the same column, at every width', () => {
  for (const name of ['hello-world', 'sudo']) {
    for (const columns of [40, 80, 120]) {
      const lines = draw(<Answers answers={{ projectName: name, ...STACK }} />, columns).split('\n');
      const column = lines[0].indexOf(name);
      const remark = lines.slice(1, lines.findIndex((l) => l.includes('Frontend')));
      assert.ok(remark.length > 0);
      for (const line of remark) {
        assert.equal(line.search(/\S/), column, line);
        assert.ok(stringWidth(line.trimEnd()) <= columns, line);
      }
    }
  }
});

// ── night owl ──
const at = (hours, minutes = 0) => new Date(2026, 5, 10, hours, minutes); // the computer's own clock

test('from 2:00 until 4:59 someone should go to sleep', () => {
  for (const time of [at(2, 0), at(3, 30), at(4, 59)]) assert.ok(nightRemark(time), String(time));
  for (const time of [at(1, 59), at(5, 0), at(14, 0), at(0, 0)]) assert.equal(nightRemark(time), null, String(time));
});

test('the night line is under the welcome box and fits every width', () => {
  for (const columns of [40, 80, 120]) {
    const lines = draw(<History items={[{ kind: 'welcome', now: at(3) }]} />, columns).split('\n').filter((l) => l.trim());
    const bottom = lines.findIndex((l) => l.includes('╰'));
    const below = lines.slice(bottom + 1);
    assert.equal(below.map((l) => l.trim()).join(' '), nightRemark(at(3)));
    for (const line of lines) assert.ok(stringWidth(line.trimEnd()) <= columns, line);
  }
  assert.ok(!draw(<History items={[{ kind: 'welcome', now: at(14) }]} />).includes(nightRemark(at(3))));
});

test('the real app uses the time it was started', () => {
  const props = { given: {}, folderExists: () => false, generate: async () => {} };
  for (const [now, shown] of [[at(3), true], [at(14), false]]) {
    const app = render(<App {...props} now={now} />);
    assert.equal(strip(app.frames.join('\n')).includes(nightRemark(at(3))), shown);
    app.unmount();
  }
});

// ── December ──
const day = (month, date) => new Date(2026, month - 1, date, 12);
const welcome = (now, columns) => draw(<History items={[{ kind: 'welcome', now }]} />, columns).split('\n').map((l) => l.trimEnd());

test('it snows from December 1 to 31', () => {
  for (const now of [day(12, 1), day(12, 31), new Date(2026, 11, 31, 23, 59)]) assert.equal(isSnowing(now), true, String(now));
  for (const now of [day(11, 30), new Date(2027, 0, 1, 0, 0), day(6, 1), undefined]) assert.equal(isSnowing(now), false, String(now));
});

test('snow is one row above and one below the box, and leaves the box as it is', () => {
  const isSnow = (line) => /^[ *·]+$/.test(line) && /[*·]/.test(line);
  for (const columns of [30, 40, 80, 120]) {
    const summer = welcome(day(6, 1), columns).filter(Boolean);
    const winter = welcome(day(12, 24), columns).filter(Boolean);
    assert.ok(isSnow(winter[0]) && isSnow(winter.at(-1)), winter.join('\n'));
    assert.deepEqual(winter.slice(1, -1), summer);
    for (const line of winter) assert.ok(stringWidth(line) <= columns, `${columns}: ${line}`);
  }
});

test('flakes are one column wide everywhere, and no wider than the box', () => {
  const box = Math.max(...welcome(day(6, 1), 120).map((l) => stringWidth(l)));
  for (const row of text.eggs.snow) {
    assert.match(row, /^[ *·]+$/);
    assert.ok(1 + row.length <= box, row);
  }
});

test('snow blows to the right, comes back in front, and never changes its width', () => {
  assert.equal(drift('* ·  ', 0), '* ·  ');
  assert.equal(drift('* ·  ', 1), ' * · ');
  assert.equal(drift('* ·  ', 3), '·  * ');
  assert.equal(drift('* ·  ', 5 * 1000 + 1), ' * · ');
});

test('a December night has both snow and the sleep line', () => {
  const out = welcome(new Date(2026, 11, 24, 3), 80).filter(Boolean);
  assert.ok(out.some((l) => l.includes(text.eggs.night)));
  assert.match(out[0], /^[ *·]+$/);
});

// ── coffee ──
test('the coffee cup keeps its shape and fits every width', () => {
  for (const columns of [30, 40, 80, 120]) {
    const lines = draw(<Coffee />, columns).split('\n');
    for (const row of text.eggs.coffee.cup) assert.ok(lines.some((l) => l.includes(row.trimEnd())), row);
    for (const line of lines) assert.ok(stringWidth(line.trimEnd()) <= columns, line);
    assert.ok(lines.map((l) => l.trim()).join(' ').includes(text.eggs.coffee.line));
  }
});

// ── spinner words ──
test('a word stays for 10 seconds, then the next one comes, and the list starts over', () => {
  const { verbs } = spinner;
  assert.equal(spinnerVerb(0, 0), verbs[0]);
  assert.equal(spinnerVerb(0, 9_999), verbs[0]);
  assert.equal(spinnerVerb(0, 10_000), verbs[1]);
  assert.equal(spinnerVerb(verbs.length - 1, 10_000), verbs[0]);
  assert.equal(spinnerVerb(3, 60 * 60_000), verbs[(3 + 360) % verbs.length]);
});

const running = (elapsed, stopping = false) => draw(<Running progress={{
  lines: [], stopping, current: { step: 'frontend', startedAt: Date.now() - elapsed, task: null, output: [] },
}} />).split('\n')[0].replace(/ \(.*/, '').slice(3);

test('a long step moves on to the next word by itself', (t) => {
  t.mock.method(Math, 'random', () => 0);
  assert.equal(running(0), `${spinner.verbs[0]} the frontend…`);
  assert.equal(running(25_000), `${spinner.verbs[2]} the frontend…`);
});

test('"Stopping" stays "Stopping"', () => {
  assert.match(running(25_000, true), /^Stopping /);
});

// ── the 10th project ──
const finish = async (count, generate = async () => {}) => {
  let counted = 0;
  const results = [];
  const app = render(<App
    given={{ projectName: 'shop', ...STACK }} folderExists={() => false} generate={generate}
    onResult={(result) => results.push(result)} countProject={() => { counted++; return count; }}
  />);
  const shown = () => strip(app.frames.join('\n'));
  for (let i = 0; !results.length && !/What now/.test(shown()); i++) {
    if (i > 1000) assert.fail('timed out');
    await new Promise((resolve) => { setTimeout(resolve, 5); });
  }
  app.unmount();
  return { counted, shown: shown() };
};

test('only the 10th project gets a thank-you', async () => {
  for (const count of [1, 9, 11, 20, 100, null, undefined]) assert.equal(thankYou(count), null, String(count));
  assert.ok(thankYou(10));
  for (const [count, shown] of [[9, false], [10, true], [11, false], [null, false]]) {
    const run = await finish(count);
    assert.equal(run.shown.includes(thankYou(10)), shown, String(count));
    assert.equal(run.counted, 1);
  }
});

test('a project that failed does not count', async () => {
  const run = await finish(10, async () => { throw Object.assign(new Error('boom'), { cleanup: 'removed' }); });
  assert.equal(run.counted, 0);
});

test('the thank-you fits every width', () => {
  for (const columns of [40, 80, 120]) {
    const out = draw(<History items={[{ kind: 'finish', answers: { projectName: 'shop', ...STACK }, count: 10 }]} />, columns);
    assert.ok(out.split('\n').map((l) => l.trim()).join(' ').includes(thankYou(10)));
    for (const line of out.split('\n')) assert.ok(stringWidth(line.trimEnd()) <= columns, line);
  }
});

// ── CI and pipes ──
test('no easter eggs in plain output', async () => {
  const out = [];
  await runPlain({
    given: { projectName: 'hello-world', ...STACK },
    folderExists: () => false,
    generate: async () => {},
    print: (line) => out.push(line),
  });
  assert.ok(!out.join('\n').includes(nameRemark('hello-world')));
});
