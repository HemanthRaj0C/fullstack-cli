/**
 * Easter eggs: when each one shows up. Their texts are in ink/theme.js.
 * They must never slow a run down, block a key or change the project, and only
 * the interactive UI uses them (not ui/plain.js).
 */
import { text } from './ink/theme.js';

/** @param {string} [name] @returns {string | null} something to say about a project name */
export function nameRemark(name = '') {
  const key = name.toLowerCase().replace(/[-_]/g, '');
  return Object.hasOwn(text.eggs.names, key) ? text.eggs.names[key] : null;
}
