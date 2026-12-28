import { execa } from 'execa';
import chalk from 'chalk';
import ora from 'ora';
import path from 'path';
import fs from 'fs-extra';
import { injectBackendStatus } from './backendStatus.js';
import { silentReporter } from '../engine/reporter.js';

const SCAFFOLD_TIMEOUT_MS = 8 * 60 * 1000;
const SCAFFOLD_HEARTBEAT_MS = 4 * 1000;
const UNEXPECTED_DEV_SERVER_PATTERNS = [
  /starting dev server/i,
  // Vite's own banner ("VITE v7.1.3  ready in 312 ms"). Case-sensitive and
  // anchored so create-vite's "create-vite v9.4.1" banner doesn't match.
  /^\s*VITE\s+v\d+\S*\s+ready in/m,
  /\bLocal:\s+http:\/\/localhost:\d+/i
];

function getFrontendScaffoldAttempts(frontend, language = 'js') {
  const resolvedLanguage = language === 'ts' ? 'ts' : 'js';

  if (frontend === 'nextjs') {
    return [
      {
        command: 'npx',
        args: [
          '--yes',
          'create-next-app@latest',
          'frontend',
          '--yes',
          '--use-npm',
          resolvedLanguage === 'ts' ? '--ts' : '--js',
          '--eslint',
          '--app'
        ]
      }
    ];
  }

  if (frontend === 'react-vite') {
    const viteTemplate = resolvedLanguage === 'ts' ? 'react-ts' : 'react';
    return [
      {
        command: 'npx',
        args: ['--yes', 'create-vite@latest', 'frontend', '--template', viteTemplate, '--no-interactive']
      },
      {
        command: 'npx',
        args: ['--yes', 'create-vite@latest', 'frontend', '-t', viteTemplate, '--no-interactive']
      }
    ];
  }

  if (frontend === 'svelte') {
    const svelteTypes = resolvedLanguage === 'ts' ? 'ts' : 'jsdoc';
    return [
      {
        command: 'npx',
        args: ['--yes', 'sv@latest', 'create', 'frontend', '--template', 'minimal', '--types', svelteTypes, '--no-install', '--no-add-ons', '--no-dir-check', '--no-download-check']
      },
      {
        command: 'npx',
        args: ['--yes', 'sv@latest', 'create', 'frontend', '--template', 'minimal', '--types', svelteTypes, '--no-install', '--no-add-ons']
      }
    ];
  }

  return [];
}

export async function generateFrontend(answers, projectPath, reporter = silentReporter) {
  const { frontend, language = 'js' } = answers;
  const backendHealthUrl = answers.backend === 'nextjs-api' ? '/api/health' : 'http://localhost:5000/api/health';
  const logger = createScopedLogger(answers.__log, 'frontend');
  const tuiMode = isTuiMode();
  const languageLabel = getLanguageDisplayName(language);

  if (!tuiMode) {
    logger(`  ${chalk.dim('›')} ${chalk.dim('Setting up')} ${chalk.white(frontend)} ${chalk.dim(`(${languageLabel})`)}`);
  }

  switch (frontend) {
    case 'nextjs':
      await generateNextJS(answers, projectPath, backendHealthUrl, logger, language, reporter);
      break;
    case 'react-vite':
      await generateReactVite(answers, projectPath, backendHealthUrl, logger, language, reporter);
      break;
    case 'svelte':
      await generateSvelte(answers, projectPath, backendHealthUrl, logger, language, reporter);
      break;
    default:
      throw new Error(`Unsupported frontend: ${frontend}`);
  }
}

async function generateNextJS(answers, projectPath, backendHealthUrl, logger, language, reporter) {
  const tuiMode = isTuiMode();
  if (!tuiMode) {
    logger(chalk.gray(`  › Running create-next-app (${getLanguageDisplayName(language)}) in non-interactive mode...\n`));
  }
  
  try {
    await runFrameworkScaffold(
      'Next.js',
      getFrontendScaffoldAttempts('nextjs', language),
      projectPath,
      logger
    );

    if (!tuiMode) {
      logger(`  ${chalk.red('✔')} ${chalk.dim('Next.js project created')}`);
    }

    // Detect if TypeScript was chosen
    const frontendPath = path.join(projectPath, 'frontend');
    const packageJson = await fs.readJSON(path.join(frontendPath, 'package.json'));
    const isTypeScript = !!packageJson.devDependencies?.typescript;
    await ensureFrontendDependencies(frontendPath, logger);

    // Inject BackendStatus component
    await injectBackendStatus(frontendPath, 'nextjs', isTypeScript, answers.backend === 'nextjs-api', backendHealthUrl, reporter);

  } catch (error) {
    throw new Error(`Next.js setup failed: ${error.message}`);
  }
}

