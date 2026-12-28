/** The command line: which options exist, and what they mean for a run. */
import { Option } from 'commander';
import { getBackendChoices, getDatabaseChoices, getFrontendChoices } from './utils/stack.js';

const values = (choices) => choices.map((choice) => choice.value);
const FRONTENDS = values(getFrontendChoices());
const BACKENDS = values(getBackendChoices('nextjs')); // Next.js can have all of them
const DATABASES = values(getDatabaseChoices());
const LANGUAGES = { js: 'js', javascript: 'js', ts: 'ts', typescript: 'ts' };

/**
 * @param {import('commander').Command} program
 * @returns {import('commander').Command} the same program
 */
export function addOptions(program) {
  return program
    .argument('[project-name]', 'letters, numbers, - and _')
    .argument('[language]', 'js or ts')
    .option('--frontend <name>', FRONTENDS.join(', '))
    .option('--backend <name>', BACKENDS.join(', '))
    .option('--database <name>', DATABASES.join(', '))
    .option('--overwrite', 'replace the project folder if it already exists')
    .addOption(new Option('--coffee').hideHelp())
    .addOption(new Option('--tui').hideHelp()); // there is only one UI now; kept so old commands work
}

function pick(flag, value, allowed) {
  if (value === undefined) return undefined;
  const found = allowed.find((name) => name === value.trim().toLowerCase());
  if (!found) throw new Error(`${flag} can't be "${value}". Use one of: ${allowed.join(', ')}.`);
  return found;
}

/**
 * The answers given on the command line; the rest is undefined.
 * @param {string} [projectName]
 * @param {string} [language]
 * @param {object} [options] - commander's options
 * @throws {Error} for a value or combination that can never work
 */
export function toGiven(projectName, language, options = {}) {
  const frontend = pick('--frontend', options.frontend, FRONTENDS);
  const backend = pick('--backend', options.backend, BACKENDS);
  const database = pick('--database', options.database, DATABASES);

  if (frontend && backend && !values(getBackendChoices(frontend)).includes(backend)) {
    throw new Error(`--backend ${backend} does not work with --frontend ${frontend}.`);
  }
  if (backend && database && !values(getDatabaseChoices(backend)).includes(database)) {
    throw new Error(`--database ${database} does not work with --backend ${backend}.`);
  }
  if (language !== undefined && !LANGUAGES[language.trim().toLowerCase()]) {
    throw new Error(`The language can't be "${language}". Use js or ts.`);
  }

  return {
    projectName,
    language: LANGUAGES[language?.trim().toLowerCase()],
    frontend,
    backend,
    database,
    overwrite: options.overwrite,
  };
}

/** Can we ask questions here? Needs a keyboard and a screen, and nobody types in CI. */
export function isInteractive({ stdin = process.stdin, stdout = process.stdout, env = process.env } = {}) {
  const inCI = Boolean(env.CI) && env.CI !== 'false' && env.CI !== '0';
  return Boolean(stdin.isTTY && stdout.isTTY) && !inCI && env.TERM !== 'dumb';
}
