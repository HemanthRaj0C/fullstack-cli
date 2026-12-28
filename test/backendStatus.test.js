import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'fs-extra';
import { injectBackendStatus } from '../src/generators/backendStatus.js';
import { createRecordingReporter } from '../src/engine/reporter.js';
import { makeTempProject, assertParses } from './helpers.js';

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

  // Relative path: SvelteKit 3 removed the $lib alias
  assert.match(out, /<script>[\s\S]*import BackendStatus from '\.\.\/lib\/components\/BackendStatus\.svelte';[\s\S]*<\/script>/);
  assert.doesNotMatch(out, /\$lib/);
  assert.equal(countOf(out, '<BackendStatus />'), 1);
});

test('Next.js with src/app: component and page live under src/app', async () => {
  const { dir, file } = await makeTempProject('next-app', 'src/app/page.js');
  await injectBackendStatus(dir, 'nextjs', false, false, BACKEND_URL);
  const out = await fs.readFile(file, 'utf8');

  assert.ok(await fs.pathExists(`${dir}/src/app/components/BackendStatus.jsx`));
  assert.equal(countOf(out, '<BackendStatus />'), 1);
  await assertParses(out, 'jsx');
});

test('warns instead of corrupting when no JSX return is found', async () => {
  const { dir } = await makeTempProject('vite-react', 'src/App.jsx');
  const original = 'export default function App() { return null }\n';
  await fs.writeFile(`${dir}/src/App.jsx`, original);

  const { reporter, events } = createRecordingReporter();
  await injectBackendStatus(dir, 'react-vite', false, false, BACKEND_URL, reporter);

  assert.equal(await fs.readFile(`${dir}/src/App.jsx`, 'utf8'), original);
  assert.ok(
    events.some((e) => e.type === 'task:warn' && /BackendStatus/.test(e.message)),
    `expected a warning, got ${JSON.stringify(events)}`
  );
});

const routeCases = [
  { name: 'js, app/', fixture: 'next-app', rel: 'app/page.js', ts: false, route: 'app/api/health/route.js', loader: 'js' },
  { name: 'ts, src/app', fixture: 'next-app-ts', rel: 'src/app/page.tsx', ts: true, route: 'src/app/api/health/route.ts', loader: 'ts' },
];

for (const c of routeCases) {
  test(`creates health route for integrated Next (${c.name})`, async () => {
    const { dir } = await makeTempProject(c.fixture, c.rel);
    await injectBackendStatus(dir, 'nextjs', c.ts, true, '/api/health');

    const routeFile = `${dir}/${c.route}`;
    assert.ok(await fs.pathExists(routeFile), `missing ${c.route}`);
    const code = await fs.readFile(routeFile, 'utf8');
    assert.match(code, /export async function GET\(\)/);
    assert.match(code, /status: 'ok'/);
    await assertParses(code, c.loader);
  });
}

test('does not create a health route when Next uses a separate backend', async () => {
  const { dir } = await makeTempProject('next-app', 'app/page.js');
  await injectBackendStatus(dir, 'nextjs', false, false, BACKEND_URL);
  assert.equal(await fs.pathExists(`${dir}/app/api/health`), false);
});

test('keeps an existing health route untouched', async () => {
  const { dir } = await makeTempProject('next-app', 'app/page.js');
  await fs.outputFile(`${dir}/app/api/health/route.js`, '// mine\n');
  await injectBackendStatus(dir, 'nextjs', false, true, '/api/health');
  assert.equal(await fs.readFile(`${dir}/app/api/health/route.js`, 'utf8'), '// mine\n');
});

for (const c of [
  { framework: 'react-vite', fixture: 'vite-react', rel: 'src/App.jsx' },
  { framework: 'nextjs', fixture: 'next-app', rel: 'app/page.js' },
  { framework: 'svelte', fixture: 'svelte-minimal', rel: 'src/routes/+page.svelte' },
]) {
  test(`${c.framework}: a missing page file produces a warning, not silence`, async () => {
    const { dir } = await makeTempProject(c.fixture, c.rel);
    await fs.remove(`${dir}/${c.rel}`);
    const { reporter, events } = createRecordingReporter();
    await injectBackendStatus(dir, c.framework, false, false, BACKEND_URL, reporter);
    assert.ok(
      events.some((e) => e.type === 'task:warn' && /BackendStatus/.test(e.message)),
      `expected a warning, got ${JSON.stringify(events)}`
    );
  });
}

test('SvelteKit: the badge uses $state, because new projects are in runes mode', async () => {
  const { dir } = await makeTempProject('svelte-minimal', 'src/routes/+page.svelte');
  await injectBackendStatus(dir, 'svelte', false, false, BACKEND_URL);
  const badge = await fs.readFile(path.join(dir, 'src/lib/components/BackendStatus.svelte'), 'utf8');
  // A plain "let" is not reactive there: the badge would say "Checking..." forever
  assert.match(badge, /let backendStatus = \$state\('checking'\);/);
  assert.match(badge, /let dbStatus = \$state\(null\);/);
});

test('the dot is green when connected and red when disconnected', async () => {
  for (const [framework, ts, fixture, rel, badge] of [
    ['react-vite', false, 'vite-react', 'src/App.jsx', 'src/components/BackendStatus.jsx'],
    ['react-vite', true, 'vite-react-ts', 'src/App.tsx', 'src/components/BackendStatus.tsx'],
    ['nextjs', false, 'next-app', 'app/page.js', 'app/components/BackendStatus.jsx'],
    ['nextjs', true, 'next-app-ts', 'app/page.tsx', 'app/components/BackendStatus.tsx'],
    ['svelte', false, 'svelte-minimal', 'src/routes/+page.svelte', 'src/lib/components/BackendStatus.svelte'],
  ]) {
    const { dir } = await makeTempProject(fixture, rel);
    await injectBackendStatus(dir, framework, ts, false, BACKEND_URL);
    const code = await fs.readFile(path.join(dir, badge), 'utf8');
    assert.match(code, /\bconnected: '#22c55e'/, badge);
    assert.match(code, /disconnected: '#ff0000'/, badge);
  }
});
