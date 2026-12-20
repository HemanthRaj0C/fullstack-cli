import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import {
  backupExisting,
  restoreBackup,
  discardBackup,
  restorePendingBackupsSync,
} from '../src/utils/safeOverwrite.js';

async function makeExistingProject() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-overwrite-'));
  const projectPath = path.join(root, 'demo');
  await fs.outputFile(path.join(projectPath, 'keep.txt'), 'original');
  return { root, projectPath };
}

async function siblings(root) {
  return (await fs.readdir(root)).sort();
}

test('backup then restore returns the original contents', async () => {
  const { root, projectPath } = await makeExistingProject();

  const backupPath = await backupExisting(projectPath);
  assert.equal(await fs.pathExists(projectPath), false);

  await fs.outputFile(path.join(projectPath, 'partial.txt'), 'half-generated');
  await restoreBackup(projectPath, backupPath);

  assert.equal(await fs.readFile(path.join(projectPath, 'keep.txt'), 'utf8'), 'original');
  assert.equal(await fs.pathExists(path.join(projectPath, 'partial.txt')), false);
  assert.deepEqual(await siblings(root), ['demo']);
});

test('discard removes the backup and keeps the new project', async () => {
  const { root, projectPath } = await makeExistingProject();

  const backupPath = await backupExisting(projectPath);
  await fs.outputFile(path.join(projectPath, 'new.txt'), 'generated');
  await discardBackup(backupPath);

  assert.equal(await fs.pathExists(backupPath), false);
  assert.deepEqual(await siblings(root), ['demo']);
  assert.equal(await fs.pathExists(path.join(projectPath, 'new.txt')), true);
});

test('restorePendingBackupsSync restores on abrupt exit', async () => {
  const { root, projectPath } = await makeExistingProject();

  await backupExisting(projectPath);
  await fs.outputFile(path.join(projectPath, 'partial.txt'), 'half-generated');
  restorePendingBackupsSync();

  assert.equal(await fs.readFile(path.join(projectPath, 'keep.txt'), 'utf8'), 'original');
  assert.equal(await fs.pathExists(path.join(projectPath, 'partial.txt')), false);
  assert.deepEqual(await siblings(root), ['demo']);
});

test('a restored or discarded backup is no longer restored on exit', async () => {
  const { projectPath } = await makeExistingProject();

  const backupPath = await backupExisting(projectPath);
  await fs.outputFile(path.join(projectPath, 'new.txt'), 'generated');
  await discardBackup(backupPath);
  restorePendingBackupsSync();

  assert.equal(await fs.pathExists(path.join(projectPath, 'new.txt')), true);
});

test('backupExisting failure leaves original untouched', { skip: process.getuid?.() === 0 && 'root ignores permissions' }, async () => {
  const { root, projectPath } = await makeExistingProject();
  await fs.chmod(root, 0o555); // parent read-only: rename is not allowed

  try {
    await assert.rejects(backupExisting(projectPath));
    assert.equal(await fs.readFile(path.join(projectPath, 'keep.txt'), 'utf8'), 'original');
  } finally {
    await fs.chmod(root, 0o755);
  }
  assert.deepEqual(await siblings(root), ['demo']);
});

test('a real Ctrl+C (SIGINT) in classic mode restores the original folder', async () => {
  const { execa } = await import('execa');
  const { root, projectPath } = await makeExistingProject();
  const src = new URL('../src/', import.meta.url).href;

  const script = `
    import fs from 'node:fs';
    import { installNonTuiTerminalGuards } from '${src}utils/terminal.js';
    import { backupExisting } from '${src}utils/safeOverwrite.js';
    installNonTuiTerminalGuards();
    await backupExisting(${JSON.stringify(projectPath)});
    fs.mkdirSync(${JSON.stringify(projectPath)});
    fs.writeFileSync(${JSON.stringify(path.join(projectPath, 'partial.txt'))}, 'half');
    process.kill(process.pid, 'SIGINT');
    setTimeout(() => {}, 5000);
  `;
  const result = await execa('node', ['--input-type=module', '-e', script], { reject: false });

  assert.equal(result.exitCode, 130);
  assert.equal(await fs.readFile(path.join(projectPath, 'keep.txt'), 'utf8'), 'original');
  assert.equal(await fs.pathExists(path.join(projectPath, 'partial.txt')), false);
  assert.deepEqual(await siblings(root), ['demo']);
});
