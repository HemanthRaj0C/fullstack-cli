/**
 * Completion Screen - Shows success message and next steps after project generation
 * Uses absolute pixel calculations to ensure proper border rendering
 */

import blessed from 'blessed';
import { colors, appInfo, icons, labels } from '../theme.js';
import { getScreen, render } from '../screen.js';
import { displayName, getNextSteps, getEnvHint, getFrontendUrl, BACKEND_URL, hasSeparateBackend } from '../../../utils/meta.js';

/**
 * Show the completion screen
 * @param {Object} options - Configuration
 * @param {string} options.projectName - Name of the created project
 * @param {Object} options.selections - Stack selections (frontend, backend, database)
 * @param {Function} onExit - Callback when user exits
 */
/**
 * "Heads up" section for warnings collected during generation (blessed tags).
 * @param {string[]} warnings
 * @param {number} width - available text width
 * @returns {string} '' when there is nothing to show
 */
export function renderWarnings(warnings, width) {
  if (!warnings || warnings.length === 0) return '';
  const max = Math.max(20, width);
  const lines = warnings.map((w) => {
    const text = String(w).replace(/\s+/g, ' ').trim();
    const short = text.length > max ? `${text.slice(0, max - 3)}...` : text;
    return `   └ {#ffcc00-fg}${short}{/#ffcc00-fg}\n`;
  });
  return `{#ffcc00-fg}{bold}! Heads up{/bold}{/#ffcc00-fg}\n${lines.join('')}\n`;
}

