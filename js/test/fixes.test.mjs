// Faults of version 1.5.0 that version 2 puts right. Each test failed there. The last
// one failed in 2.0.0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, lstatSync, readFileSync, readdirSync, statSync, symlinkSync } from 'node:fs';
import yaml from 'js-yaml';
import oxigraph from 'oxigraph';
import { parse } from '../lib/core/index.js';
import { databook, fakeServer, scratch, TTL, FENCE } from './helpers.mjs';

const BOOK = `---
id: https://example.org/x
title: X
type: databook
version: 1.0.0
created: 2026-01-01
---

# X

<!-- databook:id: data -->
${FENCE}turtle
${TTL}
${FENCE}

After.

<!-- databook:id: q -->
${FENCE}sparql
SELECT * WHERE { ?s ?p ?o }
${FENCE}
`;

const RESULTS = JSON.stringify({ head: { vars: ['s'] }, results: { bindings: [{ s: { type: 'uri', value: 'https://example.org/a' } }] } });

async function setUp(t, reply) {
  const s = scratch();
  s.write('x.md', BOOK);
  const server = await fakeServer(reply);
  t.after(() => server.close());
  return { s, server, run: (...args) => databook(args, { cwd: s.dir }) };
}

test('no command names a person as the author', async t => {
  const { s, server, run } = await setUp(t, r => (r.url.includes('sparql') ? { type: 'application/sparql-results+json', body: RESULTS } : { body: TTL }));
  s.write('d.ttl', TTL);
  const e = ['-e', server.url('/ds/sparql')];
  for (const args of [
    ['create', 'd.ttl', '-o', '-', '--title', 'D'], ['sparql', 'x.md#q', '--wrap', ...e],
    ['describe', '--iri', 'https://example.org/a', ...e], ['pull', 'x.md', '-g', 'https://example.org/g', ...e],
    ['from-markdown', 'x.md'],
  ]) {
    const r = await run(...args);
    assert.equal(r.code, 0, `${args[0]}: ${r.stderr}`);
    assert.doesNotMatch(r.stdout, /Cagle|Shannon/, args[0]);
  }
});

test('a wrapped result keeps the authors of the document it came from', async t => {
  const { s, server, run } = await setUp(t);
  s.write('x.md', BOOK.replace('title: X', 'title: X\nauthor:\n  - name: A. Writer\n    role: orchestrator'));
  const r = await run('pull', 'x.md', '-g', 'https://example.org/g', '-e', server.url('/ds/sparql'));
  assert.deepEqual(parse(r.stdout).frontmatter.author, [{ name: 'A. Writer', role: 'orchestrator' }]);
});

test('--output - is the terminal, and a file keeps its mode and its link', { skip: process.platform === 'win32' }, async t => {
  const { s, run } = await setUp(t);
  const out = await run('extract', 'x.md#data', '-o', '-');
  assert.equal(out.stdout.trim(), TTL);
  assert.deepEqual(readdirSync(s.dir), ['x.md']);
  chmodSync(s.path('x.md'), 0o640);
  symlinkSync('x.md', s.path('link.md'));
  assert.equal((await run('head', 'link.md', '--set', 'title=Y')).code, 0);
  assert.ok(lstatSync(s.path('link.md')).isSymbolicLink());
  assert.equal(statSync(s.path('x.md')).mode & 0o777, 0o640);
  assert.match(s.read('x.md'), /title: "?Y"?/);
  assert.deepEqual(readdirSync(s.dir).sort(), ['link.md', 'x.md'], 'no temporary file is left');
});

test('sparql --graph limits the query, and --format markdown gives a table', async t => {
  const { server, run } = await setUp(t, () => ({ type: 'application/sparql-results+json', body: RESULTS }));
  const r = await run('sparql', 'x.md#q', '-g', 'https://example.org/g', '--format', 'markdown', '--no-wrap', '-e', server.url('/ds/sparql'));
  assert.equal(r.code, 0, r.stderr);
  assert.match(decodeURIComponent(server.requests[0].url + server.requests[0].body), /default-graph-uri=https:\/\/example.org\/g/);
  assert.match(r.stdout, /^\| s \|\n\| --- \|\n\| `https:\/\/example.org\/a` \|/m);
});

test('push and clear say whether the server was away or refused', async t => {
  const { s, server, run } = await setUp(t, () => ({ status: 401, body: 'no' }));
  for (const command of ['push', 'clear']) {
    assert.equal((await run(command, 'x.md', '-e', server.url('/ds/sparql'))).code, 3, command);
    assert.equal((await run(command, 'x.md', '-e', 'http://127.0.0.1:9/ds/sparql')).code, 4, command);
  }
  assert.equal(s.read('x.md'), BOOK);
});

