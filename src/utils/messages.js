import boxen from 'boxen';
import chalk from 'chalk';
import gradient from 'gradient-string';
import { displayName, getFrontendUrl, BACKEND_URL, hasSeparateBackend, getNextSteps, getEnvHint } from './meta.js';

const btopGradient = gradient(['#ff3333', '#cc0000']);

export function showSuccessMessage(answers) {
  const { projectName, frontend, language = 'js', backend, database } = answers;

  const frontendName = `${displayName(frontend)} (${displayName(language)})`;
  const separateBackend = hasSeparateBackend(backend);

  const log = [];

  // Gradient title
  log.push(btopGradient('  ✦ PROJECT CREATED SUCCESSFULLY ✦') + '\n');
  log.push(`${chalk.dim('  Project')}  ${chalk.white.bold(projectName)}\n`);

  // Tech Stack
  log.push(chalk.red.bold('  Tech Stack'));
  log.push(`  ${chalk.dim('├─')} Frontend   ${chalk.red(frontendName.padEnd(18))}`);
  log.push(`  ${chalk.dim('├─')} Backend    ${chalk.red(displayName(backend).padEnd(18))}`);
  log.push(`  ${chalk.dim('└─')} Database   ${chalk.red(displayName(database).padEnd(18))}\n`);

  // Next Steps
  log.push(chalk.white.bold('  Next Steps'));
  getNextSteps(answers).forEach((step, index) => {
    log.push(`  ${chalk.dim(`${index + 1}.`)} ${step.title}`);
    for (const command of step.commands) {
      log.push(`     ${chalk.red(command)}`);
    }
    if (step.title.includes('backend/.env')) {
      for (const hint of getEnvHint(database, backend)) {
        log.push(`     ${chalk.dim(hint)}`);
      }
    }
  });
  log.push('');

  // Footer info
  log.push(chalk.dim('  ' + '─'.repeat(45)));
  log.push(`  ${chalk.dim('Local:')}    ${chalk.red(getFrontendUrl(frontend))}`);
  if (separateBackend) {
    log.push(`  ${chalk.dim('API:')}      ${chalk.red(BACKEND_URL)}`);
  }
  log.push(`  ${chalk.dim('Docs:')}     Check the README.md for full setup guide`);
  log.push('');
  log.push(`  ${chalk.red('★')} ${chalk.dim('Star us:')} ${chalk.red('github.com/HemanthRaj0C/fullstack-cli')}`);

  console.log(
    boxen(log.join('\n'), {
      padding: { top: 1, bottom: 1, left: 1, right: 6 },
      margin: { top: 1, bottom: 1, left: 0, right: 0 },
      borderStyle: 'round',
      borderColor: 'red',
    })
  );
}
