import { render } from 'ink';
import stringWidth from 'string-width';

/** How long the window size must stay the same before drawing goes on. tmux
 * reports sizes up to 250 ms late, so this has to be longer than that. */
export const SETTLE_MS = 300;

const stripAnsi = (value) => value.replace(/\x1B\[[0-9;?]*[A-Za-z]/g, '');

/** How many more rows these lines take once the terminal wraps them at `columns`. */
export function countExtraRows(lines, columns) {
  return lines.reduce((extra, line) => extra + Math.max(0, Math.ceil(stringWidth(line) / columns) - 1), 0);
}

/**
 * Ink's render(), but safe to resize. When the window gets narrower, the
 * terminal wraps the lines already on screen, while Ink erases only as many
 * rows as it once drew. That leaves pieces of the old drawing behind. So:
 *  - whenever Ink erases its last drawing, the rows added by wrapping are
 *    erased too;
 *  - while the window is being dragged, writes are held back, because the size
 *    we know is already out of date.
 * @param {import('react').ReactNode} node
 * @param {object} [options] - Ink's render options, plus env (for tests)
 */
export function renderUI(node, { stdout = process.stdout, env = process.env, ...options } = {}) {
  // xterm cuts long lines off instead of wrapping them: Ink alone is right there
  if (!stdout.isTTY || env.XTERM_VERSION) return render(node, { ...options, stdout });

  const inkListeners = new Set();
  let held = null; // writes waiting for the window to settle, or null
  let timer = null;
  let onScreen = []; // lines of the last drawing

  const write = (data, ...rest) => {
    if (held) {
      held.push([data, ...rest]);
      return true;
    }

    const output = String(data);
    const rowsErased = output.split('\x1b[1A').length - 1;
    if (rowsErased > 0) {
      // Finished lines (<Static>) above the live drawing must stay, so only
      // count the lines Ink is erasing
      const extra = countExtraRows(onScreen.slice(-rowsErased), stdout.columns);
      if (extra > 0) stdout.write('\x1b[2K\x1b[1A'.repeat(extra));
      onScreen = [];
    }
    const drawn = stripAnsi(output);
    if (drawn.trim()) onScreen = drawn.replace(/\n$/, '').split('\n');

    return stdout.write(data, ...rest);
  };

  // What Ink sees: the real stdout, with writes and resize events going through us
  const proxy = new Proxy(stdout, {
    get(target, key, self) {
      if (key === 'write') return write;
      const value = target[key];
      if (typeof value !== 'function') return value;
      if (key !== 'on' && key !== 'off') return value.bind(target);
      return (event, listener) => {
        if (event !== 'resize') target[key](event, listener);
        else if (key === 'on') inkListeners.add(listener);
        else inkListeners.delete(listener);
        return self;
      };
    },
  });

  const settle = () => {
    clearTimeout(timer);
    if (!held) return;
    const writes = held;
    held = null;
    for (const args of writes) write(...args);
    for (const listener of inkListeners) listener();
  };

  const onResize = () => {
    held ??= [];
    clearTimeout(timer);
    timer = setTimeout(settle, SETTLE_MS);
  };
  stdout.on('resize', onResize);

  const app = render(node, { ...options, stdout: proxy });

  const stop = () => {
    stdout.off('resize', onResize);
    settle();
  };
  return {
    ...app,
    unmount: (...args) => {
      stop();
      app.unmount(...args);
    },
    waitUntilExit: () => app.waitUntilExit().finally(stop),
  };
}
