/**
 * How the engine tells a UI what is happening, without knowing which UI it is.
 *
 * Every event is a plain object: { type, step, message, ... }
 *   step:start | step:done | step:fail   a main step ('preflight', 'frontend', ...)
 *   log                                  extra field: level ('info' | 'success' | 'error')
 *   warn                                 something the user should know; the run continues
 *   task:start | task:update | task:done | task:warn | task:fail
 *                                        smaller work inside a step; extra field: taskId
 *                                        (task:start may have slow: true, see task())
 *   task:output                          one line printed by the tool a task runs, unfiltered
 *
 * `step` is the step that was running when the log/warn/task began, or null.
 * A task without a step is cleaning up after the last one.
 */

/**
 * @param {(event: object) => void} [onEvent] - receives every event, in order
 */
export function createReporter(onEvent = () => {}) {
  let currentStep = null;
  let lastTaskId = 0;

  return {
    stepStart(step, message = '') {
      currentStep = step;
      onEvent({ type: 'step:start', step, message });
    },
    stepDone(step, message = '') {
      currentStep = null;
      onEvent({ type: 'step:done', step, message });
    },
    stepFail(step, message = '') {
      currentStep = null;
      onEvent({ type: 'step:fail', step, message });
    },
    log(message, level = 'info') {
      onEvent({ type: 'log', step: currentStep, message, level });
    },
    warn(message) {
      onEvent({ type: 'warn', step: currentStep, message });
    },

    /**
     * Start a task. Once it is done, warned or failed, later calls are ignored.
     * @param {string} message
     * @param {{slow?: boolean}} [options] - slow: may be quiet for minutes, so a UI should show it is alive
     */
    task(message, { slow = false } = {}) {
      const taskId = ++lastTaskId;
      const step = currentStep;
      let finished = false;

      const send = (type, text) => {
        if (!finished) onEvent({ type, step, message: text, taskId });
      };
      const finish = (type, text) => {
        send(type, text);
        finished = true;
      };

      onEvent({ type: 'task:start', step, message, taskId, ...(slow && { slow }) });
      return {
        output: (line) => send('task:output', line),
        update: (text) => send('task:update', text),
        done: (text = message) => finish('task:done', text),
        warn: (text = message) => finish('task:warn', text),
        fail: (text = message) => finish('task:fail', text),
      };
    },
  };
}

/** Discards everything. The default when no UI is attached. */
export const silentReporter = createReporter();

/** Keeps every event in an array, for tests. */
export function createRecordingReporter() {
  const events = [];
  return { reporter: createReporter((event) => events.push(event)), events };
}
