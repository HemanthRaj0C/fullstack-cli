import path from 'path';
import fs from 'fs-extra';
import chalk from 'chalk';
import ora from 'ora';
import { insertAfterFirstJsxOpenTag } from './jsxInject.js';

/**
 * Add the BackendStatus badge to a freshly scaffolded frontend. Never throws:
 * on failure it warns (ora in classic mode, `logger(msg, 'warning')` otherwise).
 * @param {(message: string, type?: string) => void} [logger]
 */
export async function injectBackendStatus(frontendPath, framework, isTypeScript, isIntegrated, backendUrl, logger) {
  const tuiMode = process.env.CREATE_FS_TUI === '1';
  const spinner = tuiMode ? null : ora({ text: 'Adding BackendStatus component...', color: 'red' }).start();

  try {
    switch (framework) {
      case 'nextjs':
        await injectNextJS(frontendPath, isTypeScript, isIntegrated);
        break;
      case 'react-vite':
        await injectReactVite(frontendPath, isTypeScript, backendUrl);
        break;
      case 'svelte':
        await injectSvelte(frontendPath, backendUrl);
        break;
    }
    if (spinner) {
      spinner.succeed(chalk.dim('BackendStatus component added'));
    }
  } catch (error) {
    const message = `Could not auto-inject BackendStatus: ${error.message}`;
    if (spinner) {
      spinner.warn(chalk.red(message));
    } else if (typeof logger === 'function') {
      logger(message, 'warning');
    }
  }
}

/**
 * Render <BackendStatus /> as the first child of the returned JSX, then let
 * `addImport` add the import. Throws (before anything is written) if there is
 * no safe spot.
 */
function addBackendStatusToJsx(content, filePath, addImport) {
  const injected = insertAfterFirstJsxOpenTag(content, '<BackendStatus />');
  if (injected === null) {
    throw new Error(`could not find a place to insert <BackendStatus /> in ${path.basename(filePath)}`);
  }
  return addImport(injected);
}

// ============== NEXT.JS ==============
async function injectNextJS(frontendPath, isTypeScript, isIntegrated) {
  const ext = isTypeScript ? 'tsx' : 'jsx';
  
  // Determine if using App Router or Pages Router
  const appDir = path.join(frontendPath, 'app');
  const srcAppDir = path.join(frontendPath, 'src', 'app');
  
  let targetDir;
  if (await fs.pathExists(appDir)) {
    targetDir = appDir;
  } else if (await fs.pathExists(srcAppDir)) {
    targetDir = srcAppDir;
  } else {
    throw new Error('Could not find app directory');
  }

  // Create components directory
  const componentsDir = path.join(targetDir, 'components');
  await fs.ensureDir(componentsDir);

  // Backend URL - use relative path for integrated, absolute for separate
  const backendUrl = isIntegrated ? '/api/health' : 'http://localhost:5000/api/health';

  // Create BackendStatus component
  const componentCode = getNextJSBackendStatusCode(isTypeScript, backendUrl);
  await fs.writeFile(
    path.join(componentsDir, `BackendStatus.${ext}`),
    componentCode
  );

  // Integrated backend: the badge polls /api/health, so the route must exist.
  if (isIntegrated) {
    await writeNextHealthRoute(targetDir, isTypeScript);
  }

  // Try to modify page file
  // create-next-app uses .js/.ts (not .jsx/.tsx), so try both
  const pageExts = isTypeScript ? ['page.tsx', 'page.ts'] : ['page.jsx', 'page.js'];
  const pageFile = await findFirstFile(targetDir, pageExts);
  if (!pageFile) {
    throw new Error(`no ${pageExts.join(' or ')} found in ${path.relative(frontendPath, targetDir) || '.'}; add <BackendStatus /> to your page yourself`);
  }
  await modifyNextJSPage(pageFile);
}

