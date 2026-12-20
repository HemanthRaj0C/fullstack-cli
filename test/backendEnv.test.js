import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySupabaseEnv } from '../src/generators/backend.js';
import { getEnvHint } from '../src/utils/meta.js';

const ORIGINAL = 'PORT=5000\n\n# PostgreSQL Configuration\nDB_HOST=localhost\n';

for (const backend of ['express', 'fastify']) {
  test(`${backend}: Supabase env uses DATABASE_URL with verified SSL`, () => {
    const out = applySupabaseEnv(ORIGINAL, backend);
    assert.ok(out.startsWith(ORIGINAL));
    assert.match(out, /^DATABASE_URL=$/m);
    assert.match(out, /^DB_SSL=true$/m);
    assert.match(out, /^DB_SSL_CA=\.\/prod-ca-2021\.crt$/m);
  });
}

test('fastapi: Supabase env explains verify-full sslmode', () => {
  const out = applySupabaseEnv(ORIGINAL, 'fastapi');
  assert.ok(out.startsWith(ORIGINAL));
  assert.match(out, /^DATABASE_URL=$/m);
  assert.match(out, /sslmode=verify-full&sslrootcert=\.\/prod-ca-2021\.crt/);
});

test('no output ever disables certificate verification', () => {
  for (const backend of ['express', 'fastify', 'fastapi']) {
    const out = applySupabaseEnv(ORIGINAL, backend);
    assert.doesNotMatch(out, /rejectUnauthorized/);
    assert.doesNotMatch(out, /sslmode=require/);
  }
});

test('Supabase hint in the UI mentions DATABASE_URL and the SSL certificate', () => {
  const hint = getEnvHint('supabase').join('\n');
  assert.match(hint, /DATABASE_URL/);
  assert.match(hint, /DB_SSL_CA|certificate/);
  assert.doesNotMatch(hint, /SUPABASE_URL|SUPABASE_KEY/);
});

test('FastAPI Supabase hint puts SSL in the connection string, not DB_SSL_CA', () => {
  const hint = getEnvHint('supabase', 'fastapi').join('\n');
  assert.match(hint, /sslmode=verify-full/);
  assert.doesNotMatch(hint, /DB_SSL_CA/);
});
