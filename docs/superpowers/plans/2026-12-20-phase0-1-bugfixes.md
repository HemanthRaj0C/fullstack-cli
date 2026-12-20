# Phase 0–1: Safety Net + Bug Fixes (release 2.0.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every stack combination generates a project that installs, compiles and shows a working BackendStatus badge, in both classic and TUI modes, without ever losing a user's existing folder.

**Architecture:** Fix bugs in place on the current code (blessed/inquirer UI stays for now). Pull duplicated logic into small shared modules (`jsxInject`, `safeOverwrite`, `finalize`, `meta`) that Phase 2+ will reuse. Tests use Node's built-in `node:test`.

**Tech Stack:** Node ESM, `node:test`, execa, fs-extra; esbuild (devDependency, used only to syntax-check generated JSX/TSX in tests).

**Spec:** `docs/superpowers/specs/2026-12-20-ink-redesign-design.md` (Phase 0 + Phase 1). Bug numbers refer to `docs/AUDIT.md`.

## Global Constraints

- **Never commit, tag, push or `npm version`.** Each task ends with STOP: summarize the diff, propose a commit message, wait for the owner to commit.
- `engines.node` stays `>=18.0.0` in this phase (raised to 22 in Phase 3).
- No new runtime dependencies. Only new devDependency: `esbuild`.
- Classic and TUI behaviour must stay the same except for the fixes listed.
- Tests live in `test/`, named `*.test.js`, run with `npm test` → `node --test`.
- Template-repo work happens in `../express-template`, `../fastify-template`, `../fastapi-template` on their DB branches. Owner commits and pushes each branch.

## Review Focus

1. **Upstream scaffold templates change again** (new create-vite/create-next-app layout) → injection can't find a spot: project still generates, and a visible warning appears in both modes. → Task 2 test `warns instead of corrupting when no JSX return is found`.
2. **Ctrl+C after confirming overwrite** → original folder is back exactly as before. → Task 4 test `restorePendingBackupsSync restores on abrupt exit`.
3. **Next.js generated with a `src/app` directory** → badge component and health route land in `src/app`. → Task 2 and Task 3 fixtures include a `src/app` case.
4. **Git installed but user.name/email unset** → repo still created, message says the commit was skipped and why. → Task 5 test `initGit reports no-commit without identity`.
5. **Backup cannot be created** (e.g. permission denied) → error before anything is deleted; original untouched. → Task 4 test `backupExisting failure leaves original untouched`.

---

### Task 1: Test harness + fixtures (Phase 0)

**Files:**
- Modify: `package.json` (add `"test": "node --test"`, devDependency `esbuild`)
- Create: `test/fixtures/vite-react/App.jsx`, `test/fixtures/vite-react-ts/App.tsx` (copied from create-vite 9.0.4 `template-react*/src/`), `test/fixtures/next-app/page.js`, `test/fixtures/next-app-ts/page.tsx` (create-next-app 16.3.4 `templates/app-tw/{js,ts}/app/`), `test/fixtures/svelte-minimal/+page.svelte` (from sv 0.15.1 `dist/templates/minimal/files.types=none.json`, the `src/routes/+page.svelte` entry)
- Create: `test/helpers.js`, `test/stack.test.js`, `test/projectName.test.js`, `test/backendStatus.test.js`

**Interfaces:**
- Produces: `makeTempProject(fixtureName, relPath) -> Promise<{dir: string, file: string}>` (copies one fixture into a fresh temp dir at `relPath`, e.g. `src/App.jsx`); `assertParses(code: string, loader: 'jsx'|'tsx'|'js'|'ts') -> Promise<void>` (esbuild `transform`, throws on syntax error).

