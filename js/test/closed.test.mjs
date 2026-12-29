// process --closed and transform --closed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync } from 'node:fs';
import { checkShapes, checkTransform, checkXml } from '../lib/closed.js';
import { databook, scratch, TTL, FENCE } from './helpers.mjs';

const SKIP = { skip: process.platform === 'win32' };
const PIPELINE = (type, ref, block) => `---
id: https://example.org/pipeline
type: databook
---

<!-- databook:id: registry -->
${FENCE}processor-registry
@prefix build: <https://w3id.org/databook/ns#> .
<#p> build:processorType "${type}" .
<#s> a build:Stage ; build:processorRef <#p> ; build:payloadRef <${ref}> ; build:inputBlock "data" ; build:outputBlock "out" ; build:order 1 .
<#t> a build:Target ; build:dependsOn <#s> .
${FENCE}

<!-- databook:id: payload -->
${block}
`;
const SOURCE = `---\nid: https://example.org/x\n---\n\n<!-- databook:id: data -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n`;
const sparql = query => `${FENCE}sparql\n${query}\n${FENCE}`;

async function run(pipeline, ...args) {
  const s = scratch();
  s.write('p.databook.md', pipeline);
  s.write('x.databook.md', SOURCE);
  s.write('other.databook.md', SOURCE);
  return databook(['process', 'x.databook.md', '-P', 'p.databook.md', '-o', '-', ...args], { cwd: s.dir });
}

test('SPARQL runs in memory under --closed, with no Jena', async () => {
  const r = await run(PIPELINE('sparql', '#payload', sparql('CONSTRUCT { ?o ?p ?s } WHERE { ?s ?p ?o }').replace('?o ?p ?s', '?s <https://example.org/q> ?o')), '--closed');
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /ex:a ex:q "b"/);
  assert.doesNotMatch(r.stderr, /W_NOT_CLOSED/);
});

test('without --closed there is a warning, and --quiet hides it', async () => {
  const pipeline = PIPELINE('sparql', '#payload', sparql('CONSTRUCT WHERE { ?s ?p ?o }'));
  assert.match((await run(pipeline)).stderr, /W_NOT_CLOSED/);
  assert.doesNotMatch((await run(pipeline, '-q')).stderr, /W_NOT_CLOSED/);
});

test('stages that reach out are refused under --closed', async () => {
  for (const [pipeline, reason] of [
    [PIPELINE('sparql', '#payload', sparql('SELECT * { SERVICE <http://127.0.0.1:9/> { ?s ?p ?o } }')), /E_QUERY_SERVICE/],
    [PIPELINE('sparql', '#payload', sparql('LOAD <http://127.0.0.1:9/>')), /E_QUERY_UPDATE/],
    [PIPELINE('sparql', 'other.databook.md#data', sparql('ASK {}')), /E_CLOSED: .*only a block of the process DataBook/],
    [PIPELINE('sparql-anything', '#payload', sparql('ASK {}')), /E_CLOSED: .*sparql-anything/],
  ]) {
    const r = await run(pipeline, '--closed');
    assert.equal(r.code, 1, r.stdout + r.stderr);
    assert.match(r.stderr, reason);
  }
});

const sheet = body => `<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform">${body}</xsl:stylesheet>`;

test('a stylesheet or query that works on its input alone is let through', () => {
  for (const text of [
    sheet('<xsl:template match="document"><doc title="{@title}"><xsl:value-of select="count(item) * 2"/></doc></xsl:template>'),
    sheet('<!-- document(\'x\') --><xsl:template match="/"><p>See page 2 of the document, and file it.</p></xsl:template>'),
    'for $d in //document return <doc>{$d/@title}</doc>',
  ]) checkTransform(text, 'it');
  checkXml('<?xml version="1.0" encoding="UTF-8"?><a/>', 'it');
  checkShapes('@prefix sh: <http://www.w3.org/ns/shacl#> . <urn:s> a sh:NodeShape ; sh:sparql [ sh:select "SELECT $this { $this ?p ?o }" ] .');
});

