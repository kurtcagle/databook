// The shared test set in conformance/, read by this implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Parser } from 'n3';
import { Block, documentIri, fromRdf, parse, segmentIris, toNTriples, toRdf, toTurtle } from '../lib/core/index.js';
import { databook, scratch } from './helpers.mjs';

const root = new URL('../../conformance/', import.meta.url);
const documents = new URL('documents/', root);
const readJson = url => JSON.parse(readFileSync(url, 'utf8'));

/** What the document model makes of a text, in the shape of the expected answers. */
function answer(text, name) {
  const current = new URL(`${name}.current.databook.md`, documents);
  let book;
  try { book = parse(text); } catch (e) { return { error: e.code ?? e }; }
  // An older document is named after its current form when it has no id.
  const iri = documentIri(book, existsSync(current) ? readFileSync(current, 'utf8') : text);
  const iris = segmentIris(book, iri);
  return {
    document: iri,
    frontmatter: book.frontmatterRaw,
    segments: book.segments.map((s, i) => s instanceof Block
      ? { iri: iris[i], info: s.info, language: s.lang, id: s.id, meta: s.meta, directives: s.directives, source: s.source }
      : { iri: iris[i], prose: s.text }),
  };
}

const names = readdirSync(documents).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));

const sorted = text => text.trim().split('\n').sort();
const quadsOf = url => new Parser().parse(readFileSync(url, 'utf8'));

for (const name of names) {
  test(`document: ${name}`, () => {
    const text = readFileSync(new URL(`${name}.databook.md`, documents), 'utf8');
    const expected = readJson(new URL(`${name}.json`, documents));
    assert.deepEqual(answer(text, name), expected);
    if (expected.error) return;

    const canonical = readFileSync(new URL(`${name}.canonical.md`, documents), 'utf8');
    const book = parse(text);
    assert.equal(book.render(), canonical);
    assert.equal(parse(canonical).render(), canonical);

    const graph = new URL(`${name}.nt`, documents);
    const { quads } = toRdf(book, { docIri: expected.document });
    assert.deepEqual(sorted(toNTriples(quads)), sorted(readFileSync(graph, 'utf8')));
    assert.equal(fromRdf(quadsOf(graph)).render(), canonical);
    assert.equal(fromRdf(new Parser().parse(toTurtle(quads))).render(), canonical);
  });
}

test('descriptions that break the model are refused', () => {
  const invalid = new URL('graphs/invalid/', root);
  for (const f of readdirSync(invalid)) {
    assert.throws(() => fromRdf(quadsOf(new URL(f, invalid))), { code: 'bad-description' }, f);
  }
  assert.equal(fromRdf(quadsOf(new URL('graphs/valid/base.nt', root))).segments.length, 2);
});

const triples = text => new Parser().parse(text).map(q => [q.subject.id, q.predicate.id, q.object.id].join(' ')).sort();

// Cases with no `since` ran on 1.5.0 first, and its answers are what is recorded.
for (const expected of readJson(new URL('commands/cases.json', root))) {
  test(`command: ${expected.name}`, async () => {
    const s = scratch();
    const input = fileURLToPath(new URL('commands/input', root));
    cpSync(input, s.dir, { recursive: true });
    const r = await databook(expected.args, { cwd: s.dir });
    assert.equal(r.code, expected.exit, r.stderr);
    if (expected.compare === 'graph') assert.deepEqual(triples(r.stdout), triples(expected.stdout));
    else assert.equal(r.stdout, expected.stdout);
    if ('stderr' in expected) {
      assert.equal(r.stderr.split('\n').filter(l => !l.startsWith('warn: W_OLDER_FORM')).join('\n'), expected.stderr);
    }
    const before = Object.fromEntries(readdirSync(input).map(f => [f, readFileSync(join(input, f), 'utf8')]));
    const after  = Object.fromEntries(readdirSync(s.dir).map(f => [f, s.read(f)]));
    assert.deepEqual(after, { ...before, ...expected.files });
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
