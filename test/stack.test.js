import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeStackSelection,
  getBackendChoices,
  getDatabaseChoices,
} from '../src/utils/stack.js';

test('Next.js API Routes with a non-Next frontend is rejected', () => {
  assert.throws(
    () => normalizeStackSelection({ frontend: 'react-vite', backend: 'nextjs-api', database: 'none' }),
    /only be used with Next\.js/
  );
});

test('FastAPI + MySQL is switched to PostgreSQL with one warning', () => {
  const { normalized, warnings } = normalizeStackSelection({
    frontend: 'nextjs', language: 'ts', backend: 'fastapi', database: 'mysql',
  });
  assert.equal(normalized.database, 'postgres');
  assert.equal(warnings.length, 1);
});

test('Next.js API Routes forces database to none', () => {
  const { normalized } = normalizeStackSelection({
    frontend: 'nextjs', language: 'js', backend: 'nextjs-api', database: 'postgres',
  });
  assert.equal(normalized.database, 'none');
});

test('missing language defaults to js', () => {
  const { normalized } = normalizeStackSelection({ frontend: 'svelte', backend: 'express', database: 'none' });
  assert.equal(normalized.language, 'js');
});

test('Next.js API Routes is only offered for the Next.js frontend', () => {
  assert.ok(!getBackendChoices('svelte').some((c) => c.value === 'nextjs-api'));
  assert.ok(getBackendChoices('nextjs').some((c) => c.value === 'nextjs-api'));
});

test('FastAPI does not offer MySQL', () => {
  assert.ok(!getDatabaseChoices('fastapi').some((c) => c.value === 'mysql'));
});
