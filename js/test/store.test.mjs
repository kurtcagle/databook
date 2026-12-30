// push, clear, delete, pull, list and index against a triplestore in memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databook, scratch, triplestore, FENCE } from './helpers.mjs';

const ID = 'https://example.org/x', INDEX = 'urn:ds:databook:index#graph';
const DB = 'https://w3id.org/databook/ns#', DCT = 'http://purl.org/dc/terms/';

const block = (id, body, { lang = 'turtle', graph } = {}) => [
  ...(id ? [`<!-- databook:id: ${id} -->`] : []), ...(graph ? [`<!-- databook:graph: ${graph} -->`] : []),
  FENCE + lang, body, FENCE, ''].join('\n');
const ttl = name => `<https://example.org/${name}> <https://example.org/p> "${name}" .`;
const UPDATE = 'INSERT DATA { GRAPH <urn:u> { <urn:s> <urn:p> 1 } }';

const book = (blocks, { id = ID, graph, extra = '' } = {}) => ['---', `id: ${id}`, 'type: databook', 'title: "X"', 'version: 1.2.0',
  'created: 2026-05-01', ...(graph ? ['graph:', `  named_graph: ${graph}`] : []), ...(extra ? [extra] : []), '---', '', ...blocks].join('\n');

/** A scratch folder and a store, with a command line that uses both. */
async function setUp(t, refuse) {
  const dir = scratch(), db = await triplestore(refuse);
  t.after(db.close);
  const run = (...args) => databook([...args, '-e', db.endpoint], { cwd: dir.dir });
  const ok = async (...args) => { const r = await run(...args); assert.equal(r.code, 0, r.stderr); return r; };
  return { ...dir, db, run, ok };
}

const record = (id, namedGraph) => `INSERT DATA { GRAPH <${INDEX}> { <${id}> a <${DB}DataBook> ; <${DCT}title> "T" ; <${DCT}type> "databook" ;
  <${DB}version> "1" ; <${DCT}created> "2026-01-01" ${namedGraph ? `; <${DB}namedGraph> <${namedGraph}>` : ''} } }`;

test('index --repair keeps every record whose DataBook is still there', async t => {
  const { write, db, ok } = await setUp(t);
  const at = n => `https://example.org/doc${n}`;
  const files = {
    // The fault in 1.5.0: two blocks go to graphs of their own, and the record named the frontmatter's graph.
    1: book([block('a', ttl('a')), block('b', ttl('b'))], { id: at(1), graph: 'urn:named:1' }),
    2: book([block('a', ttl('a')), block('u', UPDATE, { lang: 'sparql-update' })], { id: at(2), graph: 'urn:named:2' }),
    3: book([block('a', ttl('a'))], { id: at(3), graph: 'urn:named:3' }),
    4: book([block('a', ttl('a'))], { id: at(4) }),
    5: book([block('a', ttl('a'), { graph: 'urn:noted:5' })], { id: at(5) }),
    6: book([block(null, ttl('a'))], { id: at(6) }),
  };
  for (const [n, text] of Object.entries(files)) await ok('push', write(`${n}.databook.md`, text), ...(n === '5' ? ['--no-meta'] : []));
  // Records as 1.5.0 wrote them, for the first two.
  for (const n of [1, 2]) db.store.update(`INSERT DATA { GRAPH <${INDEX}> { <${at(n)}> <${DB}namedGraph> <urn:named:${n}> } }`);
  // One whose id starts like another's, and whose data is gone.
  db.store.update(record('https://example.org/doc', 'urn:gone'));

  const before = db.index();
  assert.equal(Object.keys(before).length, 7);
  const dry = await ok('index', '--repair', '--dry-run');
  assert.match(dry.stderr, /DELETE https:\/\/example\.org\/doc\n\[dry-run\] 1 stale record would be removed/);
  assert.deepEqual(db.index(), before);

  assert.match((await ok('index', '--repair')).stderr, /1 stale record removed/);
  delete before['https://example.org/doc'];
  assert.deepEqual(db.index(), before);
  assert.match((await ok('index', '--repair')).stderr, /Index is clean/);
});

