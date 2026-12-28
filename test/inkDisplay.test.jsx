import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import fs from 'fs-extra';
import stringWidth from 'string-width';
import { renderToString } from 'ink';
import { render } from 'ink-testing-library';
import { Welcome } from '../src/ui/ink/components/Welcome.jsx';
import { AnsweredLine } from '../src/ui/ink/components/AnsweredLine.jsx';
import { StepLine } from '../src/ui/ink/components/StepLine.jsx';
import { Spinner, formatElapsed } from '../src/ui/ink/components/Spinner.jsx';
import { HintFooter } from '../src/ui/ink/components/HintFooter.jsx';
import { glyphs, spinner, text } from '../src/ui/ink/theme.js';

const strip = (value) => value.replace(/\x1B\[[0-9;]*m/g, '');
const draw = (node, columns = 80) => strip(renderToString(node, { columns }));
const words = (value) => value.replace(/[╭╮╰╯│─]/g, ' ').replace(/\s+/g, '');

const LONG_NAME = 'a-really-long-project-name-that-uses-all-50-chars-';
const LONG_ERROR = 'npx create-vite@latest frontend --template react-ts failed because the registry did not answer in time';

const pieces = {
  Welcome: [<Welcome version="3.0.0" />, `${text.name}3.0.0${text.tagline}`],
  AnsweredLine: [<AnsweredLine label="Project" value={LONG_NAME} />, `Project${LONG_NAME}`],
  'StepLine done': [<StepLine status="done" detail="React + Vite (TypeScript) ready">Frontend</StepLine>, 'FrontendReact + Vite (TypeScript) ready'],
  'StepLine failed': [<StepLine status="failed" detail={LONG_ERROR}>Backend</StepLine>, `Backend${LONG_ERROR}`],
  Spinner: [<Spinner verb="Negotiating with" subject="the frontend" />, 'Negotiating with the frontend'],
  HintFooter: [<HintFooter hints={Object.values(text.hints)} />, Object.values(text.hints).join(glyphs.separator)],
};

for (const [name, [node, content]] of Object.entries(pieces)) {
  test(`${name}: fits 40, 80 and 120 columns with nothing cut off`, () => {
    for (const columns of [40, 80, 120]) {
      const out = draw(node, columns);
      for (const line of out.split('\n')) assert.ok(stringWidth(line) <= columns, `${columns}: "${line}"`);
      assert.ok(words(out).includes(words(content)), `${columns} columns lost text:\n${out}`);
    }
  });
}

test('the welcome box has straight sides at every width', () => {
  for (const columns of [30, 40, 80, 120]) {
    const lines = draw(<Welcome version="3.0.0" />, columns).split('\n').filter((l) => l.trim());
    assert.equal(new Set(lines.map((l) => stringWidth(l))).size, 1, lines.join('\n'));
    assert.match(lines[0], /^ ╭─+╮$/);
    assert.match(lines.at(-1), /^ ╰─+╯$/);
  }
});

test('answers line up in one column', () => {
  const lines = ['Project', 'Frontend', 'Database'].map((label) => draw(<AnsweredLine label={label} value="VALUE" />));
  assert.equal(new Set(lines.map((l) => l.indexOf('VALUE'))).size, 1, lines.join('\n'));
});

test('step details line up in one column', () => {
  const lines = ['Preflight', 'Frontend', 'Backend'].map((step) => draw(<StepLine status="done" detail="DETAIL">{step}</StepLine>));
  assert.equal(new Set(lines.map((l) => l.indexOf('DETAIL'))).size, 1, lines.join('\n'));
});

test('wrapped details continue exactly under the detail, at any width', () => {
  for (let columns = 30; columns <= 90; columns++) {
    const lines = draw(<StepLine status="failed" detail={LONG_ERROR}>Backend</StepLine>, columns).split('\n');
    const start = lines[0].indexOf('npx');
    for (const line of lines.slice(1)) assert.equal(line.search(/\S/), start, `${columns} columns:\n${lines.join('\n')}`);
  }
});

test('hints only break between hints', () => {
  const hints = Object.values(text.hints);
  for (let columns = 30; columns <= 90; columns++) {
    const out = draw(<HintFooter hints={hints} />, columns);
    for (const hint of hints) assert.ok(out.includes(hint), `${columns} columns:\n${out}`);
    for (const line of out.split('\n')) assert.match(line, /^ {3}\S/);
  }
});

test('each step status has its own symbol', () => {
  assert.match(draw(<StepLine status="done">x</StepLine>), new RegExp(`^ ${glyphs.success} x`));
  assert.match(draw(<StepLine status="failed">x</StepLine>), new RegExp(`^ ${glyphs.error} x`));
  assert.match(draw(<StepLine status="warning">x</StepLine>), new RegExp(`^ ${glyphs.warning} x`));
});

test('elapsed time is short and readable', () => {
  assert.equal(formatElapsed(0), '0s');
  assert.equal(formatElapsed(14_900), '14s');
  assert.equal(formatElapsed(60_000), '1m 0s');
  assert.equal(formatElapsed(484_000), '8m 4s');
});

test('the spinner moves, counts from when the step began, and stops when removed', async () => {
  const app = render(<Spinner verb="Brewing" subject="the backend" startedAt={Date.now() - 65_000} />);
  const first = strip(app.lastFrame());
  assert.match(first, /Brewing the backend… \(1m 5s\)/);
  await wait(spinner.intervalMs * 3);
  assert.ok(new Set(app.frames.map((f) => strip(f)[1])).size > 1, 'the symbol never changed');
  app.unmount();
  const count = app.frames.length;
  await wait(spinner.intervalMs * 2);
  assert.equal(app.frames.length, count);
});

test('components take every colour and symbol from the theme', async () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'ui', 'ink', 'components');
  const symbols = new RegExp(`['">]\\s*[${Object.values(glyphs).filter((g) => g !== '!').join('')}]`);
  for (const file of await fs.readdir(dir)) {
    const code = (await fs.readFile(path.join(dir, file), 'utf8')).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /#[0-9a-f]{6}|color="|borderColor="|dimColor/i, file);
    assert.doesNotMatch(code, symbols, file);
  }
});
