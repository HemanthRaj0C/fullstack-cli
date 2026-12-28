import { useRef, useState } from 'react';
import { useInput } from 'ink';
import { konamiDetector } from '../../eggs.js';
import { glyphs, styles, text } from '../theme.js';
import { Accent, useRainbow } from './Accent.jsx';
import { Question } from './Question.jsx';
import { Row } from './Row.jsx';

/**
 * Pick one choice. Answers once; give the next question another `key`.
 * @param {object} props
 * @param {string} props.label
 * @param {{name: string, value: any}[]} props.choices
 * @param {any} [props.initialValue] - start on this choice, e.g. after going back
 * @param {(value: any) => void} props.onSelect
 * @param {() => void} [props.onBack] - leave out when there is nothing to go back to
 */
export function Select({ label, choices, initialValue, onSelect, onBack }) {
  const [index, setIndex] = useState(() => Math.max(0, choices.findIndex((c) => c.value === initialValue)));
  // Several keys can arrive before the next render, so the latest index is kept here too
  const latest = useRef(index);
  const answered = useRef(false);
  const rainbow = useRainbow();
  const [isKonami] = useState(konamiDetector);

  const move = (by) => {
    latest.current = (latest.current + by + choices.length) % choices.length;
    setIndex(latest.current);
  };

  useInput((input, key) => {
    if (answered.current) return;
    if (isKonami(input, key)) rainbow.start();
    if (key.upArrow) move(-1);
    else if (key.downArrow) move(1);
    else if (key.return) {
      answered.current = true;
      onSelect(choices[latest.current].value);
    } else if (key.escape && onBack) {
      answered.current = true;
      onBack();
    }
  });

  return (
    <Question label={label} hints={[text.hints.move, text.hints.select, ...(onBack ? [text.hints.back] : [])]}>
      {choices.map((choice, i) => (
        <Row key={choice.name} glyph={i === index ? glyphs.pointer : ' '} glyphStyle={styles.accent}>
          <Accent {...(i === index ? styles.accent : styles.text)}>{choice.name}</Accent>
        </Row>
      ))}
    </Question>
  );
}