async function generateReactVite(answers, projectPath, backendHealthUrl, logger, language, reporter) {
  const tuiMode = isTuiMode();
  if (!tuiMode) {
    logger(chalk.gray(`  › Running create-vite (${getLanguageDisplayName(language)}) in non-interactive mode...\n`));
  }
  
  try {
    await runFrameworkScaffold(
      'Vite',
      getFrontendScaffoldAttempts('react-vite', language),
      projectPath,
      logger
    );

    if (!tuiMode) {
      logger(`  ${chalk.red('✔')} ${chalk.dim('React + Vite project created')}`);
    }

    // Detect if TypeScript was chosen
    const frontendPath = path.join(projectPath, 'frontend');
    const isTypeScript = await detectViteTypeScript(frontendPath);
    await ensureFrontendDependencies(frontendPath, logger);

    // Inject BackendStatus component
    await injectBackendStatus(frontendPath, 'react-vite', isTypeScript, false, backendHealthUrl, reporter);

  } catch (error) {
    throw new Error(`Vite setup failed: ${error.message}`);
  }
}

async function generateSvelte(answers, projectPath, backendHealthUrl, logger, language, reporter) {
  const tuiMode = isTuiMode();
  if (!tuiMode) {
    logger(chalk.gray(`  › Running Svelte scaffold (${getLanguageDisplayName(language)}) with compatibility fallbacks...\n`));
  }
  
  try {
    await runFrameworkScaffold(
      'SvelteKit',
      getFrontendScaffoldAttempts('svelte', language),
      projectPath,
      logger
    );

    if (!tuiMode) {
      logger(`  ${chalk.red('✔')} ${chalk.dim('SvelteKit project created')}`);
    }

    // Detect if TypeScript was chosen
    const frontendPath = path.join(projectPath, 'frontend');
    const files = await fs.readdir(frontendPath);
    const isTypeScript = files.includes('tsconfig.json');
    await ensureFrontendDependencies(frontendPath, logger);

    // Inject BackendStatus component
    await injectBackendStatus(frontendPath, 'svelte', isTypeScript, false, backendHealthUrl, reporter);

  } catch (error) {
    throw new Error(`SvelteKit setup failed: ${error.message}`);
  }
}

async function runScaffoldCommand(label, command, args, cwd, logger) {
  let combinedOutput = '';
  let detectedUnexpectedDevServer = false;
  const tuiMode = isTuiMode();
  const startedAt = Date.now();
  let lastActivityAt = startedAt;

  const spinner = tuiMode
    ? null
    : ora({
        text: `Scaffolding ${label}...`,
        color: 'red',
        spinner: 'dots',
        indent: 2,
      }).start();

  const heartbeat = spinner
    ? setInterval(() => {
        const elapsedSeconds = Math.floor((Date.now() - startedAt) / 1000);
        const idleMs = Date.now() - lastActivityAt;
        if (idleMs >= SCAFFOLD_HEARTBEAT_MS) {
          spinner.text = `Scaffolding ${label}... (${elapsedSeconds}s elapsed)`;
        }
      }, SCAFFOLD_HEARTBEAT_MS)
    : null;

  if (heartbeat?.unref) {
    heartbeat.unref();
  }

  const subprocess = execa(command, args, {
    cwd,
    all: true,
    timeout: SCAFFOLD_TIMEOUT_MS,
    env: {
      ...process.env,
      CI: '1',
      npm_config_yes: 'true'
    }
  });

  if (subprocess.all) {
    subprocess.all.on('data', (chunk) => {
      const text = chunk.toString();
      combinedOutput += text;
      lastActivityAt = Date.now();
      
      // In TUI mode, only log meaningful lines
      if (tuiMode && logger) {
        const lines = text.split('\n').filter(line => {
          const trimmed = line.trim();
          if (!trimmed) return false;
          // Skip npm progress spinners and warnings
          if (trimmed.match(/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]/)) return false;
          if (trimmed.match(/^npm warn/i)) return false;
          if (trimmed.match(/^npm notice/i)) return false;
          if (trimmed.match(/error/i)) return true;
          if (trimmed.match(/creating|success|done|installed|complete/i)) return true;
          return false;
        });
        lines.forEach(line => logger(line.trim(), 'info'));
      } else if (!tuiMode && spinner) {
        // Keep non-TUI output compact while still showing real progress.
        const lines = text.split('\n');
        for (const line of lines) {
          const progressLine = extractScaffoldProgressLine(line);
          if (progressLine) {
            spinner.text = truncateForTerminal(progressLine, 96);
          }
        }
      }

      // Check the recent tail, not just this chunk: a banner can span two chunks
      if (!detectedUnexpectedDevServer && hasUnexpectedDevServerOutput(combinedOutput.slice(-2048))) {
        detectedUnexpectedDevServer = true;
        subprocess.kill('SIGTERM', { forceKillAfterTimeout: 1000 });
      }
    });
  }

  try {
    await subprocess;

    if (spinner) {
      spinner.succeed(chalk.dim(`${label} scaffold complete`));
    }

    if (detectedUnexpectedDevServer || hasUnexpectedDevServerOutput(combinedOutput)) {
      throw new Error(
        `${label} scaffolding unexpectedly started a dev server. Please retry and choose non-interactive options.`
      );
    }
  } catch (error) {
    if (spinner) {
      spinner.fail(chalk.red(`${label} scaffold failed`));
    }

    if (detectedUnexpectedDevServer || hasUnexpectedDevServerOutput(combinedOutput)) {
      throw new Error(
        `${label} scaffolding unexpectedly started a dev server. Aborted to continue full-stack generation.`
      );
    }

    if (error.timedOut) {
      throw new Error(`${label} scaffolding timed out after ${Math.floor(SCAFFOLD_TIMEOUT_MS / 60000)} minutes.`);
    }

    throw error;
  } finally {
    if (heartbeat) {
      clearInterval(heartbeat);
    }
  }
}

