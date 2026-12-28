/**
 * Single source of truth for user-facing names, URLs, version and next steps.
 */
import fs from 'node:fs';

// __CLI_VERSION__ is filled in by scripts/build.js; running from src/ reads package.json.
export const VERSION = typeof __CLI_VERSION__ === 'string'
  ? __CLI_VERSION__
  : JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;

const DISPLAY_NAMES = {
  nextjs: 'Next.js',
  'react-vite': 'React + Vite',
  svelte: 'SvelteKit',
  js: 'JavaScript',
  ts: 'TypeScript',
  'nextjs-api': 'Next.js API Routes',
  express: 'Express',
  fastify: 'Fastify',
  fastapi: 'FastAPI',
  postgres: 'PostgreSQL',
  mongodb: 'MongoDB',
  mysql: 'MySQL',
  supabase: 'Supabase',
  none: 'None',
};

/** @param {string} value @returns {string} */
export function displayName(value) {
  return DISPLAY_NAMES[value] || value;
}

/** Dev server URL: Next.js uses 3000, Vite and SvelteKit use 5173. */
export function getFrontendUrl(frontend) {
  return frontend === 'nextjs' ? 'http://localhost:3000' : 'http://localhost:5173';
}

export const BACKEND_URL = 'http://localhost:5000';

/** True when the backend lives in its own backend/ folder. */
export function hasSeparateBackend(backend) {
  return backend !== 'nextjs-api';
}

/** How to install and start the FastAPI backend, from inside backend/. */
export const PYTHON_UNIX = {
  install: 'python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt',
  run: 'source venv/bin/activate && uvicorn main:app --reload --port 5000',
};
/** Without "activate": PowerShell refuses to run that script unless its settings are changed. */
export const PYTHON_WINDOWS = {
  install: 'python -m venv venv && venv\\Scripts\\python -m pip install -r requirements.txt',
  run: 'venv\\Scripts\\python -m uvicorn main:app --reload --port 5000',
};

/**
 * Next steps after generation. Dependencies are already installed for Node
 * projects. Every command runs from the project folder.
 * @param {{projectName: string, frontend: string, backend: string, database: string}} answers
 * @param {string} [platform]
 * @returns {Array<{title: string, commands: string[]}>}
 */
export function getNextSteps({ projectName, backend, database }, platform = process.platform) {
  const windows = platform === 'win32';
  const python = windows ? PYTHON_WINDOWS : PYTHON_UNIX;
  const separate = hasSeparateBackend(backend);
  const isPython = backend === 'fastapi';
  const steps = [{ title: 'Go to your project', commands: [`cd ${projectName}`] }];

  if (isPython) {
    steps.push({
      title: 'Set up the Python backend',
      commands: [`cd backend && ${python.install}`],
    });
  }

  if (separate && database !== 'none') {
    steps.push({ title: 'Configure your database in backend/.env', commands: [] });
  }

  if (separate) {
    steps.push({
      title: 'Start the backend (terminal 1, from the project folder)',
      commands: [
        isPython
          ? `cd backend && ${python.run}`
          : 'cd backend && npm run dev',
      ],
    });
    steps.push({
      title: 'Start the frontend (terminal 2, from the project folder)',
      commands: ['cd frontend && npm run dev'],
    });
  } else {
    steps.push({ title: 'Start the app', commands: ['cd frontend && npm run dev'] });
  }

  // Windows PowerShell 5, the one that comes with Windows, has no &&
  return windows ? steps.map((step) => ({ ...step, commands: step.commands.flatMap((c) => c.split(' && ')) })) : steps;
}

/**
 * The backend/.env variables the chosen database template reads.
 * @param {string} database
 * @param {string} [backend] - FastAPI puts Supabase SSL options in the URL
 * @returns {string[]} example lines (empty for 'none')
 */
export function getEnvHint(database, backend) {
  switch (database) {
    case 'postgres':
      return ['DB_HOST=localhost  DB_PORT=5432', 'DB_NAME=myapp  DB_USER=…  DB_PASSWORD=…'];
    case 'mysql':
      return ['DB_HOST=localhost  DB_PORT=3306', 'DB_NAME=myapp  DB_USER=…  DB_PASSWORD=…'];
    case 'mongodb':
      return ['MONGODB_URI=mongodb://localhost:27017/myapp'];
    case 'supabase':
      if (backend === 'fastapi') {
        return ['DATABASE_URL=<Supabase connection string>?sslmode=verify-full&sslrootcert=./prod-ca-2021.crt'];
      }
      return ['DATABASE_URL=<your Supabase connection string>', 'DB_SSL_CA=<downloaded Supabase SSL certificate>'];
    default:
      return [];
  }
}
