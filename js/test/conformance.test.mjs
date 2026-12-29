// The shared test set in conformance/, read by this implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Parser } from 'n3';
import { blockPayload, parseDataBook } from '../lib/core/read.js';
import { databook, scratch } from './helpers.mjs';

const root = new URL('../../conformance/', import.meta.url);
const documents = new URL('documents/', root);
const readJson = url => JSON.parse(readFileSync(url, 'utf8'));

// Where this reader still answers as 1.5.0 did and not as the shared model
// does. A case that starts to agree fails here until it is taken off the list.
const KNOWN_GAPS = {
  'bad-yaml':                  'invalid YAML is reported as a document with no frontmatter',
  'blank-info-and-empty-block': 'a block with no language is not read',
  'blank-line-ends-the-header': 'an annotation still counts across a blank line',
  'duplicate-id':              'a second block with the same id is accepted',
  'empty-frontmatter':         'a document with empty frontmatter is refused',
  'id-to-encode':              'a key with a dot in it is not read as an annotation',
  'info-string-attributes':    'a block with more than a language after the fence is not read unless it has an id',
  'no-frontmatter':            'a document with no frontmatter is refused',
  'tilde-fence':               'a ~~~ block is not read unless it has an id',
  'tilde-with-backtick-info':  'a ~~~ block is not read unless it has an id',
  'unterminated-fence':        'a fence that is never closed runs to the end',
};

function blocksOf(text) {
  const book = parseDataBook(text);
  if (!book) return null;
  return book.blocks.map(block => {
    const { id = null, ...meta } = block.all_meta;
    return { info: block.info, id, meta, directives: block.directives, source: blockPayload(block) };
  });
}

const names = readdirSync(documents).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));

for (const name of names) {
  test(`document: ${name}`, () => {
    const expected = readJson(new URL(`${name}.json`, documents));
    const want = expected.error
      ? expected
      : expected.segments.filter(s => 'source' in s).map(({ iri, language, ...block }) => block);
    const got = blocksOf(readFileSync(new URL(`${name}.databook.md`, documents), 'utf8'));
    if (name in KNOWN_GAPS) assert.notDeepEqual(got, want, `${name} now agrees: take it off KNOWN_GAPS`);
    else assert.deepEqual(got, want);
  });
}

test('every known gap is a document in the set', () => {
  assert.deepEqual(Object.keys(KNOWN_GAPS).filter(n => !names.includes(n)), []);
});

test('the canonical form of each document has the same blocks', () => {
  for (const name of names.filter(n => !(n in KNOWN_GAPS))) {
    assert.deepEqual(blocksOf(readFileSync(new URL(`${name}.canonical.md`, documents), 'utf8')),
                     blocksOf(readFileSync(new URL(`${name}.databook.md`, documents), 'utf8')), name);
  }
});

// Each case ran on 1.5.0 first, and its answers are what is recorded.
for (const expected of readJson(new URL('commands/cases.json', root))) {
  test(`command: ${expected.name}`, async () => {
    const s = scratch();
    const input = fileURLToPath(new URL('commands/input', root));
    cpSync(input, s.dir, { recursive: true });
    const r = await databook(expected.args, { cwd: s.dir });
    assert.equal(r.code, expected.exit, r.stderr);
    assert.equal(r.stdout, expected.stdout);
    if ('stderr' in expected) {
      assert.equal(r.stderr.split('\n').filter(l => !l.startsWith('warn: W_OLDER_FORM')).join('\n'), expected.stderr);
    }
    const written = readdirSync(s.dir).filter(f => !readdirSync(input).includes(f));
    assert.deepEqual(written, Object.keys(expected.files ?? {}));
    for (const f of written) assert.equal(readFileSync(join(s.dir, f), 'utf8'), expected.files[f]);
    for (const f of readdirSync(input)) assert.equal(s.read(f), readFileSync(join(input, f), 'utf8'), `${f} was changed`);
  });
}

test('the document shapes and the graphs parse', () => {
  const files = [new URL('../../schema/databook-document.shacl.ttl', import.meta.url)];
  for (const dir of ['documents/', 'graphs/valid/', 'graphs/invalid/']) {
    const url = new URL(dir, root);
    files.push(...readdirSync(url).filter(f => f.endsWith('.nt')).map(f => new URL(f, url)));
  }
  for (const f of files) assert.ok(new Parser().parse(readFileSync(f, 'utf8')).length > 0, f.pathname);
});
