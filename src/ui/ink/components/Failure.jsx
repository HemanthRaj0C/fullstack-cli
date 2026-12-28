import { Box, Text } from 'ink';
import { explainError } from '../../errorDetails.js';
import { glyphs, layout, styles, text } from '../theme.js';
import { Words } from './Words.jsx';

/** Why a run failed, and what that did to the project folder. */
export function Failure({ error }) {
  const { reason, details } = explainError(error.message);
  return (
    <Box flexDirection="column" marginLeft={layout.indent + 2} marginBottom={1}>
      {reason && <Words {...styles.text}>{reason}</Words>}
      {details.length > 0 && (
        <Box marginY={1}>
          <Box width={2} flexShrink={0}><Text {...styles.muted}>{glyphs.log}</Text></Box>
          <Box flexDirection="column" flexShrink={1}>
            {details.map((line) => <Words key={line} {...styles.muted}>{line}</Words>)}
          </Box>
        </Box>
      )}
      <Words {...styles.text}>{text.cleanup[error.cleanup](error)}</Words>
    </Box>
  );
}
