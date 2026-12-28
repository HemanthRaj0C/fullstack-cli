# create-fs-cli — Codebase Audit (2026-12-20, v2.0.1)

Scope: `fullstack-cli/` plus the sibling template repos `../express-template`,
`../fastify-template`, `../fastapi-template` (cloned by the CLI from GitHub).

## How it works (2.x; for 3.0 see "Phase 4" at the end)

```
src/index.js ── commander: [project-name] [js|ts] [--tui]
   ├─ classic → commands/create.js (inquirer prompts) ── ui/classic/reporter.js (ora)
   └─ --tui   → ui/blessed/index.js (Select → Progress → Completion/Error)
                │                                      ── ui/blessed/reporter.js
   engine/generateProject.js ── the whole run, shared by both; reports events,
                │               never prints, prompts or exits
   utils/stack.js (valid combos) · utils/preflight.js (git/npm/npx [+python/pip])
                │
   generators/frontend.js ── npx create-next-app | create-vite | sv create
        └─ backendStatus.js ── writes BackendStatus component + patches page/App
   generators/backend.js ── git clone --depth 1 -b <db-branch> <template repo>
                            → rm .git, .env.example→.env, npm install (Node only)
```

Template branches: `main` (no DB), `postgres`, `mongodb`, `mysql`
(FastAPI has no `mysql`). Supabase reuses `postgres`. DB branches return
`{database: bool}` from `/api/health`; the BackendStatus badge polls it every 5s.

Both modes then remove nested `.git` folders, write a root `.gitignore` +
`README.md`, and make an initial git commit (`generators/finalize.js`).

## Bugs

### Breaks the generated project
1. **React + Vite output does not compile (JS & TS).** Verified against
   create-vite 9.0.4. Template starts with `return (\n <>`, so Strategy 1 misses;
   Strategy 2's lazy regex stops at the first `)}` inside
   `onClick={() => setCount((count) => count + 1)}` and inserts `</>` there.
   `src/generators/backendStatus.js:549-568`. (Next.js injection is fine.)
2. **Next.js API Routes (integrated): badge always "Disconnected".** It fetches
   `/api/health` but no `app/api/health/route.(js|ts)` is ever created.
   `src/generators/frontend.js:70`, `src/generators/backendStatus.js:54`.
3. **TUI-generated projects are incomplete.** "Final touches" is a no-op: no root
   README/.gitignore, no git init, nested `frontend/.git` left behind; completion
   screen lists a README that doesn't exist. `src/ui/blessed/index.js:222-226`.
4. **FastAPI (postgres/mongodb branches) ignores `.env`.** `from config.database
   import …` runs before `load_dotenv()` in `main.py`.
5. **Supabase broken with Express/Fastify.** CLI says set `DATABASE_URL`, but
   `config/db.js` reads only `DB_*` (`connectionString` commented out); also no
   SSL. TUI tells user to set `SUPABASE_URL`/`SUPABASE_KEY`, which nothing reads.
   `src/generators/backend.js:19,69-73`, `src/ui/blessed/screens/CompletionScreen.js:249-252`.

### Data loss
6. **Overwrite deletes the existing folder too early.** Classic: removed right
   after the name prompt, before stack prompts/preflight (`create.js:146`); on a
   later failure the partial dir is left because `projectExistedBefore` skips
   cleanup (`create.js:294`). TUI: removed after preflight, and any later
   failure removes the new dir too (`ui/blessed/index.js:155,252`).

### Wrong information shown
7. Vite/SvelteKit run on **5173**, docs/messages say `localhost:3000`
   (`utils/messages.js:73`, `commands/create.js:410`, `CompletionScreen.js:229,233`).
8. `--version` prints `1.1.1` (`src/index.js:29`); TUI shows `v1.1.1`
   (`ui/blessed/theme.js:160`). Package is 2.0.1.
9. "Next steps" say to `npm install` again (already done); chained
   `cd frontend && …` then `cd backend` fails from inside frontend
   (`utils/messages.js:43-46`). DB names render "Postgres"/"Mongodb"/"Mysql"
   (`create.js:377`, `messages.js:19`).
10. TUI preview shows stale versions: next ^14, react ^18, svelte ^4
    (`SelectScreen.js:665-671`).

### Smaller
11. TUI name validation allows leading `-`/`_` and skips the 50-char limit for
    CLI-prefilled names; diverges from `utils/projectName.js` (`SelectScreen.js:307`).
12. TUI swallows `injectBackendStatus` errors silently (`backendStatus.js:25-29`).
13. If git identity is unset, commit fails and message says "Git init skipped"
    though the repo was initialized and staged (`create.js:453-459`).
14. TUI exits with code 0 after failures (`ui/blessed/index.js:35`).
15. Error screen claims "we cleaned up the failed project directory" even when
    preflight failed and nothing was created (`ErrorScreen.js:183`).
16. Boot screen is dead code: `skipBoot` defaults to `true` (`ui/blessed/index.js:45`).
17. Templates: Mongo never reconnects if DB is down at startup; FastAPI+Postgres
    runs a blocking query inside `async def`; backend `npm install` has no timeout.
18. Screenshots in `recordings/` predate the Language step.

## Status after Phase 1 (branch `fix/phase0-1-bugfixes`, for 2.0.2)

Plan: `docs/superpowers/plans/2026-12-20-phase0-1-bugfixes.md`

