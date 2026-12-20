import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs-extra';
import { injectBackendStatus } from '../src/generators/backendStatus.js';
import { makeTempProject, assertParses } from './helpers.js';

// Silence ora spinners/logs; force the code path that never prints.
process.env.CREATE_FS_TUI = '1';

const BACKEND_URL = 'http://localhost:5000/api/health';

function countOf(haystack, needle) {
  return haystack.split(needle).length - 1;
}

const reactCases = [
  { name: 'Vite React (JS)', fixture: 'vite-react', rel: 'src/App.jsx', framework: 'react-vite', ts: false, loader: 'jsx' },
  { name: 'Vite React (TS)', fixture: 'vite-react-ts', rel: 'src/App.tsx', framework: 'react-vite', ts: true, loader: 'tsx' },
  { name: 'Next.js app/ (JS)', fixture: 'next-app', rel: 'app/page.js', framework: 'nextjs', ts: false, loader: 'jsx' },
  { name: 'Next.js app/ (TS)', fixture: 'next-app-ts', rel: 'app/page.tsx', framework: 'nextjs', ts: true, loader: 'tsx' },
];

for (const c of reactCases) {
  test(`${c.name}: BackendStatus is imported once, rendered once, and the file still compiles`, async () => {
    const { dir, file } = await makeTempProject(c.fixture, c.rel);
    await injectBackendStatus(dir, c.framework, c.ts, false, BACKEND_URL);
    const out = await fs.readFile(file, 'utf8');

    assert.equal(countOf(out, 'import BackendStatus'), 1);
    assert.equal(countOf(out, '<BackendStatus />'), 1);
    await assertParses(out, c.loader);
  });
}

test('SvelteKit: BackendStatus is imported in a script block and rendered', async () => {
  const { dir, file } = await makeTempProject('svelte-minimal', 'src/routes/+page.svelte');
  await injectBackendStatus(dir, 'svelte', false, false, BACKEND_URL);
  const out = await fs.readFile(file, 'utf8');

  assert.match(out, /<script>[\s\S]*import BackendStatus from '\$lib\/components\/BackendStatus\.svelte';[\s\S]*<\/script>/);
  assert.equal(countOf(out, '<BackendStatus />'), 1);
});
