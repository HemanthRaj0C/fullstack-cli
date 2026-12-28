import { Box, Text } from 'ink';
import { border, glyphs, layout, styles, text } from '../theme.js';
import { Words } from './Words.jsx';

/** The box shown when the CLI starts. remark: a line under it. */
export function Welcome({ version, remark }) {
  return (
    <Box flexDirection="column">
      {/* This row lets the box shrink in a narrow window instead of sticking out */}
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
      {remark && <Box marginLeft={layout.indent + 2}><Words {...styles.muted}>{remark}</Words></Box>}
    </Box>
  );
}
