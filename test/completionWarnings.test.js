import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderWarnings } from '../src/ui/blessed/screens/CompletionScreen.js';

test('completion screen lists warnings from the run', () => {
  const out = renderWarnings(['Git repository created, but the first commit was skipped: set git user.name'], 80);
  assert.match(out, /Heads up/);
  assert.match(out, /first commit was skipped/);
});

test('no warnings, no section', () => {
  assert.equal(renderWarnings([], 80), '');
});
