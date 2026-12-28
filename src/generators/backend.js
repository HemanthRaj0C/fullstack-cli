import path from 'path';
import fs from 'fs-extra';
import { silentReporter } from '../engine/reporter.js';
import { runCommand } from '../utils/run.js';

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

const CLONE_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Clone the backend template and install its dependencies.
 * @param {{backend: string, database: string}} answers
 * @param {string} projectPath
 * @param {ReturnType<typeof import('../engine/reporter.js').createReporter>} [reporter]
 * @param {{installTimeoutMs?: number, signal?: AbortSignal}} [options] - signal: stops the running command
 */
export async function generateBackend(answers, projectPath, reporter = silentReporter, options = {}) {
  const { backend, database } = answers;
  const branch = DATABASE_BRANCHES[database];
  const task = reporter.task(`Cloning ${backend} template (${branch} branch)...`);

  try {
    const templateUrl = TEMPLATES[backend];
    const backendPath = path.join(projectPath, 'backend');
    const isPython = backend === 'fastapi';
    
    await runCommand('git', [
      'clone',
      '-b', branch,
      '--single-branch',
      '--depth', '1',
      templateUrl,
      'backend'
    ], {
      cwd: projectPath,
      signal: options.signal,
      timeout: CLONE_TIMEOUT_MS,
      // Fail instead of waiting for a GitHub password nobody can type
      env: { GIT_TERMINAL_PROMPT: '0' },
    });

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

    if (isPython) {
      // Python packages belong in a virtualenv, which the user creates
      task.done('Backend ready');
      reporter.warn('Python packages are not installed yet: see "Set up the Python backend" in the next steps');
      return;
    }

    task.update('Installing backend dependencies...');
    const install = await installBackendDependencies(backendPath, { timeoutMs: options.installTimeoutMs, signal: options.signal });
    if (install.status === 'timed-out') {
      task.warn(install.message);
    } else {
      task.done('Backend ready (dependencies installed)');
    }
  } catch (error) {
    task.fail('Backend setup failed');
    throw new Error(`Failed to setup backend: ${error.message}`);
  }
}

const BACKEND_INSTALL_TIMEOUT_MS = 8 * 60 * 1000;

/**
 * Run `npm install` in the backend folder. A hang (network, registry) stops
 * after timeoutMs and becomes a warning: the project is kept, and the user can
 * run the install later. Any other failure still fails the run.
 * @param {string} backendPath
 * @param {{timeoutMs?: number, signal?: AbortSignal, command?: string, args?: string[]}} [options] - command/args are for tests
 * @returns {Promise<{status: 'installed'} | {status: 'timed-out', message: string}>}
 */
export async function installBackendDependencies(backendPath, options = {}) {
  const { timeoutMs = BACKEND_INSTALL_TIMEOUT_MS, command = 'npm', args = ['install'], signal } = options;
  try {
    await runCommand(command, args, { cwd: backendPath, signal, all: true, timeout: timeoutMs, forceKillAfterTimeout: 2000 });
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
