import chalk from 'chalk';
import ora from 'ora';
import { createReporter } from '../../engine/reporter.js';

const LOG_ICONS = {
  success: chalk.red('✔'),
  error: chalk.red('✖'),
  info: chalk.dim('›'),
};

// header: printed when the step starts. result: printed when it is done.
// Steps not listed here (finalize) only show their tasks.
const STEPS = {
  preflight: { header: 'Preflight Checks', result: 'Preflight' },
  folder: { result: 'Project Directory' },
  frontend: { header: 'Frontend Setup', result: 'Frontend Setup' },
  backend: { header: 'Backend Setup', result: 'Backend Setup' },
};

const QUIET_MS = 4000;
const MAX_OUTPUT_LENGTH = 96;

/**
 * Shows engine events as classic terminal output: a header and
 * result line per step, one spinner per task, one line per log or warning.
 * @param {{stream?: NodeJS.WritableStream, createSpinner?: typeof ora}} [options] - where and how spinners draw
 */
export function createClassicReporter({ stream = process.stderr, createSpinner = ora } = {}) {
  const tasks = new Map();

  const start = (taskId, message, slow) => {
    const spinner = createSpinner({ text: message, color: 'red', spinner: 'dots', indent: 2, stream }).start();
    const task = { spinner, lastOutputAt: Date.now(), timer: null };
    tasks.set(taskId, task);

    if (slow) {
      const startedAt = Date.now();
      task.timer = setInterval(() => {
        if (Date.now() - task.lastOutputAt < QUIET_MS) return;
        spinner.text = `${message} (${Math.floor((Date.now() - startedAt) / 1000)}s elapsed)`;
      }, QUIET_MS);
      task.timer.unref?.();
    }
  };

  const showOutput = (taskId, line) => {
    const task = tasks.get(taskId);
    if (!task) return;
    task.lastOutputAt = Date.now();
    if (isProgressLine(line)) task.spinner.text = truncate(line, MAX_OUTPUT_LENGTH);
  };

  const finish = (taskId, method, text) => {
    const task = tasks.get(taskId);
    if (!task) return;
    clearInterval(task.timer);
    task.spinner[method](text);
    tasks.delete(taskId);
  };

  return createReporter(({ type, step, message, level, taskId, slow }) => {
    switch (type) {
      case 'step:start':
        if (STEPS[step]?.header) printHeader(STEPS[step].header, message);
        break;
      case 'step:done':
        if (STEPS[step]) printResult(STEPS[step].result, message);
        break;
      case 'log':
        console.log(`  ${LOG_ICONS[level] ?? LOG_ICONS.info} ${chalk.dim(message)}`);
        break;
      case 'warn':
        console.log(`  ${chalk.red('⚠')} ${chalk.dim(message)}\n`);
        break;
      case 'task:start':
        start(taskId, message, slow);
        break;
      case 'task:update':
        if (tasks.has(taskId)) tasks.get(taskId).spinner.text = message;
        break;
      case 'task:output':
        showOutput(taskId, message);
        break;
      case 'task:done':
        finish(taskId, 'succeed', chalk.dim(message));
        break;
      case 'task:warn':
        finish(taskId, 'warn', chalk.red(message));
        break;
      case 'task:fail':
        finish(taskId, 'fail', chalk.red(message));
        break;
    }
  });
}

function printHeader(title, detail) {
  const text = detail ? `${title} ${chalk.dim(`· ${detail}`)}` : title;
  console.log(`\n  ${chalk.gray('▸')} ${chalk.white.bold(text)}`);
  console.log(chalk.dim(`  ${'─'.repeat(text.length + 2)}`));
}

function printResult(label, detail) {
  console.log(`  ${chalk.red('✔')} ${chalk.bold(label)}${detail ? ` ${chalk.dim('·')} ${chalk.dim(detail)}` : ''}`);
}

/** Tool output worth showing next to the spinner. */
function isProgressLine(line) {
  if (/^npm (warn|notice|http)/i.test(line)) return false;
  if (/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/.test(line)) return false;
  return /(create|creating|download|fetch|install|resolve|template|scaffold|success|done|complete|added|dependencies|error|fail)/i.test(line);
}

function truncate(text, maxLength) {
  return text.length <= maxLength ? text : `${text.slice(0, maxLength - 3)}...`;
}
