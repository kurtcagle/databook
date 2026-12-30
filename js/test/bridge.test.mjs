// store, render, sequence and land, against a stand-in for HolonBridge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentIri, parse } from '../lib/core/index.js';
import { databook, fakeServer, scratch, FENCE } from './helpers.mjs';

const SECRET = 'hb-s3cret-token';
const ENV  = { DATABOOK_BRIDGE_AUTH: SECRET };
const BOOK = `---\nid: https://example.org/x\n---\n\nHi.\n\n<!-- databook:id: a -->\n${FENCE}turtle\n${FENCE}\n`;
const OLD  = `<script language="application/yaml">\ntitle: Old\n</script>\n\n${FENCE}turtle\n<!-- databook:id: a -->\n${FENCE}\n`;

const json = (body, status = 200) => ({ status, type: 'application/json', body: JSON.stringify(body) });
const bridge = request => json({
  '/databook/store':    { doc_iri: 'https://example.org/x', graph: 'urn:g', replaced: true, segments: 2 },
  '/databook/render':   { doc_iri: 'https://example.org/x', databook: BOOK },
  '/databook/sequence': { segments: [{ index: 0, segment: 'https://example.org/x#p', type: 'Prose' }] },
  '/ingest':            { graph: 'urn:g', conforms: true },
}[request.url.split('?')[0]]);

/** A folder with both documents, and a server that answers with `reply`. */
async function setUp(t, reply = bridge) {
  const s = scratch(), server = await fakeServer(reply);
  t.after(() => server.close());
  s.write('x.md', BOOK);
  s.write('old.md', OLD);
  return { s, server, run: (args, env = {}) => databook(args, { cwd: s.dir, env: { ...ENV, DATABOOK_BRIDGE_ENDPOINT: server.url('/'), ...env } }) };
}

test('the four commands send what HolonBridge expects', async t => {
  const { server, run } = await setUp(t);
  assert.match((await run(['store', 'x.md', '-g', 'urn:g', '-d', 'ds1'])).stderr, /replaced: https:\/\/example.org\/x in urn:g \(2 segments\)/);
  assert.equal((await run(['render', '-g', 'urn:g', '--doc-iri', 'https://example.org/x'])).stdout, BOOK);
  assert.equal((await run(['sequence', '-g', 'urn:g'])).stdout.split('\n')[1], '   0  Prose  https://example.org/x#p');
  assert.equal(JSON.parse((await run(['sequence', '-g', 'urn:g', '-f', 'json'])).stdout).segments[0].type, 'Prose');
  const landed = await run(['land', 'x.md', '-g', 'urn:g', '--replace', '--pipeline', 'p', '--shapes-graph', 'urn:s']);
  assert.equal(JSON.parse(landed.stdout).conforms, true);

  const [store, render, , , land] = server.requests;
  assert.deepEqual([store.method, store.url], ['POST', '/databook/store']);
  assert.deepEqual(JSON.parse(store.body), { databook: BOOK, graph_iri: 'urn:g' });
  assert.equal(store.headers.authorization, `Bearer ${SECRET}`);
  assert.equal(store.headers['x-dataset-override'], 'ds1');
  assert.equal(render.url, '/databook/render?graph=urn%3Ag&doc=https%3A%2F%2Fexample.org%2Fx');
  assert.ok(!('x-dataset-override' in render.headers));
  assert.deepEqual(JSON.parse(land.body), { databook: BOOK, graph_iri: 'urn:g', mode: 'replace', shapes_graph: 'urn:s', pipeline: 'p' });
});

test('an older document is sent in the current form, under the same IRI', async t => {
  const { server, run } = await setUp(t);
  await run(['store', 'old.md', '-g', 'urn:g']);
  const sent = JSON.parse(server.requests[0].body);
  assert.equal(sent.databook, parse(OLD).render());
  assert.equal(sent.doc_iri, documentIri(parse(OLD), OLD));
});

test('a named bridge comes before the environment, and options before both', async t => {
  const { s, server, run } = await setUp(t);
  s.write('processors.toml', `[bridges.home]\nendpoint = "${server.url('')}"\nauth_env = "HOME_TOKEN"\ndataset = "ds2"\n`);
  const env = { HOME_TOKEN: 'from-home', DATABOOK_BRIDGE_ENDPOINT: 'http://127.0.0.1:9' };
  for (const [args, auth, dataset] of [[[], 'Bearer from-home', 'ds2'], [['-a', 'Basic abc', '-d', 'ds3'], 'Basic abc', 'ds3']]) {
    const r = await run(['sequence', '-g', 'urn:g', '-s', 'home', ...args], env);
    assert.equal(r.code, 0, r.stderr);
    const { headers } = server.requests.at(-1);
    assert.deepEqual([headers.authorization, headers['x-dataset-override']], [auth, dataset]);
  }
  const unknown = await run(['sequence', '-g', 'urn:g', '-s', 'away'], env);
  assert.equal(unknown.code, 2);
  assert.match(unknown.stderr, /Available: home/);
});

test('the token is never shown, and the exit code says what went wrong', async t => {
  let said = '';
  for (const [reply, code] of [
    [bridge, 0],
    [() => json({ detail: 'bad token' }, 401), 3],
    [() => json({ detail: { error: 'graph_not_dedicated', message: 'holds something else' } }, 409), 1],
    [() => ({ type: 'text/html', body: '<p>' }), 1],
  ]) {
    const { run } = await setUp(t, reply);
    const r = await run(['store', 'x.md', '-g', 'urn:g']);
    assert.equal(r.code, code, r.stderr);
    said += r.stdout + r.stderr;
  }
  assert.match(said, /bad token/);
  assert.match(said, /holds something else/);
  const { run } = await setUp(t);
  const nowhere = ['-e', 'http://127.0.0.1:9'];
  const dry = await run(['store', 'x.md', '-g', 'urn:g', '--dry-run', ...nowhere]);
  assert.match(dry.stderr, /Authorization: \(set\)/);
  const gone   = await run(['land', 'x.md', ...nowhere]);
  const broken = await run(['land', 'x.md', ...nowhere, '-a', `${SECRET}\nX: y`]);
  assert.deepEqual([dry.code, gone.code, broken.code], [0, 4, 4]);
  for (const text of [said, dry.stderr, gone.stderr, broken.stderr]) assert.ok(!text.includes(SECRET), text);
});

test('a redirect is not followed, so the token stays with the server it is for', async t => {
  const other = await setUp(t);
  const first = await setUp(t, request => ({ status: 307, headers: { Location: other.server.url(request.url) } }));
  for (const args of [['render', '-g', 'urn:g'], ['store', 'x.md', '-g', 'urn:g']]) assert.equal((await first.run(args)).code, 1);
  assert.equal(first.server.requests[0].headers.authorization, `Bearer ${SECRET}`);
  assert.deepEqual(other.server.requests, []);
});

test('a document with errors is not sent', async t => {
  const { s, server, run } = await setUp(t);
  s.write('bad.md', `---\nid: x\n---\n${FENCE}turtle\n`);
  assert.equal((await run(['store', 'bad.md', '-g', 'urn:g'])).code, 1);
  assert.equal((await run(['store', 'x.md'])).code, 1, '--graph is required');
  assert.deepEqual(server.requests, []);
});
