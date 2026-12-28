import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { Text } from 'ink';
import { SETTLE_MS, countExtraRows, renderUI } from '../src/ui/ink/render.jsx';

test('counts the extra rows lines take after the window gets narrower', () => {
  assert.equal(countExtraRows(['x'.repeat(40), '', 'x'.repeat(96)], 100), 0);
  assert.equal(countExtraRows(['x'.repeat(40), '', 'x'.repeat(96)], 95), 1);
  assert.equal(countExtraRows(['x'.repeat(40), '', 'x'.repeat(96)], 32), 1 + 2);
  assert.equal(countExtraRows(['\x1b[31m' + 'x'.repeat(40) + '\x1b[39m'], 40), 0, 'colour codes take no space');
});

function fakeTerminal(columns) {
  const stdout = Object.assign(new EventEmitter(), {
    isTTY: true, columns, rows: 50, written: [],
    write(data, ...rest) { this.written.push(data); rest.at(-1)?.(); return true; },
  });
  return stdout;
}

const erased = (written) => (written.join('').match(/\x1b\[2K\x1b\[1A/g) || []).length;

test('narrowing the window erases every row the old drawing now takes', async () => {
  const stdout = fakeTerminal(100);
  const app = renderUI(<Text>{'x'.repeat(90)}</Text>, { stdout, interactive: true, env: {} });
  await wait(60);
  stdout.written.length = 0;
  stdout.columns = 30;
  stdout.emit('resize');
  await wait(SETTLE_MS + 60);
  // one row, wrapped to three: Ink erases the 1 it knows about, we erase the other 2
  assert.equal(erased(stdout.written), 3);
  app.unmount();
  await app.waitUntilExit();
  assert.equal(stdout.listenerCount('resize'), 0);
});

test('xterm cuts long lines instead of wrapping them, so nothing extra is erased', async () => {
  const stdout = fakeTerminal(100);
  const app = renderUI(<Text>{'x'.repeat(90)}</Text>, { stdout, interactive: true, env: { XTERM_VERSION: 'XTerm(390)' } });
  await wait(60);
  stdout.written.length = 0;
  stdout.columns = 30;
  stdout.emit('resize');
  await wait(SETTLE_MS + 60);
  assert.equal(erased(stdout.written), 1);
  app.unmount();
});

test('while the window is being dragged nothing is drawn; then it is cleaned up once, at the final width', async () => {
  const stdout = fakeTerminal(100);
  const app = renderUI(<Text>{'x'.repeat(90)}</Text>, { stdout, interactive: true, env: {} });
  await wait(60);
  stdout.written.length = 0;
  for (const columns of [80, 60, 45, 30]) {
    stdout.columns = columns;
    stdout.emit('resize');
    app.rerender(<Text>{'y'.repeat(90)}</Text>);
    await wait(SETTLE_MS / 4);
  }
  assert.deepEqual(stdout.written, [], 'drew during the drag');
  await wait(SETTLE_MS + 60);
  assert.match(stdout.written.join(''), /y{30}\n?y{30}/, 'the update made during the drag is shown');
  app.unmount();
});

test('quitting during a drag still writes everything', async () => {
  const stdout = fakeTerminal(100);
  const app = renderUI(<Text>first</Text>, { stdout, interactive: true, env: {} });
  await wait(60);
  stdout.columns = 80;
  stdout.emit('resize');
  app.rerender(<Text>goodbye</Text>);
  app.unmount();
  await app.waitUntilExit();
  assert.match(stdout.written.join(''), /goodbye/);
  assert.ok(stdout.written.join('').includes('\x1b[?25h'), 'cursor shown again');
});
