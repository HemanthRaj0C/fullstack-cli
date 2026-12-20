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

test('describeProjectNameError matches classic rules and suggests a fix', async () => {
  const { describeProjectNameError } = await import('../src/utils/projectName.js');
  assert.equal(describeProjectNameError('my-app'), null);
  assert.match(describeProjectNameError('-app'), /must start with a letter or number.*Try: app/);
  assert.match(describeProjectNameError('a'.repeat(51)), /50 characters/);
  assert.match(describeProjectNameError(''), /required/);
});

test('prefillProjectName sanitizes CLI names for the TUI input', async () => {
  const { prefillProjectName } = await import('../src/utils/projectName.js');
  assert.equal(prefillProjectName('-bad'), 'bad');
  assert.equal(prefillProjectName('My App'), 'My-App');
  assert.equal(prefillProjectName(undefined), '');
  assert.equal(prefillProjectName('@@@'), '');
  assert.equal(prefillProjectName('a'.repeat(60)).length <= 50, true);
});
