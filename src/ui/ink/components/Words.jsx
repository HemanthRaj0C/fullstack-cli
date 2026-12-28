import { Box } from 'ink';
import { Accent } from './Accent.jsx';

/**
 * Text that wraps between words. Ink's own wrapping can leave a space at the
 * start of the next line, which looks like a misaligned column.
 */
export function Words({ children, ...style }) {
  return (
    <Box flexWrap="wrap" columnGap={1} flexShrink={1}>
      {children.split(/\s+/).map((word, i) => <Accent key={i} offset={i} {...style}>{word}</Accent>)}
    </Box>
  );
}
