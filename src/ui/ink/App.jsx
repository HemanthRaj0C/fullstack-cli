import { isDeepStrictEqual } from 'node:util';
import { useEffect, useReducer, useRef, useState } from 'react';
import { Box, Static, useApp, useInput } from 'ink';
import { createReporter } from '../../engine/reporter.js';
import { VERSION } from '../../utils/meta.js';
import { normalizeStackSelection } from '../../utils/stack.js';
import { isSnowing, nightRemark } from '../eggs.js';
import { initialProgress, updateProgress } from '../progress.js';
import { RainbowProvider } from './components/Accent.jsx';
import { Failure } from './components/Failure.jsx';
import { Finish } from './components/Finish.jsx';
import { Running } from './components/Running.jsx';
import { Select } from './components/Select.jsx';
import { StepLine } from './components/StepLine.jsx';
import { SnowingWelcome, Welcome } from './components/Welcome.jsx';
import { text } from './theme.js';
import { Answers, Wizard } from './Wizard.jsx';

/** Give up waiting for stopped installs after this long. */
const STOP_TIMEOUT_MS = 10_000;

/** Everything that is finished. Printed once and never redrawn, so only add to `items`. */
export function History({ items }) {
  return (
    <Static items={items} style={{ width: '100%' }}>
      {({ kind, ...item }, i) => {
        if (kind === 'welcome') {
          return (
            <Box key={i} marginY={1}>
              <Welcome version={VERSION} remark={nightRemark(item.now)} snow={isSnowing(item.now)} blown={item.blown} />
            </Box>
          );
        }
        if (kind === 'answers') return <Box key={i} marginBottom={1}><Answers {...item} /></Box>;
        if (kind === 'finish') return <Finish key={i} {...item} />;
        if (kind === 'failure') return <Failure key={i} {...item} />;
        return <StepLine key={i} status={item.status} detail={item.detail}>{item.label}</StepLine>;
      }}
    </Static>
  );
}

/**
 * The whole interactive run: questions, progress, then the finish or error
 * screen. After an error the user can go round again.
 * @param {object} props
 * @param {object} props.given - answers from the command line
 * @param {(name: string) => boolean} props.folderExists
 * @param {(answers: object, options: {reporter: object, signal: AbortSignal}) => Promise<void>} props.generate
 * @param {(result: object) => void} [props.onResult] - see runUI() for the results
 * @param {(interrupt: () => void) => void} [props.onReady] - gets a function that does what ctrl+c does
 * @param {() => number | null} [props.countProject] - called once when a project is finished; returns how many there are now
 * @param {Date} [props.now] - when the app was started
 * @param {boolean} [props.movingSnow] - false: snow stands still
 */
export function App({ given, folderExists, generate, onResult, onReady, countProject = () => null, now = new Date(), movingSnow = true }) {
  const { exit } = useApp();
  // Everything above this run's progress. Empty during the first questions in December: the welcome box
  // is then still being redrawn, because the snow moves whenever the first question is open
  const [printed, setPrinted] = useState(() => (movingSnow && isSnowing(now) ? [] : [{ kind: 'welcome', now }]));
  const [atFirstQuestion, setAtFirstQuestion] = useState(true);
  const blown = useRef(0);
  // The questions to ask now, or null while generating. id: a fresh Wizard each time.
  const [asking, setAsking] = useState({ id: 0, given });
  const [failed, setFailed] = useState(null); // { answers, error } while asking what to do
  const [progress, dispatch] = useReducer(updateProgress, initialProgress);
  const [ending, setEnding] = useState(null); // { result, item? }
  const round = useRef(0);
  const lastAnswers = useRef(null);
  const controller = useRef(null); // set while generating
  const ended = useRef(false);

  /** Print the welcome box for good, with the snow where it is now. */
  const printWelcome = () => setPrinted((items) => (items.length ? items : [{ kind: 'welcome', now, blown: blown.current }]));

  // Only the first ending counts, e.g. when a second ctrl+c did not wait
  const end = (result, item) => {
    if (ended.current) return;
    ended.current = true;
    printWelcome();
    setEnding({ result, item });
  };

  // An effect, so the last lines are drawn before the app goes away
  useEffect(() => {
    if (!ending) return;
    onResult?.(ending.result);
    exit(ending.result);
  }, [ending]);

  const run = async (answers, notice) => {
    setAsking(null);
    printWelcome();
    // "Try again" keeps the answers, so there is no need to print them again
    if (!isDeepStrictEqual(answers, lastAnswers.current)) {
      setPrinted((items) => [...items, { kind: 'answers', answers, notice }]);
    }
    lastAnswers.current = answers;

    controller.current = new AbortController();
    const { signal } = controller.current;
    const reporter = createReporter((event) => dispatch({ ...event, at: Date.now() }));
    try {
      await generate(normalizeStackSelection(answers).normalized, { reporter, signal });
      end({ status: 'created', answers }, { kind: 'finish', answers, count: countProject() });
    } catch (error) {
      if (error.cancelled) {
        end({ status: 'interrupted' }, { kind: 'line', status: 'warning', label: text.stopped, detail: text.cleanup[error.cleanup](error) });
        return;
      }
      controller.current = null;
      setFailed({ answers, error });
    }
  };

  const goAgain = (questions) => {
    setPrinted(items); // keep this run's lines: <Static> can only ever grow
    dispatch({ type: 'reset' });
    setFailed(null);
    setAsking({ id: ++round.current, ...questions });
  };

  const interrupt = () => {
    if (!controller.current) {
      end({ status: 'interrupted' });
      return;
    }
    if (controller.current.signal.aborted) return;
    dispatch({ type: 'stopping' });
    controller.current.abort();
    setTimeout(() => end({ status: 'interrupted' }), STOP_TIMEOUT_MS).unref();
  };

  useEffect(() => { onReady?.(interrupt); }, []);

  useInput((input, key) => {
    // Keys pressed very quickly arrive together, with ctrl+c as \x03 among them
    if (!(key.ctrl && input === 'c') && !input.includes('\x03')) return;
    // The second time means: don't wait for the cleanup
    if (controller.current?.signal.aborted) end({ status: 'interrupted' });
    else interrupt();
  });

  const items = [
    ...printed,
    ...progress.lines.map((line) => ({ kind: 'line', ...line })),
    ...(failed ? [{ kind: 'failure', error: failed.error }] : []),
    ...(ending?.item ? [ending.item] : []),
  ];

  return (
    <RainbowProvider>
      <History items={items} />
      {printed.length === 0 && (
        <Box marginY={1}>
          <SnowingWelcome version={VERSION} remark={nightRemark(now)} moving={atFirstQuestion} blownRef={blown} onTooLow={printWelcome} />
        </Box>
      )}
      {!ending && asking && (
        <Wizard key={asking.id} given={asking.given} initial={asking.initial} folderExists={folderExists} onMove={setAtFirstQuestion} onDone={run} />
      )}
      {!ending && !asking && !failed && <Running progress={progress} />}
      {!ending && failed && (
        <Select
          label={text.failed.question}
          choices={[
            // Through the questions again: they ask only if the folder is now in the way
            { name: text.failed.retry, value: () => goAgain({ given: failed.answers }) },
            { name: text.failed.change, value: () => goAgain({ given: {}, initial: failed.answers }) },
            { name: text.failed.quit, value: () => end({ status: 'failed', ...failed }) },
          ]}
          onSelect={(action) => action()}
        />
      )}
    </RainbowProvider>
  );
}
