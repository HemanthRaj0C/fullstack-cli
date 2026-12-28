import { test } from 'node:test';
import assert from 'node:assert/strict';
import stringWidth from 'string-width';
import { renderToString } from 'ink';
import { Answers } from '../src/ui/ink/Wizard.jsx';
import { nameRemark } from '../src/ui/eggs.js';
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
