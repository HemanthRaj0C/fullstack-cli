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
      const subprocess = execa('npm', ['install'], {
        cwd: backendPath,
        all: true
      });

      // We don't stream npm output natively to keep the UI spinner clean and compact.

      await subprocess;

      if (spinner) {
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
