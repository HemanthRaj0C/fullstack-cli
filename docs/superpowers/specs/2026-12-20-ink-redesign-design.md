# create-fs-cli: Bug fixes (2.0.2) + Ink redesign (3.0.0) — Design

Status: draft for owner approval. Related: `docs/AUDIT.md` (bug numbers #1–#18),
`docs/UI-REDESIGN-NOTES.md`.

## Intent
Make the projects the CLI generates actually work, then replace the UI with one
clean, well-aligned, Claude Code–style inline experience that is easy to restyle
and has easter eggs. The owner wants people's first run to feel crafted.

## Goals
- Every stack combination generates a project that installs, compiles and shows
  a working BackendStatus badge.
- One UI (no separate classic/TUI code), aligned at any terminal width.
- All colors/glyphs/copy in one theme module.
- Easter eggs that delight without getting in the way.

## Non-goals
- New frameworks, databases, or package managers (pnpm/bun) in this round.
- Fullscreen mode.
- User-facing config files.

## Anti-goals (a failure even if it works)
- Slower than today, or any easter egg that delays generation or blocks input.
- Breaking existing commands: `create-fs-cli my-app ts`, `--tui`, `--help`,
  `--version` must keep working.
- Interactive UI in CI / non-TTY (must never hang).

## Constraints
- Node >=22 (approved). ESM. Ink (latest) + React 19, JSX bundled with esbuild.
- **The owner makes every commit.** Work proceeds one step at a time; after each
  step the builder stops, summarizes, proposes a commit message, and waits.
- Template repo changes (`../*-template`) must land on each affected branch and
  be pushed by the owner before the CLI release that depends on them.

## Approaches considered
| Approach | Trade-off | Verdict |
|---|---|---|
| Keep blessed, restyle | Manual coordinates keep causing misalignment; unmaintained since 2015 | Rejected |
| @clack/prompts | Clean, little code; fixed look, limited layouts/easter eggs | Rejected (not customizable enough) |
| **Ink, one inline UI** | Most control + automatic flexbox alignment; needs Node 22 + build step | **Chosen** by owner |

Bugs are fixed on the current code first so users get working projects without
waiting for the redesign.

## Ordered work (each numbered step = one commit by the owner)

### Phase 0 — Safety net
0.1 Add tests with Node's built-in `node:test` (no new dependency): stack rules,
    project-name rules, and BackendStatus injection against fixture copies of the
    real Next/Vite/SvelteKit templates (fails today on Vite → regression for #1).
    Add `npm test`.

### Phase 1 — Bug fixes on current code → release 2.0.2
1.1 Fix Vite/React injection (#1); report injection failures instead of
    swallowing them (#12).
1.2 Create `app/api/health/route.(js|ts)` for the integrated Next.js backend (#2).
1.3 Safe overwrite (#6): move the existing folder to a temporary backup next to
    it; restore it if generation fails or is cancelled; delete the backup only on
    success. Both modes.
1.4 Shared "finalize" module (remove nested `.git`, root README/.gitignore, git
    init + commit) used by both modes (#3); honest message when commit fails
    because git identity is unset (#13).
1.5 Correct information (#7 #8 #9): one shared `meta` module for display names,
    dev ports (Next 3000, Vite/SvelteKit 5173), version read from package.json;
    fix next-steps text.
1.6 Template repos (#4 #5), in `../`: FastAPI calls `load_dotenv()` before
    importing config (postgres, mongodb branches); Express/Fastify postgres use
    `DATABASE_URL` when set, with SSL for Supabase. CLI Supabase messages point
    to `DATABASE_URL`. Owner commits + pushes each branch.
1.7 Small fixes still relevant before the rewrite: TUI exit code (#14), error
    screen wording (#15), TUI name rules match `projectName.js` (#11).
    (#10 and #16 disappear with the old UI.)
→ Owner bumps version to 2.0.2 and publishes.

### Phase 2 — Separate engine from UI (no visible change)
2.1 Generators report progress through a small reporter interface
    (`step:start`, `log`, `step:done`, `step:fail`, `warn`) instead of creating
    spinners or reading `CREATE_FS_TUI`. Classic and TUI become thin adapters.
2.2 One `generateProject(answers, reporter)` pipeline (preflight → frontend →
    backend → finalize) shared by everything.

### Phase 3 — Ink foundation
3.1 Tooling: `engines.node >=22`; add `ink`, `react`; esbuild bundles
    `src/` → `dist/cli.js`; `bin` points to dist; `files` whitelist;
    `prepublishOnly` builds + tests.
3.2 `theme` module (accent, dim, success, error, glyphs, spinner verbs) and base
    components: Welcome box, Select, TextInput, AnsweredLine (`● Label value`),
    Spinner (verb + elapsed time), StepLine (✓/✗), Hint footer.

### Phase 4 — Ink flow
4.1 Wizard: name → frontend → language → backend → database; Esc goes back;
    CLI args pre-fill and skip steps; answered steps collapse to one line.
4.2 Overwrite confirmation inline (uses 1.3 backup behaviour).
4.3 Progress: finished steps printed permanently (Ink `<Static>`), live spinner
    for the current step, short tail of recent log lines.
4.4 Completion summary (stack, next steps with correct ports) and error view
    with retry.
4.5 Non-TTY / CI: no interactive UI; plain text output; exit with a clear message
    if required answers are missing.
4.6 `--tui` becomes an alias; restyle `--help`; remove blessed, inquirer, ora,
    boxen, figlet, gradient-string and the old UI files.

### Phase 5 — Easter eggs (one commit each, all off in CI/non-TTY)
Candidate list (owner to confirm): Konami code → rainbow accent; `hello-world`
name remark; 2–5am "go to sleep"; `--coffee`; 10th project thank-you (counter
stored in the OS config dir); December snow; `sudo` name → "nice try"; rotating
spinner verbs.

### Phase 6 — Docs & release
6.1 README, help text, new screenshots/recording; `docs/AUDIT.md` marked resolved.
→ Owner bumps to 3.0.0 and publishes.

## Left to the builder
- Exact component file layout, test fixtures layout, esbuild options.
- Spinner verb list and copy tone (match existing playful tone).
- Backup folder naming for 1.3.

## Decided by the owner (2026-12-20)
- Status: **approved**.
- Easter egg list in Phase 5 confirmed as-is.
- Theming: developer-only. Everything visual lives in one `theme` module; no
  `--theme` flag for now (may be designed later). Plus automatic plain output
  when the terminal has no color support or `NO_COLOR` is set.
- Work is done inline (no implementer/tester subagents); optional fresh reviewer
  at the end of Phase 1 and Phase 4, with the owner's OK.
