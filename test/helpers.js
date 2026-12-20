import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import { transform } from 'esbuild';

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
