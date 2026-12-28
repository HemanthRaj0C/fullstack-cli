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

/** Remove a folder a just-stopped npm may still be writing to for a moment. */
export function removeFolder(folder) {
  return fsNative.promises.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

/**
 * Move an existing project folder aside.
 * @param {string} projectPath
 * @returns {Promise<string>} the backup path
 * @throws if the folder cannot be moved (nothing is changed in that case)
 */
export async function backupExisting(projectPath) {
  const backupPath = `${projectPath}.fs-cli-backup-${Date.now()}`;
  // First, so an exit right after the move still puts the folder back
  pending.set(backupPath, projectPath);
  installExitHook();
  try {
    await fs.rename(projectPath, backupPath);
  } catch (error) {
    pending.delete(backupPath);
    throw error;
  }
  return backupPath;
}

/**
 * The original folder that an earlier attempt could not put back, if any. Use
 * it instead of a new backup: what is at projectPath now are only leftovers.
 * @param {string} projectPath
 * @returns {string | null}
 */
export function findEarlierBackup(projectPath) {
  for (const [backupPath, original] of pending) {
    if (original !== projectPath) continue;
    if (fsNative.existsSync(backupPath)) return backupPath;
    pending.delete(backupPath); // the user moved it
  }
  return null;
}

/** The project is finished: leave this backup where it is, also on exit. */
export function keepBackup(backupPath) {
  pending.delete(backupPath);
}

/**
 * Remove whatever was generated at projectPath and put the original back.
 * @param {string} projectPath
 * @param {string} backupPath
 */
export async function restoreBackup(projectPath, backupPath) {
  await removeFolder(projectPath);
  await fs.rename(backupPath, projectPath);
  pending.delete(backupPath);
}

/**
 * Generation succeeded: the original folder is no longer needed. Never throws:
 * a leftover old copy must not turn a finished project into a failure.
 * @param {string} backupPath
 * @returns {Promise<{ok: true} | {ok: false, message: string}>}
 */
export async function discardBackup(backupPath) {
  pending.delete(backupPath);
  try {
    await fs.remove(backupPath);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: `Could not delete the old copy of your folder (${err.code || err.message}). It is still at ${backupPath}; delete it yourself when you no longer need it.`,
    };
  }
}

/** Synchronously restore every pending backup (used on abrupt exit). */
export function restorePendingBackupsSync() {
  for (const [backupPath, projectPath] of pending) {
    if (!fsNative.existsSync(backupPath)) {
      pending.delete(backupPath);
      continue;
    }
    try {
      // Retries cover a scaffold child (npx/npm) still writing while it shuts down.
      fsNative.rmSync(projectPath, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      fsNative.renameSync(backupPath, projectPath);
      pending.delete(backupPath);
    } catch (err) {
      // Leave the backup in place and say where it is.
      process.stderr.write(
        `\nCould not restore your original folder automatically (${err.code || err.message}).\n` +
        `It is safe at: ${backupPath}\n`
      );
    }
  }
}
