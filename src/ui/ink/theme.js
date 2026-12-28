/**
 * Everything visual lives here. To restyle the CLI, change this file only:
 * components must not contain colours, symbols or shared text of their own.
 */

/** Props for Ink's <Text>: <Text {...styles.accent}>. */
export const styles = {
  // Not #ff4d4d: terminals with 256 colours round that one to pink
  accent: { color: '#ff4c4c' },
  title: { bold: true },
  text: {},
  muted: { color: 'gray' },
  success: {},
  warning: { color: 'yellow' },
  error: { color: 'red', bold: true },
};

/** What the accent turns into after the Konami code, letter by letter. */
export const rainbow = ['#ff4c4c', '#ffa94c', '#ffe04c', '#6fe36f', '#4cc9ff', '#8c8cff', '#ff7ad9'];

/** Ink border style name, and its colour. */
export const border = { style: 'round', color: styles.muted.color };

/** Spacing, in columns. labelWidth fits the longest label plus a gap. */
export const layout = { indent: 1, labelWidth: 11 };

/** Symbols. Each must be one column wide in every terminal, which rules out ⚠ ✔ ✖. */
export const glyphs = {
  brand: '✻',
  answered: '●',
  asking: '◆',
  pointer: '❯',
  success: '✓',
  error: '✗',
  warning: '!',
  log: '⎿',
  separator: '·',
  ellipsis: '…',
};

/** The typing cursor. Swaps the colours itself, so it also shows with NO_COLOR. */
export const cursor = (character) => `\x1b[7m${character}\x1b[27m`;

/** The December snow drifts while the first question is open. */
export const snow = {
  intervalMs: 350,
  /** The box and any question together must fit, or redrawing them makes a mess. */
  minRows: 24,
};

export const spinner = {
  // Braille stays inside one cell; star shapes spill into the text in some fonts
  frames: ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'],
  intervalMs: 80,
  /** Long steps move on to the next word after this long. */
  verbMs: 10_000,
  /** Shown as "Brewing the frontend…". Each step starts at a random one. */
  verbs: [
    'Brewing',
    'Summoning',
    'Assembling',
    'Conjuring',
    'Wiring up',
    'Untangling',
    'Polishing',
    'Bribing',
    'Caffeinating',
    'Negotiating with',
    'Sweet-talking',
    'Forging',
  ],
};

export const text = {
  name: 'fs-cli',
  tagline: 'Scaffolding so fast, it feels illegal.',
  projectNamePlaceholder: 'my-fullstack-app',
  nameChanged: (from, to) => `"${from}" can't be a folder name here, so it is now "${to}"`,
  nameRejected: (name, reason) => `Can't use "${name}". ${reason}`,
  overwrite: {
    question: (name) => `The folder "${name}" already exists`,
    no: 'No, use another name',
    yes: 'Yes, replace everything in it',
    answered: 'replace the existing one',
  },
  hints: {
    move: '↑↓ to move',
    select: 'enter to select',
    submit: 'enter to continue',
    back: 'esc to go back',
    quit: 'ctrl+c to quit',
  },
  /** What the spinner says is being worked on: "Brewing the frontend…". */
  subjects: {
    preflight: 'the tools',
    folder: 'the folder',
    frontend: 'the frontend',
    backend: 'the backend',
    finalize: 'the finishing touches',
  },
  cleaning: { verb: 'Cleaning', subject: 'up' },
  stopping: { verb: 'Stopping', subject: 'and cleaning up', hint: 'ctrl+c again to quit right now' },
  stopped: 'Stopped',
  finish: {
    title: (name) => `${name} is ready`,
    star: 'Like it? A star helps: github.com/HemanthRaj0C/fullstack-cli',
  },
  failed: {
    question: 'What now?',
    retry: 'Try again',
    change: 'Change my answers',
    quit: 'Quit',
  },
  /** Easter eggs; see ui/eggs.js for when they show up. */
  eggs: {
    // Keys: the project name in lower case, without - and _
    names: {
      helloworld: 'How original. The world says hello back.',
      sudo: "Nice try. You're still not root.",
    },
    night: 'Still up? The bugs will wait until morning. Go to sleep.',
    tenth: "That's project number 10. Thank you for sticking around!",
    coffee: {
      steam: [
        '   ( (',
        '    ) )',
      ],
      cup: [
        ' ........',
        ' |      |]',
        ' \\      /',
        "  `----'",
      ],
      line: 'Coffee is ready. Your code is not.',
    },
    // Above and below the welcome box. Only * and ·: ❄ is two columns wide in
    // some terminals. No wider than the box.
    snow: [
      '  *     ·    *        ·   *      ·     *  ·',
      '·    *      ·     *     ·      *    ·    *',
    ],
  },
  /** What happened to the project folder after a run that did not finish. */
  cleanup: {
    none: () => 'Nothing was changed.',
    removed: () => 'The unfinished project was removed.',
    restored: () => 'Your original folder is back as it was.',
    'cleanup-failed': ({ cleanupError }) => `The unfinished project could not be removed: ${cleanupError?.message}`,
    'restore-failed': ({ backupPath }) => `Your original folder could not be put back. It is safe at ${backupPath}`,
  },
};
