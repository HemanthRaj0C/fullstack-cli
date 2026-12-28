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