- [ ] **Step 1:** Add `npm test`, install esbuild as devDependency, copy fixtures with a header comment noting source package + version.
- [ ] **Step 2: Write tests for current behaviour**
  - `stack.test.js`: `normalizeStackSelection({frontend:'react-vite',backend:'nextjs-api'})` throws; fastapi+mysql → database `postgres` with one warning; nextjs-api+postgres → `none`; missing language → `js`; `getBackendChoices('svelte')` excludes `nextjs-api`; `getDatabaseChoices('fastapi')` excludes `mysql`.
  - `projectName.test.js`: `validateProjectName('-app').valid === false`; 51 chars invalid; `resolveProjectNameInput('My App',{autoSanitize:true}).value === 'My-App'`; `'app@2026'` → `'app2026'`; `'@@@'` → `ok:false`.
  - `backendStatus.test.js`: for each of the 4 React/Next fixtures, run `injectBackendStatus` then assert the patched file contains `import BackendStatus` once, `<BackendStatus />` once, and `assertParses` succeeds. Svelte: import inside `<script>` and `<BackendStatus />` present.
- [ ] **Step 3: Run** `npm test` → stack/projectName PASS; `backendStatus` FAILS for `vite-react` and `vite-react-ts` (parse error) — this is bug #1 reproduced.
- [ ] **Step 4: STOP** — owner commits. Suggested: `test: add node:test harness and scaffold fixtures (reproduces Vite injection bug)`.

### Task 2: Fix JSX injection (#1, #12)

**Files:**
- Create: `src/generators/jsxInject.js`, `test/jsxInject.test.js`
- Modify: `src/generators/backendStatus.js`, `src/generators/frontend.js`

**Interfaces:**
- Consumes: Task 1 helpers.
- Produces: `insertAfterFirstJsxOpenTag(source: string, snippet: string) -> string | null`; `injectBackendStatus(frontendPath, framework, isTypeScript, isIntegrated, backendUrl, logger?)` — new optional last param `logger(message, type)`; on failure calls `logger(msg, 'warning')` in TUI mode and keeps the ora warn in classic mode. Never throws.

- [ ] **Step 1: Write failing tests** in `jsxInject.test.js`:
  - `handles fragment root`: `'return (\n  <>\n    <div/>\n  </>\n)'` → output contains `<>\n      <BackendStatus />`.
  - `skips > inside braces and strings`: `'return (<button onClick={() => a > b} title="x>y">'` → snippet inserted after the real closing `>` of `<button …>`.
  - `returns null when no JSX return`: `'export default 1'` → `null`.
  - `returns null for self-closing root`: `'return (<Foo />)'` → `null`.
  - In `backendStatus.test.js`: `warns instead of corrupting when no JSX return is found` (App.jsx = `export default function App(){ return null }` → file unchanged except nothing broken, logger called with type `'warning'`); add `next-app` fixture placed at `src/app/page.js` case.
