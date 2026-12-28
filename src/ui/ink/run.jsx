import { SIGNAL_EXIT_CODES } from '../../runProject.js';
import { surviveClosedOutput } from '../../utils/closedOutput.js';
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
  const stopWith = (code) => () => {
    exitCode = code;
    interrupt();
  };
  const listeners = Object.entries(SIGNAL_EXIT_CODES).map(([signal, code]) => [signal, stopWith(code)]);
  for (const [signal, listener] of listeners) process.on(signal, listener);
  surviveClosedOutput([process.stdin, process.stdout, process.stderr], stopWith(SIGNAL_EXIT_CODES.SIGHUP));

  const app = renderUI(
    <App
      given={given}
      folderExists={folderExists}
      generate={generate}
      countProject={countProject}
      // tmux tells us about a new window size late; drawing the box in between leaves pieces of it behind
      movingSnow={!process.env.TMUX}
      onReady={(fn) => { interrupt = fn; }}
    />,
    // interactive: we only get here when it is; Ink's own check would show no questions with an empty CI=
    { exitOnCtrlC: false, interactive: true }
  );

  try {
    const result = await app.waitUntilExit();
    // Terminal closed at a question: nothing keeps Node waiting any more, so Ink ends by itself
    if (!result) return { status: 'interrupted', exitCode: SIGNAL_EXIT_CODES.SIGHUP };
    return result.status === 'interrupted' ? { ...result, exitCode } : result;
  } finally {
    for (const [signal, listener] of listeners) process.off(signal, listener);
  }
}
