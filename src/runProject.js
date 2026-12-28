import path from 'node:path';
import fs from 'fs-extra';
import { isInteractive } from './cliOptions.js';
import { generateProject } from './engine/generateProject.js';
import { disableColorIfAsked } from './utils/noColor.js';
import { countProject } from './utils/projectCount.js';

export const SIGNAL_EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };
/** Give up waiting for stopped installs after this long. */
const STOP_TIMEOUT_MS = 10_000;

/** Load UI code, which reads the colour setting only while it loads. */
async function withoutColorIfAsked(load) {
  const restoreEnv = disableColorIfAsked();
  try {
    return await load();
  } finally {
    restoreEnv();
  }
}

/** Only call this in a terminal: in a script, exiting without a project would look like success. */
export async function makeCoffee() {
  const { showCoffee } = await withoutColorIfAsked(() => import('./ui/ink/coffee.jsx'));
  showCoffee();
}

/**
 * Create a project: with the interactive UI, or as plain lines when there is
 * nobody to ask.
 * @param {{given?: object, cwd?: string}} [options] - given: see toGiven()
 * @returns {Promise<number>} the exit code. After ctrl+c it exits by itself.
 */
export async function runProject({ given = {}, cwd = process.cwd() } = {}) {
  const engine = {
    folderExists: (name) => fs.pathExistsSync(path.join(cwd, name)),
    generate: (answers, options) => generateProject(answers, {
      projectPath: path.join(cwd, answers.projectName),
      overwrite: answers.overwrite,
      ...options,
    }),
  };

  let result;
  if (isInteractive()) {
    const { runUI } = await withoutColorIfAsked(() => import('./ui/ink/run.jsx'));
    result = await runUI({ given, countProject: () => countProject(), ...engine });
  } else {
    const { runPlain } = await import('./ui/plain.js');
    result = await runWithSignals((signal) => runPlain({ given, signal, ...engine }));
  }

  // Exit at once: an install we stopped waiting for may still be running. This
  // also puts back the original folder if the cleanup did not get that far.
  if (result.status === 'interrupted') process.exit(result.exitCode);
  return result.status === 'created' ? 0 : 1;
}

/** Run `task`; the first ctrl+c or kill cancels it, a second one does not wait. */
async function runWithSignals(task) {
  const controller = new AbortController();
  let exitCode;
  const onSignal = (name) => {
    if (controller.signal.aborted) process.exit(exitCode);
    exitCode = SIGNAL_EXIT_CODES[name];
    controller.abort();
    setTimeout(() => process.exit(exitCode), STOP_TIMEOUT_MS).unref();
  };
  // "create-fs-cli … | head -1": the reader is gone, but the project still matters
  const ignoreClosedPipe = (error) => { if (error.code !== 'EPIPE') throw error; };

  for (const name of Object.keys(SIGNAL_EXIT_CODES)) process.on(name, onSignal);
  for (const stream of [process.stdout, process.stderr]) stream.on('error', ignoreClosedPipe);
  try {
    return { ...(await task(controller.signal)), exitCode };
  } finally {
    for (const name of Object.keys(SIGNAL_EXIT_CODES)) process.off(name, onSignal);
  }
}
