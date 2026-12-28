import { useEffect, useReducer, useRef, useState } from 'react';
import { Box, Static, useApp, useInput } from 'ink';
import { createReporter } from '../../engine/reporter.js';
import { VERSION } from '../../utils/meta.js';
import { normalizeStackSelection } from '../../utils/stack.js';
import { initialProgress, updateProgress } from '../progress.js';
import { Running } from './components/Running.jsx';
import { StepLine } from './components/StepLine.jsx';
import { Welcome } from './components/Welcome.jsx';
import { text } from './theme.js';
import { Answers, Wizard } from './Wizard.jsx';

/** Give up waiting for stopped installs after this long. */
const STOP_TIMEOUT_MS = 10_000;

/** Everything that is finished. Printed once and never redrawn, so only add to `items`. */
export function History({ items }) {
  return (
    <Static items={items} style={{ width: '100%' }}>
      {({ kind, ...item }, i) => {
        if (kind === 'welcome') return <Box key={i} marginY={1}><Welcome version={VERSION} /></Box>;
        if (kind === 'answers') return <Box key={i} marginBottom={1}><Answers {...item} /></Box>;
        return <StepLine key={i} status={item.status} detail={item.detail}>{item.label}</StepLine>;
      }}
    </Static>
  );
}

/**
 * The whole interactive run: questions, then progress.
 * @param {object} props
 * @param {object} props.given - answers from the command line
 * @param {(name: string) => boolean} props.folderExists
 * @param {(answers: object, options: {reporter: object, signal: AbortSignal}) => Promise<void>} props.generate
 * @param {() => void} props.stopChildren - passes ctrl+c on to the programs we started
 * @param {(result: object) => void} [props.onResult] - see runUI() for the results
 * @param {(interrupt: () => void) => void} [props.onReady] - gets a function that does what ctrl+c does
 */
export function App({ given, folderExists, generate, stopChildren, onResult, onReady }) {
  const { exit } = useApp();
  const [answered, setAnswered] = useState(null); // { answers, notice }
  const [progress, dispatch] = useReducer(updateProgress, initialProgress);
  const [ending, setEnding] = useState(null); // { result, line? }
  const controller = useRef(null); // set while generating
  const ended = useRef(false);

  // Only the first ending counts, e.g. when a second ctrl+c did not wait
  const end = (result, line) => {
    if (ended.current) return;
    ended.current = true;
    setEnding({ result, line });
  };

  // An effect, so the last lines are drawn before the app goes away
  useEffect(() => {
    if (!ending) return;
    onResult?.(ending.result);
    exit(ending.result);
  }, [ending]);

  const run = async (answers, notice) => {
    setAnswered({ answers, notice });
    controller.current = new AbortController();
    const { signal } = controller.current;
    const reporter = createReporter((event) => dispatch({ ...event, at: Date.now() }));
    try {
      await generate(normalizeStackSelection(answers).normalized, { reporter, signal });
      end({ status: 'created', answers });
    } catch (error) {
      if (!error.cancelled) {
        end({ status: 'failed', error, answers });
        return;
      }
      end({ status: 'interrupted' }, { status: 'warning', label: text.stopped, detail: text.cleanup[error.cleanup](error) });
    }
  };

  const interrupt = () => {
    if (!controller.current) {
      end({ status: 'interrupted' });
      return;
    }
    if (controller.current.signal.aborted) return;
    dispatch({ type: 'stopping' });
    controller.current.abort();
    stopChildren();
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
    { kind: 'welcome' },
    ...(answered ? [{ kind: 'answers', ...answered }] : []),
    ...[...progress.lines, ...(ending?.line ? [ending.line] : [])].map((line) => ({ kind: 'line', ...line })),
  ];

  return (
    <>
      <History items={items} />
      {!answered && <Wizard given={given} folderExists={folderExists} onDone={run} />}
      {answered && !ending && <Running progress={progress} />}
    </>
  );
}
