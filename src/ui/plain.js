/**
 * The run without a UI, for CI and pipes: one line per event, no questions.
 */
import { createReporter } from '../engine/reporter.js';
import { BACKEND_URL, VERSION, displayName, getEnvHint, getFrontendUrl, getNextSteps, hasSeparateBackend } from '../utils/meta.js';
import { resolveProjectNameInput } from '../utils/projectName.js';
import { explainError } from './errorDetails.js';
import { glyphs, layout, text } from './ink/theme.js';
import { initialProgress, updateProgress } from './progress.js';
import { QUESTIONS, nextQuestion } from './questions.js';

const HOW_TO_GIVE = {
  projectName: 'a project name',
  language: 'js or ts, after the project name',
  frontend: '--frontend <name>',
  backend: '--backend <name>',
  database: '--database <name>',
};
const EXAMPLE = 'create-fs-cli my-app ts --frontend nextjs --backend express --database postgres';
const SYMBOLS = { done: glyphs.success, warning: glyphs.warning, failed: glyphs.error };

const column = (label) => label.padEnd(layout.labelWidth);

/** @throws {Error} when an answer is missing or unusable */
function getAnswers(given, folderExists) {
  const missing = Object.keys(HOW_TO_GIVE).filter((id) => !given[id] && !(id === 'database' && given.backend === 'nextjs-api'));
  if (missing.length > 0) {
    const list = missing.map((id) => `  - ${HOW_TO_GIVE[id]}`).join('\n');
    throw new Error(`Can't ask questions here (no terminal, or running in CI), so these are missing:\n${list}\n\nExample: ${EXAMPLE}`);
  }

  const name = resolveProjectNameInput(given.projectName, { autoSanitize: true });
  if (!name.ok) throw new Error(text.nameRejected(name.original, name.reason));

  // Only replace a folder that was named exactly: "../api" becomes "api", another folder
  const overwrite = given.overwrite && !name.wasSanitized;
  const { index, answers } = nextQuestion(0, {}, { given: { ...given, projectName: name.value, overwrite }, folderExists });
  if (QUESTIONS[index]?.id === 'overwrite') {
    if (name.wasSanitized) {
      throw new Error(`${text.nameChanged(name.original, name.value)}.\n${text.overwrite.question(name.value)}. To replace it, give its exact name: ${name.value}`);
    }
    throw new Error(`${text.overwrite.question(name.value)}. Add --overwrite to replace everything in it.`);
  }
  return { answers, notice: name.wasSanitized ? text.nameChanged(name.original, name.value) : null };
}

function finishLines(answers) {
  const { projectName, frontend, backend, database } = answers;
  return [
    '',
    text.finish.title(projectName),
    ...getNextSteps(answers).flatMap(({ title, commands }, i) => [
      '',
      `${i + 1}. ${title}`,
      ...commands.map((command) => `   ${command}`),
      ...(title.includes('backend/.env') ? getEnvHint(database, backend).map((hint) => `   ${hint}`) : []),
    ]),
    '',
    `${column('Frontend')}${getFrontendUrl(frontend)}`,
    ...(hasSeparateBackend(backend) ? [`${column('Backend')}${BACKEND_URL}`] : []),
  ];
}

/**
 * @param {object} options
 * @param {object} options.given - answers from the command line
 * @param {(name: string) => boolean} options.folderExists
 * @param {(answers: object, options: {reporter: object, signal?: AbortSignal}) => Promise<void>} options.generate
 * @param {AbortSignal} [options.signal]
 * @param {(line: string) => void} [options.print]
 * @param {(line: string) => void} [options.printError]
 * @returns {Promise<{status: 'created', answers: object} | {status: 'failed', error: Error} | {status: 'interrupted'}>}
 */
export async function runPlain({ given, folderExists, generate, signal, print = console.log, printError = console.error }) {
  let answers, notice;
  try {
    ({ answers, notice } = getAnswers(given, folderExists));
  } catch (error) {
    printError(error.message);
    return { status: 'failed', error };
  }

  print(`${text.name} ${VERSION}`);
  if (notice) print(`${glyphs.warning} ${notice}`);
  for (const { id, short } of QUESTIONS) {
    if (id !== 'overwrite') print(`${column(short)}${displayName(answers[id])}`);
    else if (answers.overwrite) print(`${column(short)}${text.overwrite.answered}`);
  }
  print('');

  let progress = initialProgress;
  const reporter = createReporter((event) => {
    const printed = progress.lines.length;
    progress = updateProgress(progress, event);
    // So the log shows what a slow step is doing
    if (event.type === 'task:start' || event.type === 'task:update') print(`  ${event.message}`);
    if (signal?.aborted) return; // things fail now because they were stopped
    for (const { status, label, detail } of progress.lines.slice(printed)) {
      print(`${SYMBOLS[status]} ${column(label)}${detail}`);
    }
  });

  try {
    await generate(answers, { reporter, signal });
  } catch (error) {
    const folder = text.cleanup[error.cleanup]?.(error) ?? '';
    if (error.cancelled) {
      printError(`${glyphs.warning} ${column(text.stopped)}${folder}`);
      return { status: 'interrupted' };
    }
    const { reason } = explainError(error.message);
    // The whole error: a CI log is all there is to look at afterwards
    printError(['', reason, error.message, folder].filter((line) => line !== null).join('\n'));
    return { status: 'failed', error };
  }

  for (const line of finishLines(answers)) print(line);
  return { status: 'created', answers };
}