export function showCompletionScreen(options, onExit) {
  const screen = getScreen();
  const { projectName, selections, warnings = [] } = options;
  const screenWidth = screen.width;
  const screenHeight = screen.height;
  
  let isActive = true;
  let animationTimer = null;
  let sparkleFrame = 0;
  
  // Sparkle animation frames  
  const sparkles = ['*', '+', '*', '+'];

  function ellipsize(value, maxLen) {
    const text = String(value ?? '').replace(/\s+/g, ' ').trim();
    if (maxLen <= 0) return '';
    if (text.length <= maxLen) return text;
    if (maxLen <= 3) return '.'.repeat(maxLen);
    return text.slice(0, maxLen - 3) + '...';
  }

  // Main container
  const container = blessed.box({
    parent: screen,
    top: 0,
    left: 0,
    width: screenWidth,
    height: screenHeight,
  });

  // ===== HEADER =====
  const header = blessed.box({
    parent: container,
    top: 0,
    left: 0,
    width: screenWidth,
    height: 3,
    content: `{red-fg}{bold} ${icons.success} ${labels.projectCreated} ${icons.success} {/bold}{/red-fg}`,
    align: 'center',
    valign: 'middle',
    tags: true,
    border: { type: 'line' },
    style: {
      border: { fg: colors.primary },
    },
  });

  // ===== SUCCESS BANNER =====
  const banner = blessed.box({
    parent: container,
    top: 3,
    left: 2,
    width: screenWidth - 4,
    height: 7,
    tags: true,
    border: { type: 'line' },
    style: {
      border: { fg: colors.secondary },
    },
    padding: { left: 2, right: 2, top: 1 },
  });

  const bannerText = blessed.text({
    parent: banner,
    top: 0,
    left: 0,
    width: screenWidth - 8, // screen - banner margins(4) - banner borders(2) - banner padding(2)
    tags: true,
    content: '',
  });

  // ===== NEXT STEPS PANEL =====
  const stepsPanel = blessed.box({
    parent: container,
    top: 10,
    left: 2,
    width: screenWidth - 4,
    height: screenHeight - 16,
    label: ` ${labels.nextSteps} `,
    border: { type: 'line' },
    style: {
      border: { fg: colors.primary },
      label: { fg: colors.secondary, bold: true },
    },
    tags: true,
    padding: { left: 2, right: 2, top: 1 },
  });

  const stepsContent = blessed.box({
    parent: stepsPanel,
    top: 0,
    left: 0,
    width: screenWidth - 8, // screen - panel left margin(2) - panel right margin(2) - panel border(2) - panel padding(2)
    height: screenHeight - 22,
    tags: true,
    scrollable: true,
  });

  // ===== FOOTER =====
  const footer = blessed.box({
    parent: container,
    bottom: 0,
    left: 0,
    width: screenWidth,
    height: 3,
    valign: 'middle',
    tags: true,
    padding: { left: 1 },
    border: { type: 'line' },
    style: {
      border: { fg: colors.muted },
    },
  });

  const footerLeft = blessed.text({
    parent: footer,
    top: 0,
    left: 2,
    content: `{#ffffff-fg}${icons.star}{/#ffffff-fg} {#ffffff-fg}Star us:{/#ffffff-fg} {#ff0000-fg}${appInfo.repo}{/#ff0000-fg}`,
    tags: true,
  });

  const footerRight = blessed.text({
    parent: footer,
    top: 0,
    right: 2,
    content: `{#ff0000-fg}{bold} ENTER {/bold}{/#ff0000-fg}{gray-fg}${labels.exitHint}{/gray-fg}`,
    tags: true,
  });

  // ===== RENDER FUNCTIONS =====
  
  function getDisplayName(value) {
    return displayName(value);
  }

  function renderBanner() {
    const sparkle = sparkles[sparkleFrame % sparkles.length];
    const nameDisplay = ellipsize(projectName, Math.max(12, screenWidth - 20));
    const frontendLanguageSuffix = selections.language ? ` (${getDisplayName(selections.language)})` : '';
    
    let content = '';
    content += `{#ff0000-fg}{bold}${sparkle} ${labels.successBanner} ${sparkle}{/bold}{/#ff0000-fg}\n\n`;
    content += `{gray-fg}Project:{/gray-fg}  {#ffffff-fg}{bold}${nameDisplay}{/bold}{/#ffffff-fg}\n`;
    content += `{gray-fg}Stack:{/gray-fg}    {#ff0000-fg}${getDisplayName(selections.frontend)}${frontendLanguageSuffix}{/#ff0000-fg}`;
    content += ` {gray-fg}+{/gray-fg} {#ff0000-fg}${getDisplayName(selections.backend)}{/#ff0000-fg}`;
    if (selections.database && selections.database !== 'none') {
      content += ` {gray-fg}+{/gray-fg} {#ff0000-fg}${getDisplayName(selections.database)}{/#ff0000-fg}`;
    }
    
    bannerText.setContent(content);
  }

  function renderSteps() {
    const isSeparateBackend = hasSeparateBackend(selections.backend);
    const commandWidth = Math.max(12, screenWidth - 26);
    const treeWidth = Math.max(12, screenWidth - 17);
    const envWidth = Math.max(18, screenWidth - 24);
    const projectDirDisplay = ellipsize(`${projectName}/`, treeWidth - 3);

    const stepLine = (num, text) =>
      `{#ff4d4d-fg}${icons.done}{/#ff4d4d-fg} {#ffffff-fg}{bold}Step ${num}:{/bold}{/#ffffff-fg} {#ffffff-fg}${text}{/#ffffff-fg}\n`;
    const commandLine = (cmd) => `   └ {#ff0000-fg}${ellipsize(cmd, commandWidth)}{/#ff0000-fg}\n`;
    const noteLine = (text) => `      {#7a7a7a-fg}${ellipsize(text, envWidth)}{/#7a7a7a-fg}\n`;

    let content = renderWarnings(warnings, envWidth);
    const steps = getNextSteps({ ...selections, projectName });
    steps.forEach((step, index) => {
      content += stepLine(index + 1, step.title);
      step.commands.forEach((cmd) => { content += commandLine(cmd); });
      if (step.title.includes('backend/.env')) {
        getEnvHint(selections.database, selections.backend).forEach((hint) => { content += noteLine(hint); });
      }
      if (step.title.startsWith('Start the backend')) content += noteLine(`→ Opens at ${BACKEND_URL}`);
      if (step.title.startsWith('Start the frontend') || step.title === 'Start the app') {
        content += noteLine(`→ Opens at ${getFrontendUrl(selections.frontend)}`);
      }
      content += '\n';
    });

    // Project structure - using simple ASCII for perfect alignment
    content += `{#ff0000-fg}[dir]{/#ff0000-fg} {#ffffff-fg}{bold}${labels.projectStructure}{/bold}{/#ffffff-fg}\n`;
    content += `   {#ff0000-fg}${projectDirDisplay}{/#ff0000-fg}\n`;
    
    // Build tree structure with consistent spacing - color entire lines
    const frontendFlavor = selections.language
      ? `${getDisplayName(selections.frontend)} (${getDisplayName(selections.language)})`
      : getDisplayName(selections.frontend);
    const frontendLine = ellipsize(`|-- frontend/      # ${frontendFlavor} app`, treeWidth);
    content += `{#7a7a7a-fg}   ${frontendLine}{/#7a7a7a-fg}\n`;
    
    if (isSeparateBackend) {
      const backendLine = ellipsize(`|-- backend/       # ${getDisplayName(selections.backend)} server`, treeWidth);
      content += `{#7a7a7a-fg}   ${backendLine}{/#7a7a7a-fg}\n`;
    }
    
    const readmeLine = ellipsize('L-- README.md      # Getting started guide', treeWidth);
    content += `{#7a7a7a-fg}   ${readmeLine}{/#7a7a7a-fg}\n`;
    
    stepsContent.setContent(content);
  }

  function doRender() {
    renderBanner();
    renderSteps();
    render();
  }

  // Start animation
  animationTimer = setInterval(() => {
    if (!isActive) return;
    sparkleFrame++;
    renderBanner();
    render();
  }, 500);

  // Key handlers
  function handleExit() {
    if (!isActive) return;
    isActive = false;
    if (animationTimer) clearInterval(animationTimer);
    screen.unkey(['enter', 'space', 'escape', 'q'], handleExit);
    container.destroy();
    render();
    onExit();
  }

  screen.key(['enter', 'space', 'escape', 'q'], handleExit);

  // Initial render
  doRender();
  screen.render();
}
