import { createContext, useContext, useState } from 'react';
import { Text } from 'ink';
import { rainbow, styles } from '../theme.js';

const Rainbow = createContext({ on: false, start: () => {} });
export const useRainbow = () => useContext(Rainbow);

/** Everything inside can turn its accent colour into a rainbow with useRainbow().start(). */
export function RainbowProvider({ children, initial = false }) {
  const [on, setOn] = useState(initial);
  return <Rainbow.Provider value={{ on, start: () => setOn(true) }}>{children}</Rainbow.Provider>;
}

/**
 * <Text>, except that the accent colour can be a rainbow.
 * @param {object} props - the rest: props for <Text>
 * @param {string | number} props.children
 * @param {number} [props.offset] - start this far into the rainbow
 * @param {boolean} [props.always] - also a rainbow when it is not in the accent colour
 */
export function Accent({ children, offset = 0, always = false, ...style }) {
  const { on } = useRainbow();
  if (!on || !(always || style.color === styles.accent.color)) return <Text {...style}>{children}</Text>;
  return (
    <Text {...style}>
      {[...String(children)].map((character, i) => (
        <Text key={i} color={rainbow[(offset + i) % rainbow.length]}>{character}</Text>
      ))}
    </Text>
  );
}
