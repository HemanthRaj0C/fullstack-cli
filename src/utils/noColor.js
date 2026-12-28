/**
 * Respect NO_COLOR (https://no-color.org). chalk, and so Ink, only looks at
 * FORCE_COLOR, once, while it loads. Call this before loading them.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {() => void} undo, for after loading: npx and npm inherit the
 *   environment, and Node prints a warning when both variables are set
 */
export function disableColorIfAsked(env = process.env) {
  if (!env.NO_COLOR || env.FORCE_COLOR !== undefined) return () => {};
  env.FORCE_COLOR = '0';
  return () => {
    delete env.FORCE_COLOR;
  };
}
