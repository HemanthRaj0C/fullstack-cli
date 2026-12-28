import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { execa } from 'execa';
import { createSandbox } from './helpers.js';
import { hideJsonWarning } from '../src/utils/nodeWarnings.js';
import { build } from '../scripts/build.js';
import { getNodeVersionError } from '../src/utils/nodeVersion.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = await fs.readJSON(path.join(root, 'package.json'));

// Inside node_modules so the bundle can still find its dependencies
let outdir;
before(async () => {
  await fs.ensureDir(path.join(root, 'node_modules', '.cache'));
  outdir = await fs.mkdtemp(path.join(root, 'node_modules', '.cache', 'fscli-build-'));
  await build({ outdir });
});
after(() => fs.remove(outdir));

const cli = (...args) => execa(process.execPath, [path.join(outdir, 'cli.js'), ...args], { reject: false });

test('--version prints the version and nothing else', async () => {
  for (const flag of ['--version', '-V']) {
    const { stdout, stderr, exitCode } = await cli(flag);
    assert.deepEqual([stdout, stderr, exitCode], [pkg.version, '', 0]);
  }
});

test('--help shows usage, every flag and examples, without a banner', async () => {
  const { stdout, stderr, exitCode } = await cli('--help');
  assert.equal(exitCode, 0);
  assert.equal(stderr, '');
  assert.match(stdout, /^Usage: create-fs-cli/);
  for (const word of ['--frontend', 'react-vite', '--backend', 'nextjs-api', '--database', 'supabase', '--overwrite', 'Examples']) {
    assert.ok(stdout.includes(word), word);
  }
  assert.doesNotMatch(stdout, /--tui|--coffee|fullscreen|classic|src\/index/i);
  for (const line of stdout.split('\n')) assert.ok(line.length <= 90, line);
});

test('--coffee in a script changes nothing: no cup, and no false success', async () => {
  const { stdout, stderr, exitCode } = await cli('shop', '--coffee');
  assert.equal(exitCode, 1);
  assert.equal(stdout, '');
  assert.match(stderr, /--frontend/);
});

test('mistakes on the command line: one clear message, exit code 1', async () => {
  for (const [args, message] of [
    [['--nope'], /unknown option '--nope'/],
    [['shop', 'java'], /language can't be "java"/],
    [['--frontend', 'vue'], /--frontend can't be "vue"/],
    [['a', 'ts', 'extra'], /too many arguments/],
  ]) {
    const { stdout, stderr, exitCode } = await cli(...args);
    assert.equal(exitCode, 1, args.join(' '));
    assert.equal(stdout, '');
    assert.match(stderr, message);
    assert.match(stderr, /create-fs-cli --help/);
    assert.doesNotMatch(stderr, /\n\s+at /, 'no stack trace');
  }
});

test('the command creates a project, and still accepts --tui', async () => {
  const sandbox = await createSandbox();
  try {
    await sandbox.setBin('npx', sandbox.viteScaffold);
    await sandbox.setBin('npm', 'exit 0');
    const { stdout, exitCode } = await execa(
      process.execPath,
      [path.join(outdir, 'cli.js'), 'shop', 'js', '--tui', '--frontend', 'react-vite', '--backend', 'express', '--database', 'none'],
      { cwd: sandbox.root, reject: false, stdin: 'ignore' }
    );
    assert.equal(exitCode, 0, stdout);
    assert.ok(await fs.pathExists(path.join(sandbox.root, 'shop', 'README.md')));
  } finally {
    await sandbox.restore();
  }
});

test('the entry file loads no packages before the Node version check', async () => {
  const entry = await fs.readFile(path.join(outdir, 'cli.js'), 'utf8');
  assert.match(entry, /^#!\/usr\/bin\/env node\n/);
  const imports = [...entry.matchAll(/^import .*?["'](.+?)["'];?$/gm)].map((m) => m[1]);
  assert.deepEqual(imports, []);
});

test('a rebuild leaves no files from the previous build', async () => {
  await fs.writeFile(path.join(outdir, 'stale.js'), '');
  await build({ outdir });
  assert.equal(await fs.pathExists(path.join(outdir, 'stale.js')), false);
});

test('old Node versions get a message, supported ones do not', () => {
  assert.match(getNodeVersionError('18.20.4'), /needs Node\.js 22 or newer.*18\.20\.4/s);
  assert.match(getNodeVersionError('21.9.0'), /22 or newer/);
  assert.equal(getNodeVersionError('22.0.0'), null);
  assert.equal(getNodeVersionError('24.1.0'), null);
});

test('package.json publishes the bundle and requires the same Node version', () => {
  assert.equal(pkg.bin['create-fs-cli'], './dist/cli.js');
  assert.deepEqual(pkg.files, ['dist']);
  assert.equal(pkg.engines.node, '>=22');
});

test('only the JSON import warning of early Node 22 is hidden', () => {
  const seen = [];
  const fake = { emitWarning: (...args) => { seen.push(args[0]); } };
  hideJsonWarning(fake);
  fake.emitWarning('Importing JSON modules is an experimental feature and might change at any time', 'ExperimentalWarning');
  fake.emitWarning('SQLite is an experimental feature', 'ExperimentalWarning');
  fake.emitWarning('Importing JSON modules is slow', 'DeprecationWarning');
  assert.deepEqual(seen, ['SQLite is an experimental feature', 'Importing JSON modules is slow']);
});
