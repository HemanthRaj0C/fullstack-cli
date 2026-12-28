import { Box, Text } from 'ink';
import { glyphs, layout, styles } from '../theme.js';
import { HintFooter } from './HintFooter.jsx';
import { Row } from './Row.jsx';

/** The question being asked now: its label, the control to answer it, and the keys. */
export function Question({ label, hints, children }) {
  return (
    <Box flexDirection="column">
      <Row glyph={glyphs.asking} glyphStyle={styles.accent}>
        <Text {...styles.title}>{label}</Text>
      </Row>
      <Box flexDirection="column" marginLeft={layout.indent + 1}>{children}</Box>
      <HintFooter hints={hints} />
    </Box>
  );
}
