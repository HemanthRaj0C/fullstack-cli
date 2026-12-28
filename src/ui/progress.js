/**
 * Turns the engine's events into what a screen shows: finished lines, and what
 * is running now. No drawing here.
 */

const LABELS = {
  preflight: 'Preflight',
  folder: 'Folder',
  frontend: 'Frontend',
  backend: 'Backend',
  finalize: 'Finish',
};
const OUTPUT_LINES = 3;

/**
 * @typedef {{status: 'done'|'warning'|'failed', label: string, detail: string}} Line
 * @typedef {{step: string, startedAt: number, task: string|null, lastDone: string, output: string[], warnings: string[]}} Current
 * @type {{lines: Line[], current: Current | null, cleaning: {task: string, startedAt: number} | null, stopping: boolean}}
 */
export const initialProgress = { lines: [], current: null, cleaning: null, stopping: false };

/**
 * @param {typeof initialProgress} state
 * @param {object} event - an engine event (see engine/reporter.js) plus `at`,
 *   the time in ms; or { type: 'stopping' } when the user cancelled, or
 *   { type: 'reset' } before another run
 */
export function updateProgress(state, event) {
  const { type, step, message } = event;
  if (type === 'reset') return initialProgress;
  if (type === 'stopping') return { ...state, stopping: true };
  // From here on, things fail because they were stopped. That is not news.
  if (state.stopping) return state;

  const { current } = state;
  // A task outside any step: cleaning up after the last one
  if (step === null && type.startsWith('task:')) {
    return { ...state, cleaning: type === 'task:start' ? { task: message, startedAt: event.at } : null };
  }
  const change = (changes) => (current ? { ...state, current: { ...current, ...changes } } : state);
  const finish = (lines) => ({ ...state, lines: [...state.lines, ...lines], current: null });
  const label = LABELS[step] ?? LABELS.folder;

  switch (type) {
    case 'step:start':
      return { ...state, current: { step, startedAt: event.at, task: null, lastDone: '', output: [], warnings: [] } };
    case 'step:done': {
      const warnings = current?.warnings ?? [];
      if (warnings.length > 0) return finish(warnings.map((detail) => ({ status: 'warning', label, detail })));
      if (step === 'folder') return finish([]);
      return finish([{ status: 'done', label, detail: message || current?.lastDone || '' }]);
    }
    case 'step:fail':
      return finish([{ status: 'failed', label, detail: 'failed' }]);
    case 'warn':
    case 'task:warn':
      if (!current) return finish([{ status: 'warning', label, detail: message }]);
      return change({ warnings: [...current.warnings, message] });
    case 'task:start':
      return change({ task: message, output: [] });
    case 'task:update':
      return change({ task: message });
    case 'task:done':
      return change({ lastDone: message });
    case 'task:output': {
      const line = cleanOutput(message);
      return line ? change({ output: [...current.output, line].slice(-OUTPUT_LINES) }) : state;
    }
    default:
      return state;
  }
}

/** One printable line of a tool's output, or '' when it is not worth showing. */
function cleanOutput(line) {
  const plain = line
    .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '') // window titles and links
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '') // colours and cursor moves
    .replace(/[\x00-\x1f\x7f-\x9f]/g, '')
    .trim();
  if (/^npm (warn|notice|http)/i.test(plain)) return '';
  if (/^[\u2800-\u28ff]/.test(plain)) return ''; // a frame of the tool's own spinner
  return /[\p{L}\p{N}]/u.test(plain) ? plain : '';
}
