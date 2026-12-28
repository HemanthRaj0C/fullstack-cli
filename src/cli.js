#!/usr/bin/env node
// The installed command. Checks the Node version before loading anything else:
// on an old Node, the dependencies would crash with an unreadable error first.
import { getNodeVersionError } from './utils/nodeVersion.js';
import { disableColorIfAsked } from './utils/noColor.js';

const error = getNodeVersionError(process.versions.node);
if (error) {
  console.error(`\n${error}\n`);
  process.exit(1);
} else {
  const restoreEnv = disableColorIfAsked();
  import('./index.js').then(restoreEnv);
}