function getNextJSBackendStatusCode(isTypeScript, backendUrl) {
  if (isTypeScript) {
    return `'use client'
import { useEffect, useState } from 'react'

type Status = 'checking' | 'connected' | 'disconnected'

export default function BackendStatus() {
  const [backendStatus, setBackendStatus] = useState<Status>('checking')
  const [dbStatus, setDbStatus] = useState<Status | null>(null)
  
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('${backendUrl}')
        if (res.ok) {
          const data = await res.json()
          setBackendStatus('connected')
          if (typeof data.database === 'boolean') {
            setDbStatus(data.database ? 'connected' : 'disconnected')
          }
        } else {
          setBackendStatus('disconnected')
          setDbStatus(prev => prev !== null ? 'disconnected' : null)
        }
      } catch {
        setBackendStatus('disconnected')
        setDbStatus(prev => prev !== null ? 'disconnected' : null)
      }
    }
    
    checkHealth()
    const interval = setInterval(checkHealth, 5000)
    return () => clearInterval(interval)
  }, [])
  
  const colors: Record<Status, string> = {
    checking: '#ff8a8a',
    connected: '#ff4d4d',
    disconnected: '#ff0000'
  }
  
  const labels: Record<Status, string> = {
    checking: 'Checking...',
    connected: 'Connected',
    disconnected: 'Disconnected'
  }
  
  return (
    <div style={{
      position: 'fixed',
      top: '1rem',
      right: '1rem',
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(255, 255, 255, 0.1)',
      color: 'rgba(255, 255, 255, 0.9)',
      padding: '0.5rem 0.875rem',
      borderRadius: '0.75rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.375rem',
      zIndex: 50,
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '0.8125rem',
      fontWeight: 500,
      letterSpacing: '-0.01em',
      transition: 'all 0.2s ease'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <span style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: colors[backendStatus],
          boxShadow: \`0 0 8px \${colors[backendStatus]}\`
        }} />
        <span>Backend: {labels[backendStatus]}</span>
      </div>
      {dbStatus && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: colors[dbStatus],
            boxShadow: \`0 0 8px \${colors[dbStatus]}\`
          }} />
          <span>Database: {labels[dbStatus]}</span>
        </div>
      )}
    </div>
  )
}
`;
  }

  return `'use client'
import { useEffect, useState } from 'react'

export default function BackendStatus() {
  const [backendStatus, setBackendStatus] = useState('checking')
  const [dbStatus, setDbStatus] = useState(null)
  
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('${backendUrl}')
        if (res.ok) {
          const data = await res.json()
          setBackendStatus('connected')
          if (typeof data.database === 'boolean') {
            setDbStatus(data.database ? 'connected' : 'disconnected')
          }
        } else {
          setBackendStatus('disconnected')
          setDbStatus(prev => prev !== null ? 'disconnected' : null)
        }
      } catch {
        setBackendStatus('disconnected')
        setDbStatus(prev => prev !== null ? 'disconnected' : null)
      }
    }
    
    checkHealth()
    const interval = setInterval(checkHealth, 5000)
    return () => clearInterval(interval)
  }, [])
  
  const colors = {
    checking: '#ff8a8a',
    connected: '#ff4d4d',
    disconnected: '#ff0000'
  }
  
  const labels = {
    checking: 'Checking...',
    connected: 'Connected',
    disconnected: 'Disconnected'
  }
  
  return (
    <div style={{
      position: 'fixed',
      top: '1rem',
      right: '1rem',
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(255, 255, 255, 0.1)',
      color: 'rgba(255, 255, 255, 0.9)',
      padding: '0.5rem 0.875rem',
      borderRadius: '0.75rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.375rem',
      zIndex: 50,
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '0.8125rem',
      fontWeight: 500,
      letterSpacing: '-0.01em',
      transition: 'all 0.2s ease'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <span style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: colors[backendStatus],
          boxShadow: \`0 0 8px \${colors[backendStatus]}\`
        }} />
        <span>Backend: {labels[backendStatus]}</span>
      </div>
      {dbStatus && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: colors[dbStatus],
            boxShadow: \`0 0 8px \${colors[dbStatus]}\`
          }} />
          <span>Database: {labels[dbStatus]}</span>
        </div>
      )}
    </div>
  )
}
`;
}

