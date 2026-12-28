import { Box } from 'ink';
import { glyphs, layout, styles } from '../theme.js';
import { Accent } from './Accent.jsx';
import { HintFooter } from './HintFooter.jsx';
import { Row } from './Row.jsx';

/** The question being asked now: its label, the control to answer it, and the keys. */
export function Question({ label, hints, children }) {
  return (
    <Box flexDirection="column">
      <Row glyph={glyphs.asking} glyphStyle={styles.accent}>
        <Accent {...styles.title} always offset={1}>{label}</Accent>
      </Row>
      <Box flexDirection="column" marginLeft={layout.indent + 1}>{children}</Box>
      <HintFooter hints={hints} />
    </Box>
  );
}
