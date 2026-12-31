/**
 * Header fields that a shape ties to a predicate with sh:codeIdentifier, from the
 * core shapes, a profile or the DataBook itself. What each command prints is in
 * conformance/commands/cases.json. python/tests/test_header.py has the same tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createServer } from 'node:http';
import { Parser, Store } from 'n3';
import { HEADER_FIELDS, parse, toRdf, toTurtle, fromRdf } from '../lib/core/index.js';
import { headerFieldsOf } from '../lib/profiles.js';
import { frontmatterToTurtle, getBundledShapesText } from '../lib/reify.js';
import { fieldsModule, FIELDS_OUT } from '../scripts/generate-context.mjs';

const read = name => fs.readFileSync(new URL(`../../conformance/${name}`, import.meta.url), 'utf8');
const BOOK = read('commands/input/header.databook.md');
const HEADER = 'https://w3id.org/databook/header#';
const PREFIXES = `@prefix sh: <http://www.w3.org/ns/shacl#> . @prefix databook: <${HEADER}> . @prefix ex: <https://example.org/ns#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .\n`;
const shapes = text => new Parser().parse(PREFIXES + text);
const mood = predicate => `[] a sh:NodeShape ; sh:targetClass databook:DataBookHeader ;
  sh:property [ sh:path ${predicate} ; sh:codeIdentifier "mood" ] .`;

test('the committed core fields are the ones that the shapes give', () => {
  assert.equal(fs.readFileSync(FIELDS_OUT, 'utf8'), fieldsModule());
});

test('every header shape says what its value means, and no annotation is there twice', () => {
  const SH = 'http://www.w3.org/ns/shacl#', RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
  const store = new Store(new Parser({ format: 'text/turtle' }).parse(getBundledShapesText()));
  const values = (shape, term) => store.getObjects(shape, `${SH}${term}`, null).map(o => o.value);
  const comments = new Set(store.getObjects(null, `${RDFS}comment`, null).map(o => o.value));
  const kinds = ['NodeShape', 'PropertyShape'].map(k => store.getSubjects('http://www.w3.org/1999/02/22-rdf-syntax-ns#type', SH + k, null));
  assert.deepEqual(kinds.map(k => k.length), [7, 49]);
  const meanings = kinds.flat().map(shape => {
    assert.equal(values(shape, 'description').length, 1, shape.value);
    const [meaning] = values(shape, 'description');
    assert.ok(!comments.has(meaning), shape.value);
    const own = [meaning, ...['message', 'intent', 'agentInstruction'].flatMap(t => values(shape, t))];
    assert.equal(new Set(own).size, own.length, shape.value);
    return meaning;
  });
  assert.equal(new Set(meanings).size, meanings.length);
  // sh:formalized would need a reifier, which RDF 1.1 tools such as pySHACL cannot read.
  assert.equal(store.getQuads(null, `${SH}formalized`, null).length, 0);
});

test('without the option, the description has no header fields', () => {
  assert.ok(!toTurtle(toRdf(BOOK).quads).includes('databook/header#title'));
});

test('header fields in the description change nothing that is read back', () => {
  const { fields } = HEADER_FIELDS.with(shapes(mood('ex:mood')));
  for (const header of [true, fields]) {
    const described = toRdf(BOOK, { header });
    assert.ok(described.quads.some(t => t.predicate.value === `${HEADER}title`));
    assert.equal(fromRdf(new Parser().parse(toTurtle(described.quads))).render(), parse(BOOK).render());
  }
});

test('the first shapes to name a field keep it', () => {
  const one = HEADER_FIELDS.with(shapes(mood('ex:mood')), 'one');
  assert.deepEqual([one.added, one.warnings], [['mood'], []]);
  const same = one.fields.with(shapes(mood('ex:mood')), 'two');
  assert.deepEqual([same.added, same.warnings], [[], []]);
  const other = one.fields.with(shapes(mood('ex:feeling')), 'two');
  assert.equal(other.added.length, 0);
  assert.match(other.warnings[0], /^W_HEADER_SHAPE_CLASH: two would give the header field mood the predicate https:\/\/example.org\/ns#feeling/);
  assert.ok(!HEADER_FIELDS.fields.some(f => f.key === 'mood'), 'the core fields stay as they are');
});

test('shapes can add to a part of the header that the core has', () => {
  const { fields, added } = HEADER_FIELDS.with(shapes(`[] a sh:NodeShape ; sh:targetClass databook:ProcessStamp ;
    sh:property [ sh:path ex:cost ; sh:codeIdentifier "process.cost" ; sh:datatype xsd:decimal ] .`));
  assert.deepEqual(added, ['process.cost']);
  const { facts, undescribed } = fields.describe({ process: { cost: 0.25 } }, 'urn:d');
  assert.deepEqual(undescribed, []);
  assert.deepEqual(facts.filter(f => f.key === 'process.cost').map(f => [f.subject, f.predicate, f.value.text]),
    [['urn:d#process', 'https://example.org/ns#cost', '0.25']]);
});

test('shapes for data name no header field', () => {
  const { added } = HEADER_FIELDS.with(shapes(`[] a sh:NodeShape ; sh:targetClass ex:Person ;
    sh:property [ sh:path ex:mood ; sh:codeIdentifier "mood" ] .`));
  assert.deepEqual(added, []);
});

test('a profile gives its fields before the DataBook does', async () => {
  const profile = `---\nid: urn:profile\ntitle: Moods\ntype: databook\nversion: 1.0.0\ncreated: 2026-12-31\n---\n
<!-- databook:id: shapes -->\n\`\`\`shacl\n${PREFIXES}${mood('ex:mood')}\n\`\`\`\n`;
  const server = createServer((request, response) => {
    response.writeHead(request.url === '/moods' ? 200 : 404).end(profile);
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  try {
    const address = `http://127.0.0.1:${server.address().port}`;
    const own = [PREFIXES + mood('ex:feeling')];
    const header = { id: 'urn:d', profiles: [`${address}/moods`, `${address}/gone`], mood: 'calm' };
    const said = [];
    const fields = await headerFieldsOf(header, own, { fetch: true, warn: m => said.push(m) });
    assert.match(frontmatterToTurtle(header, 'd.md', fields), /<https:\/\/example.org\/ns#mood> "calm"/);
    assert.match(said[0], /gone> could not be read \(fetch failed: HTTP 404\)/);
    assert.match(said[1], /^W_HEADER_SHAPE_CLASH: the DataBook's own shapes would give the header field mood/);
    assert.equal(said.length, 2);

    said.length = 0;
    const unread = await headerFieldsOf(header, own, { warn: m => said.push(m) });
    assert.match(frontmatterToTurtle(header, 'd.md', unread), /<https:\/\/example.org\/ns#feeling> "calm"/);
    assert.equal(said.filter(m => m.includes('--fetch-profiles')).length, 2);
  } finally {
    server.closeAllConnections();
    await new Promise(done => server.close(done));
  }
});

test('a value is written with the datatype of its shape', () => {
  const { fields } = HEADER_FIELDS.with(shapes(`[] a sh:NodeShape ; sh:targetClass databook:DataBookHeader ; sh:property
    [ sh:path ex:on ; sh:codeIdentifier "on" ; sh:datatype xsd:boolean ] ,
    [ sh:path ex:size ; sh:codeIdentifier "size" ; sh:datatype xsd:integer ] ,
    [ sh:path ex:part ; sh:codeIdentifier "part" ; sh:class ex:Part ] .`));
  const said = value => fields.describe(value, 'urn:d').facts.slice(1).map(f => f.value.iri ?? [f.value.text, f.value.datatype?.split('#')[1]]);
  assert.deepEqual(said({ on: 'no' }), [['false', 'boolean']]);
  assert.deepEqual(said({ on: 'perhaps' }), [['perhaps', undefined]]);
  assert.deepEqual(said({ size: '007' }), [['7', 'integer']]);
  assert.deepEqual(said({ part: 'urn:p' }), ['urn:p']);
});

test('a value that is not an IRI, where its shape wants one, is left out of the description', () => {
  const { quads, warnings } = toRdf(BOOK.replace('path: examples/header', 'domain: not an iri'), { header: true });
  assert.ok(!quads.some(q => q.predicate.value === `${HEADER}domain`));
  assert.ok(warnings.some(w => w.startsWith("W_HEADER_NOT_AN_IRI: the header field domain takes an IRI, and 'not an iri' is not one")));
});
