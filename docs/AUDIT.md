# create-fs-cli — Codebase Audit (2026-12-20, v2.0.1)

Scope: `fullstack-cli/` plus the sibling template repos `../express-template`,
`../fastify-template`, `../fastapi-template` (cloned by the CLI from GitHub).

## How it works

```
src/index.js ── commander: [project-name] [js|ts] [--tui]
   ├─ classic → commands/create.js (inquirer + ora)
   └─ --tui   → ui/blessed/index.js (Select → Progress → Completion/Error)
                │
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

Classic mode additionally removes `frontend/.git`, writes root `.gitignore` +
`README.md`, and makes an initial git commit.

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
