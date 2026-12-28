import { execa, execaSync } from 'execa';
import { setTimeout as wait } from 'node:timers/promises';

const WINDOWS = process.platform === 'win32';
/** How long programs get to stop by themselves before they are killed. */
const STOP_GRACE_MS = 3000;

/** Programs that are running now. Nothing we started may outlive us. */
const running = new Set();
let exitHookInstalled = false;

const taskkill = (pid) => ['taskkill', ['/pid', String(pid), '/T', '/F'], { reject: false }];

function installExitHook() {
  if (exitHookInstalled) return;
  exitHookInstalled = true;
  // Before the hook that puts back the original folder: nothing may still write there
  process.prependListener('exit', () => {
    for (const { pid } of running) {
      if (WINDOWS) execaSync(...taskkill(pid));
      else signalGroup(pid, 'SIGKILL');
    }
  });
}

/** Signal a program and everything it started. @returns {boolean} false when all of it is gone */
function signalGroup(pid, signal) {
  try {
    process.kill(-pid, signal);
    return true;
  } catch {
    return false;
  }
}

async function groupIsGone(pid, withinMs) {
  for (const end = Date.now() + withinMs; Date.now() < end; await wait(25)) {
    if (!signalGroup(pid, 0)) return true;
  }
  return false;
}

/** Stop a program and everything it started, and wait until all of it has ended. */
async function stopTree({ pid }) {
  if (!pid) return; // it never started
  if (WINDOWS) {
    await execa(...taskkill(pid));
    return;
  }
  signalGroup(pid, 'SIGTERM');
  if (await groupIsGone(pid, STOP_GRACE_MS)) return;
  signalGroup(pid, 'SIGKILL');
  await groupIsGone(pid, 1000);
}

/**
 * Run a program. Stopping it (signal, timeout or stop()) also stops everything
 * it started, like the `npm install` inside create-next-app, and rejects only
 * once all of that has ended. Its folder can then be removed safely.
 * @param {string} command
 * @param {string[]} args
 * @param {import('execa').Options & {signal?: AbortSignal}} [options]
 * @returns {Promise<import('execa').ExecaReturnValue> & {all?: import('stream').Readable, stop: () => void}}
 *   rejects with `timedOut: true` after `timeout` ms
 */
export function runCommand(command, args, { signal, timeout, ...options } = {}) {
  signal?.throwIfAborted();
  // detached: a process group of its own, which is what lets us stop all of it.
  // On Windows it would open a console window, and taskkill does not need it.
  const subprocess = execa(command, args, { ...options, detached: !WINDOWS, cleanup: false });
  running.add(subprocess);
  installExitHook();

  let timedOut = false;
  let stopping = null;
  let onStopped;
  const stopped = new Promise((resolve) => { onStopped = resolve; });
  const stop = () => { stopping ??= stopTree(subprocess).then(onStopped, onStopped); };

  const timer = timeout && setTimeout(() => { timedOut = true; stop(); }, timeout);
  signal?.addEventListener('abort', stop, { once: true });

  const finished = (async () => {
    try {
      const result = await Promise.race([subprocess, stopped]);
      if (!stopping) return result;
    } catch (error) {
      if (!stopping) throw error;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      await stopping;
      running.delete(subprocess);
    }
    // Also when it ended with 0: some programs do that when they are stopped
    throw Object.assign(new Error(`${command} ${timedOut ? 'took too long and ' : ''}was stopped`), { timedOut });
  })();
  subprocess.catch(() => {}); // reported by `finished`
  return Object.assign(finished, { all: subprocess.all, stop });
}
