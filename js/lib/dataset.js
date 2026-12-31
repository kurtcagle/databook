/**
 * lib/dataset.js — a DataBook's own data, and SPARQL queries on it.
 *
 * Each block of RDF is loaded into a graph of its own, and a query with no FROM
 * sees all of them together. A query changes nothing and fetches nothing.
 * `databook query` and the page of `databook view` both use this.
 */

import oxigraph from 'oxigraph';
import { Block, RDF_MEDIA_TYPES, segmentIris } from './core/index.js';
import { isAbsoluteIri } from './core/document.js';
import { inGraph } from './core/rdf.js';
import { failure } from './failure.js';
import { declaredPrefixes } from './prefixes.js';
import { parseRdf, writeRdf } from './rdf-text.js';
import { callsAService, queryType } from './sparql-text.js';

/** SELECT, ASK, CONSTRUCT, DESCRIBE or UNKNOWN. An update or a call to another server is refused. */
export function checkQuery(query) {
  const kind = queryType(query);
  if (kind === 'UPDATE') throw failure('E_QUERY_UPDATE: query changes nothing; it runs SELECT, ASK, CONSTRUCT and DESCRIBE');
  if (callsAService(query)) throw failure('E_QUERY_SERVICE: the query calls another server with SERVICE, which query does not do');
  return kind;
}

/** The answer to a query as text: `turtle`, or a results format of Oxigraph (`json`, `csv`, `tsv`). */
export function runQueryOn({ store, prefixes }, query, baseIri, format) {
  if (format !== 'turtle') return store.query(query, { base_iri: baseIri, results_format: format });
  const triples = new Map(store.query(query, { base_iri: baseIri }).map(q => [q.toString(), q]));
  return writeRdf(triples.values(), 'Turtle', prefixes);
}

export const blockIds = book => book.blocks.map(b => b.id).filter(Boolean).join(', ') || '(none)';

/** The graph a block's data goes in: the one its databook:graph names, or else `<doc>#<id>`. */
export const blockGraph = (block, iri) => (isAbsoluteIri(block.meta.graph) ? block.meta.graph : iri);

/**
 * A store with each RDF block in the graph its databook:graph names, or else
 * <doc>#<id>, and all of them merged in the default graph. Samples are left
 * out unless `only` names them.
 */
export function loadDataset(book, docIri, only = []) {
  const isRdf = b => Object.hasOwn(RDF_MEDIA_TYPES, b.lang.toLowerCase());
  for (const id of only) {
    const block = book.blocks.find(b => b.id === id);
    if (!block) throw failure(`no block with id '${id}'\n  Available block ids: ${blockIds(book)}`);
    if (!isRdf(block)) throw failure(`block '${id}' has label '${block.lang}', which is not RDF`);
  }
  const store = new oxigraph.Store();
  let prefixes = {};
  const iris = segmentIris(book, docIri);
  book.segments.forEach((block, i) => {
    if (!(block instanceof Block) || (only.length ? !only.includes(block.id) : !isRdf(block) || block.isSample)) return;
    let quads;
    try {
      quads = parseRdf(block.source, RDF_MEDIA_TYPES[block.lang.toLowerCase()], docIri);
    } catch (e) {
      // A query on part of the data could give a wrong answer.
      throw failure(`E_BLOCK_PARSE: block '${block.id ?? iris[i]}' is not valid ${block.lang}: ${e.message}`, 1);
    }
    const graph = oxigraph.namedNode(blockGraph(block, iris[i]));
    for (const q of inGraph(quads, graph)) store.add(oxigraph.quad(q.subject, q.predicate, q.object, q.graph));
    for (const q of quads) store.add(oxigraph.quad(q.subject, q.predicate, q.object));
    prefixes = { ...declaredPrefixes(block.source), ...prefixes };
  });
  return { store, prefixes };
}
