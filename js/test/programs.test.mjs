// Programs that are installed here, such as Jena's: how they're started on each system,
// what happens when one fails without saying so, and how what they give is labelled.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expectOutput, startOf } from '../lib/programs.js';
import { jenaCommands } from '../lib/shacl.js';
import { labelFor, rdfVersion } from '../lib/wrap.js';
import { pushedLine } from '../lib/pushed.js';
import { parseDataBook } from '../lib/parser.js';
import { FENCE, TTL, databook, scratch, triplestore } from './helpers.mjs';

const cases = name => JSON.parse(readFileSync(new URL(`../../conformance/commands/${name}.json`, import.meta.url), 'utf8'));
const NEWER = '@prefix ex: <https://example.org/> .\nex:a ex:p "b" ~ ex:r {| ex:q 1 |} .';

// --- labels and the line that push ends with, as in Python -----------------------------

for (const { name, label, content, expect } of cases('labels')) {
  test(`the label for ${name}`, () => {
    assert.deepEqual({ label: labelFor(label, content), rdf_version: rdfVersion(label, content) }, expect);
  });
}

for (const { name, address, graphs, updates, header, line } of cases('pushed')) {
  test(`what push says of ${name}`, () => assert.equal(pushedLine(address, graphs, updates, header), line));
}

test('push says what it sent, unless it is told not to', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n<!-- databook:id: a -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n`);
  const store = await triplestore();
  const push = (...more) => databook(['push', file, '-e', store.endpoint, ...more]);
  const line = `pushed to ${store.url('/ds/data')}: 1 block in https://example.org/x#a, the header in https://example.org/x#meta\n`;
  const plain = await push();
  const others = await Promise.all([push('-q'), push('-v'), push('--dry-run')]);
  await store.close();
  assert.deepEqual([plain.code, plain.stdout, plain.stderr], [0, '', line]);
  assert.equal(others[0].stderr, '');
  for (const r of others) assert.ok(r.code === 0 && !r.stderr.includes('pushed to'), r.stderr);
});

test('push that sends only some blocks says what arrived', async () => {
  const s = scratch();
  const block = id => `<!-- databook:id: ${id} -->\n${FENCE}turtle\n${TTL}\n${FENCE}\n`;
  const file = s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n${block('a')}\n${block('b')}`);
  const store = await triplestore(r => (r.url.endsWith('%23b') ? 400 : null));
  const r = await databook(['push', file, '-e', store.endpoint, '--no-meta']);
  await store.close();
  assert.equal(r.code, 1);
  assert.match(r.stderr, /: 1 block in https:\/\/example\.org\/x#a\n/);
});

test('pull labels Turtle in RDF 1.2', async () => {
  const s = scratch();
  const file = s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n${
    [['new', NEWER], ['old', TTL]].map(([id, text]) => `<!-- databook:id: ${id} -->\n${FENCE}turtle\n${text}\n${FENCE}\n`).join('\n')}`);
  const store = await triplestore();
  const run = (...args) => databook([...args, '-e', store.endpoint], { cwd: s.dir });
  assert.equal((await run('push', file)).code, 0);
  const seen = async (...args) => {
    const r = await run(...args);
    assert.equal(r.code, 0, r.stderr);
    const db = parseDataBook(r.stdout);
    return [db.blocks[0].label, String(db.frontmatter.graph?.rdf_version)];
  };
  assert.deepEqual(await seen('pull', file, '-g', 'https://example.org/x#new'), ['turtle12', '1.2']);
  assert.deepEqual(await seen('pull', file, '-g', 'https://example.org/x#old'), ['turtle', '1.1']);
  const recovered = await run('pull', '--databook-id', 'https://example.org/x', '-o', '-');
  assert.deepEqual(parseDataBook(recovered.stdout).blocks.map(b => [b.id, b.label]), [['new', 'turtle12'], ['old', 'turtle']]);
  const placed = await run('pull', file, '-g', 'https://example.org/x#new', '--replace-block', 'old', '-o', '-');
  assert.deepEqual(parseDataBook(placed.stdout).blocks.map(b => b.label), ['turtle', 'turtle12']);
  await store.close();
});

// --- starting a program ----------------------------------------------------------------

const HOME = 'C:\\Program Files\\apache-jena';
const windows = (files, env = {}) => ({ platform: 'win32', env, exists: path => files.includes(path) });

