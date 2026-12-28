/**
 * Turns an engine error into something readable. npm alone can print 40 lines
 * for "no internet", and a scaffold that is tried twice prints them twice.
 */
const MAX_LINES = 6;

const REASONS = [
  [/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|ECONNRESET|Could not resolve host|Failed to connect to|Could not connect to server/,
    'Could not reach the internet. Check your connection or proxy, then try again.'],
  [/EBADENGINE/, `A package needs a newer Node.js than yours (${process.versions.node}).`],
  [/ENOSPC/, 'The disk is full. Free some space, then try again.'],
  [/\b(EACCES|EPERM)\b/, 'No permission to write here. Try another folder.'],
];

// Lines that never help the user: stack traces, dumped objects, npm boilerplate
const NOISE = [
  /^(npm error\s+)?at .+[:)]\d*/,
  /^npm error\s*[}{]?$/,
  /^npm error\s+(errno|syscall|address|port|type|code):/,
  /^npm error (errno|syscall) /,
  /A complete log of this run/,
  /^npm (warn|notice)/i,
];

/**
 * @param {string} message
 * @returns {{reason: string | null, details: string[]}} reason: in plain words,
 *   when we recognise the problem. details: the lines worth reading.
 */
export function explainError(message) {
  const reason = REASONS.find(([pattern]) => pattern.test(message))?.[1] ?? null;

  const lines = message
    .split('\n')
    // "Vite setup failed: npx <long command> -> Command failed…: npx <long command>"
    .map((line) => line.replace(/^([^:]+: )?npx .+? -> /, '$1').replace(/(Command failed with exit code \d+): .+/, '$1').trim())
    .filter((line) => line && !NOISE.some((pattern) => pattern.test(line)));

  return { reason, details: [...new Set(lines)].slice(0, MAX_LINES) };
}
