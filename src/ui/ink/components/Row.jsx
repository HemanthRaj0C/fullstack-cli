import { Box } from 'ink';
import { layout } from '../theme.js';
import { Accent } from './Accent.jsx';

/** A symbol, then content. Long content wraps under itself, not under the symbol. glyphOffset: see Accent. */
export function Row({ glyph, glyphStyle, glyphOffset, children }) {
  return (
    <Box marginLeft={layout.indent}>
      <Box width={2} flexShrink={0}>
        <Accent {...glyphStyle} offset={glyphOffset}>{glyph}</Accent>
      </Box>
      <Box flexShrink={1}>{children}</Box>
    </Box>
  );
}
