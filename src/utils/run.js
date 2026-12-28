import { execa } from 'execa';

/**
 * execa, plus an AbortSignal that stops the command. Unlike Node's own
 * `signal` option, the promise settles only once the command has really ended,
 * so its folder can be removed safely afterwards.
 * @param {string} command
 * @param {string[]} args
 * @param {import('execa').Options & {signal?: AbortSignal}} [options]
 */
export function runCommand(command, args, { signal, ...options } = {}) {
  signal?.throwIfAborted();
  const subprocess = execa(command, args, options);
  if (!signal) return subprocess;

  const stop = () => {
    // On Windows npm runs inside cmd.exe; ending only that would leave npm running
    if (process.platform === 'win32') execa('taskkill', ['/pid', String(subprocess.pid), '/T', '/F'], { reject: false });
    else subprocess.kill('SIGTERM', { forceKillAfterTimeout: 3000 });
  };
  signal.addEventListener('abort', stop, { once: true });
  const forget = () => signal.removeEventListener('abort', stop);
  subprocess.then(forget, forget);
  return subprocess;
}
