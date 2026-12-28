import { Box, Text } from 'ink';
import { border, glyphs, layout, styles, text } from '../theme.js';
import { Words } from './Words.jsx';

/** The box shown when the CLI starts. */
export function Welcome({ version }) {
  return (
    <Box marginLeft={layout.indent}>
      <Box borderStyle={border.style} borderColor={border.color} paddingX={1}>
        <Box width={2} flexShrink={0}>
          <Text {...styles.accent}>{glyphs.brand}</Text>
        </Box>
        <Box flexDirection="column" flexShrink={1}>
          <Text>
            <Text {...styles.title}>{text.name}</Text>
            <Text {...styles.muted}> {version}</Text>
          </Text>
          <Words {...styles.muted}>{text.tagline}</Words>
        </Box>
      </Box>
    </Box>
  );
}
