// One group per issue reported against 1.5.0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import yaml from 'js-yaml';
import { databook, fakeServer, scratch, TTL, FENCE } from './helpers.mjs';
import { inferGspEndpoint, inferIndexGraph, inferQueryEndpoint, inferUpdateEndpoint } from '../lib/endpoints.js';
import { parseDataBook } from '../lib/parser.js';

const book = inputs => `---\nid: https://example.org/x\nprocess:\n  inputs: ${JSON.stringify(inputs)}\n---\n\n<!-- databook:id: a -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n\n<!-- databook:id: b -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n`;

test('#3 head does not warn about roles in a document that gives none', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', book([]));
  const r = await databook(['head', file]);
  assert.equal(r.stderr, '');
  assert.equal(JSON.parse(r.stdout).blocks[0].role, null);
});

test('#3 head names the blocks when only some have a role', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', book([{ block_id: 'a', role: 'primary' }]));
  assert.match((await databook(['head', file])).stderr, /W_HEAD_ROLE_UNRESOLVED: process\.inputs gives no role for: b\n/);
  assert.equal((await databook(['head', file, '-q'])).stderr, '');
});

test('#4 push goes to the GraphDB repository it is given', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', book([]));
  for (const suffix of ['', '/statements']) {
    const server = await fakeServer(() => ({ status: 204 }));
    const r = await databook(['push', file, '-e', server.url(`/repositories/Test${suffix}`)]);
    const address = server.url('/repositories/Test/rdf-graphs/service');
    await server.close();
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stderr, `pushed to ${address}: 2 blocks in 2 graphs, the header in https://example.org/x#meta\n`);
    const paths = server.requests.map(q => `${q.method} ${q.url.split('?')[0]}`);
    assert.deepEqual(paths, [
      'PUT /repositories/Test/rdf-graphs/service', 'PUT /repositories/Test/rdf-graphs/service',
      'PUT /repositories/Test/rdf-graphs/service', 'POST /repositories/Test/statements',
    ]);
    assert.match(server.requests.at(-1).body, /WITH <urn:Test:databook:index#graph>/);
  }
});

test('#4 push and clear stop rather than use another server', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', book([]));
  for (const args of [['push', file], ['clear', file, '--force']]) {
    const r = await databook([...args, '-e', 'http://localhost:9/some/other/path', '--dry-run']);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /cannot infer GSP endpoint from 'http:\/\/localhost:9\/some\/other\/path'; use --gsp-endpoint/);
    assert.doesNotMatch(r.stderr, /3030/);
  }
});

test('#4 endpoint inference', () => {
  const h = 'http://h:1';
  for (const [given, query, gsp, update] of [
    ['/ds/sparql',            '/ds/sparql',         '/ds/data',                          '/ds/update'],
    ['/ds/query',             '/ds/query',          '/ds/data',                          '/ds/update'],
    ['/ds/update',            '/ds/update',         '/ds/data',                          '/ds/update'],
    ['/ds',                   '/ds',                '/ds/data',                          '/ds/update'],
    ['/repositories/R',            '/repositories/R', '/repositories/R/rdf-graphs/service', '/repositories/R/statements'],
    ['/repositories/R/statements', '/repositories/R', '/repositories/R/rdf-graphs/service', '/repositories/R/statements'],
    ['/rdf4j/repositories/R', '/rdf4j/repositories/R', '/rdf4j/repositories/R/rdf-graphs/service', '/rdf4j/repositories/R/statements'],
  ]) {
    assert.equal(inferQueryEndpoint(h + given), h + query);
    assert.equal(inferGspEndpoint(h + given), h + gsp);
    assert.equal(inferUpdateEndpoint(h + given), h + update);
  }
  assert.equal(inferIndexGraph(`${h}/ds/sparql`), 'urn:ds:databook:index#graph');
  assert.equal(inferIndexGraph(`${h}/repositories/R`), 'urn:R:databook:index#graph');
});

test('#5 create takes --id and --description, as in the published example', async () => {
  const s = scratch();
  s.write('papers.ttl', TTL);
  const r = await databook(['create', 'papers.ttl',
    '--id', 'https://example.org/databooks/research-registry-v1',
    '--title', 'Research Paper Registry — KWG 2025',
    '--description', 'Registry of papers submitted to the 2025 conference.',
    '-o', 'registry.databook.md'], { cwd: s.dir });
  assert.equal(r.code, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /warn/);
  const { frontmatter, rawBody } = parseDataBook(s.read('registry.databook.md'));
  assert.equal(frontmatter.id, 'https://example.org/databooks/research-registry-v1');
  assert.equal(frontmatter.description, 'Registry of papers submitted to the 2025 conference.');
  assert.match(rawBody, /Registry of papers submitted/);
});

test('#5 the generated-id warning says which option to use', async () => {
  const s = scratch();
  s.write('papers.ttl', TTL);
  const r = await databook(['create', 'papers.ttl', '-o', '-'], { cwd: s.dir });
  assert.match(r.stderr, /W_ID_GENERATED: no --id option provided; using generated ID \(as an IRI\): https:/);
  const bad = await databook(['create', 'papers.ttl', '--id', 'two words', '-o', '-'], { cwd: s.dir });
  assert.equal(bad.code, 2);
  assert.match(bad.stderr, /E_ID_INVALID/);
});

test('#6 a path with a space gives a valid IRI', async () => {
  const s = scratch();
  s.write('my papers.ttl', TTL);
  const r = await databook(['create', 'my papers.ttl', '-o', '-', '-q'], { cwd: s.dir });
  const { iri } = yaml.load(r.stdout.split('---')[1]).process.inputs[0];
  assert.match(iri, /^file:\/\/\/\S*\/databook%20test%20\S*\/my%20papers\.ttl$/);

  // That IRI, copied into a config, finds the same file again.
  s.write('c.yaml', `inputs:\n  - iri: ${iri}\n`);
  const again = await databook(['create', '-C', 'c.yaml', '-o', '-', '-q'], { cwd: s.dir });
  assert.equal(again.code, 0, again.stderr);
});
