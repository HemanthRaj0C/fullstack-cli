/**
 * Try the new UI while it is being built: npm run dev:new -- [name] [js|ts]
 * Projects are created in a "fs-cli-try" folder inside the system temp folder.
 * Goes away once create-fs-cli itself opens the new UI.
 */
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import { runUI } from '../src/ui/ink/run.jsx';

if (!process.stdin.isTTY) {
  console.error('dev:new needs a terminal with a keyboard.');
  process.exit(1);
}
const cwd = path.join(os.tmpdir(), 'fs-cli-try');
await fs.ensureDir(cwd);
const [projectName, language] = process.argv.slice(2);
const result = await runUI({ given: { projectName, language }, cwd });
if (result.status === 'interrupted') process.exit(result.exitCode);
if (result.status === 'failed') {
  console.error(`\n${result.error.message}`);
  process.exit(1);
}
console.log(`\nCreated in ${path.join(cwd, result.answers.projectName)}`);
