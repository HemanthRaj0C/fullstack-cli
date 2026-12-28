/**
 * Lets Node run .jsx files directly, for tests and the UI preview:
 *   node --import ./scripts/jsx.js file.jsx
 * The published CLI does not use this; scripts/build.js compiles it.
 *
 * Uses register(), not the newer registerHooks(): that one breaks loading
 * React on Node 22.16.
 */
import { register } from 'node:module';

register('./jsx-hooks.js', import.meta.url);
