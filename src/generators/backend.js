import { execa } from 'execa';
import chalk from 'chalk';
import ora from 'ora';
import path from 'path';
import fs from 'fs-extra';

// GitHub template repositories
const TEMPLATES = {
  express: 'https://github.com/HemanthRaj0C/express-template',
  fastify: 'https://github.com/HemanthRaj0C/fastify-template',
  fastapi: 'https://github.com/HemanthRaj0C/fastapi-template'
};

// Database to branch mapping
const DATABASE_BRANCHES = {
  postgres: 'postgres',
  mongodb: 'mongodb',
  mysql: 'mysql',
  supabase: 'postgres', // Supabase uses PostgreSQL
  none: 'main'
};

export async function generateBackend(answers, projectPath) {
  const { backend, database } = answers;
  const logger = createScopedLogger(answers.__log, 'backend');
  const tuiMode = isTuiMode();
  
  // Only show styled header in non-TUI mode
  if (!tuiMode) {
    logger(`  ${chalk.dim('›')} ${chalk.dim('Setting up')} ${chalk.white(backend)}`);
  }
  
  const spinner = tuiMode ? null : ora({ text: 'Initializing...', color: 'red', spinner: 'dots', indent: 2 }).start();

  try {
    const templateUrl = TEMPLATES[backend];
    const branch = DATABASE_BRANCHES[database];
    const backendPath = path.join(projectPath, 'backend');
    const isPython = backend === 'fastapi';
    
    // Update spinner text
    if (spinner) {
      spinner.text = `Cloning ${backend} template (${branch} branch)...`;
    } else {
      logger(`  > Cloning ${backend} template (${branch} branch)...`);
    }
    
    await execa('git', [
      'clone',
      '-b', branch,
      '--single-branch',
      '--depth', '1',
      templateUrl,
      'backend'
    ], { cwd: projectPath });

    // Remove .git directory to make it user's own project
    await fs.remove(path.join(backendPath, '.git'));

    // Copy .env.example to .env
    const envExample = path.join(backendPath, '.env.example');
    const envFile = path.join(backendPath, '.env');
    
    if (await fs.pathExists(envExample)) {
      await fs.copy(envExample, envFile);
    }

    // If using Supabase, add connection + SSL settings to .env
    if (database === 'supabase' && await fs.pathExists(envFile)) {
      const envContent = await fs.readFile(envFile, 'utf-8');
      await fs.writeFile(envFile, applySupabaseEnv(envContent, backend));
    }

    // Install dependencies
    if (spinner) {
      spinner.text = 'Installing backend dependencies...';
    } else {
      logger('  > Installing backend dependencies...');
    }
    
    if (isPython) {
      // For Python, just show message (user needs venv)
      if (spinner) {
        spinner.succeed(chalk.dim('Backend ready'));
      } else {
        logger('Backend ready', 'success');
      }
      if (!tuiMode) {
        logger(`  ${chalk.red('⚠')} ${chalk.dim('Python packages are not installed yet: see \"Set up the Python backend\" in the next steps')}\n`);
      } else {
        logger('Python packages are not installed yet: see \"Set up the Python backend\" in the next steps', 'warning');
      }
    } else {
      // For Node.js backends, auto-install
      // npm output is not streamed, to keep the spinner clean and compact.
      const install = await installBackendDependencies(backendPath);

      if (install.status === 'timed-out') {
        if (spinner) {
          spinner.warn(chalk.red(install.message));
        } else {
          logger(install.message, 'warning');
        }
      } else if (spinner) {
        spinner.succeed(chalk.dim('Backend ready (dependencies installed)'));
      } else {
        logger('Backend dependencies installed', 'success');
      }
    }

  } catch (error) {
    if (spinner) {
      spinner.fail(chalk.red('Backend setup failed'));
    }
    throw new Error(`Failed to setup backend: ${error.message}`);
  }
}

const BACKEND_INSTALL_TIMEOUT_MS = 8 * 60 * 1000;

/**
 * Run `npm install` in the backend folder. A hang (network, registry) stops
 * after timeoutMs and becomes a warning: the project is kept, and the user can
 * run the install later. Any other failure still fails the run.
 * @param {string} backendPath
 * @param {{timeoutMs?: number, command?: string, args?: string[]}} [options] - command/args are for tests
 * @returns {Promise<{status: 'installed'} | {status: 'timed-out', message: string}>}
 */
export async function installBackendDependencies(backendPath, options = {}) {
  const { timeoutMs = BACKEND_INSTALL_TIMEOUT_MS, command = 'npm', args = ['install'] } = options;
  try {
    await execa(command, args, { cwd: backendPath, all: true, timeout: timeoutMs, forceKillAfterTimeout: 2000 });
    return { status: 'installed' };
  } catch (error) {
    if (error.timedOut) {
      const minutes = Math.max(1, Math.round(timeoutMs / 60000));
      return {
        status: 'timed-out',
        message: `Backend npm install did not finish within ${minutes} min and was stopped. Run it yourself: cd backend && npm install`,
      };
    }
    const tail = String(error.all || '').trim().split('\n').slice(-5).join('\n');
    throw new Error(`Backend npm install failed: ${error.shortMessage || error.message}${tail ? `\n${tail}` : ''}`);
  }
}

/**
 * Append Supabase settings to a backend .env. Certificate verification always
 * stays on: Supabase's CA certificate is downloaded and referenced explicitly.
 * @param {string} envContent - current .env contents
 * @param {string} backend - 'express' | 'fastify' | 'fastapi'
 * @returns {string}
 */
export function applySupabaseEnv(envContent, backend) {
  const base = envContent.endsWith('\n') ? envContent : `${envContent}\n`;
  const header = [
    '',
    '# Supabase: paste your connection string from Project Settings → Database',
    '# and download the SSL certificate (Project Settings → Database → SSL) into this folder.',
  ];

  if (backend === 'fastapi') {
    return base + [
      ...header,
      '# Append this to the end of the connection string:',
      '#   ?sslmode=verify-full&sslrootcert=./prod-ca-2021.crt',
      'DATABASE_URL=',
      '',
    ].join('\n');
  }

  return base + [
    ...header,
    'DATABASE_URL=',
    'DB_SSL=true',
    'DB_SSL_CA=./prod-ca-2021.crt',
    '',
  ].join('\n');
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
