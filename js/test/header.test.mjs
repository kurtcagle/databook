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
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { changedLines } from '../commands/profile.js';
import { headerContext } from '../lib/header-context.js';
import { liveShapes, parseDataBook } from '../lib/parser.js';
import { documentCopies, findUnregisteredPrefixes, headerFieldsOf, profileCopies, profileFrom, withCopy } from '../lib/profiles.js';
import { pushableBlocks } from '../lib/pushed.js';
import { shaclEngine } from '../lib/shacl.js';
import { frontmatterToTurtle, getBundledShapesText } from '../lib/reify.js';
import { fieldsModule, FIELDS_OUT } from '../scripts/generate-context.mjs';
import { FENCE, TTL, databook, scratch, triplestore } from './helpers.mjs';

const read = name => fs.readFileSync(new URL(`../../conformance/${name}`, import.meta.url), 'utf8');
const INPUT = new URL('../../conformance/commands/input/', import.meta.url);
const BOOK = read('commands/input/header.databook.md');
const FIELDS = JSON.parse(read('header-fields.json'));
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

for (const { name, shapes: sources, header, ...expected } of FIELDS.cases) {
  test(`header fields: ${name}`, () => {
    const prefixes = Object.entries(FIELDS.prefixes).map(([p, iri]) => `@prefix ${p}: <${iri}> .`);
    const added = [], warnings = [];
    let fields = HEADER_FIELDS;
    for (const lines of sources) {
      const more = fields.with(new Parser().parse([...prefixes, ...lines].join('\n')));
      fields = more.fields;
      added.push(more.added);
      warnings.push(...more.warnings);
    }
    const { facts, undescribed } = fields.describe(header, 'urn:d');
    const triples = facts.slice(1).map(f => [f.subject, f.predicate, f.value.iri ?? f.value.text]);
    assert.deepEqual({ added, warnings, undescribed, triples }, expected);
  });
}

