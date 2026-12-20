/**
 * Safe overwrite: instead of deleting an existing project folder up front, move
 * it aside and only delete it once generation has succeeded. If generation
 * fails — or the process exits abruptly (Ctrl+C, crash) — the original folder
 * is put back.
 */
import fsNative from 'node:fs';
import fs from 'fs-extra';

/** backupPath -> projectPath, for backups not yet restored or discarded. */
const pending = new Map();
let exitHookInstalled = false;

function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  // 'exit' listeners must be synchronous; they run on process.exit() too.
  process.on('exit', restorePendingBackupsSync);
}

/**
 * Move an existing project folder aside.
 * @param {string} projectPath
 * @returns {Promise<string>} the backup path
 * @throws if the folder cannot be moved (nothing is changed in that case)
 */
export async function backupExisting(projectPath) {
  const backupPath = `${projectPath}.fs-cli-backup-${Date.now()}`;
  await fs.rename(projectPath, backupPath);
  pending.set(backupPath, projectPath);
  installExitHook();
  return backupPath;
}

/**
 * Remove whatever was generated at projectPath and put the original back.
 * @param {string} projectPath
 * @param {string} backupPath
 */
export async function restoreBackup(projectPath, backupPath) {
  await fs.remove(projectPath);
  await fs.rename(backupPath, projectPath);
  pending.delete(backupPath);
}

/**
 * Generation succeeded: the original folder is no longer needed.
 * @param {string} backupPath
 */
export async function discardBackup(backupPath) {
  pending.delete(backupPath);
  await fs.remove(backupPath);
}

/** Synchronously restore every pending backup (used on abrupt exit). */
export function restorePendingBackupsSync() {
  for (const [backupPath, projectPath] of pending) {
    try {
      fsNative.rmSync(projectPath, { recursive: true, force: true });
      fsNative.renameSync(backupPath, projectPath);
      pending.delete(backupPath);
    } catch {
      // Leave the backup in place so the user can recover it manually.
    }
  }
}
