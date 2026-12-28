import fs from 'fs-extra';
import { silentReporter } from './reporter.js';
import { runPreflightChecks } from '../utils/preflight.js';
import { displayName, hasSeparateBackend } from '../utils/meta.js';
import {
  backupExisting, createProjectFolder, discardBackup, findEarlierBackup, keepBackup, leaveFolder, removeUnfinished, restoreBackup,
} from '../utils/safeOverwrite.js';
import { generateFrontend } from '../generators/frontend.js';
import { generateBackend } from '../generators/backend.js';
import { removeNestedGit, writeRootFiles, initGit } from '../generators/finalize.js';

/** A failed run: what went wrong, where, and what state the disk was left in. */
export class GenerationError extends Error {
  /**
   * @param {Error} cause - its message is kept as this error's message
   * @param {object} details
   * @param {'preflight'|'folder'|'frontend'|'backend'|'finalize'} details.step
   * @param {'none'|'removed'|'cleanup-failed'|'restored'|'restore-failed'} details.cleanup
   * @param {Error} [details.cleanupError] - why the cleanup or restore failed
   * @param {boolean} [details.cancelled] - stopped on request, not a real failure
   * @param {string} [details.backupPath] - where the original folder is, if it could not be restored
   */
  constructor(cause, { step, cleanup, cleanupError, backupPath, cancelled = false }) {
    super(cause.message, { cause });
    this.name = 'GenerationError';
    this.step = step;
    this.cleanup = cleanup;
    this.cleanupError = cleanupError;
    this.backupPath = backupPath;
    this.cancelled = cancelled;
  }
}

/**
 * Generate a whole project. Reports progress through `reporter`; never prints,
 * prompts or exits. If anything fails, the original folder is put back (or the
 * partial project removed) before the error is thrown.
 *
 * @param {{projectName: string, frontend: string, language: string, backend: string, database: string}} answers - already normalized
 * @param {object} options
 * @param {string} options.projectPath
 * @param {boolean} [options.overwrite] - the user agreed to replace an existing folder
 * @param {ReturnType<typeof import('./reporter.js').createReporter>} [options.reporter]
 * @param {AbortSignal} [options.signal] - cancels the run; the disk is put back as for a failure
 * @throws {GenerationError}
 */
export async function generateProject(answers, { projectPath, overwrite = false, reporter = silentReporter, signal }) {
  let step;
  let backupPath = null;
  let earlierBackup = null; // from an attempt that could not put the folder back
  let folderCreated = false;

  const start = (name, message) => {
    signal?.throwIfAborted();
    step = name;
    reporter.stepStart(name, message);
  };

  try {
    start('preflight');
    await runPreflightChecks(answers);
    reporter.stepDone('preflight', 'required tools detected');

    start('folder');
    const exists = await fs.pathExists(projectPath);
    if (exists && !overwrite) {
      throw new Error(`Directory '${answers.projectName}' already exists! Please choose a different name.`);
    }
    earlierBackup = findEarlierBackup(projectPath);
    if (earlierBackup) {
      backupPath = earlierBackup;
      await removeUnfinished(projectPath);
    } else if (exists) {
      backupPath = await backupExisting(projectPath);
    }
    createProjectFolder(projectPath);
    folderCreated = true;
    reporter.stepDone('folder', answers.projectName);

    const frontend = `${displayName(answers.frontend)} (${displayName(answers.language)})`;
    start('frontend', frontend);
    reporter.log(`Setting up ${answers.frontend} (${displayName(answers.language)})`);
    await generateFrontend(answers, projectPath, reporter, { signal });
    reporter.stepDone('frontend', `${frontend} ready`);

    if (hasSeparateBackend(answers.backend)) {
      const backend = displayName(answers.backend);
      start('backend', backend);
      reporter.log(`Setting up ${answers.backend}`);
      await generateBackend(answers, projectPath, reporter, { signal });
      reporter.stepDone('backend', `${backend} ready`);
    } else {
      reporter.stepDone('backend', 'integrated with Next.js');
    }

    start('finalize');
    await finalize(answers, projectPath, reporter, signal);
    signal?.throwIfAborted();
    reporter.stepDone('finalize');
  } catch (error) {
    reporter.stepFail(step, error.message);
    const outcome = await undo({ projectPath, backupPath, folderCreated, reporter });
    throw new GenerationError(error, { step, cancelled: signal?.aborted === true, ...outcome });
  }

  leaveFolder(projectPath);

  // Outside the try on purpose: the project is finished, so a problem deleting
  // the old copy must never reach the code above that removes the project.
  if (earlierBackup) {
    // The user was told it is safe there, so it is not ours to delete any more
    keepBackup(earlierBackup);
    reporter.warn(`Your original folder is still at ${earlierBackup}; delete it yourself when you no longer need it.`);
  } else if (backupPath) {
    const task = reporter.task('Deleting the old copy of your folder...');
    const discarded = await discardBackup(backupPath);
    task.done();
    if (!discarded.ok) reporter.warn(discarded.message);
  }
}

async function finalize(answers, projectPath, reporter, signal) {
  const cleanup = reporter.task('Cleaning up...');
  try {
    await removeNestedGit(projectPath);
    cleanup.done('Project cleaned up');
  } catch (error) {
    cleanup.warn(`Cleanup warning: ${error.message}`);
  }

  await writeRootFiles(answers, projectPath);

  const git = reporter.task('Initializing git repository...');
  const result = await initGit(projectPath, { signal });
  if (result.status === 'committed') {
    git.done(result.message);
  } else {
    git.warn(result.message);
  }
}

/** Put the disk back the way it was. Never throws: reports what happened. */
async function undo({ projectPath, backupPath, folderCreated, reporter }) {
  if (backupPath) {
    const task = reporter.task('Putting your original folder back...');
    try {
      await restoreBackup(projectPath, backupPath);
      task.done();
      return { cleanup: 'restored' };
    } catch (cleanupError) {
      task.fail();
      return { cleanup: 'restore-failed', cleanupError, backupPath };
    }
  }

  if (folderCreated) {
    const task = reporter.task('Removing the unfinished project...');
    try {
      await removeUnfinished(projectPath);
      task.done();
      return { cleanup: 'removed' };
    } catch (cleanupError) {
      task.fail();
      leaveFolder(projectPath);
      return { cleanup: 'cleanup-failed', cleanupError };
    }
  }

  return { cleanup: 'none' };
}
