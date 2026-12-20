/**
 * Final steps shared by classic and TUI modes: remove nested git repos created
 * by scaffolders, write root files, and initialize git. No UI here: callers
 * decide how to show progress.
 */
import path from 'path';
import fs from 'fs-extra';
import { execa } from 'execa';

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

/**
 * git init + add + first commit.
 * @param {string} projectPath
 * @returns {Promise<{status: 'committed'|'no-commit'|'failed', message: string}>}
 */
export async function initGit(projectPath) {
  try {
    await execa('git', ['init'], { cwd: projectPath });
  } catch (error) {
    return { status: 'failed', message: `Git init skipped: ${error.shortMessage || error.message}` };
  }

  try {
    await execa('git', ['add', '.'], { cwd: projectPath });
    await execa('git', ['commit', '-m', 'Initial commit from FullStack CLI'], { cwd: projectPath });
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
  const frontendName = answers.frontend === 'nextjs'
    ? 'Next.js'
    : answers.frontend === 'react-vite'
      ? 'React + Vite'
      : 'SvelteKit';
  const frontendLanguage = answers.language === 'ts' ? 'TypeScript' : 'JavaScript';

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

  // Create root README
  const readme = `# ${answers.projectName}

Full-stack application generated with FullStack CLI.

## Stack
- **Frontend**: ${frontendName} (${frontendLanguage})
- **Backend**: ${answers.backend === 'nextjs-api' ? 'Next.js API Routes' : answers.backend === 'express' ? 'Express' : answers.backend === 'fastify' ? 'Fastify' : 'FastAPI'}
- **Database**: ${answers.database === 'none' ? 'None' : answers.database.charAt(0).toUpperCase() + answers.database.slice(1)}

## Getting Started

### Install Dependencies

\`\`\`bash
# Frontend
cd frontend
npm install

${answers.backend !== 'nextjs-api' ? `# Backend
cd ../backend
${answers.backend === 'fastapi' ? 'pip install -r requirements.txt' : 'npm install'}` : ''}
\`\`\`

### Configure Environment

${answers.backend !== 'nextjs-api' ? `1. Edit \`backend/.env\` with your database credentials` : ''}

### Start Development

\`\`\`bash
${answers.backend !== 'nextjs-api' ? `# Terminal 1 - Backend
cd backend
${answers.backend === 'fastapi' ? 'uvicorn main:app --reload --port 5000' : 'npm run dev'}

# Terminal 2 - Frontend` : '# Frontend'}
cd frontend
npm run dev
\`\`\`

### URLs
- Frontend: http://localhost:3000
${answers.backend !== 'nextjs-api' ? '- Backend: http://localhost:5000' : ''}
${answers.backend !== 'nextjs-api' ? '- Health Check: http://localhost:5000/api/health' : ''}

## Backend Status Indicator

The frontend includes a visual indicator in the top-right corner showing backend connection status:
- 🔄 **Checking** - Connecting to backend
- ✅ **Connected** - Backend is running
- ❌ **Disconnected** - Backend is not reachable
`;

  await fs.writeFile(path.join(projectPath, 'README.md'), readme);
}
