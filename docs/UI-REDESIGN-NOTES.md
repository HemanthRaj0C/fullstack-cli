# UI Redesign — Working Notes (not yet approved)

Status: brainstorming. Nothing here is decided until the owner approves a design.

## Goal (as stated by owner)
- Clean, polished look and feel "like Claude Code".
- Fix the layout: things are sometimes misaligned.
- Hidden easter eggs throughout.
- Easy to restyle/customize later.

## Problems with the current UI
- Two separate UIs (classic: inquirer/ora/boxen/figlet; TUI: blessed) with no
  shared visual code, so every change is made twice.
- blessed is unmaintained (0.1.81, last release 2015). Layout is hand-computed
  (`screenWidth - 8`, `screenHeight - 22`, …) → misalignment, no resize handling.
- Classic mode: loud red figlet banner, gradients, mixed box styles.
- TUI: three heavy-bordered panels, mostly empty middle, fake package.json
  preview with wrong versions.
- Generators print UI directly (ora spinners, `CREATE_FS_TUI` env flag, duplicated
  `isTuiMode`/`createScopedLogger`); `getDisplayName` is copy-pasted 4×.
- Screenshots in `recordings/` are stale.

## Direction proposed so far
- One inline experience, Claude Code style (not fullscreen). `--tui` kept as an
  alias so nothing breaks.
- Framework candidate: **Ink** (React for terminals, flexbox layout, what Claude
  Code uses). Latest Ink: Node >=22, React 19, ESM, needs JSX compile.
- Split "engine" (generators emit events: step start / log / done / fail) from
  "UI" (renders events). One theme file holds every color/glyph.
- Sketch:

```
╭───────────────────────────────────────────╮
│ ✻ Welcome to fs-cli 2.1                    │
│   Scaffolding so fast, it feels illegal.   │
╰───────────────────────────────────────────╯

 ● Project   my-app
 ● Frontend  Next.js · TypeScript
 ◆ Backend
   ❯ Express
     Fastify
     FastAPI (Python)
   ↑↓ to move · enter to select · esc to go back

 ✻ Brewing the frontend… (14s · esc to cancel)
```

## Easter egg ideas (owner to confirm)
- Konami code at any prompt → rainbow accent.
- Project named `hello-world` → "how original" remark.
- Run between 2–5am → "go to sleep" line.
- `--coffee` → ASCII coffee.
- 10th project → thank-you message.
- December → light snow on the welcome box.
- Project named `sudo` → "nice try".
- Rotating spinner verbs ("Brewing…", "Summoning node_modules…").

Rules: never slow generation, never block input, always skippable, off in CI /
non-TTY.

## Alternatives considered
- Keep blessed, restyle only — alignment problems remain (manual coordinates).
- @clack/prompts — beautiful defaults, very little code, but fixed look and
  limited custom layouts/easter eggs.
- Ink — most control, flexbox alignment, most work.
