import inquirer from 'inquirer';
import chalk from 'chalk';
import ora from 'ora';
import gradient from 'gradient-string';
import boxen from 'boxen';
import path from 'path';
import fs from 'fs-extra';
import { generateFrontend } from '../generators/frontend.js';
import { generateBackend } from '../generators/backend.js';
import { removeNestedGit, writeRootFiles, initGit } from '../generators/finalize.js';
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
import { runPreflightChecks } from '../utils/preflight.js';
import { displayName } from '../utils/meta.js';
import { createClassicReporter } from '../ui/classic/reporter.js';
import { backupExisting, restoreBackup, discardBackup } from '../utils/safeOverwrite.js';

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

const btopGradient = gradient(['#ff3333', '#cc0000']);

// Styled section header
function sectionHeader(title) {
  console.log(`\n  ${chalk.gray('▸')} ${chalk.white.bold(title)}`);
  console.log(chalk.dim(`  ${'─'.repeat(title.length + 2)}`));
}

// Create a sub-step spinner
function createSpinner(text) {
  return ora({
    text: chalk.dim(text),
    color: 'red',
    spinner: 'dots',
    indent: 2,
  });
}

// Step result (after spinner succeeds)
function stepResult(label, detail = '') {
  const detailStr = detail ? ` ${chalk.dim(ICONS.dot)} ${chalk.dim(detail)}` : '';
  console.log(`  ${chalk.red(ICONS.done)} ${chalk.bold(label)}${detailStr}`);
}

export async function createProject(projectName, options = {}) {
  let projectPath;
  let projectCreated = false;
  let overwriteConfirmed = false;
  let backupPath = null;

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
    projectPath = path.join(process.cwd(), providedProjectName);
    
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
      // Nothing is deleted yet: the folder is moved aside after preflight,
      // and only removed once generation succeeds.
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

    // ─── Step 2: Preflight ─────────────────────────────────
    sectionHeader('Preflight Checks');
    await runPreflightChecks(answers);
    stepResult('Preflight', 'required tools detected');

    // Move the existing folder aside (restored automatically on failure or Ctrl+C)
    if (overwriteConfirmed) {
      backupPath = await backupExisting(projectPath);
    }

    // Create project directory
    await fs.ensureDir(projectPath);
    projectCreated = true;
    stepResult('Project Directory', answers.projectName);

    const reporter = createClassicReporter();

    // ─── Step 3: Frontend ──────────────────────────────────
    sectionHeader(`Frontend Setup ${chalk.dim('· ' + dn(answers.frontend) + ' (' + dn(answers.language) + ')')}`);
    console.log(`  ${chalk.dim('›')} ${chalk.dim('Setting up')} ${chalk.white(answers.frontend)} ${chalk.dim(`(${dn(answers.language)})`)}`);
    reporter.stepStart('frontend');
    await generateFrontend(answers, projectPath, reporter);
    reporter.stepDone('frontend');
    stepResult('Frontend Setup', `${dn(answers.frontend)} (${dn(answers.language)}) ready`);

    // ─── Step 4: Backend ───────────────────────────────────
    if (answers.backend !== 'nextjs-api') {
      sectionHeader(`Backend Setup ${chalk.dim('· ' + dn(answers.backend))}`);
      console.log(`  ${chalk.dim('›')} ${chalk.dim('Setting up')} ${chalk.white(answers.backend)}`);
      reporter.stepStart('backend');
      await generateBackend(answers, projectPath, reporter);
      reporter.stepDone('backend');
      stepResult('Backend Setup', `${dn(answers.backend)} ready`);
    } else {
      stepResult('Backend Setup', 'integrated with Next.js');
    }

    // ─── Step 5: Cleanup ───────────────────────────────────
    await cleanupProject(projectPath);

    // ─── Step 6: Root files ────────────────────────────────
    await writeRootFiles(answers, projectPath);

    // ─── Step 7: Git ───────────────────────────────────────
    await initializeGit(projectPath);

    // Generation succeeded: the old folder is no longer needed
    // Clear backupPath first so a failed delete can never reach the failure
    // path (which would remove the finished project).
    if (backupPath) {
      const oldCopy = backupPath;
      backupPath = null;
      const discarded = await discardBackup(oldCopy);
      if (!discarded.ok) {
        console.log(`  ${chalk.red('⚠')} ${chalk.dim(discarded.message)}`);
      }
    }

    // ─── Step 8: Success ───────────────────────────────────
    console.log(); // Empty line before success message
    showSuccessMessage(answers);

  } catch (error) {
    if (backupPath) {
      await restoreOriginalProject(projectPath, backupPath);
    } else if (projectCreated && projectPath) {
      await cleanupFailedProject(projectPath);
    }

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

async function restoreOriginalProject(projectPath, backupPath) {
  try {
    await restoreBackup(projectPath, backupPath);
    console.log(`  ${chalk.red(ICONS.warn)} ${chalk.dim('Restored your original folder.')}`);
  } catch (error) {
    console.log(`  ${chalk.red(ICONS.warn)} ${chalk.dim(`Could not restore your original folder: ${error.message}. It is saved at ${backupPath}`)}`);
  }
}

async function cleanupFailedProject(projectPath) {
  try {
    await fs.remove(projectPath);
    console.log(`  ${chalk.red(ICONS.warn)} ${chalk.dim('Removed partially generated project directory after failure.')}`);
  } catch (error) {
    console.log(`  ${chalk.red(ICONS.warn)} ${chalk.dim(`Could not clean partial project: ${error.message}`)}`);
  }
}

async function cleanupProject(projectPath) {
  const spinner = createSpinner('Cleaning up...');
  spinner.start();

  try {
    await removeNestedGit(projectPath);
    spinner.succeed(chalk.dim('Project cleaned up'));
  } catch (error) {
    spinner.warn(chalk.red('Cleanup warning: ' + error.message));
  }
}

async function initializeGit(projectPath) {
  const spinner = createSpinner('Initializing git repository...');
  spinner.start();

  const result = await initGit(projectPath);
  if (result.status === 'committed') {
    spinner.succeed(chalk.dim(result.message));
  } else {
    spinner.warn(chalk.red(result.message));
  }
}
