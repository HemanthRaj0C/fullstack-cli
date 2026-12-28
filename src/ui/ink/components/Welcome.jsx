import { Box, Text } from 'ink';
import { border, glyphs, layout, styles, text } from '../theme.js';
import { Words } from './Words.jsx';

/** One row of snowflakes, cut off at the edge of a narrow window. */
function Snow({ children }) {
  return (
    <Box marginLeft={layout.indent} height={1} overflow="hidden">
      <Text wrap="hard" {...styles.muted}>{children}</Text>
    </Box>
  );
}

/** The box shown when the CLI starts. remark: a line under it. */
export function Welcome({ version, remark, snow = false }) {
  return (
    <Box flexDirection="column">
      {snow && <Snow>{text.eggs.snow[0]}</Snow>}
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
      {snow && <Snow>{text.eggs.snow[1]}</Snow>}
    </Box>
  );
}
