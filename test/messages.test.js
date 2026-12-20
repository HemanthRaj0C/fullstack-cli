import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showSuccessMessage } from '../src/utils/messages.js';
import { writeRootFiles } from '../src/generators/finalize.js';
import { captureConsole } from './helpers.js';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';

// Strip ANSI colors so assertions see plain text.
const plain = (s) => s.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');

const VITE_EXPRESS_PG = {
  projectName: 'a', frontend: 'react-vite', language: 'js', backend: 'express', database: 'postgres',
};

test('success message shows the Vite port and proper database name', async () => {
  const out = plain((await captureConsole(() => showSuccessMessage(VITE_EXPRESS_PG))).join('\n'));
  assert.match(out, /localhost:5173/);
  assert.doesNotMatch(out, /localhost:3000/);
  assert.match(out, /PostgreSQL/);
  assert.doesNotMatch(out, /npm install/);
});

test('generated README uses the Vite port and proper database name', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-readme-'));
  await writeRootFiles(VITE_EXPRESS_PG, dir);
  const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
  assert.match(readme, /localhost:5173/);
  assert.doesNotMatch(readme, /localhost:3000/);
  assert.match(readme, /PostgreSQL/);
});

test('README install block can be pasted as-is (each line starts from the project folder)', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-readme-'));
  await writeRootFiles({ ...VITE_EXPRESS_PG, backend: 'fastapi', database: 'none' }, dir);
  const readme = await fs.readFile(path.join(dir, 'README.md'), 'utf8');
  const install = readme.split('### Install Dependencies')[1].split('```')[1];
  const lines = install.trim().split('\n').slice(1); // skip the ```bash language tag
  assert.ok(lines.length >= 2);
  for (const line of lines) assert.match(line, /^\(cd (frontend|backend) && .+\)$/);
});

test('success message names the .env variables for the chosen database', async () => {
  const out = plain((await captureConsole(() =>
    showSuccessMessage({ ...VITE_EXPRESS_PG, database: 'mysql' }))).join('\n'));
  assert.match(out, /DB_HOST=localhost/);
});
