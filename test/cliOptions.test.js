import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Command } from 'commander';
import { addOptions, isInteractive, toGiven } from '../src/cliOptions.js';

/** What the wizard gets for a command line. */
function parse(...args) {
  let given;
  const program = addOptions(new Command()).exitOverride().configureOutput({ writeErr() {} });
  program.action((name, language, options) => { given = toGiven(name, language, options); });
  program.parse(args, { from: 'user' });
  return given;
}

test('nothing given: everything is asked', () => {
  assert.deepEqual(Object.values(parse()).filter((v) => v !== undefined), []);
});

test('name, language and every flag', () => {
  assert.deepEqual(parse('shop', 'ts', '--frontend', 'nextjs', '--backend', 'express', '--database', 'postgres', '--overwrite'), {
    projectName: 'shop', language: 'ts', frontend: 'nextjs', backend: 'express', database: 'postgres', overwrite: true,
  });
});

test('values may be written in any case, and --tui is still accepted', () => {
  const given = parse('shop', 'TypeScript', '--frontend', 'NextJS', '--tui');
  assert.equal(given.language, 'ts');
  assert.equal(given.frontend, 'nextjs');
});

test('a wrong value names the flag and lists what is allowed', () => {
  assert.throws(() => parse('--frontend', 'vue'), /--frontend.*vue.*nextjs, react-vite, svelte/s);
  assert.throws(() => parse('--backend', 'rails'), /nextjs-api, express, fastify, fastapi/);
  assert.throws(() => parse('--database', 'redis'), /postgres, mongodb, mysql, supabase, none/);
  assert.throws(() => parse('shop', 'java'), /java.*js.*ts/);
});

test('flags that cannot go together are refused at once', () => {
  assert.throws(() => parse('--frontend', 'svelte', '--backend', 'nextjs-api'), /nextjs-api.*svelte/s);
  assert.throws(() => parse('--backend', 'fastapi', '--database', 'mysql'), /mysql.*fastapi/s);
  assert.throws(() => parse('--backend', 'nextjs-api', '--database', 'postgres'), /postgres.*nextjs-api/s);
  assert.equal(parse('--backend', 'nextjs-api').backend, 'nextjs-api');
});

test('questions need a keyboard and a screen, and are never asked in CI', () => {
  const tty = { isTTY: true }, pipe = {};
  const check = (stdin, stdout, env = {}) => isInteractive({ stdin, stdout, env });
  assert.equal(check(tty, tty), true);
  assert.equal(check(tty, tty, { CI: 'false' }), true);
  assert.equal(check(pipe, tty), false);
  assert.equal(check(tty, pipe), false);
  assert.equal(check(tty, tty, { CI: 'true' }), false);
  assert.equal(check(tty, tty, { TERM: 'dumb' }), false);
});