test('convert writes absolute IRIs, keeps prefixes, and does not lose named graphs quietly', async t => {
  const { s, run } = await setUp(t);
  const ttl = await run('convert', 'x.md#data', '--to', 'json-ld');
  assert.equal(ttl.code, 0, ttl.stderr);
  s.write('g.trig', '@prefix ex: <https://example.org/> .\nex:g { ex:a ex:p ex:b }\n');
  const trig = readFileSync(s.path('g.trig'), 'utf8');
  s.write('g.md', `---\nid: https://example.org/g\n---\n\n<!-- databook:id: g -->\n${FENCE}trig\n${trig}${FENCE}\n`);
  const lost = await run('convert', 'g.md#g', '--to', 'turtle');
  assert.notEqual(lost.code, 0);
  assert.match(lost.stderr, /named graph/);
  assert.equal((await run('convert', 'x.md#data', '--to', 'json-ld-compact')).code, 0);
});

test('head --set keeps what stands above an older header', async t => {
  const { s, run } = await setUp(t);
  s.write('old.md', 'Above.\n\n<script language="application/yaml">\ntitle: Old\n</script>\n\nBelow.\n');
  assert.equal((await run('head', 'old.md', '--set', 'title=New')).code, 0);
  assert.equal(s.read('old.md'), '---\ntitle: New\n---\n\nAbove.\n\nBelow.\n');
});

test('insert --force changes the block and nothing around it', async t => {
  const { s, run } = await setUp(t);
  s.write('d.ttl', TTL);
  for (let i = 0; i < 2; i++) assert.equal((await run('insert', 'x.md', 'd.ttl', '--id', 'data', '--force')).code, 0);
  assert.match(s.read('x.md'), new RegExp(`${FENCE}\n\nAfter\\.`));
});

test('from-markdown gives each block an id of its own, and says where it read from', async t => {
  const { s, run } = await setUp(t);
  const block = `${FENCE}turtle\n${TTL}\n${FENCE}\n`;
  s.write('m.md', `---\nversion: 3.0.0\n---\n\n# A\n\n${block}\n# A\n\n<!-- databook:id: kept -->\n<!-- databook:graph: https://example.org/g -->\n${block}`);
  const r  = await run('from-markdown', 'm.md', '--version', '4.0.0');
  const db = parse(r.stdout), ids = db.blocks.map(b => b.id);
  assert.equal(new Set(ids).size, 2, String(ids));
  assert.equal(ids[1], 'kept');
  assert.equal(db.blocks[1].meta.graph, 'https://example.org/g');
  assert.equal(db.frontmatter.version, '4.0.0');
  assert.match(yaml.load(db.frontmatterRaw).process.inputs[0].iri, /^file:.*\/m\.md$/);
});

test('a [servers.NAME] entry can give a data address of its own', async t => {
  const { s, server, run } = await setUp(t);
  s.write('processors.toml', `[servers.x]\nendpoint = "${server.url('/a/sparql')}"\ngsp = "${server.url('/b/graphs')}"\n`);
  assert.equal((await run('pull', 'x.md', '-g', 'https://example.org/g', '-s', 'x', '--no-wrap')).code, 0);
  assert.match(server.requests[0].url, /^\/b\/graphs\?/);
});

test('to-rdf --payloads uses the graphs that push and query use', async () => {
  const s = scratch();
  const block = (id, n, graph = '') => `<!-- databook:id: ${id} -->\n${graph}${FENCE}turtle\n<urn:s> <urn:p> ${n} .\n${FENCE}\n`;
  const named = '<!-- databook:graph: https://example.org/g -->\n';
  const file = s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n${[block('a', 1), block('b', 2, named), block('c', 3, named)].join('\n')}`);
  const r = await databook(['to-rdf', file, '--payloads']);
  assert.equal(r.code, 0, r.stderr);
  const store = new oxigraph.Store();
  store.load(r.stdout, { format: 'application/trig' });
  const found = store.query('SELECT ?g ?o WHERE { GRAPH ?g { <urn:s> <urn:p> ?o } } ORDER BY ?o').map(m => `${m.get('g').value} ${m.get('o').value}`);
  assert.deepEqual(found, ['https://example.org/x#a 1', 'https://example.org/g 2', 'https://example.org/g 3']);
  const linked = store.query('SELECT ?g WHERE { ?b <https://w3id.org/databook/doc#graph> ?g } ORDER BY ?b').map(m => m.get('g').value);
  assert.deepEqual(linked, ['https://example.org/x#a', 'https://example.org/g', 'https://example.org/g']);
});
