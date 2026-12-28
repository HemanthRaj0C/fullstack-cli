import { createReporter } from '../../engine/reporter.js';

/**
 * Shows engine events in the fullscreen progress screen's log panels.
 * @param {{addLog: (message: string, type: string, panel: string) => void}} progressUI
 */
export function createBlessedReporter(progressUI) {
  return createReporter(({ type, step, message, level }) => {
    const panel = step === 'backend' ? 'backend' : 'frontend';
    switch (type) {
      case 'log':
        progressUI.addLog(message, level, panel);
        break;
      case 'task:start':
      case 'task:update':
        progressUI.addLog(message, 'info', panel);
        break;
      case 'task:output':
        if (isMeaningfulLine(message)) progressUI.addLog(message, 'info', panel);
        break;
      case 'task:done':
        progressUI.addLog(message, 'success', panel);
        break;
      case 'warn':
      case 'task:warn':
        progressUI.addLog(message, 'warning', panel);
        break;
      // task:fail is not logged: the error itself follows, with the reason.
    }
  });
}

/** Every line stays in the log, so only keep the ones that say something happened. */
function isMeaningfulLine(line) {
  if (/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/.test(line)) return false;
  if (/^npm (warn|notice)/i.test(line)) return false;
  return /error|creating|success|done|installed|complete/i.test(line);
}