- [ ] **Step 2: Run** `node --test test/jsxInject.test.js` → FAIL (module missing).
- [ ] **Step 3: Implement** `insertAfterFirstJsxOpenTag`: find `/return\s*\(?\s*</`; from that `<`, scan forward tracking `{}` depth and `'`/`"`/`` ` `` string state; the first `>` at depth 0 outside a string ends the tag; if the char before it is `/` return `null`; insert `\n      ${snippet}` after it. Replace both regex strategies in `modifyNextJSPage` and `modifyReactApp` with this; if it returns `null`, throw `Could not find a place to insert <BackendStatus /> in <file>` (caught by `injectBackendStatus` → warning). Pass `logger` from `frontend.js` (`generateNextJS/ReactVite/Svelte`).
- [ ] **Step 4: Run** `npm test` → all PASS, including both Vite fixtures.
- [ ] **Step 5: STOP** — suggested: `fix: robust BackendStatus injection for Vite fragment templates; surface injection warnings in TUI`.

### Task 3: Next.js integrated health route (#2)

**Files:**
- Modify: `src/generators/backendStatus.js`
- Test: `test/backendStatus.test.js`

**Interfaces:**
- Produces: when `framework==='nextjs' && isIntegrated`, `injectNextJS` writes `<appDir>/api/health/route.ts` (TS) or `route.js` (JS) unless it already exists.

- [ ] **Step 1: Write failing tests**: `creates health route for integrated Next (js)` and `(ts, src/app)` — file exists at the right path, contains `export async function GET`, returns JSON with `status: 'ok'`, and `assertParses` succeeds. `does not create route when not integrated`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Exact route content (same for js/ts):
  ```js
  export async function GET() {
    return Response.json({
      status: 'ok',
      message: 'Backend is running!',
      timestamp: new Date().toISOString(),
    })
  }
  ```
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: STOP** — suggested: `fix: generate /api/health route for Next.js integrated backend`.

### Task 4: Safe overwrite (#6)

**Files:**
- Create: `src/utils/safeOverwrite.js`, `test/safeOverwrite.test.js`
- Modify: `src/commands/create.js`, `src/ui/blessed/index.js`

**Interfaces:**
- Produces:
  - `backupExisting(projectPath: string) -> Promise<string>` — renames to `${projectPath}.fs-cli-backup-${Date.now()}`, registers it as pending (one `process.on('exit')` hook installed lazily), returns backup path. Throws without touching anything if rename fails.
  - `restoreBackup(projectPath: string, backupPath: string) -> Promise<void>` — removes `projectPath` if present, renames backup back, unregisters.
  - `discardBackup(backupPath: string) -> Promise<void>` — deletes backup, unregisters.
  - `restorePendingBackupsSync() -> void` — sync restore of all pending (used by the exit hook; exported for tests).

- [ ] **Step 1: Write failing tests**: `backup then restore returns original contents`; `discard removes backup`; `restorePendingBackupsSync restores on abrupt exit` (backup, create partial dir with a file, call sync restore → original contents back, partial gone); `backupExisting failure leaves original untouched` (pass a path inside a read-only temp dir via `fs.chmod(parent, 0o555)`; skip when running as root).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** module. In `create.js`: at the overwrite prompt only remember `overwriteConfirmed = true` (delete nothing); right after preflight call `backupPath = await backupExisting(projectPath)`; on success `discardBackup`; in `catch`, if `backupPath` → `restoreBackup` (and print "Restored your original folder"), else keep existing partial-cleanup. In `ui/blessed/index.js` replace `fs.remove(projectPath)` (line ~155) with `backupExisting`, same success/failure handling; failure log says the original was restored.
- [ ] **Step 4: Run** `npm test` → PASS. Manual check: `mkdir /tmp/x/demo && touch /tmp/x/demo/keep && cd /tmp/x && node <repo>/src/index.js demo`, confirm overwrite, press Ctrl+C during frontend scaffold → `demo/keep` still exists, no `demo.fs-cli-backup-*` left.
- [ ] **Step 5: STOP** — suggested: `fix: back up existing folder on overwrite and restore it on failure or Ctrl+C`.

### Task 5: Shared finalize step for both modes (#3, #13)

**Files:**
- Create: `src/generators/finalize.js`, `test/finalize.test.js`
- Modify: `src/commands/create.js` (remove `cleanupProject`, `createRootFiles`, `initializeGit`; call the new functions inside the existing spinners), `src/ui/blessed/index.js` ("Final touches" step runs them and logs results)

**Interfaces:**
- Produces:
  - `removeNestedGit(projectPath: string) -> Promise<void>` (removes `frontend/.git`, `backend/.git`)
  - `writeRootFiles(answers: {projectName, frontend, language, backend, database}, projectPath: string) -> Promise<void>` (same `.gitignore`/README content as today; Task 6 corrects README text)
  - `initGit(projectPath: string) -> Promise<{status: 'committed'|'no-commit'|'failed', message: string}>` — `no-commit` when `git init` succeeded but commit failed; message for missing identity: `Git repository created, but the first commit was skipped: set git user.name and user.email, then run "git commit".`

- [ ] **Step 1: Write failing tests**: `writeRootFiles writes README and .gitignore` (README contains project name, `.gitignore` contains `node_modules/`); `removeNestedGit removes frontend/.git`; `initGit commits with identity` (set `GIT_AUTHOR_NAME/EMAIL`, `GIT_COMMITTER_NAME/EMAIL` in `process.env` for the test) → `committed`; `initGit reports no-commit without identity` (`GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `HOME=<tmp>`, identity vars unset) → `no-commit` and `.git` exists.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** and wire into both modes; TUI completion screen's README line is now true.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: STOP** — suggested: `fix: TUI now writes root README/.gitignore and initializes git; clearer git commit message`.

