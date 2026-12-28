import { useRef, useState } from 'react';
import { Text, useInput, usePaste } from 'ink';
import { konamiDetector } from '../../eggs.js';
import { cursor, glyphs, styles, text } from '../theme.js';
import { useRainbow } from './Accent.jsx';
import { Question } from './Question.jsx';
import { Row } from './Row.jsx';
import { Words } from './Words.jsx';

const removeControlCharacters = (value) => value.replace(/[\x00-\x1f\x7f]/g, '');

/**
 * Type one line of text. Answers once; give the next question another `key`.
 * @param {object} props
 * @param {string} props.label
 * @param {string} [props.initialValue]
 * @param {string} [props.placeholder] - shown while empty; enter accepts it
 * @param {(value: string) => string | null} [props.validate] - returns what is wrong, or null
 * @param {(value: string) => void} props.onSubmit
 * @param {() => void} [props.onBack] - leave out when there is nothing to go back to
 */
export function TextInput({ label, initialValue = '', placeholder = '', validate = () => null, onSubmit, onBack }) {
  const [state, setState] = useState({ value: initialValue, at: initialValue.length, error: null });
  // Several keys can arrive before the next render, so the latest state is kept here too
  const latest = useRef(state);
  const answered = useRef(false);
  const rainbow = useRainbow();
  const [isKonami] = useState(konamiDetector);

  const update = (changes) => {
    latest.current = { ...latest.current, ...changes };
    setState(latest.current);
  };
  const edit = (value, at) => update({ value, at, error: null });

  const insert = (typed) => {
    const { value, at } = latest.current;
    const clean = removeControlCharacters(typed);
    if (clean) edit(value.slice(0, at) + clean + value.slice(at), at + clean.length);
  };

  const submit = () => {
    const value = latest.current.value || placeholder;
    const error = validate(value);
    if (error) {
      update({ error });
      return;
    }
    answered.current = true;
    onSubmit(value);
  };

  useInput((input, key) => {
    if (answered.current) return;
    const konami = isKonami(input, key);
    const { value, at } = latest.current;

    if (key.return) submit();
    else if (key.escape) {
      if (!onBack) return;
      answered.current = true;
      onBack();
    } else if (key.leftArrow) update({ at: Math.max(0, at - 1) });
    else if (key.rightArrow) update({ at: Math.min(value.length, at + 1) });
    else if (key.home) update({ at: 0 });
    else if (key.end) update({ at: value.length });
    else if (key.backspace) {
      if (at > 0) edit(value.slice(0, at - 1) + value.slice(at), at - 1);
    } else if (key.delete) {
      if (at < value.length) edit(value.slice(0, at) + value.slice(at + 1), at);
    } else if (key.ctrl) {
      if (input === 'u') edit('', 0);
    } else if (!key.meta && !key.tab) {
      insert(input);
      if (konami) {
        rainbow.start();
        // The "ba" that ended the code is not part of the name
        const typed = latest.current;
        edit(typed.value.slice(0, typed.at - 2) + typed.value.slice(typed.at), typed.at - 2);
      }
      // Fast typing can arrive in one piece with the enter that ended it
      if (input.endsWith('\r')) submit();
    }
  });

  // Only the first line, and never submit: that stays the user's decision
  usePaste((pasted) => {
    if (answered.current) return;
    isKonami('', {}); // a paste is not part of the code
    insert(pasted.trim().split(/[\r\n]/)[0]);
  });

  const { value, at, error } = state;
  return (
    <Question label={label} hints={[text.hints.submit, ...(onBack ? [text.hints.back] : [])]}>
      <Row glyph={glyphs.pointer} glyphStyle={styles.accent}>
        {value === '' && placeholder ? (
          <Text {...styles.muted}>{cursor(placeholder[0])}{placeholder.slice(1)}</Text>
        ) : (
          <Text {...styles.text}>{value.slice(0, at)}{cursor(value[at] ?? ' ')}{value.slice(at + 1)}</Text>
        )}
      </Row>
      {error && (
        <Row glyph={glyphs.error} glyphStyle={styles.error}>
          <Words {...styles.error}>{error}</Words>
        </Row>
      )}
    </Question>
  );
}
