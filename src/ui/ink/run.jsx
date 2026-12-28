import { SIGNAL_EXIT_CODES } from '../../runProject.js';
import { App } from './App.jsx';
import { renderUI } from './render.jsx';

/**
 * Run the interactive UI. After 'interrupted', call process.exit(exitCode):
 * that also puts back the original folder if the cleanup was not waited for.
 * @param {object} options
 * @param {object} options.given - answers from the command line
 * @param {(name: string) => boolean} options.folderExists
 * @param {Function} options.generate - see App
 * @param {Function} [options.countProject] - see App
 * @returns {Promise<{status: 'created', answers: object}
 *   | {status: 'failed', answers: object, error: Error}
 *   | {status: 'interrupted', exitCode: number}>}
 */
export async function runUI({ given, folderExists, generate, countProject }) {
  let interrupt = () => {};
  let exitCode = SIGNAL_EXIT_CODES.SIGINT;

  // E.g. `kill`, or closing the terminal window
  const listeners = Object.entries(SIGNAL_EXIT_CODES).map(([signal, code]) => [signal, () => {
    exitCode = code;
    interrupt();
  }]);
  for (const [signal, listener] of listeners) process.on(signal, listener);

  const app = renderUI(
    <App
      given={given}
      folderExists={folderExists}
      generate={generate}
      countProject={countProject}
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
