// Faults that checking the documentation turned up in process, create, fetch
// and prompt. The ones in push, clear, delete and index are in store.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { delimiter } from 'node:path';
import { databook, fakeServer, scratch, TTL, FENCE } from './helpers.mjs';

const block = (id, lang, body) => `<!-- databook:id: ${id} -->\n${FENCE}${lang}\n${body}\n${FENCE}\n`;
const doc = (id, ...blocks) => `---\nid: https://example.org/${id}\ntype: databook\ntitle: ${id}\nversion: 1.0.0\ncreated: 2026-05-01\n---\n\n${blocks.join('\n')}`;
const triple = n => `<https://example.org/${n}> <https://example.org/p> 1 .`;

const PIPELINE = doc('pipe', block('stages', 'processor-registry', `
@prefix build: <https://w3id.org/databook/ns#> .
@prefix : <https://example.org/pipe#> .
:first  a build:Stage ; build:payloadRef "#copy" ; build:outputBlock "first" ; build:order 1 .
:second a build:Stage ; build:payloadRef "#copy" ; build:outputBlock "second" ; build:order 2 ; build:dependsOn :first .
:other  a build:Stage ; build:payloadRef "#copy" ; build:outputBlock "other" ; build:order 3 .
:long   a build:Target ; build:dependsOn :second .
:short  a build:Target ; build:dependsOn :other .
:loose  a build:Target .`), block('copy', 'sparql', 'CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }'));

test('process', async t => {
  const { dir, write, read } = scratch();
  write('p.databook.md', PIPELINE);
  write('x.databook.md', doc('x', block('a', 'turtle', triple('a')), block('b', 'turtle', triple('b'))));
  const run = (...args) => databook(['process', 'x.databook.md', '-P', 'p.databook.md', '--closed', ...args], { cwd: dir });
  const outputs = text => [...text.matchAll(/databook:id: (\w+)/g)].map(m => m[1]);

  await t.test('--pipeline runs only the stages its target needs', async () => {
    for (const [target, stages] of [['long', ['first', 'second']], ['short', ['other']],
      ['https://example.org/pipe#short', ['other']], ['loose', ['first', 'second', 'other']]]) {
      const r = await run('--pipeline', target, '-o', '-');
      assert.equal(r.code, 0, r.stderr);
      assert.deepEqual(outputs(r.stdout), stages);
    }
    assert.equal((await run('--pipeline', 'nowhere', '-o', '-')).code, 2);
    assert.equal((await run('-o', '-')).code, 2, 'several targets, and none chosen');
  });

  await t.test('--source-block gives the stages one block', async () => {
    const both = await run('--pipeline', 'short', '-o', '-');
    assert.match(both.stdout, /example.org\/a/);
    assert.match(both.stdout, /example.org\/b/);
    const one = await run('--pipeline', 'short', '--source-block', 'b', '-o', '-');
    assert.match(one.stdout, /example.org\/b/);
    assert.doesNotMatch(one.stdout, /example.org\/a/);
    assert.equal((await run('--pipeline', 'short', '--source-block', 'c', '-o', '-')).code, 2);
  });

  await t.test('--config and --set write the header', async () => {
    write('c.yaml', 'title: From the file\nlicense: CC-BY-4.0\ngraph:\n  rdf_version: "1.2"\nprocess:\n  transformer: someone else\n');
    const r = await run('--pipeline', 'short', '--config', 'c.yaml', '--set', 'id=https://example.org/out?v=2', '--set', 'graph.named_graph=urn:g', '-o', '-');
    for (const line of ['id: https://example.org/out?v=2', 'title: From the file', 'license: CC-BY-4.0', "  rdf_version: '1.2'", '  named_graph: urn:g', '  transformer: databook process']) {
      assert.ok(r.stdout.split('\n').includes(line), line);
    }
    assert.match(r.stderr, /W_PROCESS_KEPT/);
    write('bad.yaml', '- a list');
    for (const wrong of [['--config', 'bad.yaml'], ['--config', 'none.yaml'], ['--set', 'novalue']]) {
      assert.equal((await run('--pipeline', 'short', '-o', '-', ...wrong)).code, 2, wrong.join(' '));
    }
    assert.equal({}.polluted, undefined);
  });

  await t.test('--force says that the output may be replaced', async () => {
    assert.doesNotMatch((await run('--pipeline', 'short')).stderr, /W_OUTPUT_REPLACED/);
    assert.match((await run('--pipeline', 'short')).stderr, /W_OUTPUT_REPLACED: x-output\.databook\.md exists/);
    const forced = await run('--pipeline', 'short', '--force');
    assert.deepEqual([forced.code, forced.stderr], [0, '']);
    assert.deepEqual(outputs(read('x-output.databook.md')), ['other']);
  });
});