test('index --repair removes nothing it could not check', async t => {
  let answer = 500;
  const { db, run } = await setUp(t, r => (r.body.startsWith('ASK') ? answer : null));
  db.store.update(record(ID, 'urn:gone'));
  for (const [status, code] of [[500, 1], [401, 3]]) {
    answer = status;
    assert.equal((await run('index', '--repair')).code, code);
    assert.deepEqual(Object.keys(db.index()), [ID]);
  }
  answer = null;
  db.store.update(record('https://example.org/y"} {', 'urn:gone').replace('<https://example.org/y"} {>', '<https://example.org/y>'));
  assert.equal((await run('index', '--repair')).code, 0);
  assert.deepEqual(db.index(), {});
});

test('index --rebuild reads the #meta graphs of every version', async t => {
  const { write, db, ok } = await setUp(t);
  await ok('push', write('x.databook.md', book([block('a', ttl('a'))], { graph: 'urn:named', extra: 'path: reports/x\ndescription: >\n  Two "words"\n  and more.' })));
  await ok('push', write('l.databook.md', book([block('a', ttl('a')), block('b', ttl('b'))], { id: 'https://example.org/lib', graph: 'urn:never' }).replace('type: databook', 'type: transformer-library')));
  const pushed = db.index();
  assert.equal(pushed[ID].description, 'Two "words" and more.\n');
  assert.equal(pushed[ID].namedGraph, 'urn:named');
  assert.equal(pushed['https://example.org/lib'].namedGraph, undefined);

  const old = (n, facts) => db.store.update(`PREFIX d: <${DCT}> PREFIX w: <http://www.w3.org/2002/07/owl#> PREFIX b: <${DB}> PREFIX h: <https://w3id.org/holon/databook#>
    INSERT DATA { GRAPH <https://example.org/old${n}#meta> { <https://example.org/old${n}> ${facts} } }`);
  old(1, 'a b:DataBook ; d:title "One" ; d:created "2026-04-01" ; w:versionInfo "0.1"');
  old(2, 'a h:DataBookHeader ; h:title "Two" ; h:created "2026-08-26" ; h:version "0.2"');
  db.store.update(`DELETE WHERE { GRAPH <${INDEX}> { <https://example.org/lib> ?p ?o } }`);
  assert.match((await ok('index', '--rebuild')).stderr, /rebuilt: 4 records/);

  const plain = r => { const { indexedAt, ...rest } = r; return rest; };
  const index = db.index();
  for (const id of Object.keys(pushed)) assert.deepEqual(plain(index[id]), plain(pushed[id]));
  assert.deepEqual(['title', 'version', 'created', 'type'].map(k => index['https://example.org/old1'][k]), ['One', '0.1', '2026-04-01', 'databook']);
  assert.deepEqual(['title', 'version', 'created'].map(k => index['https://example.org/old2'][k]), ['Two', '0.2', '2026-08-26']);
  assert.equal(JSON.parse((await ok('list', '-f', 'json')).stdout).length, 4);
});

const LAYOUTS = {
  'blocks with ids':              [book([block('a', ttl('a')), block('b', ttl('b'))]), [`${ID}#a`, `${ID}#b`]],
  'one block and a named graph':  [book([block('a', ttl('a'))], { graph: 'urn:named' }), ['urn:named']],
  'two blocks and a named graph': [book([block('a', ttl('a')), block('b', ttl('b'))], { graph: 'urn:named' }), [`${ID}#a`, `${ID}#b`]],
  'one block and an update':      [book([block('a', ttl('a')), block('u', UPDATE, { lang: 'sparql-update' })], { graph: 'urn:named' }), [`${ID}#a`, 'urn:u']],
  'two updates with no id':       [book([block('a', ttl('a')), block(null, UPDATE, { lang: 'sparql-update' }), block(null, UPDATE, { lang: 'sparql-update' })]), [`${ID}#a`, 'urn:u']],
  'a graph named on a block':     [book([block('a', ttl('a'), { graph: 'urn:noted' }), block('b', ttl('b'))], { graph: 'urn:named' }), [`${ID}#b`, 'urn:noted']],
  'a graph named, with no id':    [book([block(null, ttl('a'), { graph: 'urn:noted' }), block('b', ttl('b'))]), [`${ID}#b`, 'urn:noted']],
  'a name that is no IRI':        [book([block('a', ttl('a'), { graph: 'noted' }), block('b', ttl('b'))]), [`${ID}#a`, `${ID}#b`]],
};

