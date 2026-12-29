/**
 * commands/query.js — databook query: run a SPARQL query on a DataBook's own
 * data, in memory.
 *
 * Each block of RDF is loaded into a graph of its own, named after the block,
 * and a query with no FROM sees all of them together. Nothing is changed and
 * nothing is fetched: updates and SERVICE are refused, and FROM only picks
 * among the graphs that are loaded.
 */

import { resolve } from 'path';
import oxigraph from 'oxigraph';
import { Block, RDF_MEDIA_TYPES, documentIri, segmentIris } from '../lib/core/index.js';
import { inGraph } from '../lib/core/rdf.js';
import { isAbsoluteIri } from '../lib/core/document.js';
import { convert } from '../lib/convert.js';
import { atomicWriteEncoded, resolveEncoding, writeOutput } from '../lib/encoding.js';
import { declaredPrefixes, failure, loadDocument, parseRdf, readInput, writeRdf } from '../lib/documents.js';
import { callsAService, queryType } from '../lib/sparql-text.js';
import { wrapResult } from '../lib/wrap.js';
import { fileIri } from '../lib/writer.js';

const RESULTS = { json: 'json', markdown: 'json', csv: 'csv', tsv: 'tsv' };

export async function runQuery(source, opts) {
  const enc = resolveEncoding(opts.encoding);
  const at  = source.lastIndexOf('#');
  const [path, blockId] = !opts.id && at > 0 ? [source.slice(0, at), source.slice(at + 1)] : [source, opts.id];
  if (blockId && opts.query) throw failure('--id and --query are mutually exclusive');
  if (!blockId && !opts.query) throw failure('one of --id, --query, or source#id fragment syntax is required');

  const { text, book } = loadDocument(path);
  const query  = opts.query ? readInput(opts.query) : queryBlock(book, blockId, path);
  const origin = opts.query ?? `${path}#${blockId}`;
  const kind   = queryType(query);
  if (kind === 'UPDATE') throw failure('E_QUERY_UPDATE: query changes nothing; it runs SELECT, ASK, CONSTRUCT and DESCRIBE');
  if (callsAService(query)) throw failure('E_QUERY_SERVICE: the query calls another server with SERVICE, which query does not do');

  const isTable = kind === 'SELECT' || kind === 'ASK';
  const format  = opts.format ?? (isTable ? 'json' : 'turtle');
  if (!RESULTS[format] && format !== 'turtle') {
    throw failure(`unknown format '${format}'. Valid formats: json, csv, tsv, markdown, turtle`);
  }
  if (kind !== 'UNKNOWN' && isTable === (format === 'turtle')) {
    throw failure(`a ${kind} query gives ${isTable ? 'json, csv, tsv or markdown' : 'turtle'}, not ${format}`);
  }

  const docIri = documentIri(book, text);
  const { store, prefixes } = load(book, docIri, opts.blockId);
  let output;
  try {
    if (format === 'turtle') {
      const triples = new Map(store.query(query, { base_iri: docIri }).map(q => [q.toString(), q]));
      output = writeRdf(triples.values(), 'Turtle', prefixes);
    } else {
      output = store.query(query, { base_iri: docIri, results_format: RESULTS[format] });
    }
  } catch (e) {
    throw failure(`E_QUERY_FAILED: ${origin}: ${e.message}`, 1);
  }
  if (format === 'markdown') output = (await convert(output, 'sparql-results', 'markdown')).content;
  if (output && !output.endsWith('\n')) output += '\n';

  if (opts.wrap) {
    output = wrapResult({
      kind: 'query-result', title: `Query Result — ${origin}`, command: 'query', sourceFm: book.frontmatter,
      inputs: [{ iri: fileIri(resolve(path)), role: 'primary', description: `SPARQL ${kind} from ${origin}` }],
      heading: `SPARQL ${kind} Result`,
      text: [`Query: \`${origin}\` on \`${path}\`, ${new Date().toISOString().slice(0, 10)}.`],
      block: { id: 'query-result', label: format === 'json' ? 'sparql-results' : format, content: output.replaceAll('\r\n', '\n') },
    });
  }
  if (opts.output) atomicWriteEncoded(opts.output, output, enc); else writeOutput(null, output, enc);
}

function queryBlock(book, id, path) {
  const block = book.blocks.find(b => b.id === id);
  if (!block) throw failure(`no block with id '${id}' in ${path}\n  Available block ids: ${ids(book)}`);
  if (block.lang !== 'sparql') throw failure(`block '${id}' has label '${block.lang}', expected 'sparql'`);
  return block.source;
}

const ids = book => book.blocks.map(b => b.id).filter(Boolean).join(', ') || '(none)';

/**
 * A store with each RDF block in the graph its databook:graph names, or else
 * <doc>#<id>, and all of them merged in the default graph. Samples are left
 * out unless `only` names them.
 */
function load(book, docIri, only) {
  const isRdf = b => Object.hasOwn(RDF_MEDIA_TYPES, b.lang.toLowerCase());
  for (const id of only) {
    const block = book.blocks.find(b => b.id === id);
    if (!block) throw failure(`no block with id '${id}'\n  Available block ids: ${ids(book)}`);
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
    const graph = oxigraph.namedNode(isAbsoluteIri(block.meta.graph) ? block.meta.graph : iris[i]);
    for (const q of inGraph(quads, graph)) store.add(oxigraph.quad(q.subject, q.predicate, q.object, q.graph));
    for (const q of quads) store.add(oxigraph.quad(q.subject, q.predicate, q.object));
    prefixes = { ...declaredPrefixes(block.source), ...prefixes };
  });
  return { store, prefixes };
}
