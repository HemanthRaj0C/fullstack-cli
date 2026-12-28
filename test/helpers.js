import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { transform } from 'esbuild';
import { execa } from 'execa';

const FIXTURES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/**
 * Copy one fixture file into a fresh temp project directory.
 * @param {string} fixtureName - folder under test/fixtures (e.g. 'vite-react')
 * @param {string} relPath - where to place the file inside the temp project (e.g. 'src/App.jsx')
 * @returns {Promise<{dir: string, file: string}>}
 */
export async function makeTempProject(fixtureName, relPath) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fs-cli-test-'));
  const [source] = await fs.readdir(path.join(FIXTURES_DIR, fixtureName));
  const file = path.join(dir, relPath);
  await fs.ensureDir(path.dirname(file));
  await fs.copy(path.join(FIXTURES_DIR, fixtureName, source), file);
  return { dir, file };
}

/**
 * Throws if `code` is not valid syntax for the given loader.
 * @param {string} code
 * @param {'jsx'|'tsx'|'js'|'ts'} loader
 */
export async function assertParses(code, loader) {
  await transform(code, { loader, jsx: 'automatic', logLevel: 'silent' });
}

/** Run `fn` with console.log/ora output silenced; returns captured console.log lines. */
export async function captureConsole(fn) {
  const lines = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    await fn();
  } finally {
    console.log = original;
  }
  return lines;
}

/**
 * A temp folder where generation runs without network: fake npm/npx come first
 * on PATH, and git swaps the GitHub template URLs for a small local repo.
 * Call restore() when done.
 */
export async function createSandbox() {
  const savedEnv = { ...process.env };
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'fscli-sandbox-'));
  const template = path.join(root, 'template');
  await fs.outputFile(path.join(template, '.env.example'), 'PORT=5000\n');
  await fs.outputFile(path.join(template, 'package.json'), '{}\n');

  const gitConfig = {
    'user.name': 'Test',
    'user.email': 'test@example.com',
    'commit.gpgsign': 'false',
  };
  Object.assign(process.env, { PATH: `${path.join(root, 'bin')}${path.delimiter}${process.env.PATH}` });
  const entries = [
    ...Object.entries(gitConfig),
    ...['express', 'fastify', 'fastapi'].map((name) => [
      `url.file://${template}.insteadOf`, `https://github.com/HemanthRaj0C/${name}-template`,
    ]),
  ];
  process.env.GIT_CONFIG_COUNT = String(entries.length);
  entries.forEach(([key, value], i) => {
    process.env[`GIT_CONFIG_KEY_${i}`] = key;
    process.env[`GIT_CONFIG_VALUE_${i}`] = value;
  });

  await execa('git', ['init', '-b', 'main'], { cwd: template });
  await execa('git', ['add', '.'], { cwd: template });
  await execa('git', ['commit', '-m', 'template'], { cwd: template });

  return {
    root,
    /** Shell commands that make npx "scaffold" a Vite app in ./frontend. */
    viteScaffold: `mkdir -p frontend/src && cp "${FIXTURES_DIR}/vite-react/App.jsx" frontend/src/ && echo '{}' > frontend/package.json`,
    /** Install a fake command. `--version` always works, so preflight passes. */
    async setBin(name, script) {
      await fs.outputFile(path.join(root, 'bin', name), `#!/bin/sh\n[ "$1" = --version ] && exit 0\n${script}\n`, { mode: 0o755 });
    },
    async restore() {
      for (const key of Object.keys(process.env)) if (!(key in savedEnv)) delete process.env[key];
      Object.assign(process.env, savedEnv);
      await execa('chmod', ['-R', 'u+w', root]);
      await fs.remove(root);
    },
  };
}
