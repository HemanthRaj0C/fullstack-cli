import { Box, Text } from 'ink';
import { BACKEND_URL, getEnvHint, getFrontendUrl, getNextSteps, hasSeparateBackend } from '../../../utils/meta.js';
import { thankYou } from '../../eggs.js';
import { glyphs, layout, styles, text } from '../theme.js';
import { Accent } from './Accent.jsx';
import { AnsweredLine } from './AnsweredLine.jsx';
import { Row } from './Row.jsx';
import { Words } from './Words.jsx';

/** One command per line: short enough not to wrap, and safe to copy. */
const splitCommand = (command) => command.split(' && ');

/**
 * The project is ready: what to do next, and where it will run.
 * count: how many projects were finished on this computer, if known.
 */
export function Finish({ answers, count }) {
  const thanks = thankYou(count);
  const { projectName, frontend, backend, database } = answers;
  return (
    <Box flexDirection="column" marginY={1}>
      <Row glyph={glyphs.brand} glyphStyle={styles.accent}>
        <Text {...styles.title}>{text.finish.title(projectName)}</Text>
      </Row>

      {getNextSteps(answers).map(({ title, commands }, i) => (
        <Box key={title} flexDirection="column" marginTop={1}>
          <Row glyph={i + 1} glyphStyle={styles.muted}><Words {...styles.text}>{title}</Words></Row>
          <Box flexDirection="column" marginLeft={layout.indent + 2}>
            {commands.flatMap(splitCommand).map((command) => <Accent key={command} {...styles.accent}>{command}</Accent>)}
            {title.includes('backend/.env') && getEnvHint(database, backend).map((hint) => (
              <Words key={hint} {...styles.muted}>{hint}</Words>
            ))}
          </Box>
        </Box>
      ))}

      <Box flexDirection="column" marginTop={1}>
        <AnsweredLine label="Frontend" value={getFrontendUrl(frontend)} />
        {hasSeparateBackend(backend) && <AnsweredLine label="Backend" value={BACKEND_URL} />}
      </Box>
      <Box flexDirection="column" marginTop={1} marginLeft={layout.indent + 2}>
        {thanks && <Words {...styles.accent}>{thanks}</Words>}
        <Words {...styles.muted}>{text.finish.star}</Words>
      </Box>
    </Box>
  );
}
