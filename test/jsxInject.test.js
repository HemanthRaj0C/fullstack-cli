import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertIntoPage } from '../src/generators/jsxInject.js';

const SNIPPET = '<BackendStatus />';

test('inserts inside a fragment root', () => {
  const src = 'function App() {\n  return (\n    <>\n      <div/>\n    </>\n  )\n}';
  const out = insertIntoPage(src, SNIPPET);
  assert.match(out, /<>\n\s+<BackendStatus \/>\n\s+<div\/>/);
});

test('skips > inside braces and strings when finding the end of the tag', () => {
  const src = 'return (<button onClick={() => a > b} title="x>y">go</button>)';
  const out = insertIntoPage(src, SNIPPET);
  assert.ok(
    out.includes('title="x>y">\n      <BackendStatus />go</button>'),
    `unexpected output: ${out}`
  );
});

test('works without parentheses after return', () => {
  const out = insertIntoPage('return <main className="a">x</main>', SNIPPET);
  assert.ok(out.includes('<main className="a">\n      <BackendStatus />x</main>'));
});

test('returns null when there is no JSX return', () => {
  assert.equal(insertIntoPage('export default 1', SNIPPET), null);
});

test('returns null for a self-closing root element', () => {
  assert.equal(insertIntoPage('return (<Foo />)', SNIPPET), null);
});

// ── which component, and which return ──
const PAGE = `export default function Page() {
  return (
    <main>
      <Hero />
    </main>
  );
}
`;
const HELPER = `function Hero() {
  return (
    <h1>Hi</h1>
  );
}
`;
const inMain = (source) => assert.match(insertIntoPage(source, '<Badge />'), /<main[^>]*>\s*<Badge \/>/);

test('goes into the page, not into a helper component above or below it', () => {
  inMain(`${HELPER}\n${PAGE}`);
  inMain(`${PAGE}\n${HELPER}`);
});

test('finds the page however it is exported', () => {
  const page = PAGE.replace('export default ', '');
  inMain(`${HELPER}\n${page}\nexport default Page;\n`);
  inMain(`${HELPER}\n${page}\nexport default memo(Page)\n`);
  inMain(`${HELPER}\n${page.replace('function Page()', 'const Page = () =>')}\nexport default Page\n`);
  inMain(`${HELPER}\n${PAGE.replace('function', 'async function')}`);
});

test('uses the main return, not an early one or one inside a callback', () => {
  inMain(`export default function Page() {
  if (loading) return <p>Loading</p>;
  if (error) {
    return <p>Oops</p>;
  }
  const items = list.map((item) => {
    return <li>{item}</li>;
  });
  return (
    <main>{items}</main>
  );
}
`);
});

test('null when the page returns nothing usable, instead of picking a helper', () => {
  const page = 'export default function Page() {\n  return <Hero />;\n}\n';
  assert.equal(insertIntoPage(`${HELPER}\n${page}`, '<Badge />'), null);
  assert.equal(insertIntoPage(`${page}\n${HELPER}`, '<Badge />'), null);
});

test('props spread over several lines do not end the page', () => {
  for (const props of ['{\n  params,\n}: Props', '{\n  params,\n}: Readonly<{\n  params: string;\n}>', '{\n  params,\n}']) {
    inMain(`${HELPER}\n${PAGE.replace('Page()', `Page(${props})`)}`);
    inMain(`${HELPER}\n${PAGE.replace('Page()', `Page(${props})`)}`.replace(/\n/g, '\r\n'));
  }
});
