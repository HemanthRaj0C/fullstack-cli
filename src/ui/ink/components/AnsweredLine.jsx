import { Box, Text } from 'ink';
import { glyphs, layout, styles } from '../theme.js';
import { Row } from './Row.jsx';
import { Words } from './Words.jsx';

/** A question that has been answered: "● Frontend  Next.js". remark: a line under it. */
export function AnsweredLine({ label, value, remark }) {
  return (
    <Row glyph={glyphs.answered} glyphStyle={styles.accent} glyphOffset={label.charCodeAt(0)}>
      <Box width={layout.labelWidth} flexShrink={0}>
        <Text {...styles.muted}>{label}</Text>
      </Box>
      <Box flexDirection="column" flexShrink={1}>
        <Text {...styles.text}>{value}</Text>
        {remark && <Words {...styles.muted}>{remark}</Words>}
      </Box>
    </Row>
  );
}
