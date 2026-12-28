import { Box, Text } from 'ink';
import { layout } from '../theme.js';

/** A symbol, then content. Long content wraps under itself, not under the symbol. */
export function Row({ glyph, glyphStyle, children }) {
  return (
    <Box marginLeft={layout.indent}>
      <Box width={2} flexShrink={0}>
        <Text {...glyphStyle}>{glyph}</Text>
      </Box>
      <Box flexShrink={1}>{children}</Box>
    </Box>
  );
}
