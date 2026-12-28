/**
 * Blessed TUI - Main entry point
 * Fullscreen terminal UI for create-fs-cli
 */

import { createScreen, render, cleanup, clearScreen } from './screen.js';
import { showBootScreen } from './screens/BootScreen.js';
import { showSelectScreen } from './screens/SelectScreen.js';
import { showProgressScreen } from './screens/ProgressScreen.js';
import { showCompletionScreen } from './screens/CompletionScreen.js';
import { showErrorScreen, getCleanupFooter } from './screens/ErrorScreen.js';
import { createBlessedReporter } from './reporter.js';
import { normalizeStackSelection } from '../../utils/stack.js';
import { generateProject } from '../../engine/generateProject.js';
import path from 'path';

// Shared exit resolver (set by fullscreen promise)
let exitResolver = null;

/**
 * Clean exit - cleanup screen and exit process so terminal is fully restored.
 * Calling process.exit() is required to ensure the alternate screen buffer
 * is fully released, which restores animated shell prompts (Starship, etc.).
 */
function exitTUI(code = 0) {
  cleanup();
  if (exitResolver) {
    exitResolver();
    exitResolver = null;
  }
  // Force process exit so the terminal is fully restored — without this,
  // the alternate screen buffer may linger, breaking shell prompt animations.
  process.exit(code);
}

/**
 * Run the fullscreen TUI application
 * @param {Object} options - Options
 * @param {boolean} options.skipBoot - Skip boot screen and go directly to selection
 * @returns {Promise} - Resolves when TUI completes
 */
export async function fullscreen(options = {}) {
  const { skipBoot = true } = options; // projectName/language can be pre-filled via CLI args
  
  // Initialize screen
  const screen = createScreen();
  
  // Return a Promise that only resolves when the TUI exits
  return new Promise((resolve) => {
    // Store the resolver for use by other functions
    exitResolver = resolve;
    
    // Handle cleanup on exit signals
    const handleExit = () => {
      exitTUI(130); // interrupted
      // exitTUI() already calls process.exit()
    };

    process.on('SIGINT', handleExit);
    process.on('SIGTERM', handleExit);

    // Function to start selection
    const startSelection = () => {
      showSelectScreen(
        async (selections) => {
          // User completed selection — projectName is part of selections now
          await runGeneration(selections);
        },
        () => {
          // User cancelled
          exitTUI();
        },
        options.initialProjectName,  // pre-fill project name if provided via CLI arg
        options.initialLanguage      // pre-select language if provided via CLI arg
      );
    };

    if (skipBoot) {
      // Go directly to selection screen
      startSelection();
    } else {
      // Start with boot screen
      showBootScreen(() => {
        startSelection();
      });
    }

    render();
  });
}

/**
 * Run the generation process with progress UI
 */
async function runGeneration(selections, options = {}) {
  const progressUI = showProgressScreen();
  const reporter = createBlessedReporter(progressUI);

  // projectName comes from selections (captured inside TUI wizard)
  const projectName = selections.projectName?.trim() || options.projectName?.trim() || 'my-fullstack-app';
  const projectPath = path.join(process.cwd(), projectName);

  try {
    const { normalized } = normalizeStackSelection({
      frontend: selections.frontend,
      language: selections.language,
      backend: selections.backend,
      database: selections.database,
    });

    progressUI.addLog(`Creating project: ${projectName}`, 'info', 'frontend');
    progressUI.addLog(
      `Stack: ${normalized.frontend} (${normalized.language}) + ${normalized.backend}${normalized.database !== 'none' ? ` + ${normalized.database}` : ''}`,
      'info',
      'frontend'
    );

    progressUI.addLog(`Project path: ${projectPath}`, 'info', 'frontend');

    const overwrite =
      selections.overwriteExisting === true &&
      Number.isFinite(selections.overwriteConfirmedAt);
    if (overwrite) {
      progressUI.addLog('Your existing folder is kept aside until the new project is ready', 'info', 'frontend');
    }

    await generateProject({ ...normalized, projectName }, { projectPath, overwrite, reporter });

    progressUI.addLog('', 'info', 'frontend');
    progressUI.addLog('Project created successfully!', 'success', 'frontend');

    progressUI.setStatus('Generation complete!', false, true);
    
    // Wait a moment then show completion screen
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // Destroy progress UI and show completion screen
    progressUI.destroy();
    
    showCompletionScreen(
      {
        projectName,
        selections: normalized,
        warnings: reporter.warnings,
      },
      () => {
        // User exited completion screen - use exitTUI for proper cleanup
        exitTUI();
      }
    );

  } catch (err) {
    // The engine has already put the disk back; err says what it did
    const { step = 'unknown', cleanup: cleanupOutcome = 'none', backupPath } = err;
    progressUI.addLog(getCleanupFooter(cleanupOutcome, backupPath), 'info', 'frontend');

    // Wait a moment to show cleanup logs
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Destroy progress UI
    progressUI.destroy();
    
    // Show error screen with retry option
    showErrorScreen(
      {
        error: err.message,
        step,
        cleanup: cleanupOutcome,
        backupPath,
      },
      () => {
        // User wants to retry - restart from selection
        showSelectScreen(
          async (newSelections) => {
            await runGeneration(newSelections);
          },
          () => {
            exitTUI(1); // cancelled after a failed run
          },
          projectName,        // pre-fill project name from failed attempt
          selections.language // preserve language choice on retry
        );
      },
      () => {
        // User exits after a failure: non-zero so scripts/CI see it
        exitTUI(1);
      }
    );
  }
}
