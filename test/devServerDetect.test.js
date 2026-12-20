import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasUnexpectedDevServerOutput } from '../src/generators/frontend.js';

test('create-vite 9.4+ banner is not mistaken for a dev server', () => {
  const out = '\ncreate-vite v9.4.1\n\n│\n◇  Scaffolding project in /tmp/x/frontend...\n│\n└  Done. Now run:\n\n  cd frontend\n  npm install\n  npm run dev\n';
  assert.equal(hasUnexpectedDevServerOutput(out), false);
});

test('a real Vite dev server banner is still detected', () => {
  assert.equal(hasUnexpectedDevServerOutput('\n  VITE v7.1.3  ready in 312 ms\n\n  ➜  Local:   http://localhost:5173/\n'), true);
  assert.equal(hasUnexpectedDevServerOutput('  ➜  Local:   http://localhost:5173/'), true);
});

test('a coloured Vite banner (CI=1 turns colours on) is still detected', () => {
  const coloured = '\n  \x1b[32m\x1b[1mVITE\x1b[22m v7.1.3\x1b[39m  \x1b[2mready in \x1b[0m\x1b[1m312\x1b[22m\x1b[2m\x1b[0m ms\x1b[22m\n\n  \x1b[32m➜\x1b[39m  \x1b[1mLocal\x1b[22m:   \x1b[36mhttp://localhost:\x1b[1m5173\x1b[22m/\x1b[39m\n';
  assert.equal(hasUnexpectedDevServerOutput(coloured), true);
});
