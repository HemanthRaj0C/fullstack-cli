/**
 * Bundle src/ into dist/. Dependencies stay external: npm installs them.
 * Run with `npm run build`.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'fs-extra';
import * as esbuild from 'esbuild';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** @param {{outdir?: string}} [options] - outdir is emptied first */
export async function build({ outdir = path.join(root, 'dist') } = {}) {
  const { version } = await fs.readJSON(path.join(root, 'package.json'));
  await fs.emptyDir(outdir);
  await esbuild.build({
    entryPoints: [path.join(root, 'src', 'cli.js')],
    outdir,
    bundle: true,
    packages: 'external',
    platform: 'node',
    target: 'node22',
    format: 'esm',
    // Keeps the import() in cli.js in its own file, so nothing else loads
    // before the Node version check
    splitting: true,
    chunkNames: 'app-[hash]',
    jsx: 'automatic',
    define: { __CLI_VERSION__: JSON.stringify(version) },
    logLevel: 'warning',
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await build();
}