for (const [name, [text, graphs]] of Object.entries(LAYOUTS)) {
  test(`clear and delete find what push wrote: ${name}`, async t => {
    const { write, db, ok } = await setUp(t);
    const file = write('x.databook.md', text);
    db.store.update('INSERT DATA { GRAPH <urn:other> { <urn:s> <urn:p> 2 } <urn:s> <urn:p> 3 }');
    const left = ['urn:other', ...(graphs.includes('urn:u') ? ['urn:u'] : [])];
    const push = async () => {
      await ok('push', file);
      assert.deepEqual(db.graphs(), [...graphs, `${ID}#meta`, 'urn:other', INDEX].sort());
    };
    await push();
    const { stderr } = await ok('clear', file);
    assert.doesNotMatch(stderr, /warn/);
    assert.deepEqual(db.graphs(), [...left, INDEX].sort());
    await push();
    await ok('delete', file);
    assert.deepEqual(db.graphs(), left);
    await push();
    await ok('delete', '--databook-id', ID);
    assert.deepEqual(db.graphs(), graphs.includes('urn:named') ? ['urn:named', ...left] : left);
    assert.equal(db.store.match(null, null, null).length, left.length + 1 + (graphs.includes('urn:named') ? 1 : 0), 'the default graph is left alone');
  });
}

test('blocks that name one graph are put together in it', async t => {
  const { write, read, db, ok, run } = await setUp(t);
  const text = book([block('a', ttl('a'), { graph: 'urn:noted' }), block('b', ttl('b'), { graph: 'urn:noted' })]);
  const file = write('x.databook.md', text);
  for (let i = 0; i < 2; i++) await ok('push', file);
  assert.equal(db.store.query('SELECT * { GRAPH <urn:noted> { ?s ?p ?o } }').length, 2);
  await ok('push', write('x.databook.md', text.replace(ttl('a'), ttl('new'))));
  assert.equal(db.store.query('SELECT * { GRAPH <urn:noted> { ?s ?p ?o } }').length, 2, 'the first block still replaces');
  assert.equal((await run('push', write('y.databook.md', book([block(null, ttl('a')), block(null, ttl('b'))])))).code, 2);

  await ok('pull', '--databook-id', ID, '-o', 'back.databook.md');
  assert.match(read('back.databook.md'), /<!-- databook:graph: urn:noted -->/);
  const { stdout } = await ok('pull', file, '--no-wrap');
  assert.match(stdout, /new/);
});

test('data in a graph that others may share is left, with a warning', async t => {
  const { write, db, ok } = await setUp(t);
  const file = write('x.databook.md', book([block(null, ttl('a')), block('b', ttl('b'))]));
  await ok('push', file);
  for (const command of ['clear', 'delete']) {
    const { stderr } = await ok(command, file);
    assert.match(stderr, /W_SHARED_GRAPH: a block with no id was pushed to the default graph/);
  }
  assert.deepEqual(db.graphs(), []);
  assert.equal(db.store.size, 1);
});

test('the exit code says whether the server was away, refused or failed', async t => {
  let status = 401;
  const { path, write, run } = await setUp(t, () => status);
  write('x.databook.md', book([block('a', ttl('a'))]));
  const file = path('x.databook.md');
  const commands = [['list'], ['index', '--show'], ['index', '--repair'], ['index', '--rebuild'], ['delete', file],
    ['delete', '--databook-id', ID], ['clear', file], ['clear', '--all', '--force'], ['push', file]];
  for (const command of commands) {
    assert.equal((await run(...command)).code, 3, command.join(' '));
    assert.equal((await databook([...command, '-e', 'http://127.0.0.1:9/ds/sparql'])).code, 4, command.join(' '));
  }
  status = 500;
  for (const command of commands.slice(0, 6)) assert.equal((await run(...command)).code, 1, command.join(' '));
});
