/**
 * The part of the file that holds the default exported component. Relies on
 * normal formatting: a component ends at the first line with only a "}"
 * (or "};", "});") that is not indented.
 */
function findPage(source) {
  const exported = /^export default (?:\w+\()*(\w+)/m.exec(source);
  let start = exported?.index ?? 0;
  if (exported && !['function', 'async', 'class'].includes(exported[1])) {
    const declared = new RegExp(`^(?:export )?(?:async )?(?:function|const|let|var|class) ${exported[1]}\\b`, 'm').exec(source);
    start = declared?.index ?? 0;
  }
  const end = /^\}[;),]*[ \t]*$/m.exec(source.slice(start));
  return { start, end: end ? start + end.index : source.length };
}

/** Index of the "<" that the page returns, or -1. */
function findReturnedTag(source) {
  const { start, end } = findPage(source);
  const page = source.slice(start, end);
  const tagAt = (match) => start + match.index + match[0].length - 1;

  // The main return is the last one that is indented the least. Early returns
  // and callbacks are indented more, or follow an "if (…)" on the same line.
  const returns = [...page.matchAll(/^([ \t]*)return\s*\(?\s*</gm)];
  if (returns.length) {
    const least = Math.min(...returns.map((match) => match[1].length));
    return tagAt(returns.findLast((match) => match[1].length === least));
  }
  const inline = /return\s*\(?\s*</.exec(page);
  return inline ? tagAt(inline) : -1;
}

/**
 * Insert `snippet` as the first child of the root element the page returns. The
 * page is the default exported component, not a helper in the same file.
 *
 * Scans to the `>` that really closes the opening tag, skipping `>` inside `{…}`
 * expressions and quoted strings (e.g. `onClick={() => a > b}` or `title="x>y"`).
 * Works for fragments.
 *
 * @param {string} source - component source code
 * @param {string} snippet - JSX to insert, e.g. '<BackendStatus />'
 * @returns {string | null} patched source, or null when no safe spot exists
 *   (the page has no JSX return, or the root element is self-closing).
 */
export function insertIntoPage(source, snippet) {
  const tagStart = findReturnedTag(source);
  if (tagStart < 0) return null;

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
