/**
 * Try the new UI while it is being built: npm run dev:new -- [name] [js|ts] [flags]
 * Projects are created in a "fs-cli-try" folder inside the system temp folder.
 * Goes away once create-fs-cli itself opens the new UI.
 */
import os from 'node:os';
import path from 'node:path';
import { Command } from 'commander';
import fs from 'fs-extra';
import { addOptions, toGiven } from '../src/cliOptions.js';
import { runProject } from '../src/runProject.js';

const cwd = path.join(os.tmpdir(), 'fs-cli-try');
await fs.ensureDir(cwd);
const program = addOptions(new Command('dev:new'));
program.action(async (name, language, options) => {
  let given;
  try {
    given = toGiven(name, language, options);
  } catch (error) {
    program.error(error.message);
  }
  process.exitCode = await runProject({ given, cwd });
  if (process.exitCode === 0) console.log(`\n(dev:new) Created in ${cwd}`);
});
await program.parseAsync();