### Task 6: One source of truth for names, ports, version (#7, #8, #9)

**Files:**
- Create: `src/utils/meta.js`, `test/meta.test.js`, `test/messages.test.js`
- Modify: `src/index.js`, `src/ui/blessed/theme.js`, `src/commands/create.js`, `src/utils/messages.js`, `src/generators/finalize.js`, `src/ui/blessed/screens/CompletionScreen.js`, `src/ui/blessed/screens/SelectScreen.js`

**Interfaces:**
- Produces:
  - `VERSION: string` (read via `fs.readFileSync(new URL('../../package.json', import.meta.url))`)
  - `displayName(value: string) -> string` — map: nextjs `Next.js`, react-vite `React + Vite`, svelte `SvelteKit`, js `JavaScript`, ts `TypeScript`, nextjs-api `Next.js API Routes`, express `Express`, fastify `Fastify`, fastapi `FastAPI`, postgres `PostgreSQL`, mongodb `MongoDB`, mysql `MySQL`, supabase `Supabase`, none `None`; unknown → value.
  - `getFrontendUrl(frontend: string) -> string` — `http://localhost:3000` for nextjs, `http://localhost:5173` otherwise.
  - `BACKEND_URL = 'http://localhost:5000'`
  - `getNextSteps(answers) -> Array<{title: string, commands: string[]}>` — every command runs from the project root: (1) `cd <projectName>`; (2) only for fastapi: `cd backend && python3 -m venv venv && source venv/bin/activate && pip install -r requirements.txt`; (3) if separate backend and database ≠ none: configure `backend/.env`; (4) start: `cd backend && npm run dev` (fastapi: `cd backend && uvicorn main:app --reload --port 5000`) and `cd frontend && npm run dev`, as two terminals. No `npm install` steps (already done).

- [ ] **Step 1: Write failing tests**: `meta.test.js` — `VERSION` equals package.json version; `displayName('postgres') === 'PostgreSQL'`; `getFrontendUrl('svelte')` ends with `5173`; `getNextSteps` for express has no `npm install`, fastapi includes `pip install`. `messages.test.js` — capture `console.log` during `showSuccessMessage({projectName:'a',frontend:'react-vite',language:'js',backend:'express',database:'postgres'})`: contains `5173` and `PostgreSQL`, not `localhost:3000`, not `Postgres ` alone.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `meta.js`; replace every local display-name map/ternary and hard-coded `3000`/version (`index.js` `.version(VERSION)`, `theme.js` `appInfo.version = 'v' + VERSION`, README in `finalize.js`, `messages.js`, `CompletionScreen.js` steps from `getNextSteps`, `SelectScreen.js`).
- [ ] **Step 4: Run** `npm test` → PASS; `node src/index.js --version` prints `2.0.1`.
- [ ] **Step 5: STOP** — suggested: `fix: correct dev ports, version, database names and next steps everywhere`.

### Task 7: Template repos — FastAPI .env order, Supabase DATABASE_URL (#4, #5)

