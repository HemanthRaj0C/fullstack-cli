import inquirer from 'inquirer';
import chalk from 'chalk';
import boxen from 'boxen';
import path from 'path';
import fs from 'fs-extra';
import { generateProject } from '../engine/generateProject.js';
import { showSuccessMessage } from '../utils/messages.js';
import {
  PROJECT_NAME_ALLOWED_TEXT,
  PROJECT_NAME_MAX_LENGTH,
  resolveProjectNameInput,
  validateProjectName
} from '../utils/projectName.js';
import { restoreTerminalState } from '../utils/terminal.js';
import {
  getFrontendChoices,
  getLanguageChoices,
  getBackendChoices,
  getDatabaseChoices,
  normalizeStackSelection
} from '../utils/stack.js';
import { displayName } from '../utils/meta.js';
import { createClassicReporter } from '../ui/classic/reporter.js';

// ─── Theme constants ─────────────────────────────────────────
const ICONS = {
  step:    '◆',
  done:    '✔',
  fail:    '✖',
  warn:    '⚠',
  arrow:   '▸',
  pointer: '❯',
  dot:     '·',
};

export async function createProject(projectName, options = {}) {
  let overwriteConfirmed = false;

  try {
    // ─── Step 1: Gather info ───────────────────────────────
    console.log(`\n  ${chalk.red('▸')} ${chalk.white.bold('Configure Your Stack')}`);
    console.log(chalk.dim(`  ${'─'.repeat(22)}`));

    let providedProjectName = projectName || options.answers?.projectName;
    
    // Build project name prompt
    if (!providedProjectName) {
      const namePrompt = await inquirer.prompt([
        {
          type: 'input',
          name: 'projectName',
          message: chalk.white('Project name') + chalk.dim(' ·'),
          prefix: chalk.red(ICONS.pointer),
          default: 'my-fullstack-app',
          validate: (input) => {
            const result = validateProjectName(input);
            if (!result.valid) {
              const suggestion = result.suggestion ? ` Try: ${result.suggestion}` : '';
              return chalk.red(`${result.reason}${suggestion}`);
            }
            return true;
          },
          transformer: (input) => chalk.white(input),
        }
      ]);
      providedProjectName = namePrompt.projectName;
    }

    const projectNameResolution = resolveProjectNameInput(providedProjectName, {
      autoSanitize: Boolean(projectName)
    });

    if (!projectNameResolution.ok) {
      const suggestion = projectNameResolution.suggestion
        ? ` Suggested: ${chalk.white.bold(projectNameResolution.suggestion)}`
        : '';
      throw new Error(
        `${projectNameResolution.reason} Allowed: ${PROJECT_NAME_ALLOWED_TEXT}. Max length: ${PROJECT_NAME_MAX_LENGTH}.${suggestion}`
      );
    }

    if (projectNameResolution.wasSanitized) {
      console.log(
        `  ${chalk.red(ICONS.warn)} ${chalk.bold('Name sanitized')} ${chalk.dim(ICONS.dot)} ${chalk.dim(projectNameResolution.original)} ${chalk.dim('->')} ${chalk.white.bold(projectNameResolution.value)}`
      );
    }

    providedProjectName = projectNameResolution.value;
    
    // Directory check IMMEDIATELY after knowing project name
    const projectPath = path.join(process.cwd(), providedProjectName);
    
    if (await fs.pathExists(projectPath)) {

      let overwrite = false;
      if (typeof options.overwrite === 'boolean') {
        overwrite = options.overwrite;
      } else {
        const overwriteAnswer = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'overwrite',
            prefix: chalk.red(ICONS.warn),
            message: `Directory ${chalk.bold(providedProjectName)} already exists. Overwrite?`,
            default: false
          }
        ]);
        overwrite = overwriteAnswer.overwrite;
      }
      
      if (!overwrite) {
        const abortError = new Error('Aborted by user.');
        abortError.code = 'ABORTED';
        throw abortError;
      }
      // Nothing is deleted yet: generateProject moves the folder aside and
      // only removes it once generation succeeds.
      overwriteConfirmed = true;
    }
    
    // Now prompt for the stack choices
    const prompts = [
      {
        type: 'list',
        name: 'frontend',
        message: chalk.white('Frontend framework') + chalk.dim(' ·'),
        prefix: chalk.red(ICONS.pointer),
        choices: getFrontendChoices().map(c => ({
          ...c,
          name: `${chalk.white(c.name)}`,
        })),
      },
      {
        type: 'list',
        name: 'language',
        message: chalk.white('Frontend language') + chalk.dim(' ·'),
        prefix: chalk.red(ICONS.pointer),
        choices: (currentAnswers) => getLanguageChoices(currentAnswers.frontend).map(c => ({
          ...c,
          name: `${chalk.white(c.name)}`,
        })),
      },
      {
        type: 'list',
        name: 'backend',
        message: chalk.white('Backend framework') + chalk.dim(' ·'),
        prefix: chalk.red(ICONS.pointer),
        choices: (currentAnswers) => getBackendChoices(currentAnswers.frontend).map(c => ({
          ...c,
          name: `${chalk.white(c.name)}`,
        })),
      },
      {
        type: 'list',
        name: 'database',
        message: chalk.white('Database') + chalk.dim(' ·'),
        prefix: chalk.red(ICONS.pointer),
        choices: (currentAnswers) => getDatabaseChoices(currentAnswers.backend).map(c => ({
          ...c,
          name: `${chalk.white(c.name)}`,
        })),
      }
    ];

    const presetAnswers = options.answers ? { ...options.answers } : {};
    const stackAnswers = { ...presetAnswers };
    let askedAnyPrompt = false;

    for (const prompt of prompts) {
      const existingValue = stackAnswers[prompt.name];
      if (existingValue !== undefined && existingValue !== null && existingValue !== '') {
        continue;
      }

      const promptConfig = { ...prompt };
      if (typeof promptConfig.choices === 'function') {
        promptConfig.choices = promptConfig.choices(stackAnswers);
      }

      const answer = await inquirer.prompt([promptConfig]);
      Object.assign(stackAnswers, answer);
      askedAnyPrompt = true;
    }

    const answers = { ...stackAnswers, projectName: providedProjectName };

    if (askedAnyPrompt) {
      console.log(); // Add spacing after prompts
    }

    const { normalized, warnings } = normalizeStackSelection(answers);
    Object.assign(answers, normalized);

    for (const warning of warnings) {
      console.log(`  ${chalk.red(ICONS.warn)} ${chalk.bold('Warning')} ${chalk.dim(ICONS.dot + ' ' + warning)}`);
    }

    // ─── Stack summary ─────────────────────────────────────
    const dn = displayName;

    const summaryLines = [
      `${chalk.white.bold(answers.projectName)}`,
      '',
      `${chalk.dim('├─')} Frontend   ${chalk.red(dn(answers.frontend))}`,
      `${chalk.dim('├─')} Language   ${chalk.red(dn(answers.language))}`,
      `${chalk.dim('├─')} Backend    ${chalk.red(dn(answers.backend))}`,
      `${chalk.dim('└─')} Database   ${chalk.red(dn(answers.database))}`,
    ];

    console.log(
      boxen(summaryLines.join('\n'), {
        padding: { top: 0, bottom: 0, left: 2, right: 3 },
        margin: { top: 0, bottom: 0, left: 1, right: 0 },
        borderStyle: 'round',
        borderColor: 'gray',
        title: chalk.dim(' Stack Summary '),
        titleAlignment: 'left',
      })
    );

    // ─── Step 2: Generate ──────────────────────────────────
    await generateProject(answers, {
      projectPath,
      overwrite: overwriteConfirmed,
      reporter: createClassicReporter(),
    });

    // ─── Step 3: Success ───────────────────────────────────
    console.log(); // Empty line before success message
    showSuccessMessage(answers);

  } catch (error) {
    printCleanup(error);

    // Inquirer throws ExitPromptError on Ctrl+C; map it to interrupt semantics.
    if (error?.name === 'ExitPromptError') {
      restoreTerminalState();

      if (options.noExit) {
        throw error;
      }

      console.log(`\n  ${chalk.dim('Interrupted. Exiting...')}\n`);
      process.exit(130);
    }

    console.error(`\n  ${chalk.red(ICONS.fail)} ${chalk.bold('Error')} ${chalk.dim(ICONS.dot)} ${error.message}\n`);

    if (options.noExit) {
      throw error;
    }

    restoreTerminalState();

    process.exit(1);
  }
}

/** After a failed generation, say what happened to the project folder. */
function printCleanup({ cleanup, cleanupError, backupPath }) {
  const message = {
    restored: 'Restored your original folder.',
    'restore-failed': `Could not restore your original folder: ${cleanupError?.message}. It is saved at ${backupPath}`,
    removed: 'Removed partially generated project directory after failure.',
    'cleanup-failed': `Could not clean partial project: ${cleanupError?.message}`,
  }[cleanup];
  if (message) console.log(`  ${chalk.red(ICONS.warn)} ${chalk.dim(message)}`);
}
