#!/usr/bin/env node
// The installed command. Checks the Node version before loading anything else:
// on an old Node, the dependencies would crash with an unreadable error first.
import { getNodeVersionError } from './utils/nodeVersion.js';
import { hideJsonWarning } from './utils/nodeWarnings.js';

const error = getNodeVersionError(process.versions.node);
if (error) {
  console.error(`\n${error}\n`);
  process.exit(1);
} else {
  hideJsonWarning();
  import('./index.js');
}
