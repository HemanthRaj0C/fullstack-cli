import { Box, Text } from 'ink';

/**
 * Text that wraps between words. Ink's own wrapping can leave a space at the
 * start of the next line, which looks like a misaligned column.
 */
export function Words({ children, ...style }) {
  return (
    <Box flexWrap="wrap" columnGap={1} flexShrink={1}>
      {children.split(/\s+/).map((word, i) => <Text key={i} {...style}>{word}</Text>)}
    </Box>
  );
}
