import { Box, Text } from 'ink';
import { glyphs, layout, styles } from '../theme.js';
import { Row } from './Row.jsx';

/** A question that has been answered: "● Frontend  Next.js". */
export function AnsweredLine({ label, value }) {
  return (
    <Row glyph={glyphs.answered} glyphStyle={styles.accent}>
      <Box width={layout.labelWidth} flexShrink={0}>
        <Text {...styles.muted}>{label}</Text>
      </Box>
      <Box flexShrink={1}>
        <Text {...styles.text}>{value}</Text>
      </Box>
    </Row>
  );
}
