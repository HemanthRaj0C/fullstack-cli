/**
 * Easter eggs: when each one shows up. Their texts are in ink/theme.js.
 * They must never slow a run down, block a key or change the project, and only
 * the interactive UI uses them (not ui/plain.js).
 */
import { spinner, text } from './ink/theme.js';

/** @param {string} [name] @returns {string | null} something to say about a project name */
export function nameRemark(name = '') {
  const key = name.toLowerCase().replace(/[-_]/g, '');
  return Object.hasOwn(text.eggs.names, key) ? text.eggs.names[key] : null;
}

/** @param {Date} [now] @returns {string | null} a line for people still up between 2 and 5 am */
export function nightRemark(now) {
  const hour = now?.getHours();
  return hour >= 2 && hour < 5 ? text.eggs.night : null;
}

/** @param {Date} [now] @returns {boolean} December: snow around the welcome box */
export function isSnowing(now) {
  return now?.getMonth() === 11;
}

/**
 * A row of flakes, blown to the right. What leaves at the end comes back in front.
 * @param {string} row
 * @param {number} steps
 * @returns {string}
 */
export function drift(row, steps) {
  const at = row.length - (steps % row.length);
  return row.slice(at) + row.slice(0, at);
}

/**
 * The spinner word for a step, moving on during long ones.
 * @param {number} first - index of the step's first word
 * @param {number} elapsedMs - how long the step has been running
 * @returns {string}
 */
export function spinnerVerb(first, elapsedMs) {
  const { verbs, verbMs } = spinner;
  return verbs[(first + Math.floor(elapsedMs / verbMs)) % verbs.length];
}

/** @param {number | null} [count] - finished projects so far @returns {string | null} thanks for the 10th one */
export function thankYou(count) {
  return count === 10 ? text.eggs.tenth : null;
}

const KONAMI = 'up up down down left right left right b a';

/**
 * Watches for the Konami code. Call the result with every key, in order.
 * @returns {(input: string, key: object) => boolean} true when this key completed the code
 */
export function konamiDetector() {
  let last = [];
  return (input, key) => {
    const arrow = ['up', 'down', 'left', 'right'].find((name) => key[`${name}Arrow`]);
    // Fast typing can arrive in one piece, and with the enter that ended it
    const letters = key.ctrl || key.meta ? [] : [...input.toLowerCase().replace(/\r$/, '')];
    const pressed = arrow ? [arrow] : letters;
    last = [...last, ...(pressed.length ? pressed : ['other'])].slice(-10);
    if (last.join(' ') !== KONAMI) return false;
    last = [];
    return true;
  };
}
