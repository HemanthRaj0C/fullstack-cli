import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { explainError } from '../src/ui/errorDetails.js';
import { getFrontendNodeError } from '../src/utils/nodeVersion.js';
import { runPreflightChecks } from '../src/utils/preflight.js';

const fixture = (name) => fs.readFileSync(new URL(`./fixtures/errors/${name}.txt`, import.meta.url), 'utf8');

test('npm without network: a plain reason and a few useful lines, not a stack trace', () => {
  const { reason, details } = explainError(fixture('npm-offline'));
  assert.match(reason, /internet/);
  assert.ok(details.length <= 6, details.join('\n'));
  assert.match(details[0], /^Vite setup failed: Command failed with exit code 1/);
  assert.ok(details.some((l) => /ECONNREFUSED/.test(l)));
  assert.doesNotMatch(details.join('\n'), /^npm error\s+at |complete log|npx --yes[^]*npx --yes/m);
  assert.equal(new Set(details).size, details.length, 'the second attempt said the same');
});

test('git without network has the same reason and keeps the fatal line', () => {
  const { reason, details } = explainError(fixture('git-offline'));
  assert.match(reason, /internet/);
  assert.ok(details.some((l) => l.startsWith('fatal:')));
});

const reasons = [
  ['npm error code EBADENGINE', /newer Node\.js/],
  ["ENOSPC: no space left on device, write", /disk is full/],
  ["EACCES: permission denied, mkdir '/x/app'", /permission/],
];
for (const [message, expected] of reasons) {
  test(`reason for ${message.slice(0, 30)}`, () => assert.match(explainError(message).reason, expected));
}

test('an unknown or empty error has no invented reason', () => {
  assert.deepEqual(explainError('Something odd'), { reason: null, details: ['Something odd'] });
  assert.deepEqual(explainError(''), { reason: null, details: [] });
  assert.equal(explainError('Missing required tools: git.').reason, null);
});

test('SvelteKit needs Node 22.17; the other frontends do not', () => {
  assert.match(getFrontendNodeError('svelte', '22.16.0'), /SvelteKit needs Node\.js 22\.17 or newer.*22\.16\.0/);
  for (const version of ['22.17.0', '22.22.2', '23.0.0', '24.1.0']) assert.equal(getFrontendNodeError('svelte', version), null);
  assert.equal(getFrontendNodeError('nextjs', '22.0.0'), null);
});

test('the check runs before anything is created', async () => {
  await assert.rejects(runPreflightChecks({ frontend: 'svelte', backend: 'express' }, { nodeVersion: '22.16.0' }), /SvelteKit needs/);
});
