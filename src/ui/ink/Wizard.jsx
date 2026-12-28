import { useEffect, useState } from 'react';
import { Box } from 'ink';
import { AnsweredLine } from './components/AnsweredLine.jsx';
import { Select } from './components/Select.jsx';
import { StepLine } from './components/StepLine.jsx';
import { TextInput } from './components/TextInput.jsx';
import { text } from './theme.js';
import { displayName } from '../../utils/meta.js';
import { describeProjectNameError, prefillProjectName, resolveProjectNameInput } from '../../utils/projectName.js';
import { nameRemark } from '../eggs.js';
import { QUESTIONS, nextQuestion, previousQuestion } from '../questions.js';

/** Clean up a name from the command line. If that fails, ask, and say why. */
function start({ given, initial, folderExists }) {
  let { projectName } = given;
  let overwrite = false; // --overwrite only counts for a folder named exactly on the command line
  let notice = null;
  let typed = initial.projectName ?? '';
  if (projectName) {
    const name = resolveProjectNameInput(projectName, { autoSanitize: true });
    if (name.wasSanitized) notice = text.nameChanged(name.original, name.value);
    if (!name.ok) {
      notice = text.nameRejected(name.original, name.reason);
      typed = prefillProjectName(projectName);
    }
    projectName = name.value;
    overwrite = given.overwrite && name.ok && !name.wasSanitized;
  }
  const known = { ...given, projectName: projectName || undefined, overwrite };
  return { given: known, notice, ...nextQuestion(0, { ...initial, projectName: typed }, { given: known, folderExists }) };
}

/** The questions answered so far, one line each. */
export function Answers({ answers, notice, count = QUESTIONS.length }) {
  return (
    <Box flexDirection="column">
      {notice && <StepLine status="warning">{notice}</StepLine>}
      {QUESTIONS.slice(0, count).map(({ id, short }) => {
        if (id === 'overwrite') return answers.overwrite && <AnsweredLine key={id} label={short} value={text.overwrite.answered} />;
        const remark = id === 'projectName' ? nameRemark(answers[id]) : null;
        return <AnsweredLine key={id} label={short} value={displayName(answers[id])} remark={remark} />;
      })}
    </Box>
  );
}

/**
 * Asks everything needed to create a project. Answered questions become one line.
 * @param {object} props
 * @param {object} [props.given] - answers that are already known, e.g. from the command line
 * @param {object} [props.initial] - earlier answers, asked again but already selected
 * @param {(name: string) => boolean} props.folderExists
 * @param {(first: boolean) => void} [props.onMove] - first: is this the first question that is asked?
 * @param {(answers: object, notice: string | null) => void} props.onDone - notice: shown above the answers
 */
export function Wizard({ given = {}, initial = {}, folderExists, onMove, onDone }) {
  const [state, setState] = useState(() => start({ given, initial, folderExists }));
  const { index, answers, notice } = state;
  const context = { given: state.given, folderExists };
  const question = QUESTIONS[index];

  useEffect(() => {
    if (!question) onDone(answers, notice);
  }, [question]);

  const answer = (value) => setState({
    ...state,
    ...nextQuestion(index + 1, { ...answers, [question.id]: value }, context),
  });

  // Also when the name came from the command line: it is now a typed one
  const askForAnotherName = () => setState({
    ...state,
    given: { ...state.given, projectName: undefined },
    index: 0,
  });

  const previous = question ? previousQuestion(index, answers, context) : -1;
  const first = Boolean(question) && previous < 0;
  useEffect(() => { onMove?.(first); }, [first]);
  const back = previous < 0 ? undefined : () => setState({ ...state, index: previous });

  return (
    <Box flexDirection="column">
      <Answers answers={answers} notice={notice} count={index} />

      {question?.id === 'projectName' && (
        <TextInput
          key="projectName"
          label={question.label}
          placeholder={text.projectNamePlaceholder}
          initialValue={answers.projectName}
          validate={describeProjectNameError}
          onSubmit={(name) => answer(name.trim())}
        />
      )}
      {question?.id === 'overwrite' && (
        <Select
          key="overwrite"
          label={text.overwrite.question(answers.projectName)}
          choices={[
            { name: text.overwrite.no, value: false },
            { name: text.overwrite.yes, value: true },
          ]}
          onSelect={(yes) => (yes ? answer(true) : askForAnotherName())}
          onBack={back}
        />
      )}
      {question?.choices && (
        <Select
          key={question.id}
          label={question.label}
          choices={question.choices(answers)}
          initialValue={answers[question.id]}
          onSelect={answer}
          onBack={back}
        />
      )}
    </Box>
  );
}
