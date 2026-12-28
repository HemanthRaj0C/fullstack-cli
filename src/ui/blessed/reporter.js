import { createReporter } from '../../engine/reporter.js';

// start/done: log lines for the step. Steps not listed here have no timeline entry.
const STEPS = {
  preflight: { start: 'Checking prerequisites...', done: 'All prerequisites available', failed: 'Preflight failed' },
  frontend: { done: 'Frontend setup complete', failed: 'Frontend setup failed' },
  backend: { done: 'Backend setup complete', failed: 'Backend setup failed' },
  finalize: { start: 'Finishing up...', failed: 'Final setup failed' },
};

/**
 * Shows engine events in the fullscreen progress screen: the step timeline and
 * the two log panels.
 * @param {{addLog: (message: string, type: string, panel: string) => void, updateStep: (step: string, status: string) => void}} progressUI
 * @returns a reporter with an extra `warnings` array, for the completion screen
 */
export function createBlessedReporter(progressUI) {
  const warnings = [];

  const reporter = createReporter(({ type, step, message, level }) => {
    const panel = step === 'backend' || step === 'finalize' ? 'backend' : 'frontend';
    const labels = STEPS[step];
    switch (type) {
      case 'step:start':
        if (!labels) break;
        progressUI.updateStep(step, 'running');
        if (labels.start) progressUI.addLog(labels.start, 'info', panel);
        break;
      case 'step:done':
        if (!labels) break;
        if (labels.done) progressUI.addLog(message ? `${labels.done}: ${message}` : labels.done, 'success', panel);
        progressUI.updateStep(step, 'done');
        break;
      case 'step:fail':
        progressUI.addLog(labels ? `${labels.failed}: ${message}` : message, 'error', panel);
        if (labels) progressUI.updateStep(step, 'failed');
        break;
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
        warnings.push(message);
        progressUI.addLog(message, 'warning', panel);
        break;
      // task:fail is not logged: the error itself follows, with the reason.
    }
  });

  return { ...reporter, warnings };
}

/** Every line stays in the log, so only keep the ones that say something happened. */
function isMeaningfulLine(line) {
  if (/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/.test(line)) return false;
  if (/^npm (warn|notice)/i.test(line)) return false;
  return /error|creating|success|done|installed|complete/i.test(line);
}
