/**
 * Which question comes next. No drawing here: Wizard.jsx shows them.
 *
 * Going back walks the same list the other way, and every later question is
 * then asked again with the old answer selected. So the answers always fit
 * together, even after changing an early one.
 */
import {
  getBackendChoices,
  getDatabaseChoices,
  getFrontendChoices,
  getLanguageChoices,
} from '../utils/stack.js';

export const QUESTIONS = [
  { id: 'projectName', label: 'Project name', short: 'Project' },
  { id: 'overwrite', short: 'Folder' },
  { id: 'frontend', label: 'Frontend framework', short: 'Frontend', choices: () => getFrontendChoices() },
  { id: 'language', label: 'Language', short: 'Language', choices: (a) => getLanguageChoices(a.frontend) },
  { id: 'backend', label: 'Backend framework', short: 'Backend', choices: (a) => getBackendChoices(a.frontend) },
  { id: 'database', label: 'Database', short: 'Database', choices: (a) => getDatabaseChoices(a.backend) },
];

/** The answer when there is no need to ask, or undefined. */
function knownAnswer({ id, choices }, answers, { given, folderExists }) {
  if (id === 'projectName') return given.projectName;
  if (id === 'overwrite') {
    if (!folderExists(answers.projectName)) return false;
    return given.overwrite === true ? true : undefined;
  }
  const options = choices(answers);
  if (options.length === 1) return options[0].value;
  return options.find((option) => option.value === given[id])?.value;
}

/**
 * Move on from `index` to the first question that must be asked, filling in
 * the known answers on the way. index is QUESTIONS.length when all is answered.
 * @param {number} index
 * @param {object} answers
 * @param {{given: object, folderExists: (name: string) => boolean}} context
 */
export function nextQuestion(index, answers, context) {
  const filled = { ...answers };
  for (; index < QUESTIONS.length; index++) {
    const known = knownAnswer(QUESTIONS[index], filled, context);
    if (known === undefined) break;
    filled[QUESTIONS[index].id] = known;
  }
  return { index, answers: filled };
}

/** Index of the last question before `index` that was really asked, or -1. */
export function previousQuestion(index, answers, context) {
  do index--; while (index >= 0 && knownAnswer(QUESTIONS[index], answers, context) !== undefined);
  return index;
}
