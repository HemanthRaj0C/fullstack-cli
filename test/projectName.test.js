import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProjectName, resolveProjectNameInput } from '../src/utils/projectName.js';

test('a name starting with a dash is invalid', () => {
  assert.equal(validateProjectName('-app').valid, false);
});

test('a 51-character name is invalid', () => {
  assert.equal(validateProjectName('a'.repeat(51)).valid, false);
});

test('CLI names with spaces are sanitized to dashes', () => {
  assert.equal(resolveProjectNameInput('My App', { autoSanitize: true }).value, 'My-App');
});

test('CLI names with symbols have them stripped', () => {
  assert.equal(resolveProjectNameInput('app@2026', { autoSanitize: true }).value, 'app2026');
});

test('a name with nothing usable is rejected', () => {
  assert.equal(resolveProjectNameInput('@@@', { autoSanitize: true }).ok, false);
});
