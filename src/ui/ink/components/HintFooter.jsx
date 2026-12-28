import { Box, Text } from 'ink';
import { glyphs, layout, styles } from '../theme.js';

/** Which keys work right now: "↑↓ to move · enter to select". */
export function HintFooter({ hints }) {
  return (
    <Box marginLeft={layout.indent + 2} flexWrap="wrap" columnGap={1}>
      {hints.map((hint, i) => (
        <Text key={hint} {...styles.muted}>{i < hints.length - 1 ? `${hint} ${glyphs.separator}` : hint}</Text>
      ))}
    </Box>
  );
}
