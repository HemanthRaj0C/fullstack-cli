import { useEffect, useState } from 'react';
import { Box, Text, useWindowSize } from 'ink';
import { drift } from '../../eggs.js';
import { border, glyphs, layout, snow as snowfall, styles, text } from '../theme.js';
import { Words } from './Words.jsx';

/** One row of snowflakes, cut off at the edge of a narrow window. */
function Snow({ children }) {
  return (
    <Box marginLeft={layout.indent} height={1} overflow="hidden">
      <Text wrap="hard" {...styles.muted}>{children}</Text>
    </Box>
  );
}

/** The box shown when the CLI starts. remark: a line under it. blown: how far the snow has drifted. */
export function Welcome({ version, remark, snow = false, blown = 0 }) {
  return (
    <Box flexDirection="column">
      {snow && <Snow>{drift(text.eggs.snow[0], blown)}</Snow>}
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
      {snow && <Snow>{drift(text.eggs.snow[1], Math.floor(blown / 2))}</Snow>}
    </Box>
  );
}

/**
 * The welcome box while it is still being redrawn.
 * @param {object} props - as for Welcome, plus:
 * @param {boolean} props.moving - false: the snow pauses, and later goes on from there
 * @param {{current: number}} props.blownRef - gets how far the snow has drifted, to print it like that
 * @param {() => void} props.onTooLow - the window is too low for this
 */
export function SnowingWelcome({ moving, blownRef, onTooLow, ...props }) {
  // Not useAnimation(): that starts over after a pause
  const [blown, setBlown] = useState(0);
  useEffect(() => {
    if (!moving) return undefined;
    const timer = setInterval(() => setBlown((steps) => steps + 1), snowfall.intervalMs);
    return () => clearInterval(timer);
  }, [moving]);
  blownRef.current = blown;

  const { rows } = useWindowSize();
  const tooLow = rows < snowfall.minRows;
  useEffect(() => { if (tooLow) onTooLow(); }, [tooLow]);
  return <Welcome {...props} snow blown={blown} />;
}
