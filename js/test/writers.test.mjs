// Every command that writes a block writes its id above the fence, under
// plain `---` frontmatter. Run: node --test test/
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { databook, fakeServer, scratch, TTL, FENCE } from './helpers.mjs';
import { parseDataBook, blockPayload } from '../lib/parser.js';

const SOURCE = `---
id: https://example.org/books/source
title: Source
type: databook
version: 1.0.0
created: 2026-01-01
---

# Source

<!-- databook:id: data -->
<!-- holon:layer: scene -->
<!-- mode=executed cache=true -->
${FENCE}turtle
${TTL}
${FENCE}

Prose between.

${FENCE}sparql
<!-- databook:id: old-query -->
CONSTRUCT WHERE { ?s ?p ?o }
${FENCE}
`;

let server;
before(async () => { server = await fakeServer(req => (req.url.endsWith('.databook.md') ? { body: SOURCE } : { body: TTL })); });
after(() => server.close());

/** The written document parses, uses the current form, and has these ids. */
function check(text, ids) {
  assert.match(text, /^---\n/, 'plain frontmatter');
  assert.doesNotMatch(text, /<script/);
  const db = parseDataBook(text);
  assert.deepEqual(db.legacy, []);
  assert.deepEqual(db.blocks.map(b => b.id), ids);
  for (const b of db.blocks) assert.doesNotMatch(b.content, /databook:id/);
  return db;
}

test('create', async () => {
  const s = scratch();
  s.write('a.ttl', TTL);
  const r = await databook(['create', 'a.ttl', '-o', '-', '-q'], { cwd: s.dir });
  assert.equal(r.code, 0, r.stderr);
  check(r.stdout, ['a-block']);
});

test('create from a DataBook keeps every annotation and directive', async () => {
  const s = scratch();
  s.write('source.databook.md', SOURCE);
  const r = await databook(['create', 'source.databook.md', '-o', '-', '-q'], { cwd: s.dir });
  const db = check(r.stdout, ['data', 'old-query']);
  assert.equal(db.blocks[0].all_meta['holon:layer'], 'scene');
  assert.deepEqual(db.blocks[0].directives, { mode: 'executed', cache: 'true' });
});

test('create fills {{blocks}} and leaves $ patterns in the data alone', async () => {
  const s = scratch();
  const tricky = `${TTL}\nex:a ex:pattern "^x$'", "$&", "$$" .`;
  s.write('a.ttl', tricky);
  s.write('t.md', '# T\n\n{{blocks}}\n');
  const r = await databook(['create', 'a.ttl', '--template', 't.md', '-o', '-', '-q'], { cwd: s.dir });
  const db = check(r.stdout, ['a-block']);
  assert.equal(blockPayload(db.blocks[0]), tricky);
});

test('sparql, describe and pull', async () => {
  const s = scratch();
  s.write('source.databook.md', SOURCE);
  const e = ['-e', server.url('/ds/sparql')];
  for (const [args, ids] of [
    [['sparql', 'source.databook.md#old-query', ...e], ['sparql-result']],
    [['describe', '--iri', 'https://example.org/a', ...e], ['describe-result']],
    [['pull', 'source.databook.md', '-g', 'https://example.org/g', ...e], ['pull-result']],
  ]) {
    const r = await databook(args, { cwd: s.dir });
    assert.equal(r.code, 0, `${args[0]}: ${r.stderr}`);
    const db = parseDataBook(r.stdout);
    check(r.stdout, db.blocks.map(b => b.id));
    assert.equal(db.blocks.length, 1);
    assert.ok(db.blocks[0].id, `${args[0]} names its block`);
    if (args[0] !== 'sparql') assert.deepEqual(db.blocks.map(b => b.id), ids);
  }
});

