import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { execa } from 'execa';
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

test('the bundle runs and knows its version', async () => {
  const { stdout, exitCode } = await cli('--version');
  assert.equal(exitCode, 0);
  assert.equal(stdout.trim().split('\n').at(-1), pkg.version);
});

test('the bundle shows help, and rejects bad options with a non-zero exit', async () => {
  const [help, bad] = await Promise.all([cli('--help'), cli('--nope')]);
  assert.match(help.stdout, /Usage: create-fs-cli/);
  assert.notEqual(bad.exitCode, 0);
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
