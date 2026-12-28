import { useState } from 'react';
import { Box, Text } from 'ink';
import { spinnerVerb } from '../../eggs.js';
import { glyphs, layout, spinner, styles, text } from '../theme.js';
import { HintFooter } from './HintFooter.jsx';
import { Spinner } from './Spinner.jsx';

function Log({ lines }) {
  return (
    <Box marginLeft={layout.indent + 2}>
      <Box width={2} flexShrink={0}><Text {...styles.muted}>{glyphs.log}</Text></Box>
      <Box flexDirection="column" flexShrink={1}>
        {lines.map((line, i) => (
          <Text key={i} wrap="truncate-end" {...styles.muted}>{line}</Text>
        ))}
      </Box>
    </Box>
  );
}

function RunningStep({ step, startedAt, task, output }) {
  const [first] = useState(() => Math.floor(Math.random() * spinner.verbs.length));
  return (
    <>
      <Spinner verb={(elapsed) => spinnerVerb(first, elapsed)} subject={text.subjects[step]} startedAt={startedAt} />
      {task && <Log lines={[task, ...output]} />}
      <HintFooter hints={[text.hints.quit]} />
    </>
  );
}

/** What is happening right now. Finished steps are printed above it, once. */
export function Running({ progress: { current, cleaning, stopping } }) {
  if (stopping) {
    return (
      <>
        <Spinner verb={text.stopping.verb} subject={text.stopping.subject} />
        <HintFooter hints={[text.stopping.hint]} />
      </>
    );
  }
  if (cleaning) {
    return (
      <>
        <Spinner verb={text.cleaning.verb} subject={text.cleaning.subject} startedAt={cleaning.startedAt} />
        <Log lines={[cleaning.task]} />
      </>
    );
  }
  // A new key per step, so each one gets its own spinner word
  return current && <RunningStep key={current.step} {...current} />;
}
