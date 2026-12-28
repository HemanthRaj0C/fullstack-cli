import { Box, Text } from 'ink';
import { glyphs, layout, styles } from '../theme.js';
import { Row } from './Row.jsx';
import { Words } from './Words.jsx';

const LOOK = {
  done: { glyph: glyphs.success, style: styles.success },
  warning: { glyph: glyphs.warning, style: styles.warning },
  failed: { glyph: glyphs.error, style: styles.error },
};

/**
 * A finished step.
 * @param {{status: 'done'|'warning'|'failed', children: string, detail?: string}} props
 */
export function StepLine({ status, children, detail }) {
  const { glyph, style } = LOOK[status];
  return (
    <Row glyph={glyph} glyphStyle={style}>
      {detail ? (
        <>
          <Box width={layout.labelWidth} flexShrink={0}>
            <Text {...styles.text}>{children}</Text>
          </Box>
          <Words {...styles.muted}>{detail}</Words>
        </>
      ) : (
        <Words {...styles.text}>{children}</Words>
      )}
    </Row>
  );
}
