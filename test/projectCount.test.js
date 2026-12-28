import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { countFile, countProject } from '../src/utils/projectCount.js';

let dir;
let file;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-cli-count-'));
  file = path.join(dir, 'create-fs-cli', 'projects');
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

test('counts up from 1, and the file holds nothing but the number', () => {
  assert.deepEqual([1, 2, 3].map(() => countProject(file)), [1, 2, 3]);
  assert.equal(fs.readFileSync(file, 'utf8'), '3\n');
});

test('a broken file starts over', () => {
  fs.mkdirSync(path.dirname(file));
  for (const broken of ['', 'hello', '-4', '1.5', '1e9', '9'.repeat(400)]) {
    fs.writeFileSync(file, broken);
    assert.equal(countProject(file), 1, JSON.stringify(broken));
  }
});

test('null, and no error, when it cannot be saved', () => {
  fs.writeFileSync(path.join(dir, 'a-file'), '');
  assert.equal(countProject(path.join(dir, 'a-file', 'projects')), null);
  fs.mkdirSync(file, { recursive: true }); // a folder where the file should be
  assert.equal(countProject(file), null);
});

test('the file is in the config folder of the user', () => {
  const home = path.resolve('/home/me');
  const config = path.resolve('/config');
  const at = (platform, env) => countFile({ platform, env, home });
  assert.equal(at('linux', {}), path.join(home, '.config', 'create-fs-cli', 'projects'));
  assert.equal(at('darwin', {}), path.join(home, '.config', 'create-fs-cli', 'projects'));
  assert.equal(at('linux', { XDG_CONFIG_HOME: config }), path.join(config, 'create-fs-cli', 'projects'));
  assert.equal(at('linux', { XDG_CONFIG_HOME: 'relative' }), path.join(home, '.config', 'create-fs-cli', 'projects'));
  assert.equal(at('win32', { APPDATA: config }), path.join(config, 'create-fs-cli', 'projects'));
});
