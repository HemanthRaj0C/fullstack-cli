/**
 * Safe overwrite: instead of deleting an existing project folder up front, move
 * it aside and only delete it once generation has succeeded. If generation
 * fails — or the process exits abruptly (Ctrl+C, crash) — the original folder
 * is put back. A new project that is not finished yet is removed on exit.
 *
 * Only folders made by createProjectFolder() are ever deleted: anything else at
 * that path belongs to somebody else.
 */
import fsNative from 'node:fs';
import path from 'node:path';
import fs from 'fs-extra';

/** backupPath -> projectPath, for backups not yet restored or discarded. */
const pending = new Map();
/** Project folders we made that are not finished: ours to delete. */
const unfinished = new Set();
let exitHookInstalled = false;

function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  // 'exit' listeners must be synchronous; they run on process.exit() too.
  process.on('exit', restorePendingBackupsSync);
}

// Retries: a just-stopped npm may still be writing for a moment
const REMOVE = { recursive: true, force: true, maxRetries: 5, retryDelay: 200 };

/**
 * Make the folder for a new project. Until leaveFolder(), it is removed when
 * the program exits.
 * @param {string} projectPath
 * @throws if something is there already
 */
export function createProjectFolder(projectPath) {
  installExitHook();
  try {
    fsNative.mkdirSync(projectPath);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Directory '${path.basename(projectPath)}' already exists! Something else created it just now.`);
  }
  unfinished.add(projectPath);
}

/** Remove what an unfinished run left at projectPath, if anything. */
export async function removeUnfinished(projectPath) {
  if (!unfinished.has(projectPath)) return;
  await fsNative.promises.rm(projectPath, REMOVE);
  unfinished.delete(projectPath);
}

/** This folder stays from now on: it is finished, or the user was told about it. */
export function leaveFolder(projectPath) {
  unfinished.delete(projectPath);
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

/** The user moved this backup, maybe back to projectPath: that is theirs now. */
function forgetMoved(backupPath, projectPath) {
  pending.delete(backupPath);
  unfinished.delete(projectPath);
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
    forgetMoved(backupPath, projectPath);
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
  await removeUnfinished(projectPath);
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

/** Put everything back at once: backups restored, unfinished projects removed (used on abrupt exit). */
export function restorePendingBackupsSync() {
  for (const [backupPath, projectPath] of pending) {
    if (!fsNative.existsSync(backupPath)) {
      forgetMoved(backupPath, projectPath);
      continue;
    }
    try {
      if (unfinished.has(projectPath)) fsNative.rmSync(projectPath, REMOVE);
      fsNative.renameSync(backupPath, projectPath);
      pending.delete(backupPath);
    } catch (err) {
      // Leave the backup in place and say where it is.
      process.stderr.write(
        `\nCould not restore your original folder automatically (${err.code || err.message}).\n` +
        `It is safe at: ${backupPath}\n`
      );
    }
    unfinished.delete(projectPath);
  }

  for (const projectPath of unfinished) {
    unfinished.delete(projectPath);
    try {
      fsNative.rmSync(projectPath, REMOVE);
    } catch (err) {
      process.stderr.write(
        `\nCould not remove the unfinished project (${err.code || err.message}).\n` +
        `Delete it yourself: ${projectPath}\n`
      );
    }
  }
}
