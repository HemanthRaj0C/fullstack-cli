import { useState } from 'react';
import { Text, useAnimation } from 'ink';
import { glyphs, spinner, styles } from '../theme.js';
import { Accent } from './Accent.jsx';
import { Row } from './Row.jsx';

/** @param {number} ms @returns {string} "14s" or "1m 5s" */
export function formatElapsed(ms) {
  const seconds = Math.floor(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

/**
 * The step that is running now: "⠋ Brewing the frontend… (14s)".
 * @param {object} props
 * @param {string | ((elapsedMs: number) => string)} props.verb - a function when it changes over time
 * @param {string} props.subject
 * @param {number} [props.startedAt] - Date.now() when the step began
 */
export function Spinner({ verb, subject, startedAt }) {
  const [mountedAt] = useState(() => Date.now());
  const { frame } = useAnimation({ interval: spinner.intervalMs });
  const elapsed = Math.max(0, Date.now() - (startedAt ?? mountedAt));

  return (
    <Row glyph={spinner.frames[frame % spinner.frames.length]} glyphStyle={styles.accent}>
      <Text>
        <Accent {...styles.accent}>{`${typeof verb === 'function' ? verb(elapsed) : verb} ${subject}${glyphs.ellipsis}`}</Accent>
        <Text {...styles.muted}> ({formatElapsed(elapsed)})</Text>
      </Text>
    </Row>
  );
}