export function hasUnexpectedDevServerOutput(output) {
  // Children run with CI=1, which turns colours on in Vite's banner
  const plain = stripAnsi(output);
  return UNEXPECTED_DEV_SERVER_PATTERNS.some((pattern) => pattern.test(plain));
}

function extractScaffoldProgressLine(line) {
  const cleaned = stripAnsi(line).replace(/\r/g, '').trim();
  if (!cleaned) return null;

  // Ignore noisy lines that don't help users understand progress.
  if (/^npm (warn|notice|http)/i.test(cleaned)) return null;
  if (/^[⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏]+/.test(cleaned)) return null;

  const importantPattern = /(create|creating|download|fetch|install|resolve|template|scaffold|success|done|complete|added|dependencies|error|fail)/i;
  if (!importantPattern.test(cleaned)) return null;

  return cleaned;
}

function truncateForTerminal(text, maxLen = 96) {
  if (text.length <= maxLen) return text;
  if (maxLen <= 3) return '.'.repeat(maxLen);
  return text.slice(0, maxLen - 3) + '...';
}

function stripAnsi(value) {
  return value.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
}

async function runFrameworkScaffold(label, attempts, projectPath, logger) {
  const errors = [];
  const frontendPath = path.join(projectPath, 'frontend');

  for (const attempt of attempts) {
    if (await fs.pathExists(frontendPath)) {
      await fs.remove(frontendPath);
    }

    try {
      await runScaffoldCommand(label, attempt.command, attempt.args, projectPath, logger);
      return;
    } catch (error) {
      errors.push(`${attempt.command} ${attempt.args.join(' ')} -> ${error.message}`);
    }
  }

  throw new Error(errors.join(' | '));
}

async function detectViteTypeScript(frontendPath) {
  const checks = [
    path.join(frontendPath, 'tsconfig.json'),
    path.join(frontendPath, 'src', 'main.tsx'),
    path.join(frontendPath, 'src', 'App.tsx')
  ];

  for (const filePath of checks) {
    if (await fs.pathExists(filePath)) {
      return true;
    }
  }

  return false;
}

async function ensureFrontendDependencies(frontendPath, logger) {
  const nodeModulesPath = path.join(frontendPath, 'node_modules');
  const scopedLogger = logger || createScopedLogger(null, 'frontend');
  const tuiMode = isTuiMode();

  if (await fs.pathExists(nodeModulesPath)) {
    if (tuiMode) {
      scopedLogger('Frontend dependencies already installed by scaffold', 'success');
    } else {
      scopedLogger(`  ${chalk.red('✔')} ${chalk.dim('Frontend dependencies already installed by scaffold')}`);
    }
    return;
  }

  if (tuiMode) {
    scopedLogger('Installing frontend dependencies...', 'info');
  }

  const spinner = tuiMode
    ? null
    : ora({ text: 'Installing frontend dependencies...', color: 'red', spinner: 'dots', indent: 2 }).start();

  try {
    const subprocess = execa('npm', ['install'], {
      cwd: frontendPath,
      all: true,
      timeout: SCAFFOLD_TIMEOUT_MS,
      env: {
        ...process.env,
        CI: '1',
        npm_config_yes: 'true'
      }
    });

    // We remove the stdout streaming so the spinner remains neat and compact
    // without dumping verbose install logs on the screen.

    await subprocess;

    if (spinner) {
      spinner.succeed(chalk.dim('Frontend dependencies installed'));
    } else if (tuiMode) {
      scopedLogger('Frontend dependencies installed', 'success');
    }
  } catch (error) {
    if (spinner) {
      spinner.fail(chalk.red('Frontend dependency installation failed'));
    }

    if (error.timedOut) {
      throw new Error('Frontend dependency installation timed out.');
    }
    throw new Error(`Failed to install frontend dependencies: ${error.message}`);
  }
}

function createScopedLogger(externalLogger, phase) {
  if (typeof externalLogger === 'function') {
    return (message, type = 'info') => externalLogger(message, type, phase);
  }

  return (message) => console.log(message);
}

function isTuiMode() {
  return process.env.CREATE_FS_TUI === '1';
}

function getLanguageDisplayName(language) {
  return language === 'ts' ? 'TypeScript' : 'JavaScript';
}
