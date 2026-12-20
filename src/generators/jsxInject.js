/**
 * Insert `snippet` as the first child of the root element a component returns.
 *
 * Finds the first `return (<…` / `return <…`, then scans to the `>` that really
 * closes that opening tag, skipping `>` inside `{…}` expressions and quoted
 * strings (e.g. `onClick={() => a > b}` or `title="x>y"`). Works for fragments.
 *
 * @param {string} source - component source code
 * @param {string} snippet - JSX to insert, e.g. '<BackendStatus />'
 * @returns {string | null} patched source, or null when no safe spot exists
 *   (no JSX return, or the root element is self-closing).
 */
export function insertAfterFirstJsxOpenTag(source, snippet) {
  const match = /return\s*\(?\s*</.exec(source);
  if (!match) return null;

  const tagStart = match.index + match[0].length - 1; // index of '<'
  let braceDepth = 0;
  let quote = null;

  for (let i = tagStart + 1; i < source.length; i++) {
    const ch = source[i];

    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') quote = ch;
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth--;
    else if (ch === '>' && braceDepth === 0) {
      if (source[i - 1] === '/') return null; // self-closing root: nowhere to put a child
      return source.slice(0, i + 1) + `\n      ${snippet}` + source.slice(i + 1);
    }
  }

  return null;
}