test('pull --replace-block works on either form and touches nothing else', async () => {
  const s = scratch();
  const file = s.write('source.databook.md', SOURCE);
  const e = ['-e', server.url('/ds/sparql')];
  for (const id of ['data', 'old-query']) {
    const r = await databook(['pull', file, '-g', 'https://example.org/g', '--replace-block', id, '-o', file, ...e]);
    assert.equal(r.code, 0, r.stderr);
  }
  const db = check(s.read('source.databook.md'), ['data', 'old-query']);
  assert.deepEqual(db.blocks[0].directives, { mode: 'executed', cache: 'true' });
  assert.equal(blockPayload(db.blocks[1]), TTL);
  assert.match(s.read('source.databook.md'), /\nProse between\.\n/);
});

test('fetch --wrap', async () => {
  const s = scratch();
  const r = await databook(['fetch', `${server.url('/source.databook.md')}#old-query`, '--wrap', '--no-cache', '-o', 'out.databook.md'], { cwd: s.dir });
  assert.equal(r.code, 0, r.stderr);
  check(s.read('out.databook.md'), ['old-query']);
});

test('extract --fence, in both styles', async () => {
  const s = scratch();
  const file = s.write('source.databook.md', SOURCE);
  const above = await databook(['extract', `${file}#old-query`, '--fence', '-q']);
  assert.equal(above.stdout, `<!-- databook:id: old-query -->\n${FENCE}sparql\nCONSTRUCT WHERE { ?s ?p ?o }\n${FENCE}\n`);
  const inline = await databook(['extract', `${file}#old-query`, '--fence', '-q'], { env: { DATABOOK_BLOCK_STYLE: 'inline' } });
  assert.equal(inline.stdout, `${FENCE}sparql\n<!-- databook:id: old-query -->\nCONSTRUCT WHERE { ?s ?p ?o }\n${FENCE}\n`);
});

test('extract --with-metadata gives the annotations of either form', async () => {
  const s = scratch();
  const file = s.write('source.databook.md', SOURCE);
  const get = async (...a) => (await databook(['extract', '-q', ...a])).stdout;
  assert.equal(await get(`${file}#data`, '--with-metadata'), `<!-- databook:id: data -->\n<!-- holon:layer: scene -->\n${TTL}\n`);
  assert.equal(await get(`${file}#old-query`, '--with-metadata'), '<!-- databook:id: old-query -->\nCONSTRUCT WHERE { ?s ?p ?o }\n');
  assert.equal(await get(`${file}#data`), `${TTL}\n`);
});

