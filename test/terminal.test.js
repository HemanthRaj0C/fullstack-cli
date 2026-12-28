/** The real program in a real terminal (a pty from Python, because Node has none). */
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import fs from 'fs-extra';
import { execa } from 'execa';
import { createSandbox } from './helpers.js';

const skip = (process.platform === 'win32' || spawnSync('python3', ['-c', 'import pty']).status !== 0) && 'needs python3 with pty';

// Runs argv in a terminal until `wanted` is on screen, closes the terminal, and waits for the program to end
const PTY = `
import json, os, pty, select, signal, sys, time, fcntl, termios, struct
wanted, argv = sys.argv[1], sys.argv[2:]
pid, fd = pty.fork()
if pid == 0:
    os.execvp(argv[0], argv)
fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', 40, 100, 0, 0))
screen, end, seen = b'', time.time() + 15, False
while time.time() < end and not seen:
    if select.select([fd], [], [], 0.1)[0]:
        try: screen += os.read(fd, 65536)
        except OSError: break
    seen = wanted.encode() in screen
time.sleep(0.3)
os.close(fd)
end, code = time.time() + 15, None
while time.time() < end and code is None:
    done, status = os.waitpid(pid, os.WNOHANG)
    if done: code = os.waitstatus_to_exitcode(status)
    else: time.sleep(0.02)
if code is None: os.kill(pid, signal.SIGKILL)
print(json.dumps({'seen': seen, 'code': code, 'screen': screen.decode(errors='replace')}))
`;
const SCRIPT = `
  import { runProject } from ${JSON.stringify(new URL('../src/runProject.js', import.meta.url).href)};
  process.exitCode = await runProject({ given: JSON.parse(process.env.GIVEN) });
`;

let sandbox;
before(async () => {
  sandbox = await createSandbox();
  await sandbox.setBin('npx', SCAFFOLD);
});
after(() => sandbox.restore());

async function closeTerminalAt(wanted, { given = {}, env = {}, prepare = async () => {} } = {}) {
  const cwd = await fs.mkdtemp(path.join(sandbox.root, 'terminal-'));
  await prepare(cwd);
  const errors = path.join(sandbox.root, `${path.basename(cwd)}.err`);
  const node = [process.execPath, '--import', new URL('../scripts/jsx.js', import.meta.url).href, '--input-type=module', '-e', SCRIPT];
  // stderr to a file: a crash report could not be read from a closed terminal
  const { stdout } = await execa('python3', ['-c', PTY, wanted, 'sh', '-c', `exec "$@" 2>${errors}`, 'sh', ...node], {
    cwd, extendEnv: false, env: { ...process.env, CI: undefined, TERM: 'xterm-256color', GIVEN: JSON.stringify(given), ...env },
  });
  return { cwd, ...JSON.parse(stdout), errors: await fs.readFile(errors, 'utf8') };
}
const GIVEN = { projectName: 'shop', frontend: 'react-vite', language: 'js', backend: 'express', database: 'none' };
// Like create-next-app: its npm goes on writing for as long as it runs
const SCAFFOLD = `trap 'exit 0' TERM INT HUP; sh -c 'trap "" HUP; while true; do mkdir -p frontend; date > frontend/x; sleep 0.02; done' & echo busy; wait`;

/** Ended as it should. Node 22.16 itself crashes when it exits without its terminal, after our cleanup. */
function assertHungUp({ code, errors }) {
  if (!(code === -6 && errors.includes('node::ResetStdio'))) assert.equal(code, 129, errors);
  assert.doesNotMatch(errors, /EIO|Unhandled|TypeError/);
}

describe('in a real terminal', { skip, concurrency: 3 }, () => {
  for (const env of [{ CI: '' }, { CI: 'false' }, { CONTINUOUS_INTEGRATION: '1' }]) {
    test(`the first question is shown with ${JSON.stringify(env)}`, async () => {
      const run = await closeTerminalAt('Project name', { env });
      assert.ok(run.seen, run.screen);
    });
  }

  test('closing the terminal at a question ends the program', async () => {
    const run = await closeTerminalAt('Project name');
    assertHungUp(run);
  });

  for (const ci of [undefined, '1']) {
    test(`closing the terminal during a run ${ci ? 'without the UI ' : ''}cleans up`, async () => {
      const fresh = await closeTerminalAt('Scaffolding', { given: GIVEN, env: { CI: ci } });
      assertHungUp(fresh);
      assert.deepEqual(await fs.readdir(fresh.cwd), []);

      const replaced = await closeTerminalAt('Scaffolding', {
        given: { ...GIVEN, overwrite: true }, env: { CI: ci }, prepare: (cwd) => fs.outputFile(path.join(cwd, 'shop', 'mine.txt'), 'mine'),
      });
      assertHungUp(replaced);
      await new Promise((resolve) => { setTimeout(resolve, 200); });
      assert.deepEqual(await fs.readdir(replaced.cwd), ['shop']);
      assert.deepEqual(await fs.readdir(path.join(replaced.cwd, 'shop')), ['mine.txt']);
    });
  }
});
