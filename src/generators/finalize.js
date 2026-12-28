/**
 * Final steps: remove nested git repos created by scaffolders, write root
 * files, and initialize git. No UI here: callers decide how to show progress.
 */
import path from 'path';
import fs from 'fs-extra';
import { runCommand } from '../utils/run.js';
import { displayName, getFrontendUrl, BACKEND_URL, hasSeparateBackend, PYTHON_UNIX, PYTHON_WINDOWS } from '../utils/meta.js';

/**
 * Remove .git folders created by create-next-app etc. inside frontend/ and backend/.
 * @param {string} projectPath
 */
export async function removeNestedGit(projectPath) {
  for (const part of ['frontend', 'backend']) {
    await fs.remove(path.join(projectPath, part, '.git'));
  }
}

const NO_IDENTITY_MESSAGE =
  'Git repository created, but the first commit was skipped: set git user.name and user.email, then run "git commit".';

/** Signing or a hook may wait for input that nobody can give. */
const GIT_TIMEOUT_MS = 60 * 1000;

/**
 * git init + add + first commit.
 * @param {string} projectPath
 * @param {{signal?: AbortSignal, timeoutMs?: number}} [options] - signal: stops git
 * @returns {Promise<{status: 'committed'|'no-commit'|'failed', message: string}>}
 */
export async function initGit(projectPath, { signal, timeoutMs = GIT_TIMEOUT_MS } = {}) {
  const git = (...args) => runCommand('git', args, { cwd: projectPath, signal, timeout: timeoutMs });
  try {
    await git('init');
  } catch (error) {
    return { status: 'failed', message: `Git init skipped: ${error.shortMessage || error.message}` };
  }

  try {
    await git('add', '.');
    await git('commit', '-m', 'Initial commit from FullStack CLI');
    return { status: 'committed', message: 'Git repository initialized' };
  } catch (error) {
    const output = `${error.stderr || ''}${error.stdout || ''}`;
    const missingIdentity = /Please tell me who you are|user\.(name|email)|empty ident|unable to auto-detect email/i.test(output);
    return {
      status: 'no-commit',
      message: missingIdentity
        ? NO_IDENTITY_MESSAGE
        : `Git repository created, but the first commit failed: ${error.shortMessage || error.message}`,
    };
  }
}

/**
 * Write the root .gitignore and README.md.
 * @param {{projectName: string, frontend: string, language: string, backend: string, database: string}} answers
 * @param {string} projectPath
 */
export async function writeRootFiles(answers, projectPath) {
  // Create root .gitignore
  const gitignore = `# Dependencies
node_modules/
venv/
.venv/

# Environment
.env
.env.local
.env.*.local

# Build
.next/
dist/
build/
__pycache__/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db
`;

  await fs.writeFile(path.join(projectPath, '.gitignore'), gitignore);

  // Create root README (also read by anyone who clones the project later,
  // so it keeps the install steps; every command runs from the project root)
  const separate = hasSeparateBackend(answers.backend);
  const isPython = answers.backend === 'fastapi';
  const frontendUrl = getFrontendUrl(answers.frontend);
  const healthUrl = separate ? `${BACKEND_URL}/api/health` : `${frontendUrl}/api/health`;
  const backendInstall = isPython
    ? `(cd backend && ${PYTHON_UNIX.install})`
    : '(cd backend && npm install)';
  const backendRun = isPython
    ? `cd backend && ${PYTHON_UNIX.run}`
    : 'cd backend && npm run dev';

  const readme = `# ${answers.projectName}

Full-stack application generated with FullStack CLI.

## Stack
- **Frontend**: ${displayName(answers.frontend)} (${displayName(answers.language || 'js')})
- **Backend**: ${displayName(answers.backend)}
- **Database**: ${displayName(answers.database)}

## Getting Started

All commands run from this folder.

### Install Dependencies

\`\`\`bash
(cd frontend && npm install)
${separate ? backendInstall + '\n' : ''}\`\`\`
${separate && answers.database !== 'none' ? `
### Configure Environment

Edit \`backend/.env\` with your database credentials.
` : ''}
### Start Development

\`\`\`bash
${separate ? `# Terminal 1 - Backend
${backendRun}

# Terminal 2 - Frontend
` : ''}cd frontend && npm run dev
\`\`\`

### On Windows

Run the commands one at a time: Windows PowerShell does not know \`&&\`.
${isPython ? `The backend needs these instead, inside the \`backend\` folder:

\`\`\`powershell
${PYTHON_WINDOWS.install.split(' && ').join('\n')}
${PYTHON_WINDOWS.run}
\`\`\`
` : ''}
### URLs
- Frontend: ${frontendUrl}
${separate ? `- Backend: ${BACKEND_URL}\n` : ''}- Health Check: ${healthUrl}

## Backend Status Indicator

The frontend includes a visual indicator in the top-right corner showing backend connection status:
- 🔄 **Checking** - Connecting to backend
- ✅ **Connected** - Backend is running
- ❌ **Disconnected** - Backend is not reachable
`;

  await fs.writeFile(path.join(projectPath, 'README.md'), readme);
}
