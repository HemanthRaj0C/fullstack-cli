import { Box, Text } from 'ink';
import { layout, styles, text } from '../theme.js';
import { Words } from './Words.jsx';

/** What --coffee prints. */
export function Coffee() {
  const { steam, cup, line } = text.eggs.coffee;
  return (
    <Box flexDirection="column" marginY={1} marginLeft={layout.indent + 2}>
      {steam.map((row, i) => <Text key={i} {...styles.muted}>{row}</Text>)}
      {cup.map((row, i) => <Text key={i} {...styles.accent}>{row}</Text>)}
      <Box marginTop={1}><Words {...styles.text}>{line}</Words></Box>
    </Box>
  );
}
