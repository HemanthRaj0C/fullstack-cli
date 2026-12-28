import chalk from 'chalk';
import ora from 'ora';
import { createReporter } from '../../engine/reporter.js';

const LOG_ICONS = {
  success: chalk.red('✔'),
  error: chalk.red('✖'),
  info: chalk.dim('›'),
};

/**
 * Shows engine events as classic terminal output: one spinner per task, one
 * line per log or warning.
 * @param {{stream?: NodeJS.WritableStream}} [options] - where spinners draw (default stderr)
 */
export function createClassicReporter({ stream = process.stderr } = {}) {
  const spinners = new Map();

  const finish = (taskId, method, text) => {
    spinners.get(taskId)?.[method](text);
    spinners.delete(taskId);
  };

  return createReporter(({ type, message, level, taskId }) => {
    switch (type) {
      case 'log':
        console.log(`  ${LOG_ICONS[level] ?? LOG_ICONS.info} ${chalk.dim(message)}`);
        break;
      case 'warn':
        console.log(`  ${chalk.red('⚠')} ${chalk.dim(message)}\n`);
        break;
      case 'task:start':
        spinners.set(taskId, ora({ text: message, color: 'red', spinner: 'dots', indent: 2, stream }).start());
        break;
      case 'task:update': {
        const spinner = spinners.get(taskId);
        if (spinner) spinner.text = message;
        break;
      }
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
