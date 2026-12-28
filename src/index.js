import { Command } from 'commander';
import { addOptions, isInteractive, toGiven } from './cliOptions.js';
import { makeCoffee, runProject } from './runProject.js';
import { VERSION } from './utils/meta.js';

const program = addOptions(new Command('create-fs-cli'))
  .description('Create a full-stack app: a frontend, a backend and a database.')
  .version(VERSION)
  .allowExcessArguments(false)
  .showHelpAfterError('See: create-fs-cli --help')
  .addHelpText('after', `
Run it without options and it asks you everything.
In CI or a pipe it can't ask, so give it every option.

Examples:
  npx create-fs-cli@latest
  npx create-fs-cli@latest my-app ts
  npx create-fs-cli@latest my-app ts --frontend nextjs --backend nextjs-api
  npx create-fs-cli@latest my-app js --frontend react-vite --backend express
`)
  .action(async (projectName, language, options) => {
    if (options.coffee && isInteractive()) {
      await makeCoffee();
      return;
    }

    let given;
    try {
      given = toGiven(projectName, language, options);
    } catch (error) {
      program.error(`error: ${error.message}`);
    }
    process.exitCode = await runProject({ given });
  });

try {
  await program.parseAsync();
} catch (error) {
  console.error(`\nSomething went wrong that should not have: ${error.stack ?? error}\n\nPlease report it: https://github.com/HemanthRaj0C/fullstack-cli/issues`);
  process.exit(1);
}
