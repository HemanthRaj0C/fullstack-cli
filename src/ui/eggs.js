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
