import path from 'path';
import fs from 'fs-extra';
import { injectBackendStatus } from './backendStatus.js';
import { silentReporter } from '../engine/reporter.js';
import { runCommand } from '../utils/run.js';

const SCAFFOLD_TIMEOUT_MS = 8 * 60 * 1000;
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

/**
 * Scaffold the frontend, install its dependencies and add the status badge.
 * @param {{frontend: string, language?: string, backend: string}} answers
 * @param {string} projectPath
 * @param {ReturnType<typeof import('../engine/reporter.js').createReporter>} [reporter]
 * @param {{signal?: AbortSignal}} [options] - signal: stops the running command
 */
export async function generateFrontend(answers, projectPath, reporter = silentReporter, { signal } = {}) {
  const { frontend, language = 'js' } = answers;
  const backendHealthUrl = answers.backend === 'nextjs-api' ? '/api/health' : 'http://localhost:5000/api/health';

  switch (frontend) {
    case 'nextjs':
      await generateNextJS(answers, projectPath, backendHealthUrl, language, reporter, signal);
      break;
    case 'react-vite':
      await generateReactVite(answers, projectPath, backendHealthUrl, language, reporter, signal);
      break;
    case 'svelte':
      await generateSvelte(answers, projectPath, backendHealthUrl, language, reporter, signal);
      break;
    default:
      throw new Error(`Unsupported frontend: ${frontend}`);
  }
}

async function generateNextJS(answers, projectPath, backendHealthUrl, language, reporter, signal) {
  reporter.log(`Running create-next-app (${getLanguageDisplayName(language)}) in non-interactive mode...`);

  try {
    await runFrameworkScaffold(
      'Next.js',
      getFrontendScaffoldAttempts('nextjs', language),
      projectPath,
      reporter,
      signal
    );

    reporter.log('Next.js project created', 'success');

    // Detect if TypeScript was chosen
    const frontendPath = path.join(projectPath, 'frontend');
    const packageJson = await fs.readJSON(path.join(frontendPath, 'package.json'));
    const isTypeScript = !!packageJson.devDependencies?.typescript;
    await ensureFrontendDependencies(frontendPath, reporter, signal);

    // Inject BackendStatus component
    await injectBackendStatus(frontendPath, 'nextjs', isTypeScript, answers.backend === 'nextjs-api', backendHealthUrl, reporter);

  } catch (error) {
    throw new Error(`Next.js setup failed: ${error.message}`);
  }
}

async function generateReactVite(answers, projectPath, backendHealthUrl, language, reporter, signal) {
  reporter.log(`Running create-vite (${getLanguageDisplayName(language)}) in non-interactive mode...`);

  try {
    await runFrameworkScaffold(
      'Vite',
      getFrontendScaffoldAttempts('react-vite', language),
      projectPath,
      reporter,
      signal
    );

    reporter.log('React + Vite project created', 'success');

    // Detect if TypeScript was chosen
    const frontendPath = path.join(projectPath, 'frontend');
    const isTypeScript = await detectViteTypeScript(frontendPath);
    await ensureFrontendDependencies(frontendPath, reporter, signal);

    // Inject BackendStatus component
    await injectBackendStatus(frontendPath, 'react-vite', isTypeScript, false, backendHealthUrl, reporter);

  } catch (error) {
    throw new Error(`Vite setup failed: ${error.message}`);
  }
}

async function generateSvelte(answers, projectPath, backendHealthUrl, language, reporter, signal) {
  reporter.log(`Running Svelte scaffold (${getLanguageDisplayName(language)}) with compatibility fallbacks...`);

  try {
    await runFrameworkScaffold(
      'SvelteKit',
      getFrontendScaffoldAttempts('svelte', language),
      projectPath,
      reporter,
      signal
    );

    reporter.log('SvelteKit project created', 'success');

    // Detect if TypeScript was chosen
    const frontendPath = path.join(projectPath, 'frontend');
    const files = await fs.readdir(frontendPath);
    const isTypeScript = files.includes('tsconfig.json');
    await ensureFrontendDependencies(frontendPath, reporter, signal);

    // Inject BackendStatus component
    await injectBackendStatus(frontendPath, 'svelte', isTypeScript, false, backendHealthUrl, reporter);

  } catch (error) {
    throw new Error(`SvelteKit setup failed: ${error.message}`);
  }
}

async function runScaffoldCommand(label, command, args, cwd, reporter, signal) {
  let combinedOutput = '';
  let detectedUnexpectedDevServer = false;
  const task = reporter.task(`Scaffolding ${label}...`, { slow: true });

  const subprocess = runCommand(command, args, {
    cwd,
    signal,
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

      for (const line of text.split('\n')) {
        const cleaned = stripAnsi(line).replace(/\r/g, '').trim();
        if (cleaned) task.output(cleaned);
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

    if (detectedUnexpectedDevServer || hasUnexpectedDevServerOutput(combinedOutput)) {
      throw new Error(
        `${label} scaffolding unexpectedly started a dev server. Please retry and choose non-interactive options.`
      );
    }

    task.done(`${label} scaffold complete`);
  } catch (error) {
    task.fail(`${label} scaffold failed`);

    if (detectedUnexpectedDevServer || hasUnexpectedDevServerOutput(combinedOutput)) {
      throw new Error(
        `${label} scaffolding unexpectedly started a dev server. Aborted to continue full-stack generation.`
      );
    }

    if (error.timedOut) {
      throw new Error(`${label} scaffolding timed out after ${Math.floor(SCAFFOLD_TIMEOUT_MS / 60000)} minutes.`);
    }

    throw error;
  }
}

export function hasUnexpectedDevServerOutput(output) {
  // Children run with CI=1, which turns colours on in Vite's banner
  const plain = stripAnsi(output);
  return UNEXPECTED_DEV_SERVER_PATTERNS.some((pattern) => pattern.test(plain));
}

function stripAnsi(value) {
  return value.replace(/\x1B\[[0-9;]*[A-Za-z]/g, '');
}

async function runFrameworkScaffold(label, attempts, projectPath, reporter, signal) {
  const errors = [];
  const frontendPath = path.join(projectPath, 'frontend');

  for (const attempt of attempts) {
    if (await fs.pathExists(frontendPath)) {
      await fs.remove(frontendPath);
    }

    try {
      await runScaffoldCommand(label, attempt.command, attempt.args, projectPath, reporter, signal);
      return;
    } catch (error) {
      if (signal?.aborted) throw error; // cancelled, so no second attempt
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

async function ensureFrontendDependencies(frontendPath, reporter, signal) {
  const nodeModulesPath = path.join(frontendPath, 'node_modules');

  if (await fs.pathExists(nodeModulesPath)) {
    reporter.log('Frontend dependencies already installed by scaffold', 'success');
    return;
  }

  const task = reporter.task('Installing frontend dependencies...');

  try {
    const subprocess = runCommand('npm', ['install'], {
      cwd: frontendPath,
      signal,
      all: true,
      timeout: SCAFFOLD_TIMEOUT_MS,
      env: {
        ...process.env,
        CI: '1',
        npm_config_yes: 'true'
      }
    });

    // npm's output is not reported: it is long and rarely useful
    await subprocess;
    task.done('Frontend dependencies installed');
  } catch (error) {
    task.fail('Frontend dependency installation failed');

    if (error.timedOut) {
      throw new Error('Frontend dependency installation timed out.');
    }
    throw new Error(`Failed to install frontend dependencies: ${error.message}`);
  }
}

function getLanguageDisplayName(language) {
  return language === 'ts' ? 'TypeScript' : 'JavaScript';
}
