/**
 * See the Ink components in your own terminal: npm run ui:preview
 * At another width: npm run ui:preview -- 40
 */
import { useState } from 'react';
import { Box, Static, Text, useApp, useInput } from 'ink';
import { renderUI } from '../src/ui/ink/render.jsx';
import { Welcome } from '../src/ui/ink/components/Welcome.jsx';
import { AnsweredLine } from '../src/ui/ink/components/AnsweredLine.jsx';
import { StepLine } from '../src/ui/ink/components/StepLine.jsx';
import { Spinner } from '../src/ui/ink/components/Spinner.jsx';
import { HintFooter } from '../src/ui/ink/components/HintFooter.jsx';
import { spinner, styles, text } from '../src/ui/ink/theme.js';
import { VERSION } from '../src/utils/meta.js';

function Section({ title, children }) {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text {...styles.muted}>── {title}</Text>
      <Box flexDirection="column" marginTop={1}>{children}</Box>
    </Box>
  );
}

// Like the real screens: finished parts are printed once, in <Static>, and only
// the part that still changes is redrawn. That is also what keeps resizing clean.
const FINISHED = [
  <Section title="while generating">
    <Welcome version={VERSION} />
    <Box flexDirection="column" marginTop={1}>
      <AnsweredLine label="Project" value="my-app" />
      <AnsweredLine label="Frontend" value="React + Vite" />
      <AnsweredLine label="Language" value="TypeScript" />
      <AnsweredLine label="Backend" value="Express" />
      <AnsweredLine label="Database" value="PostgreSQL" />
    </Box>
  </Section>,
  <Section title="finished steps, and when something goes wrong">
    <StepLine status="done" detail="required tools detected">Preflight</StepLine>
    <StepLine status="done" detail="React + Vite (TypeScript) ready">Frontend</StepLine>
    <StepLine status="warning" detail="npm install did not finish within 8 min. Run it yourself: cd backend && npm install">Backend</StepLine>
    <StepLine status="failed" detail="the registry did not answer in time">Frontend</StepLine>
  </Section>,
];

function Preview({ width }) {
  const { exit } = useApp();
  const [verb, setVerb] = useState(0);
  const [startedAt] = useState(() => Date.now());
  useInput((input) => {
    if (input === 'q') exit();
    if (input === 'v') setVerb((n) => (n + 1) % spinner.verbs.length);
  }, { isActive: Boolean(process.stdin.isTTY) });

  return (
    <>
      <Static items={FINISHED}>
        {(section, i) => <Box key={i} width={width}>{section}</Box>}
      </Static>
      <Box flexDirection="column" width={width}>
        <Section title="live: the running step and the key hints">
          <Spinner verb={spinner.verbs[verb]} subject="the backend" startedAt={startedAt} />
          <Box marginTop={1}>
            <HintFooter hints={[text.hints.move, text.hints.select, text.hints.back]} />
          </Box>
          <HintFooter hints={['v for the next spinner word', 'q to quit']} />
        </Section>
      </Box>
    </>
  );
}

const width = Number(process.argv[2]) || undefined;
const app = renderUI(<Preview width={width} />);
// Without a keyboard there is no way to press q: draw once and stop
if (!process.stdin.isTTY) app.unmount();
