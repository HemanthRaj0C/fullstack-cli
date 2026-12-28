import path from 'node:path';
import fs from 'fs-extra';
import { Box, Static, useApp, useInput } from 'ink';
import { VERSION } from '../../utils/meta.js';
import { Welcome } from './components/Welcome.jsx';
import { renderUI } from './render.jsx';
import { Wizard } from './Wizard.jsx';

/** The welcome box, printed once and never redrawn. */
export function WelcomeOnce() {
  return (
    <Static items={[VERSION]} style={{ width: '100%' }}>
      {(version) => <Box key="welcome" marginY={1}><Welcome version={version} /></Box>}
    </Static>
  );
}

function App({ given, folderExists }) {
  const { exit } = useApp();
  useInput((input, key) => {
    // Keys pressed very quickly arrive together, with ctrl+c as \x03 among them
    if ((key.ctrl && input === 'c') || input.includes('\x03')) exit({ status: 'interrupted' });
  });

  return (
    <>
      <WelcomeOnce />
      <Wizard given={given} folderExists={folderExists} onDone={(answers) => exit({ status: 'answered', answers })} />
    </>
  );
}

/**
 * Run the interactive UI.
 * @param {{given?: object, cwd?: string}} [options] - given: answers from the command line
 * @returns {Promise<{status: 'answered', answers: object} | {status: 'interrupted'}>}
 */
export async function runUI({ given = {}, cwd = process.cwd() } = {}) {
  const folderExists = (name) => fs.pathExistsSync(path.join(cwd, name));
  const app = renderUI(<App given={given} folderExists={folderExists} />, { exitOnCtrlC: false });
  return app.waitUntilExit();
}
