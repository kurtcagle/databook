/**
 * lib/pushed.js — where `push` puts a DataBook in a triplestore.
 *
 * push, clear, delete, pull and index all go by what is here, so that a command
 * looks for a graph where push wrote it.
 */

import { isAbsoluteIri } from './core/document.js';
import { getDefaultNamedGraph } from './config.js';
import { failure } from './failure.js';
import { checkResponse, sparqlQuery } from './gsp.js';
import { getDatabookNamespace } from './reify.js';
import { PUSHABLE_LABELS } from './parser.js';
import { isProfileCopy } from './profiles.js';

export const RESULTS_JSON = 'application/sparql-results+json';

const isUpdate = block => block.label === 'sparql-update';

/**
 * The blocks that push sends when none is named: no samples from inside a longer
 * fence, and no copy of a profile's shapes, which is about the header.
 */
export const pushableBlocks = db => db.blocks.filter(b => !b.quoted && PUSHABLE_LABELS.has(b.label) && !isProfileCopy(b));

/** The graph a block's own databook:graph annotation names, if it is a full IRI. */
export const annotatedGraph = block => (isAbsoluteIri(block.all_meta.graph) ? block.all_meta.graph : null);

/**
 * The graph for one block, or null for the default graph. `count` is how many
 * blocks are pushed together: graph.named_graph is for a block pushed alone.
 */
export function graphForBlock(block, frontmatter, { graph, count = 1 } = {}) {
  if (graph) return graph;
  const annotated = annotatedGraph(block);
  if (annotated) return annotated;
  if (frontmatter.graph?.named_graph && count === 1) return frontmatter.graph.named_graph;
  return getDefaultNamedGraph() ?? (frontmatter.id && block.id ? `${frontmatter.id}#${block.id}` : null);
}

/**
 * The graphs that hold a DataBook's data once its file is pushed.
 *
 *   graphs   its own graphs, which clear and delete may drop
 *   earlier  where a block pushed by itself, or by a version before 2, may be
 *   shared   graphs it may share with other data: the default graph (null) and
 *            the one in the configuration file. These are never dropped unasked.
 */
export function graphsOfFile(db, only = null) {
  const all = pushableBlocks(db);
  const chosen = (only ? [only] : all).filter(b => !isUpdate(b));
  const common = getDefaultNamedGraph();
  const graphs = new Set(), earlier = new Set(), shared = new Set();
  for (const block of chosen) {
    const graph = graphForBlock(block, db.frontmatter, { count: all.length });
    const explicit = annotatedGraph(block) || (all.length === 1 && db.frontmatter.graph?.named_graph);
    (graph === null || (graph === common && !explicit) ? shared : graphs).add(graph);
    if (db.frontmatter.id && block.id) earlier.add(`${db.frontmatter.id}#${block.id}`);
  }
  return { graphs: [...graphs], earlier: [...earlier].filter(g => !graphs.has(g)), shared: [...shared] };
}

/** Say which data stays, and how to remove it. */
export function warnShared(shared) {
  for (const graph of shared) {
    process.stderr.write(graph === null
      ? 'warn: W_SHARED_GRAPH: a block with no id was pushed to the default graph, which can hold other data. It is left there. ' +
        'To empty that graph, run the update CLEAR DEFAULT with `databook sparql-update`.\n'
      : `warn: W_SHARED_GRAPH: the configured graph ${graph} can hold other data. It is left there. ` +
        `To delete it, use \`databook clear --graph ${graph}\`.\n`);
  }
}

/**
 * The graph to name in a DataBook's index record: one that this push wrote, and
 * that nothing else says. The index lists a graph only if it is there.
 */
export function graphForIndex(written, frontmatter) {
  const named = frontmatter.graph?.named_graph;
  if (written.includes(named)) return named;
  const [only, ...more] = new Set(written);
  const known = !only || only === getDefaultNamedGraph() || only.startsWith(`${frontmatter.id}#`);
  return more.length || known ? null : only;
}

/** An IRI as SPARQL text. One that could change the query around it is refused. */
export function sparqlIri(iri) {
  if (!isAbsoluteIri(iri) || /[<>"{}|^`\\\s]/.test(iri)) throw failure(`not an IRI: ${iri}`);
  return `<${iri}>`;
}

/** Run a SELECT and return each row as plain values. */
export async function select(endpoint, query, auth, context) {
  const answer = await sparqlQuery(endpoint, query, RESULTS_JSON, auth);
  checkResponse(answer, context);
  try {
    return JSON.parse(answer.body).results.bindings.map(row =>
      Object.fromEntries(Object.entries(row).map(([name, cell]) => [name, cell.value])));
  } catch {
    throw failure(`${context}: the server did not answer with SPARQL results in JSON`, 1);
  }
}

/**
 * What a push did, in one line.
 *
 * @param {string} address             Where the graphs are
 * @param {(string|null)[]} graphs     The graph of each block that was sent
 * @param {number} updates             How many SPARQL Update blocks ran
 * @param {string|null} header         The graph with the header, if that was sent
 */
export function pushedLine(address, graphs, updates, header) {
  const count = (n, noun) => `${n} ${noun}${n === 1 ? '' : 's'}`;
  const [only, ...more] = new Set(graphs);
  const done = [
    graphs.length && `${count(graphs.length, 'block')} in ${more.length ? count(more.length + 1, 'graph') : only ?? 'the default graph'}`,
    updates && `${count(updates, 'update')} run`,
    header && `the header in ${header}`,
  ].filter(Boolean);
  return done.length ? `pushed to ${address}: ${done.join(', ')}` : 'nothing was pushed: there is no RDF block to send';
}

/** Triples for the #meta graph: the graph of each block that names its own. */
export function blockGraphTriples(blocks, id) {
  return blocks.filter(b => !isUpdate(b) && annotatedGraph(b)).map(b =>
    `${b.id ? `<${id}#${b.id}>` : '[]'} <${getDatabookNamespace()}blockGraph> <${annotatedGraph(b)}> .\n`).join('');
}

/**
 * The data graphs of a DataBook that the triplestore has, as { graph, block }:
 * those named <id>#..., and those that its #meta graph gives for a block.
 */
export async function graphsInStore(endpoint, id, auth) {
  sparqlIri(id);
  const rows = await select(endpoint, `SELECT DISTINCT ?g ?b WHERE {
  {
    GRAPH ?g { ?s ?p ?o }
    FILTER(STRSTARTS(STR(?g), "${id}#"))
    FILTER(STR(?g) != "${id}#meta")
  } UNION {
    GRAPH <${id}#meta> { ?b <${getDatabookNamespace()}blockGraph> ?g }
  }
}
ORDER BY STR(?g)`, auth, `graph enumeration for <${id}>`);
  const found = new Map();
  for (const { g, b } of rows) {
    if (!g) continue;
    const iri = b?.startsWith(`${id}#`) ? b : g.startsWith(`${id}#`) ? g : null;
    if (!found.has(g) || b) found.set(g, { graph: g, block: iri?.slice(id.length + 1) ?? null });
  }
  return [...found.values()];
}
