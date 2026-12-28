/**
 * See the Ink components in your own terminal: npm run ui:preview
 * At another width: npm run ui:preview -- 40
 */
import { useState } from 'react';
import { Box, Static, Text, useApp, useInput } from 'ink';
import { renderUI } from '../src/ui/ink/render.jsx';
import { RainbowProvider } from '../src/ui/ink/components/Accent.jsx';
import { Welcome } from '../src/ui/ink/components/Welcome.jsx';
import { AnsweredLine } from '../src/ui/ink/components/AnsweredLine.jsx';
import { StepLine } from '../src/ui/ink/components/StepLine.jsx';
import { Spinner } from '../src/ui/ink/components/Spinner.jsx';
import { Select } from '../src/ui/ink/components/Select.jsx';
import { TextInput } from '../src/ui/ink/components/TextInput.jsx';
import { Coffee } from '../src/ui/ink/components/Coffee.jsx';
import { Finish } from '../src/ui/ink/components/Finish.jsx';
import { HintFooter } from '../src/ui/ink/components/HintFooter.jsx';
import { spinner, styles } from '../src/ui/ink/theme.js';
import { nameRemark, nightRemark, spinnerVerb } from '../src/ui/eggs.js';
import { VERSION } from '../src/utils/meta.js';
import { describeProjectNameError } from '../src/utils/projectName.js';
import { getBackendChoices } from '../src/utils/stack.js';

const canType = Boolean(process.stdin.isTTY);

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
  <Section title="easter eggs">
    {['hello-world', 'sudo'].map((name) => <AnsweredLine key={name} label="Project" value={name} remark={nameRemark(name)} />)}
    <Box marginTop={1}><Welcome version={VERSION} remark={nightRemark(new Date(2026, 0, 1, 3))} /></Box>
    <Box marginTop={1}><Welcome version={VERSION} snow /></Box>
    <Coffee />
    <Finish count={10} answers={{ projectName: 'my-app', frontend: 'nextjs', language: 'ts', backend: 'nextjs-api', database: 'none' }} />
    <RainbowProvider initial>
      <Spinner verb="Brewing" subject="a rainbow (Konami code: ↑↑↓↓←→←→ba, at any question)" />
    </RainbowProvider>
  </Section>,
];

const BACKENDS = getBackendChoices('react-vite');

/** Two real questions: type a name, pick a backend. Esc goes back and keeps the answer. */
function Questions({ onDone }) {
  const [project, setProject] = useState('');
  const [asking, setAsking] = useState('project');

  if (asking === 'project') {
    return (
      <TextInput
        key="project"
        label="Project name"
        placeholder="my-fullstack-app"
        initialValue={project}
        validate={describeProjectNameError}
        onSubmit={(name) => { setProject(name); setAsking('backend'); }}
      />
    );
  }
  return (
    <>
      <AnsweredLine label="Project" value={project} />
      <Select
        key="backend"
        label="Backend"
        choices={BACKENDS}
        onSelect={(backend) => onDone({ project, backend: BACKENDS.find((c) => c.value === backend).name })}
        onBack={() => setAsking('project')}
      />
    </>
  );
}

function Running({ answers }) {
  const { exit } = useApp();
  const [verb, setVerb] = useState(0);
  const [startedAt] = useState(() => Date.now());
  useInput((input) => {
    if (input === 'q') exit();
    if (input === 'v') setVerb((n) => (n + 1) % spinner.verbs.length);
  }, { isActive: canType });

  return (
    <>
      {answers && <AnsweredLine label="Project" value={answers.project} />}
      {answers && <AnsweredLine label="Backend" value={answers.backend} />}
      <Spinner verb={(elapsed) => spinnerVerb(verb, elapsed)} subject="the backend" startedAt={startedAt} />
      <HintFooter hints={['v for the next spinner word', 'q to quit']} />
    </>
  );
}

function Preview({ width }) {
  const [answers, setAnswers] = useState(null);
  return (
    <RainbowProvider>
      <Static items={FINISHED}>
        {(section, i) => <Box key={i} width={width}>{section}</Box>}
      </Static>
      <Box flexDirection="column" width={width}>
        <Section title="live: try it">
          {canType && !answers ? <Questions onDone={setAnswers} /> : <Running answers={answers} />}
        </Section>
      </Box>
    </RainbowProvider>
  );
}

const width = Number(process.argv[2]) || undefined;
const app = renderUI(<Preview width={width} />);
// Without a keyboard there is no way to press q: draw once and stop
if (!canType) app.unmount();