test('prompt: transform, --patch-block on either form, and a new block', async () => {
  const s = scratch();
  const file = s.write('source.databook.md', SOURCE);
  const answer = `Try this:\n\n${FENCE}turtle\n${TTL}\n${FENCE}\n\nDone.`;
  s.write('stub.mjs', `globalThis.fetch = async () => new Response(${JSON.stringify(JSON.stringify({ content: [{ type: 'text', text: answer }] }))});`);
  const run = args => databook(['prompt', file, '-p', 'Hi', ...args], {
    env: { ANTHROPIC_API_KEY: 'test', NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(`import ${JSON.stringify(pathToFileURL(s.path('stub.mjs')).href)}`)}` },
  });

  const out = await run([]);
  assert.equal(out.code, 0, out.stderr);
  const db = check(out.stdout, ['source-prompt', 'prompt-response']);
  assert.equal(blockPayload(db.blocks[1]), answer, 'an answer with fences in it stays one block');

  for (const id of ['data', 'old-query', 'new']) assert.equal((await run(['--patch-block', id])).code, 0);
  const patched = check(s.read('source.databook.md'), ['data', 'old-query', 'new']);
  assert.deepEqual(patched.blocks.map(b => blockPayload(b)), [answer, answer, answer]);
  assert.equal(patched.blocks[0].all_meta['holon:layer'], 'scene');
});

test('process', { skip: process.platform === 'win32' }, async () => {
  const s = scratch();
  chmodSync(s.write('jena', `#!/bin/sh\ncat <<'EOF'\n${TTL}\nEOF\n`), 0o755);
  mkdirSync(s.path('.databook'));
  s.write('.databook/processors.toml', ['jena-sparql', 'jena-shacl'].map(p =>
    `[processor."https://w3id.org/databook/plugins/core#${p}"]\ncommand = "${s.path('jena')}"\n`).join('\n'));
  const fixture = name => fileURLToPath(new URL(`../../conformance/older-forms/${name}`, import.meta.url));
  const r = await databook(['process', fixture('observatory.databook.md'), '-P', fixture('pipeline.databook.md'), '-o', 'out.databook.md', '-q'], { cwd: s.dir });
  assert.equal(r.code, 0, r.stderr);
  check(s.read('out.databook.md'), ['constructed-sensors', 'validation-report']);
});

test('validate', { skip: process.platform === 'win32' }, async () => {
  const s = scratch();
  s.write('source.databook.md', SOURCE);
  s.write('shapes.ttl', TTL);
  chmodSync(s.write('shacl', '#!/bin/sh\necho "[] a <http://www.w3.org/ns/shacl#ValidationReport> ."\n'), 0o755);
  const r = await databook(['validate', 'source.databook.md', '--shapes', 'shapes.ttl'], {
    cwd: s.dir, env: { JENA_HOME: '', PATH: `${s.dir}:${process.env.PATH}` },
  });
  assert.equal(r.code, 0, r.stderr);
  check(r.stdout, ['shacl-report']);
  assert.match(r.stdout, /iri: file:\/\/\/\S*databook%20test/);
});

test('insert and drop see directives and other prefixes as part of the block', async () => {
  const s = scratch();
  const file = s.write('source.databook.md', SOURCE.replaceAll('\n', '\r\n'));
  s.write('new.ttl', TTL.replace('"b"', '"c"'));
  await databook(['insert', file, 'new.ttl', '--id', 'data', '--force', '-q'], { cwd: s.dir });
  let text = s.read('source.databook.md');
  assert.doesNotMatch(text, /[^\r]\n/, 'keeps CRLF line endings');
  let block = parseDataBook(text).blocks[0];
  assert.equal(block.mode, 'executed');
  assert.match(blockPayload(block), /"c"/);

  await databook(['drop', file, '--id', 'data', '-q'], { cwd: s.dir });
  text = s.read('source.databook.md');
  assert.doesNotMatch(text, /mode=executed|holon:layer/, 'nothing of the block is left behind');
  assert.deepEqual(parseDataBook(text).blocks.map(b => b.id), ['old-query']);
});

test('push leaves samples in a longer fence alone unless one is named', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n<!-- databook:id: real -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n\n${FENCE}\`markdown\n<!-- databook:id: sample -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n${FENCE}\`\n`);
  const push = (...a) => databook(['push', file, '-d', 'ds', '--no-meta', '--dry-run', ...a]);
  const all = await push();
  assert.match(all.stderr, /#real/);
  assert.doesNotMatch(all.stderr, /#sample/);
  assert.match(all.stderr, /W_SAMPLE_SKIPPED: 1 block\(s\).*\(sample\)/);
  assert.match((await push('-b', 'sample')).stderr, /#sample/);
});

test('transform finds a block by an id above the fence', { skip: process.platform === 'win32' }, async () => {
  const s = scratch();
  s.write('x.databook.md', `---\nid: x\n---\n\n<!-- databook:id: one -->\n${FENCE}xml\n<a/>\n${FENCE}\n\n<!-- databook:id: two -->\n${FENCE}xml\n<b/>\n${FENCE}\n`);
  s.write('x.xsl', '<x/>');
  chmodSync(s.write('xsltproc', '#!/bin/sh\nfor f; do last="$f"; done\ncat "$last"\n'), 0o755);
  const r = await databook(['transform', 'x.databook.md', '--xslt', 'x.xsl', '--block-id', 'two', '--processor', 'xsltproc'], {
    cwd: s.dir, env: { PATH: `${s.dir}:${process.env.PATH}` },
  });
  assert.equal(r.stdout, '<b/>\n', r.stderr);
});