**Files (template repos, each on its branch):**
- `../fastapi-template` branches `postgres`, `mongodb`: `main.py` — move `load_dotenv()` above `from config.database import …`.
- `../express-template` and `../fastify-template` branch `postgres`: `config/db.js` — if `process.env.DATABASE_URL` is non-empty use `{ connectionString: DATABASE_URL }`, else current `DB_*` options; plus `ssl`: when `DB_SSL_CA` is set → `{ ca: fs.readFileSync(DB_SSL_CA, 'utf8') }` (full verification against the provider's CA); else when `DB_SSL === 'true'` → `true` (verify against system CAs); else `undefined`. **Never** set `rejectUnauthorized: false`. `.env.example`: document `DB_SSL`, `DB_SSL_CA`, and that Supabase needs its CA cert (Project Settings → Database → SSL → download) in `DB_SSL_CA`.
- CLI: `src/generators/backend.js`, `src/ui/blessed/screens/CompletionScreen.js`; Create `test/backendEnv.test.js`.

**Interfaces:**
- Produces (CLI): `applySupabaseEnv(envContent: string, backend: string) -> string` (pure, exported from `backend.js`) — appends for express/fastify:
  ```
  # Supabase: paste your connection string from Project Settings → Database
  DATABASE_URL=
  # Download the SSL certificate (Project Settings → Database → SSL) and point to it:
  DB_SSL=true
  DB_SSL_CA=./prod-ca-2021.crt
  ```
  and for fastapi the same comments plus `DATABASE_URL=` with a note to append `?sslmode=verify-full&sslrootcert=./prod-ca-2021.crt` (never `sslmode=require`, which skips verification). Completion screen Supabase hint shows `DATABASE_URL`, not `SUPABASE_URL/KEY`.

- [ ] **Step 1: Write failing test** `backendEnv.test.js`: express → contains `DATABASE_URL=`, `DB_SSL=true`, `DB_SSL_CA=`; fastapi → contains `sslmode=verify-full`; no output contains `rejectUnauthorized` or `sslmode=require`; original content preserved at top.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** CLI part. **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Template repos, one branch at a time:** `git -C ../<repo> switch <branch>`, edit, verify (`node --check config/db.js server.js`; `python3 -m py_compile main.py config/database.py`), then **STOP for the owner to commit and push that branch**, then `git -C ../<repo> switch main`. Order: fastapi/postgres, fastapi/mongodb, express/postgres, fastify/postgres.
- [ ] **Step 6: STOP** — CLI suggested commit: `fix: Supabase uses DATABASE_URL + SSL; correct Supabase hints`.

### Task 8: Small TUI fixes (#11, #14, #15)

**Files:**
- Modify: `src/ui/blessed/screens/SelectScreen.js`, `src/ui/blessed/index.js`, `src/ui/blessed/screens/ErrorScreen.js`

**Interfaces:**
- Consumes: `validateProjectName`, `resolveProjectNameInput` from `utils/projectName.js`.
- Produces: `exitTUI(code = 0)`; `showErrorScreen({error, step, cleanedUp: boolean}, onRetry, onExit)`.

- [ ] **Step 1:** `SelectScreen.validateName` delegates to `validateProjectName` (returns its `reason`, plus `Try: <suggestion>` when present); prefilled CLI name passes through `resolveProjectNameInput(name, {autoSanitize: true})` and shows the sanitized value.
- [ ] **Step 2:** `runGeneration` tracks whether it created/restored anything; error screen footer shows the "cleaned up" line only when `cleanedUp` is true, otherwise "Nothing was changed on disk". Exiting from the error screen calls `exitTUI(1)`.
- [ ] **Step 3: Verify:** `npm test` PASS. Manual (owner, real terminal): `node src/index.js -- -bad --tui` shows sanitized name `bad`; force a preflight failure (`PATH=/usr/bin/false-only node src/index.js x --tui` or temporarily rename git) → footer says nothing changed; after exit `echo $?` prints `1`.
- [ ] **Step 4: STOP** — suggested: `fix: TUI name rules match classic, honest error footer, non-zero exit on failure`.

### Task 9: Phase 1 wrap-up

- [ ] **Step 1:** Update `docs/AUDIT.md`: mark #1–#9, #11–#15 fixed (link task), note #10/#16/#18 deferred to Phase 4/6, #17 open.
- [ ] **Step 2: End-to-end smoke (network needed):** in a temp dir run classic mode for `react-vite+express+postgres (ts)`, `nextjs+nextjs-api (js)`, `svelte+fastapi+supabase`; for each: `cd frontend && npm run build` succeeds; Next case: `curl localhost:3000/api/health` returns `status: ok` after `npm run dev`.
- [ ] **Step 3:** Offer the optional fresh reviewer subagent over the whole Phase 1 diff (owner decides).
- [ ] **Step 4: STOP** — owner commits docs, bumps to 2.0.2 and publishes.
