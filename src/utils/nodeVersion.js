// Keep in sync with "engines" in package.json
const MIN_NODE_MAJOR = 22;

/**
 * @param {string} version - e.g. process.versions.node
 * @returns {string | null} what to tell the user, or null if the version is fine
 */
export function getNodeVersionError(version) {
  if (Number(version.split('.')[0]) >= MIN_NODE_MAJOR) return null;
  return `create-fs-cli needs Node.js ${MIN_NODE_MAJOR} or newer. You have ${version}.\nUpgrade at https://nodejs.org and run the command again.`;
}

/**
 * Frontends whose packages refuse to install on some Node versions we support.
 * npm would only say so minutes later, after part of the project was created.
 */
const FRONTEND_MIN_NODE = {
  svelte: { name: 'SvelteKit', major: 22, minor: 17 }, // "engines" of @sveltejs/kit 3.7
};

/**
 * @param {string} frontend
 * @param {string} version - e.g. process.versions.node
 * @returns {string | null} what to tell the user, or null if the version is fine
 */
export function getFrontendNodeError(frontend, version) {
  const needed = FRONTEND_MIN_NODE[frontend];
  if (!needed) return null;
  const [major, minor] = version.split('.').map(Number);
  if (major > needed.major || (major === needed.major && minor >= needed.minor)) return null;
  return `${needed.name} needs Node.js ${needed.major}.${needed.minor} or newer. You have ${version}. Upgrade Node.js, or pick another frontend.`;
}
