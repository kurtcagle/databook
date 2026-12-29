/**
 * commands/query.js — databook query: run a SPARQL query on a DataBook's own
 * data, in memory.
 *
 * Nothing is changed and nothing is fetched: updates and SERVICE are refused,
 * and FROM only picks among the graphs that are loaded.
 */

import { resolve } from 'path';
import { documentIri } from '../lib/core/index.js';
import { convert } from '../lib/convert.js';
import { blockIds, checkQuery, loadDataset, runQueryOn } from '../lib/dataset.js';
import { failure, loadDocument, readInput } from '../lib/documents.js';
import { atomicWriteEncoded, resolveEncoding, writeOutput } from '../lib/encoding.js';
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
  const kind   = checkQuery(query);

  const isTable = kind === 'SELECT' || kind === 'ASK';
  const format  = opts.format ?? (isTable ? 'json' : 'turtle');
  if (!RESULTS[format] && format !== 'turtle') {
    throw failure(`unknown format '${format}'. Valid formats: json, csv, tsv, markdown, turtle`);
  }
  if (kind !== 'UNKNOWN' && isTable === (format === 'turtle')) {
    throw failure(`a ${kind} query gives ${isTable ? 'json, csv, tsv or markdown' : 'turtle'}, not ${format}`);
  }

  const docIri = documentIri(book, text);
  const data   = loadDataset(book, docIri, opts.blockId);
  let output;
  try {
    output = runQueryOn(data, query, docIri, RESULTS[format] ?? format);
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
  if (!block) throw failure(`no block with id '${id}' in ${path}\n  Available block ids: ${blockIds(book)}`);
  if (block.lang !== 'sparql') throw failure(`block '${id}' has label '${block.lang}', expected 'sparql'`);
  return block.source;
}