const NEXT_HEALTH_ROUTE = `export async function GET() {
  return Response.json({
    status: 'ok',
    message: 'Backend is running!',
    timestamp: new Date().toISOString(),
  })
}
`;

/** Create <appDir>/api/health/route.(ts|js) unless the user already has one. */
async function writeNextHealthRoute(appDir, isTypeScript) {
  const routeDir = path.join(appDir, 'api', 'health');
  const existing = await findFirstFile(routeDir, ['route.ts', 'route.js', 'route.tsx', 'route.jsx']);
  if (existing) return;

  await fs.outputFile(path.join(routeDir, isTypeScript ? 'route.ts' : 'route.js'), NEXT_HEALTH_ROUTE);
}

async function modifyNextJSPage(pageFile) {
  const content = await fs.readFile(pageFile, 'utf-8');
  if (content.includes('BackendStatus')) return;

  const importStatement = `import BackendStatus from './components/BackendStatus'\n`;
  const patched = addBackendStatusToJsx(content, pageFile, (code) =>
    /(['"])use client\1/.test(code)
      ? code.replace(/(['"]use client['"];?[ \t]*\n?)/, `$1${importStatement}`)
      : importStatement + code
  );
  await fs.writeFile(pageFile, patched);
}

// ============== REACT + VITE ==============
async function injectReactVite(frontendPath, isTypeScript, backendUrl) {
  const ext = isTypeScript ? 'tsx' : 'jsx';
  
  // Create components directory
  const componentsDir = path.join(frontendPath, 'src', 'components');
  await fs.ensureDir(componentsDir);

  // Create BackendStatus component
  const componentCode = getReactBackendStatusCode(isTypeScript, backendUrl);
  await fs.writeFile(
    path.join(componentsDir, `BackendStatus.${ext}`),
    componentCode
  );

  // Try to modify App file
  // Vite uses .jsx/.tsx, but check both extensions for safety
  const srcDir = path.join(frontendPath, 'src');
  const appExts = isTypeScript ? ['App.tsx', 'App.ts'] : ['App.jsx', 'App.js'];
  const appFile = await findFirstFile(srcDir, appExts);
  if (!appFile) {
    throw new Error(`no ${appExts.join(' or ')} found in src; add <BackendStatus /> to your app yourself`);
  }
  await modifyReactApp(appFile);
}

function getReactBackendStatusCode(isTypeScript, backendUrl) {
  if (isTypeScript) {
    return `import { useEffect, useState } from 'react'

type Status = 'checking' | 'connected' | 'disconnected'

export default function BackendStatus() {
  const [backendStatus, setBackendStatus] = useState<Status>('checking')
  const [dbStatus, setDbStatus] = useState<Status | null>(null)
  
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('${backendUrl}')
        if (res.ok) {
          const data = await res.json()
          setBackendStatus('connected')
          if (typeof data.database === 'boolean') {
            setDbStatus(data.database ? 'connected' : 'disconnected')
          }
        } else {
          setBackendStatus('disconnected')
          setDbStatus(prev => prev !== null ? 'disconnected' : null)
        }
      } catch {
        setBackendStatus('disconnected')
        setDbStatus(prev => prev !== null ? 'disconnected' : null)
      }
    }
    
    checkHealth()
    const interval = setInterval(checkHealth, 5000)
    return () => clearInterval(interval)
  }, [])
  
  const colors: Record<Status, string> = {
    checking: '#ff8a8a',
    connected: '#ff4d4d',
    disconnected: '#ff0000'
  }
  
  const labels: Record<Status, string> = {
    checking: 'Checking...',
    connected: 'Connected',
    disconnected: 'Disconnected'
  }
  
  return (
    <div style={{
      position: 'fixed',
      top: '1rem',
      right: '1rem',
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(255, 255, 255, 0.1)',
      color: 'rgba(255, 255, 255, 0.9)',
      padding: '0.5rem 0.875rem',
      borderRadius: '0.75rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.375rem',
      zIndex: 50,
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '0.8125rem',
      fontWeight: 500
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <span style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: colors[backendStatus],
          boxShadow: \`0 0 8px \${colors[backendStatus]}\`
        }} />
        <span>Backend: {labels[backendStatus]}</span>
      </div>
      {dbStatus && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: colors[dbStatus],
            boxShadow: \`0 0 8px \${colors[dbStatus]}\`
          }} />
          <span>Database: {labels[dbStatus]}</span>
        </div>
      )}
    </div>
  )
}
`;
  }

  return `import { useEffect, useState } from 'react'

export default function BackendStatus() {
  const [backendStatus, setBackendStatus] = useState('checking')
  const [dbStatus, setDbStatus] = useState(null)
  
  useEffect(() => {
    const checkHealth = async () => {
      try {
        const res = await fetch('${backendUrl}')
        if (res.ok) {
          const data = await res.json()
          setBackendStatus('connected')
          if (typeof data.database === 'boolean') {
            setDbStatus(data.database ? 'connected' : 'disconnected')
          }
        } else {
          setBackendStatus('disconnected')
          setDbStatus(prev => prev !== null ? 'disconnected' : null)
        }
      } catch {
        setBackendStatus('disconnected')
        setDbStatus(prev => prev !== null ? 'disconnected' : null)
      }
    }
    
    checkHealth()
    const interval = setInterval(checkHealth, 5000)
    return () => clearInterval(interval)
  }, [])
  
  const colors = {
    checking: '#ff8a8a',
    connected: '#ff4d4d',
    disconnected: '#ff0000'
  }
  
  const labels = {
    checking: 'Checking...',
    connected: 'Connected',
    disconnected: 'Disconnected'
  }
  
  return (
    <div style={{
      position: 'fixed',
      top: '1rem',
      right: '1rem',
      backgroundColor: 'rgba(0, 0, 0, 0.8)',
      backdropFilter: 'blur(8px)',
      border: '1px solid rgba(255, 255, 255, 0.1)',
      color: 'rgba(255, 255, 255, 0.9)',
      padding: '0.5rem 0.875rem',
      borderRadius: '0.75rem',
      display: 'flex',
      flexDirection: 'column',
      gap: '0.375rem',
      zIndex: 50,
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '0.8125rem',
      fontWeight: 500
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <span style={{
          width: '8px',
          height: '8px',
          borderRadius: '50%',
          backgroundColor: colors[backendStatus],
          boxShadow: \`0 0 8px \${colors[backendStatus]}\`
        }} />
        <span>Backend: {labels[backendStatus]}</span>
      </div>
      {dbStatus && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: colors[dbStatus],
            boxShadow: \`0 0 8px \${colors[dbStatus]}\`
          }} />
          <span>Database: {labels[dbStatus]}</span>
        </div>
      )}
    </div>
  )
}
`;
}

async function modifyReactApp(appFile) {
  const content = await fs.readFile(appFile, 'utf-8');
  if (content.includes('BackendStatus')) return;

  const importStatement = `import BackendStatus from './components/BackendStatus'\n`;
  const patched = addBackendStatusToJsx(content, appFile, (code) => {
    // Place the import after the last top-level import, or at the very top.
    const importRegex = /^import .+ from .+$/gm;
    let lastImportEnd = 0;
    let match;
    while ((match = importRegex.exec(code)) !== null) {
      lastImportEnd = match.index + match[0].length;
    }
    return lastImportEnd > 0
      ? code.slice(0, lastImportEnd) + '\n' + importStatement.trimEnd() + code.slice(lastImportEnd)
      : importStatement + code;
  });
  await fs.writeFile(appFile, patched);
}

// ============== SVELTE ==============
async function injectSvelte(frontendPath, backendUrl) {
  
  // Create lib/components directory
  const componentsDir = path.join(frontendPath, 'src', 'lib', 'components');
  await fs.ensureDir(componentsDir);

  // Create BackendStatus component
  const componentCode = getSvelteBackendStatusCode(backendUrl);
  await fs.writeFile(
    path.join(componentsDir, 'BackendStatus.svelte'),
    componentCode
  );

  // Try to modify +page.svelte
  const routesDir = path.join(frontendPath, 'src', 'routes');
  const pageFile = path.join(routesDir, '+page.svelte');
  
  if (!(await fs.pathExists(pageFile))) {
    throw new Error('no src/routes/+page.svelte found; add <BackendStatus /> to your page yourself');
  }
  await modifySveltePage(pageFile);
}

function getSvelteBackendStatusCode(backendUrl) {
  return `<script>
  import { onMount, onDestroy } from 'svelte';
  
  let backendStatus = 'checking';
  let dbStatus = null;
  let interval;
  
  const colors = {
    checking: '#ff8a8a',
    connected: '#ff4d4d',
    disconnected: '#ff0000'
  };
  
  const labels = {
    checking: 'Checking...',
    connected: 'Connected',
    disconnected: 'Disconnected'
  };
  
  async function checkHealth() {
    try {
      const res = await fetch('${backendUrl}');
      if (res.ok) {
        const data = await res.json();
        backendStatus = 'connected';
        if (typeof data.database === 'boolean') {
          dbStatus = data.database ? 'connected' : 'disconnected';
        }
      } else {
        backendStatus = 'disconnected';
        if (dbStatus !== null) dbStatus = 'disconnected';
      }
    } catch {
      backendStatus = 'disconnected';
      if (dbStatus !== null) dbStatus = 'disconnected';
    }
  }
  
  onMount(() => {
    checkHealth();
    interval = setInterval(checkHealth, 5000);
  });
  
  onDestroy(() => {
    if (interval) clearInterval(interval);
  });
</script>

<div class="status-container">
  <div class="status-row">
    <span class="dot" style="background-color: {colors[backendStatus]}; box-shadow: 0 0 8px {colors[backendStatus]};"></span>
    <span class="text">Backend: {labels[backendStatus]}</span>
  </div>
  {#if dbStatus}
    <div class="status-row">
      <span class="dot" style="background-color: {colors[dbStatus]}; box-shadow: 0 0 8px {colors[dbStatus]};"></span>
      <span class="text">Database: {labels[dbStatus]}</span>
    </div>
  {/if}
</div>

<style>
  .status-container {
    position: fixed;
    top: 1rem;
    right: 1rem;
    background: rgba(0, 0, 0, 0.8);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: rgba(255, 255, 255, 0.9);
    padding: 0.5rem 0.875rem;
    border-radius: 0.75rem;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.3);
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    z-index: 50;
    font-family: system-ui, -apple-system, sans-serif;
    font-size: 0.75rem;
  }
  
  .status-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }
  
  .text {
    font-weight: 500;
  }
</style>
`;
}

async function modifySveltePage(pageFile) {
  let content = await fs.readFile(pageFile, 'utf-8');
  
  if (content.includes('BackendStatus')) {
    return;
  }

  // Check if there's a script tag
  if (content.includes('<script')) {
    // Add import inside existing script
    content = content.replace(
      /<script([^>]*)>/,
      `<script$1>\n  import BackendStatus from '../lib/components/BackendStatus.svelte';`
    );
  } else {
    // Add script tag at the top
    content = `<script>\n  import BackendStatus from '../lib/components/BackendStatus.svelte';\n</script>\n\n` + content;
  }

  // Add component at the end
  content = content + '\n\n<BackendStatus />\n';

  await fs.writeFile(pageFile, content);
}

// ============== HELPERS ==============
async function findFirstFile(dir, filenames) {
  try {
    const files = await fs.readdir(dir);
    for (const filename of filenames) {
      if (files.includes(filename)) {
        return path.join(dir, filename);
      }
    }
    return null;
  } catch {
    return null;
  }
}