test('whatever could read a file, use the network or run other code is refused', () => {
  const select = xpath => sheet(`<xsl:template match="/"><xsl:value-of select="${xpath}"/></xsl:template>`);
  for (const text of [
    select("document('/etc/passwd')"), select("&#100;ocument('x')"), select("&#x64;oc('x')"), select("doc(: hidden :)('x')"), select("fn:doc ('x')"),
    select("Q{http://www.w3.org/2005/xpath-functions}doc('x')"), select("doc#1"), select("unparsed-text-lines('x')"), select("collection()"), select("transform(map{})"),
    sheet('<xsl:import href="x"/>'), sheet('<xsl:include href="x"/>'), sheet('<t:import xmlns:t="http://www.w3.org/1999/XSL/Transform" href="x"/>'),
    sheet('<xsl:template match="/"><xsl:result-document href="x"/></xsl:template>'), sheet('<xsl:template match="/"><xsl:evaluate xpath="@x"/></xsl:template>'),
    '<!DOCTYPE x SYSTEM "file:///etc/passwd">' + sheet(''), '<a xmlns:xi="http://www.w3.org/2001/XInclude"/>',
    sheet('').replace('version', 'xmlns:j="java:java.lang.Runtime" version'), sheet('').replace('version', 'xmlns:s="http://saxon.sf.net/" version'),
    'import module namespace f = "urn:f" at "f.xq"; f:x()', 'declare namespace file = "http://expath.org/ns/file"; file:read-text("x")',
    Buffer.from(select("document('x')"), 'utf16le').toString('utf8'), `<?xml version="1.0" encoding="UTF-7"?>${sheet('')}`,
  ]) assert.throws(() => checkTransform(text, 'it'), /E_CLOSED/, text);
  for (const text of [
    '<urn:s> <http://www.w3.org/2002/07/owl#imports> <http://127.0.0.1:9/> .',
    '<urn:s> <http://www.w3.org/ns/shacl#select> "SELECT * { SERVICE <http://127.0.0.1:9/> { ?s ?p ?o } }" .',
    '<urn:s> <http://www.w3.org/ns/shacl#select> "PREFIX x: <java:com.example.> SELECT * {}" .',
    '<urn:s> <http://www.w3.org/ns/shacl#js> [] .',
  ]) assert.throws(() => checkShapes(text), /E_CLOSED/, text);
});

test('transform --closed checks both files, and tells the processor', SKIP, async () => {
  const s = scratch();
  s.write('x.xml', '<a/>');
  s.write('good.xsl', sheet(''));
  s.write('bad.xsl', sheet('<xsl:include href="x"/>'));
  s.write('entity.xml', '<!DOCTYPE a [<!ENTITY e SYSTEM "file:///etc/passwd">]><a>&e;</a>');
  chmodSync(s.write('xsltproc', '#!/bin/sh\necho "$@"\n'), 0o755);
  const go = (xml, xsl, ...args) => databook(['transform', xml, '--xslt', xsl, '--processor', 'xsltproc', ...args], { cwd: s.dir, env: { PATH: `${s.dir}:${process.env.PATH}` } });
  assert.match((await go('x.xml', 'good.xsl', '--closed')).stdout, /^--nonet --nowrite /);
  const open = await go('x.xml', 'good.xsl');
  assert.match(open.stderr, /W_NOT_CLOSED/);
  assert.doesNotMatch(open.stdout, /--nonet/);
  for (const files of [['x.xml', 'bad.xsl'], ['entity.xml', 'good.xsl']]) {
    const r = await go(...files, '--closed');
    assert.equal(r.code, 1);
    assert.match(r.stderr, /E_CLOSED/);
    assert.equal(r.stdout, '');
  }
});
