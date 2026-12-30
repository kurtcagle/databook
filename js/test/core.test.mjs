// lib/core: the text-only reader and writer that the CLI is built on, and
// that a web page can import as it stands.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { parseDataBook, blockPayload } from '../lib/core/read.js';
import { renderBlock, renderFrontmatter, modernise } from '../lib/core/write.js';

const F = '```';
const doc = body => `---\nid: https://example.org/x\n---\n\n${body}\n`;
const ids = body => parseDataBook(doc(body)).blocks.map(b => b.id);

test('lib/core has no Node dependencies', () => {
  const dir = new URL('../lib/core/', import.meta.url);
  for (const name of readdirSync(dir)) {
    const text = readFileSync(new URL(name, dir), 'utf8');
    const imports = [...text.matchAll(/^import .*? from '([^']+)'/gm)].map(m => m[1]);
    for (const i of imports) assert.ok(i === 'js-yaml' || i.startsWith('./'), `${name} imports ${i}`);
    assert.doesNotMatch(text, /\b(process\.(env|std|cwd|exit)|Buffer|require\()/, name);
  }
});

test('ids are read above the fence and inside it', () => {
  assert.deepEqual(ids(`<!-- databook:id: a -->\n${F}turtle\nx\n${F}\n\n${F}turtle\n<!-- databook:id: b -->\nx\n${F}`), ['a', 'b']);
});

test('longer fences, tildes and attributes are read when the block has an id', () => {
  assert.deepEqual(ids(`<!-- databook:id: a -->\n${F}\`markdown\n${F}turtle\nx\n${F}\n${F}\``), ['a']);
  assert.deepEqual(ids(`<!-- databook:id: b -->\n~~~turtle\nx\n~~~`), ['b']);
  assert.deepEqual(ids(`<!-- databook:id: c -->\n${F}turtle title="T"\nx\n${F}`), ['c']);
  assert.deepEqual(ids(`<!-- databook:id: d -->\n${F}\nx\n${F}`), ['d']);
});

test('the same forms without an id add no blocks, as in 1.5.0', () => {
  assert.deepEqual(ids(`~~~turtle\nx\n~~~\n\n${F}\nx\n${F}\n\n${F}turtle title="T"\nx\n${F}`), []);
});

test('samples quoted in an unnamed longer fence are still read, and marked', () => {
  const [b] = parseDataBook(doc(`${F}\`markdown\n<!-- databook:id: s -->\n${F}turtle\nx\n${F}\n${F}\``)).blocks;
  assert.equal(b.id, 's');
  assert.equal(b.quoted, true);
});

test('a stray or unclosed fence line hides nothing that follows', () => {
  assert.deepEqual(ids(`${F}\n\n<!-- databook:id: a -->\n${F}turtle\nx\n${F}`), ['a']);
  assert.deepEqual(ids(`${F}\`\n\n<!-- databook:id: a -->\n${F}turtle\nx\n${F}`), ['a']);
});

test('renderBlock writes one order, and quotes content that holds a fence', () => {
  const content = `Text\n${F}turtle\nx\n${F}`;
  const out = renderBlock({
    id: 'a', label: 'markdown', content,
    meta: { 'holon:layer': 'scene', source: 'f', graph: 'g', id: 'ignored' },
    directives: { cache: 'true', mode: 'printed' },
  });
  assert.equal(out, [
    '<!-- databook:id: a -->', '<!-- databook:graph: g -->', '<!-- databook:source: f -->',
    '<!-- holon:layer: scene -->', '<!-- mode=printed cache=true -->',
    `${F}\`markdown`, content, `${F}\``,
  ].join('\n'));
  assert.equal(blockPayload(parseDataBook(doc(out)).blocks[0]), content);
});

test('modernise changes the form and nothing else', () => {
  const old = [
    'Above the header.', '<script language="application/yaml">', '', '---', '# a YAML comment', 'id: x', '---', '', '</script>', '',
    'Prose.', '', `${F}turtle`, '<!-- databook:id: a -->', '<!-- databook:graph: g -->', 'x', F,
  ];
  const now = modernise(old);
  assert.equal(now.join('\n'), [
    '---', '# a YAML comment', 'id: x', '---', '', 'Above the header.', '',
    'Prose.', '', '<!-- databook:id: a -->', '<!-- databook:graph: g -->', `${F}turtle`, 'x', F,
  ].join('\n'));
  assert.deepEqual(modernise(now), now);
  assert.equal(modernise([`${F}markdown`, ...old, F]), null, 'a sample is not a DataBook');
});

test('renderFrontmatter keeps indentation', () => {
  assert.equal(renderFrontmatter('\n  a: 1\n  b: 2\n'), '---\n  a: 1\n  b: 2\n---');
});
