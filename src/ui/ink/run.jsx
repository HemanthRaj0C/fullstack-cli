import path from 'node:path';
import fs from 'fs-extra';
import { generateProject } from '../../engine/generateProject.js';
import { App } from './App.jsx';
import { renderUI } from './render.jsx';

const EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 };

/**
 * Our UI reads the keyboard itself, so ctrl+c reaches only us, not npm and
 * whatever npm started. Do what the terminal normally does: signal them all.
 * Windows has no such groups; there runCommand() ends the whole process tree.
 */
function stopChildren() {
  if (process.platform !== 'win32') process.kill(0, 'SIGINT');
}

/**
 * Run the interactive UI. After 'interrupted', call process.exit(exitCode):
 * that also puts back the original folder if the cleanup was not waited for.
 * @param {{given?: object, cwd?: string}} [options] - given: answers from the command line
 * @returns {Promise<{status: 'created', answers: object}
 *   | {status: 'failed', answers: object, error: Error}
 *   | {status: 'interrupted', exitCode: number}>}
 */
export async function runUI({ given = {}, cwd = process.cwd() } = {}) {
  let interrupt = () => {};
  let exitCode = EXIT_CODES.SIGINT;

  // E.g. `kill`, or closing the terminal window
  const listeners = Object.entries(EXIT_CODES).map(([signal, code]) => [signal, () => {
    if (signal !== 'SIGINT') exitCode = code; // stopChildren() sends us a SIGINT too
    interrupt();
  }]);
  for (const [signal, listener] of listeners) process.on(signal, listener);

  const app = renderUI(
    <App
      given={given}
      folderExists={(name) => fs.pathExistsSync(path.join(cwd, name))}
      generate={(answers, options) => generateProject(answers, {
        projectPath: path.join(cwd, answers.projectName),
        overwrite: answers.overwrite,
        ...options,
      })}
      stopChildren={stopChildren}
      onReady={(fn) => { interrupt = fn; }}
    />,
    { exitOnCtrlC: false }
  );

  try {
    const result = await app.waitUntilExit();
    return result.status === 'interrupted' ? { ...result, exitCode } : result;
  } finally {
    for (const [signal, listener] of listeners) process.off(signal, listener);
  }
}
