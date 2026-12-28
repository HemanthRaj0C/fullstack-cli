/** EPIPE: the reader of a pipe is gone. The others: the terminal window was closed. */
const CLOSED = ['EPIPE', 'EIO', 'ENXIO'];

/**
 * Without this, Node crashes on the first write after the terminal or pipe was
 * closed. Stays on until the program ends, because the cleanup writes too.
 * @param {import('node:stream').Stream[]} streams
 * @param {() => void} [onClosed]
 */
export function surviveClosedOutput(streams, onClosed = () => {}) {
  for (const stream of streams) {
    stream.on('error', (error) => {
      if (!CLOSED.includes(error.code)) throw error;
      onClosed();
    });
  }
}
