import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertAfterFirstJsxOpenTag } from '../src/generators/jsxInject.js';

const SNIPPET = '<BackendStatus />';

test('inserts inside a fragment root', () => {
  const src = 'function App() {\n  return (\n    <>\n      <div/>\n    </>\n  )\n}';
  const out = insertAfterFirstJsxOpenTag(src, SNIPPET);
  assert.match(out, /<>\n\s+<BackendStatus \/>\n\s+<div\/>/);
});

test('skips > inside braces and strings when finding the end of the tag', () => {
  const src = 'return (<button onClick={() => a > b} title="x>y">go</button>)';
  const out = insertAfterFirstJsxOpenTag(src, SNIPPET);
  assert.ok(
    out.includes('title="x>y">\n      <BackendStatus />go</button>'),
    `unexpected output: ${out}`
  );
});

test('works without parentheses after return', () => {
  const out = insertAfterFirstJsxOpenTag('return <main className="a">x</main>', SNIPPET);
  assert.ok(out.includes('<main className="a">\n      <BackendStatus />x</main>'));
});

test('returns null when there is no JSX return', () => {
  assert.equal(insertAfterFirstJsxOpenTag('export default 1', SNIPPET), null);
});

test('returns null for a self-closing root element', () => {
  assert.equal(insertAfterFirstJsxOpenTag('return (<Foo />)', SNIPPET), null);
});