test('a program is started as it is, but for a .bat on Windows', () => {
  assert.deepEqual(startOf('shacl', ['a b'], { platform: 'linux' }), { file: 'shacl', args: ['a b'], options: {} });
  const on = windows([`${HOME}\\bat\\shacl.bat`, `${HOME}\\lib`, 'C:\\tools\\pyshacl.exe'], { PATH: `C:\\tools;"${HOME}\\bat"` });
  assert.equal(startOf('pyshacl', ['x'], on).file, 'C:\\tools\\pyshacl.exe');
  for (const command of ['shacl', `${HOME}\\bat\\shacl.bat`, `${HOME}\\bat\\shacl`]) {
    const start = startOf(command, ['validate', '--data', 'C:\\My data\\d.ttl'], on);
    assert.equal(start.file, 'cmd.exe');
    assert.deepEqual(start.args, ['/d', '/s', '/c', `""${HOME}\\bat\\shacl.bat" "validate" "--data" "C:\\My data\\d.ttl""`]);
    assert.equal(start.options.windowsVerbatimArguments, true);
    assert.equal(start.options.env.JENA_HOME, HOME, 'Jena is told where it is');
  }
  assert.equal(startOf('missing', [], on).file, 'missing');
  assert.throws(() => startOf('shacl', ['a" & calc "'], on), /E_INVALID_CMD/);
});

test('JENA_HOME is left alone when it is set', () => {
  const on = windows([`${HOME}\\bat\\shacl.bat`, `${HOME}\\lib`], { PATH: `${HOME}\\bat`, JENA_HOME: 'D:\\jena' });
  assert.equal(startOf('shacl', [], on).options.env, undefined);
});

test('where Jena\'s shacl is', () => {
  assert.deepEqual(jenaCommands('linux', '/opt/jena'), ['/opt/jena/bin/shacl', 'shacl']);
  assert.deepEqual(jenaCommands('win32', 'C:/jena'), ['C:/jena/bat/shacl.bat', 'shacl']);
  assert.deepEqual(jenaCommands('win32', ''), ['shacl']);
});

// --- a program that fails without an error code ----------------------------------------

test('what a program printed has to be what was asked for', () => {
  for (const [kind, good, bad] of [
    ['Turtle', TTL, 'JENA_HOME not set'],
    ['Turtle', '', 'The system cannot find the path specified.'],
    ['RDF in Turtle', NEWER, ''],
    ['SPARQL results in JSON', '{"head":{"vars":["s"]},"results":{"bindings":[]}}', '{"error":1}'],
    ['a SHACL report', '[] a <http://www.w3.org/ns/shacl#ValidationReport> .', 'JENA_HOME not set'],
    ['a SHACL report', 'Validation Report\nConforms: True\n', ''],
    ['RDF/XML', '<?xml version="1.0"?>\n<rdf:RDF xmlns:rdf="x"/>', 'JENA_HOME not set'],
  ]) {
    assert.equal(expectOutput(kind, good, 'jena'), good);
    assert.throws(() => expectOutput(kind, bad, 'jena', 'more'), /^Error: E_PROC_NO_RESULT: jena ended without an error code/);
  }
});

const SILENT = { skip: process.platform === 'win32' && 'the stand-ins are shell scripts' };

test('validate does not take an error for a report', SILENT, async () => {
  const s = scratch();
  s.write('x.databook.md', `---\nid: https://example.org/x\n---\n\n${FENCE}turtle\n${TTL}\n${FENCE}\n`);
  s.write('shapes.ttl', TTL);
  chmodSync(s.write('shacl', '#!/bin/sh\necho "JENA_HOME not set"\n'), 0o755);
  const r = await databook(['validate', 'x.databook.md', '--shapes', 'shapes.ttl'], {
    cwd: s.dir, env: { JENA_HOME: '', PATH: `${s.dir}${delimiter}${process.env.PATH}` },
  });
  assert.equal(r.code, 3);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /did not write a report: JENA_HOME not set/);
  assert.doesNotMatch(r.stderr, /CONFORMS/);
});

for (const failing of ['jena-sparql', 'jena-shacl']) {
  test(`process does not take the error of ${failing} for its result`, SILENT, async () => {
    const s = scratch();
    chmodSync(s.write('good', `#!/bin/sh\ncat <<'EOF'\n${NEWER}\nEOF\n`), 0o755);
    chmodSync(s.write('bad', '#!/bin/sh\necho "JENA_HOME not set"\n'), 0o755);
    mkdirSync(s.path('.databook'));
    const use = tool => s.write('.databook/processors.toml', ['jena-sparql', 'jena-shacl'].map(p =>
      `[processor."https://w3id.org/databook/plugins/core#${p}"]\ncommand = "${s.path(p === failing ? tool : 'good')}"\n`).join('\n'));
    const fixture = name => fileURLToPath(new URL(`../../conformance/older-forms/${name}`, import.meta.url));
    const run = () => databook(['process', fixture('observatory.databook.md'), '-P', fixture('pipeline.databook.md'), '-o', 'out.databook.md', '-q'], { cwd: s.dir });
    use('bad');
    const r = await run();
    assert.equal(r.code, 1);
    assert.match(r.stderr, /E_PROC_NO_RESULT: .*\nJENA_HOME not set/);
    assert.equal(existsSync(s.path('out.databook.md')), false);
    use('good');
    assert.equal((await run()).code, 0);
    assert.deepEqual(parseDataBook(s.read('out.databook.md')).blocks.map(b => b.label), ['turtle12', 'turtle12']);
  });
}
