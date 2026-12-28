import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chalk } from 'chalk';
import stringWidth from 'string-width';
import { styles, glyphs, spinner, text } from '../src/ui/ink/theme.js';
import { disableColorIfAsked } from '../src/utils/noColor.js';

test('every symbol is exactly one column wide, so nothing shifts', () => {
  for (const [name, glyph] of Object.entries(glyphs)) assert.equal(stringWidth(glyph), 1, name);
  for (const frame of spinner.frames) assert.equal(stringWidth(frame), 1, frame);
});

test('the accent stays red on 256-colour terminals instead of turning pink', () => {
  const painted = new Chalk({ level: 2 }).hex(styles.accent.color)('x');
  assert.match(painted, /38;5;203m/);
});

test('verbs are unique and leave the dots to the spinner', () => {
  assert.ok(spinner.verbs.length >= 10);
  assert.equal(new Set(spinner.verbs).size, spinner.verbs.length);
  for (const verb of spinner.verbs) assert.match(verb, /^[A-Z].*[^.…]$/);
});

test('shared text is filled in', () => {
  for (const value of [text.name, text.tagline, ...Object.values(text.hints)]) assert.ok(value.length > 0);
});

test('NO_COLOR turns colour off while modules load, then leaves the environment as it was', () => {
  const env = { NO_COLOR: '1' };
  const restore = disableColorIfAsked(env);
  assert.equal(env.FORCE_COLOR, '0');
  restore();
  assert.deepEqual(env, { NO_COLOR: '1' });
});

test('colour is left alone without NO_COLOR, with an empty one, or when FORCE_COLOR is set', () => {
  for (const env of [{}, { NO_COLOR: '' }, { NO_COLOR: '1', FORCE_COLOR: '3' }]) {
    const before = { ...env };
    disableColorIfAsked(env)();
    assert.deepEqual(env, before);
  }
});

test('every engine step has a name, and every cleanup outcome an honest sentence', () => {
  for (const step of ['preflight', 'folder', 'frontend', 'backend', 'finalize']) assert.ok(text.subjects[step], step);
  const error = { cleanupError: new Error('busy'), backupPath: '/home/u/shop.fs-cli-backup-1700' };
  const expected = {
    none: /Nothing was changed/,
    removed: /unfinished project was removed/,
    restored: /original folder is back/,
    'cleanup-failed': /could not be removed: busy/,
    'restore-failed': /could not be put back.*shop\.fs-cli-backup-1700/,
  };
  for (const [outcome, pattern] of Object.entries(expected)) assert.match(text.cleanup[outcome](error), pattern);
});