test('create', async t => {
  const { dir, write, read } = scratch();
  const run = (...args) => databook(['create', ...args], { cwd: dir });
  write('x.manifest.ttl', TTL);
  write('q.sparql.rq', 'ASK { ?s ?p ?o }');

  await t.test('knows .manifest.ttl and .sparql.rq', async () => {
    const r = await run('x.manifest.ttl', 'q.sparql.rq', '-o', '-', '-q');
    assert.equal(r.code, 0, r.stderr);
    assert.ok(r.stdout.includes(`${FENCE}manifest\n`) && r.stdout.includes(`${FENCE}sparql\n`));
  });

  await t.test('refuses two blocks with one id', async () => {
    write('one.databook.md', doc('one', block('a', 'turtle', triple('a'))));
    write('two.databook.md', doc('two', block('a', 'turtle', triple('b'))));
    const r = await run('one.databook.md', 'two.databook.md', '-o', 'both.databook.md');
    assert.equal(r.code, 2);
    assert.match(r.stderr, /E_DUPLICATE_ID: more than one input gives a block the id a/);
  });

  await t.test('--dry-run names the file that a run writes', async () => {
    for (const [args, name] of [[['one.databook.md', '--force'], 'one.databook.md'], [['q.sparql.rq'], 'q.sparql.databook.md'],
      [['q.sparql.rq', '--filepath', 'reports/ask'], 'ask.databook.md']]) {
      assert.match((await run(...args, '--dry-run')).stderr, new RegExp(`Output: ${name}\\n`));
      assert.equal((await run(...args, '-q')).code, 0);
      assert.ok(read(name));
    }
  });

  await t.test('keeps the folders of this computer out of the document', async () => {
    await run('q.sparql.rq', '-o', `${dir}/away.databook.md`, '-q');
    assert.match(read('away.databook.md'), /^path: away$/m);
  });
});

test('fetch', async t => {
  const { dir, write } = scratch();
  const server = await fakeServer(() => ({ type: 'text/markdown', body: doc('x', block('a', 'turtle', triple('a')), block('t', 'text', 'plain')) }));
  t.after(server.close);
  const run = (...args) => databook(['fetch', server.url('/x'), ...args, '-o', '-'], { cwd: dir, env: { DATABOOK_AUTH: '', KEY: 'abc' } });

  await t.test('--server gives the credential, and --auth comes first', async () => {
    write('processors.toml', '[servers.mine]\nauth = "Bearer one"\n[servers.kept]\nauth_env = "KEY"\n');
    for (const [args, sent] of [[['-s', 'mine'], 'Bearer one'], [['-s', 'kept'], 'Bearer abc'], [['-s', 'mine', '-a', 'two'], 'Bearer two'], [[], undefined]]) {
      assert.equal((await run(...args)).code, 0);
      assert.equal(server.requests.at(-1).headers.authorization, sent);
    }
    assert.equal((await run('-s', 'nowhere')).code, 2);
  });

  await t.test('--format converts the block', async () => {
    const r = await run('-b', 'a', '--format', 'json-ld');
    assert.equal(JSON.parse(r.stdout)[0]?.['@id'] ?? JSON.parse(r.stdout)['@id'], 'https://example.org/a');
    assert.equal((await run('-b', 't', '--format', 'json-ld')).stdout.trim(), 'plain');
  });
});

test('prompt ends with 4 when it cannot reach the API', async () => {
  const { write } = scratch();
  const preload = write('offline.mjs', 'globalThis.fetch = async () => { throw new TypeError("fetch failed"); };');
  const r = await databook(['prompt', '--prompt', 'Hello'], { env: { ANTHROPIC_API_KEY: 'none', NODE_OPTIONS: `--import=${new URL(`file://${preload}`).href}` } });
  assert.equal(r.code, 4, r.stderr);
});

test('validate puts RDF in the report, with pySHACL too', { skip: process.platform === 'win32' }, async () => {
  const { dir, write } = scratch();
  write('d.databook.md', doc('d', block('a', 'turtle', triple('a'))));
  write('s.ttl', TTL);
  // Like pySHACL, it writes plain text unless it is asked for a format.
  chmodSync(write('pyshacl', `#!/bin/sh
case "$*" in *"-f turtle"*) ;; --version) exit 0 ;; *) echo "Validation Report"; exit 1 ;; esac
echo '[] a <http://www.w3.org/ns/shacl#ValidationReport> ; <http://www.w3.org/ns/shacl#conforms> true .'`), 0o755);
  const env = { PATH: `${dir}${delimiter}${process.env.PATH}`, JENA_HOME: '' };
  const run = format => databook(['validate', 'd.databook.md', '--shapes', 's.ttl', '--no-wrap', '-f', format], { cwd: dir, env });
  assert.match((await run('turtle')).stdout, /^\[\] a <http/);
  assert.equal(JSON.parse((await run('json-ld')).stdout)[0]['@type'][0], 'http://www.w3.org/ns/shacl#ValidationReport');
});
