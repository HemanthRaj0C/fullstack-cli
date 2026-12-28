import { test } from 'node:test';
import assert from 'node:assert/strict';
import stringWidth from 'string-width';
import { renderToString } from 'ink';
import { render } from 'ink-testing-library';
import { App, History } from '../src/ui/ink/App.jsx';
import { Answers } from '../src/ui/ink/Wizard.jsx';
import { nameRemark, nightRemark } from '../src/ui/eggs.js';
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
  const props = { given: {}, folderExists: () => false, generate: async () => {}, stopChildren() {} };
  for (const [now, shown] of [[at(3), true], [at(14), false]]) {
    const app = render(<App {...props} now={now} />);
    assert.equal(strip(app.frames.join('\n')).includes(nightRemark(at(3))), shown);
    app.unmount();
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
