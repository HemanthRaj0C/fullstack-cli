import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { VERSION, displayName, getFrontendUrl, BACKEND_URL, getNextSteps } from '../src/utils/meta.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));

const allCommands = (steps) => steps.flatMap((s) => s.commands).join('\n');

test('VERSION matches package.json', () => {
  assert.equal(VERSION, pkg.version);
});

test('displayName uses proper product names', () => {
  assert.equal(displayName('postgres'), 'PostgreSQL');
  assert.equal(displayName('mongodb'), 'MongoDB');
  assert.equal(displayName('mysql'), 'MySQL');
  assert.equal(displayName('express'), 'Express');
  assert.equal(displayName('nextjs-api'), 'Next.js API Routes');
  assert.equal(displayName('something-else'), 'something-else');
});

test('frontend URLs use each dev server\'s real port', () => {
  assert.equal(getFrontendUrl('nextjs'), 'http://localhost:3000');
  assert.equal(getFrontendUrl('react-vite'), 'http://localhost:5173');
  assert.equal(getFrontendUrl('svelte'), 'http://localhost:5173');
  assert.equal(BACKEND_URL, 'http://localhost:5000');
});

test('Node backends: no reinstall step, both servers started from the project root', () => {
  const steps = getNextSteps({ projectName: 'a', frontend: 'react-vite', backend: 'express', database: 'postgres' });
  const cmds = allCommands(steps);
  assert.doesNotMatch(cmds, /npm install/);
  assert.match(cmds, /^cd a$/m);
  assert.match(cmds, /^cd backend && npm run dev$/m);
  assert.match(cmds, /^cd frontend && npm run dev$/m);
  assert.ok(steps.some((s) => /backend\/\.env/.test(s.title)));
});

test('FastAPI: includes venv + pip install and uvicorn', () => {
  const cmds = allCommands(getNextSteps({ projectName: 'a', frontend: 'svelte', backend: 'fastapi', database: 'none' }));
  assert.match(cmds, /pip install -r requirements\.txt/);
  assert.match(cmds, /uvicorn main:app --reload --port 5000/);
});

test('Integrated Next.js: only the frontend server, no .env step', () => {
  const steps = getNextSteps({ projectName: 'a', frontend: 'nextjs', backend: 'nextjs-api', database: 'none' });
  const cmds = allCommands(steps);
  assert.doesNotMatch(cmds, /cd backend/);
  assert.ok(!steps.some((s) => /\.env/.test(s.title)));
});

test('env hints name the variables the templates actually read', async () => {
  const { getEnvHint } = await import('../src/utils/meta.js');
  assert.match(getEnvHint('mysql').join('\n'), /DB_HOST/);
  assert.doesNotMatch(getEnvHint('mysql').join('\n'), /DATABASE_URL/);
  assert.match(getEnvHint('postgres').join('\n'), /DB_HOST/);
  assert.match(getEnvHint('mongodb').join('\n'), /MONGODB_URI/);
  assert.deepEqual(getEnvHint('none'), []);
});

test('Windows: commands that work in cmd and in every PowerShell', () => {
  const answers = { projectName: 'a', frontend: 'svelte', backend: 'fastapi', database: 'none' };
  const cmds = allCommands(getNextSteps(answers, 'win32')).split('\n');
  assert.deepEqual(cmds, [
    'cd a',
    'cd backend', 'python -m venv venv', 'venv\\Scripts\\python -m pip install -r requirements.txt',
    'cd backend', 'venv\\Scripts\\python -m uvicorn main:app --reload --port 5000',
    'cd frontend', 'npm run dev',
  ]);
  assert.match(allCommands(getNextSteps(answers, 'linux')), /python3 -m venv venv && source venv\/bin\/activate/);
});
