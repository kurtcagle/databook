// Shared by the CLI tests: run the real command line, and stand in for a
// triplestore so that nothing here needs a network or a server.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import oxigraph from 'oxigraph';

const BIN = fileURLToPath(new URL('../bin/databook.js', import.meta.url));

export const TTL = '@prefix ex: <https://example.org/> .\nex:a ex:p "b" .';
export const FENCE = '```';

/** A scratch directory whose name has a space in it, as Pat's did (#6). */
export function scratch() {
  const dir = mkdtempSync(join(tmpdir(), 'databook test '));
  return {
    dir,
    path:  name => join(dir, name),
    write: (name, text) => { writeFileSync(join(dir, name), text); return join(dir, name); },
    read:  name => readFileSync(join(dir, name), 'utf8'),
  };
}

/** Run `databook ...args` and collect what it does. */
export function databook(args, { cwd, env = {} } = {}) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [BIN, ...args], {
      cwd,
      env: { ...process.env, DATABOOK_BLOCK_STYLE: '', ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; });
    child.stderr.on('data', d => { stderr += d; });
    child.on('close', code => resolve({ code, stdout, stderr }));
  });
}

/** A server that records each request and answers with `reply(request)`. */
export async function fakeServer(reply = () => ({ body: TTL })) {
  const requests = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; });
    req.on('end', () => {
      const request = { method: req.method, url: req.url, headers: req.headers, body };
      requests.push(request);
      const { status = 200, type = 'text/turtle', headers = {}, body: out = '' } = reply(request);
      res.writeHead(status, { 'Content-Type': type, ...headers });
      res.end(out);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return {
    requests,
    url: path => `http://127.0.0.1:${server.address().port}${path}`,
    close: () => new Promise(r => server.close(r)),
  };
}

/**
 * A triplestore in memory, for the dataset `ds`: SPARQL queries, updates and the
 * Graph Store Protocol. `refuse(request)` may return a status to answer with instead.
 */
export async function triplestore(refuse = () => null) {
  const store = new oxigraph.Store();
  const answer = ({ method, url, headers, body }) => {
    const { pathname, searchParams } = new URL(url, 'http://h');
    if (pathname === '/ds/update') { store.update(body); return { status: 204 }; }
    if (pathname === '/ds/sparql') {
      const results = store.query(body, { results_format: 'json' });
      return { type: 'application/sparql-results+json', body: results };
    }
    const name = searchParams.get('graph');
    const graph = name ? oxigraph.namedNode(name) : oxigraph.defaultGraph();
    const quads = store.match(null, null, null, graph);
    if (method !== 'PUT' && method !== 'POST' && name && !quads.length) return { status: 404 };
    if (method === 'GET') return { body: store.dump({ format: 'text/turtle', from_graph_name: graph }) };
    if (method !== 'POST') for (const q of quads) store.delete(q);
    if (method !== 'DELETE') store.load(body, { format: headers['content-type'], to_graph_name: graph });
    return { status: 204 };
  };
  const server = await fakeServer(request => {
    const status = refuse(request);
    if (status) return { status };
    try { return answer(request); } catch (e) { return { status: 400, body: String(e) }; }
  });
  const rows = query => JSON.parse(store.query(query, { results_format: 'json' })).results.bindings;
  return {
    ...server, store,
    endpoint: server.url('/ds/sparql'),
    /** The named graphs that hold something, in order. */
    graphs: () => rows('SELECT DISTINCT ?g { GRAPH ?g { ?s ?p ?o } } ORDER BY ?g').map(r => r.g.value),
    /** What the index says: { id: { predicate: value } }. */
    index: () => {
      const out = {};
      for (const { s, p, o } of rows('SELECT * { GRAPH <urn:ds:databook:index#graph> { ?s ?p ?o } FILTER(!isIRI(?o) || ?p != <http://www.w3.org/1999/02/22-rdf-syntax-ns#type>) } ORDER BY ?s ?p')) {
        (out[s.value] ??= {})[p.value.split(/[#/]/).pop()] = o.value;
      }
      return out;
    },
  };
}