test('shapes that lead to each other without end are cut off', () => {
  const step = i => `ex:S${i} a sh:NodeShape ; sh:property [ sh:path ex:a ; sh:codeIdentifier "a" ; sh:node ex:S${i + 1} ] ,
    [ sh:path ex:b ; sh:codeIdentifier "b" ; sh:node ex:S${i + 1} ] .`;
  const { added, warnings } = HEADER_FIELDS.with(shapes(`ex:S0 sh:targetClass databook:DataBookHeader .
    ${Array.from({ length: 40 }, (_, i) => step(i)).join('\n')}`));
  assert.equal(added.length, 1000);
  assert.match(warnings.join(), /^W_HEADER_SHAPE_MANY: the shapes would add more than 1000 header fields[^,]*, so the rest are left out$/);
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

const run = (args, cwd) => {
  const r = spawnSync(process.execPath, [new URL('../bin/databook.js', import.meta.url).pathname, ...args], { cwd, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, err: r.stderr };
};
const inputs = name => read(`commands/input/${name}`);
const COPY = 'heron-copy.databook.md', NOTES = 'https://example.org/profiles/field-notes';

test('a copy of a profile is used in its place, unless it was edited', async () => {
  const header = parse(inputs(COPY)).frontmatter;
  for (const [name, edited] of [[COPY, false], ['heron-edited.databook.md', true]]) {
    const { blocks } = parseDataBook(inputs(name), name);
    const [copy] = profileCopies(blocks);
    assert.deepEqual([copy.iri, copy.version, copy.edited], [NOTES, '1.0.0', edited]);
    assert.deepEqual(documentCopies(parse(inputs(name)).blocks), [copy]);
    assert.equal(liveShapes(blocks).length, 1, 'only the shapes of the DataBook itself');
    assert.deepEqual(pushableBlocks({ blocks }).map(b => b.id), ['herons', 'header-shapes']);
    const said = [];
    const fields = await headerFieldsOf(header, [], { copies: [copy], warn: m => said.push(m) });
    assert.equal(fields.fields.some(f => f.key === 'weather'), !edited);
    assert.deepEqual(said.map(m => m.split(':')[0].split(' ')[0]), edited ? ['W_PROFILE_COPY_EDITED', 'profile'] : []);
  }
});

test('a copy says when its profile has moved on, and is used all the same', () => {
  const [copy] = profileCopies(parseDataBook(inputs(COPY), COPY).blocks);
  const now = name => profileFrom(inputs(name), NOTES, 'network');
  const same = withCopy(now('field-notes.profile.databook.md'), copy);
  assert.deepEqual([same.profile.copy, same.warnings, Object.keys(same.profile.prefixes)], ['current', [], ['field']]);
  const later = withCopy(now('field-notes-1.1.profile.databook.md'), copy);
  assert.deepEqual([later.profile.copy, later.profile.version], ['behind', '1.0.0']);
  assert.match(later.warnings[0], /^W_PROFILE_COPY_BEHIND: .* \(1\.0\.0, now 1\.1\.0\)/);
  const gone = withCopy({ iri: NOTES, ok: false, reason: 'no network' }, copy);
  assert.deepEqual([gone.profile.copy, gone.profile.ok, gone.warnings], ['unchecked', true, []]);
  // Without the profile, nothing says which prefixes it registers.
  assert.deepEqual(findUnregisteredPrefixes([{ all_meta: { 'field:page': '12' } }], [gone.profile]), []);
});

test('all the shapes shown for a header are one valid Turtle text', () => {
  const { code, out } = run(['profile', COPY, '--offline-profiles'], INPUT);
  assert.equal(code, 0);
  const quads = new Parser().parse(out);
  assert.ok(quads.some(q => q.object.value === 'weather') && quads.some(q => q.object.value === 'graph.triple_count'));
  const { sources, fields } = JSON.parse(run(['profile', COPY, '--offline-profiles', '-f', 'json'], INPUT).out);
  assert.deepEqual(sources.map(s => s.origin), ['core', 'https://w3id.org/holon/databook#', NOTES, '#header-shapes']);
  assert.equal(fields.filter(f => f.origin === 'core').length, HEADER_FIELDS.fields.length);
  assert.ok(fields.every(f => f.description && f.predicate));
});

test('including a copy and updating it changes nothing else in the file', () => {
  const folder = fs.mkdtempSync(join(tmpdir(), 'databook-'));
  try {
    for (const name of fs.readdirSync(INPUT).filter(n => /heron|field-notes/.test(n))) fs.copyFileSync(new URL(name, INPUT), join(folder, name));
    const book = join(folder, 'heron.databook.md');
    const before = fs.readFileSync(book, 'utf8').replaceAll('\n', '\r\n');
    fs.writeFileSync(book, before);
    const file = v => ['--profile-file', `field-notes${v}.profile.databook.md`];
    assert.equal(run(['profile', 'heron.databook.md', '--include', ...file('')], folder).code, 0);
    const included = fs.readFileSync(book, 'utf8');
    assert.ok(included.startsWith(before) && !/[^\r]\n/.test(included));
    assert.equal(run(['profile', 'heron.databook.md', '--update', '--no-check', ...file('-1.1')], folder).code, 0);
    const updated = fs.readFileSync(book, 'utf8');
    assert.ok(updated.startsWith(before) && updated.includes('version=1.1.0') && updated.includes('field:observer'));
    assert.equal(profileCopies(parseDataBook(updated, book).blocks)[0].edited, false);
    assert.match(run(['profile', 'heron.databook.md', '--update', ...file('-1.1')], folder).err, /is up to date, version 1\.1\.0/);
    assert.match(run(['profile', NOTES, '--update', ...file('')], folder).err, /never written to its address/);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
});

test('an update is refused when the header fails the new shapes and passed the old ones', { skip: !shaclEngine() && 'no SHACL engine' }, () => {
  const args = ['profile', COPY, '--update', '--dry-run', '--profile-file', 'field-notes-1.1.profile.databook.md'];
  const refused = run(args, INPUT);
  assert.deepEqual([refused.code, refused.out], [1, inputs(COPY)]);
  assert.match(refused.err, /W_PROFILE_HEADER_FAILS: .* nothing was changed/);
  assert.match(refused.err, /\n {2}https:\/\/example\.org\/field#observer: /);
  const forced = run([...args, '--force'], INPUT);
  assert.equal(forced.code, 0);
  assert.match(forced.out, /version=1\.1\.0/);
});

test('the lines that change are shown in order', () => {
  assert.deepEqual(changedLines('a\nb\nc\nd', 'a\nc\nx\nd\ne'), ['- b', '+ x', '+ e']);
  assert.deepEqual(changedLines('a', 'a'), []);
  assert.deepEqual(changedLines('a\nb', 'c'), ['- a', '- b', '+ c']);
});

// ─── A header's own @context ─────────────────────────────────────────────────

// Blank nodes are named anew in each run, and no case depends on which is which.
const plainLines = text => text.trim().split('\n').filter(Boolean).map(l => l.replace(/_:\w+/g, '_:b')).sort();

for (const c of JSON.parse(read('commands/contexts.json'))) {
  test(`what a header's own @context adds: ${c.name}`, () => {
    const found = headerContext(c.header, c.header.id);
    assert.deepEqual(plainLines(found.triples), plainLines(c.triples));
    assert.deepEqual(found.warnings, c.warnings);
    assert.deepEqual(found.left(HEADER_FIELDS.describe(c.header, c.header.id).undescribed), c.left);
  });
}

test('push keeps both what the shapes and what the context of a header say', async () => {
  const s = scratch();
  s.write('x.databook.md', `---\n"@context":\n  ex: https://example.org/ns#\n  id: "@id"\n  confidence: ex:confidence\nid: https://example.org/x\ntype: databook\ntitle: T\nconfidence: LOW\nprocess:\n  transformer: Script\n---\n\n${FENCE}turtle\n${TTL}\n${FENCE}\n`);
  const store = await triplestore();
  const r = await databook(['push', 'x.databook.md', '-e', store.endpoint], { cwd: s.dir });
  const rows = JSON.parse(store.store.query('SELECT ?p ?o { GRAPH <https://example.org/x#meta> { ?s ?p ?o } }', { results_format: 'json' })).results.bindings;
  await store.close();
  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /warn/);
  const said = Object.fromEntries(rows.map(b => [b.p.value, b.o.value]));
  assert.equal(said['https://example.org/ns#confidence'], 'LOW');
  assert.equal(said[`${HEADER}title`], 'T');
  assert.equal(said[`${HEADER}transformer`], 'Script');
});

test('a context can name a field by a shape of the DataBook\'s own, which then stays', async () => {
  const fields = await headerFieldsOf({}, [`${PREFIXES}${mood('ex:mood')}`]);
  const header = { '@context': { mood: 'https://example.org/ns#mood' }, id: 'https://example.org/x', mood: 'calm' };
  assert.equal(headerContext(header, header.id, fields).triples, '');
  assert.notEqual(headerContext(header, header.id).triples, '');
});