| # | Status | Fixed in |
|---|--------|----------|
| 1 | Fixed: brace/quote-aware JSX insertion | Task 2 |
| 2 | Fixed: `app/api/health/route` written for integrated Next.js | Task 3 |
| 3 | Fixed: both modes share `finalize.js` (README, .gitignore, git) | Task 5 |
| 4 | Fixed: `load_dotenv()` before config import (fastapi `postgres`, `mongodb` branches) | Task 7 |
| 5 | Fixed: `DATABASE_URL` + verified SSL (`DB_SSL_CA`) in express/fastify `postgres` branches | Task 7 |
| 6 | Fixed: existing folder is backed up, restored on failure or Ctrl+C | Task 4 |
| 7 | Fixed: ports come from `src/utils/meta.js` | Task 6 |
| 8 | Fixed: version read from `package.json` | Task 6 |
| 9 | Fixed: next steps from `getNextSteps()`, display names from `displayName()` | Task 6 |
| 10 | Gone: the preview panel was removed with the old UI | Phase 4 |
| 11 | Fixed: TUI uses the shared name rules, CLI names are sanitized before prefill | Task 8 |
| 12 | Fixed: injection warnings reach the TUI log | Task 2 |
| 13 | Fixed: "first commit skipped" message names the git identity cause | Task 5 |
| 14 | Fixed: TUI exits 1 after a failed run | Task 8 |
| 15 | Fixed: error footer reports the cleanup that actually happened | Task 8 |
| 16 | Gone: the boot screen was removed with the old UI | Phase 4 |
| 17 | Fixed: see "Fixed for 2.0.3" below | 2.0.3 |
| 18 | Deferred: new recordings in Phase 6 | — |

### Found during Phase 1 (all fixed)

19. **FastAPI + Postgres crashed on start with a fresh install.** `sqlalchemy>=2.0.23`
    now resolves to 2.1, which uses `psycopg` (v3) for `postgresql://`, but the
    template ships `psycopg2`. Fixed in fastapi `postgres` branch: URL normalized to
    `postgresql+psycopg2://`; empty `DATABASE_URL` falls back to `DB_*`. (Task 7)
20. **MySQL hint named `DATABASE_URL`**, but the template reads `DB_*`. Fixed with
    `getEnvHint()`. (Task 6)
21. **React + Vite and SvelteKit generation failed with create-vite ≥ 9.4.** Its new
    banner `create-vite v9.4.1` matched the dev-server detector (`/\bVITE\s+v\d/i`),
    so the scaffold was killed. Pattern now matches only Vite's real
    `VITE vX ready in` banner. (Task 9 smoke test)
22. **SvelteKit 3 builds failed: `$lib` alias removed.** The badge import now uses a
    relative path that works on SvelteKit 2 and 3. (Task 9 smoke test)

## Fixed for 2.0.3 (branch `fix/2.0.3`)

Template repos (live for every user as soon as they were pushed):

| Repo / branch | Commit | Fix |
|---|---|---|
| express-template / mongodb | `a085f1b` | Starts in ~2 s instead of 31 s when MongoDB is down; retries every 5 s and reconnects (driver 6 closes the client after a failed `connect()`) |
| fastify-template / mongodb | `00278d1` | Same, plus `decorate` before `listen` and exit 1 if the port is taken |
| fastapi-template / mongodb | `97d329d` | Health check answers in 3 s instead of hanging 30 s while MongoDB is down |
| fastapi-template / postgres | `14e4c51` | Health check no longer freezes the whole server (sync `def`, 3 s connect timeout, `pool_pre_ping`) |
| express-, fastify-template / postgres | `b803390`, `3b912d9` | Supabase CA kept when `DATABASE_URL` contains `?sslmode=…` (from the 2.0.2 review) |

CLI:
- Backend `npm install` stops after 8 minutes with a warning and the command to run, instead of hanging forever; the project is kept.
- Error screen names the folder where the original was kept when restoring it fails.
- Review note "git identity check is English-only" was a false alarm: every git language keeps the literal `git config --global user.email` hint. Pinned with a German-locale test.

### Noted for the redesign (fixed in Phase 4)

- Classic mode asks "Database" when the only choice is "None" (Next.js API Routes).
- The ASCII banner prints before `--version` output.

## Phase 2: engine/UI split (branch `refactor/phase2-engine`)

- `src/engine/reporter.js` defines the events; `src/engine/generateProject.js` runs
  preflight → folder → frontend → backend → finalize and undoes everything on failure.
- Classic and TUI each have one small adapter that draws the events. The Ink UI will be a third.
- `CREATE_FS_TUI` and `__log` are gone; a test keeps UI libraries out of `engine/` and `generators/`.

Fixed on the way:
- A folder that appears while the questions are being answered is refused, not written into.
- TUI: an error while opening the completion screen could delete the finished project.
- TUI: the error screen guessed the failed step from the message text; it now gets it from the engine.

## Phase 4: the new UI (branch `feat/phase4-ink-flow`, for 3.0.0)

```
src/cli.js (Node version check) → src/index.js (commander, src/cliOptions.js)
   → src/runProject.js ── terminal?  → ui/ink/run.jsx → App.jsx (questions → progress → finish/error)
                       └─ CI or pipe → ui/plain.js (one line per event, no questions)
   both use: ui/questions.js · ui/progress.js · ui/errorDetails.js · ui/ink/theme.js (all texts)
   both run: engine/generateProject.js, which can now be cancelled
```

- The classic and fullscreen UIs are gone; `--tui` is accepted and ignored.
- New flags: `--frontend`, `--backend`, `--database`, `--overwrite`.
- Ctrl+C stops the running installs, then restores or removes the project folder.

Found and fixed on the way:
- SvelteKit 3.7 needs Node 22.17. On older versions its install failed after the
  project was half created; now this is said before anything is created.
- `git clone` had no time limit and could wait for a password.

Not tested: stopping installs on Windows (`taskkill` in `src/utils/run.js`).
