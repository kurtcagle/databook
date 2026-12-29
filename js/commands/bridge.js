/**
 * commands/bridge.js — databook store, render, sequence and land
 *
 * These go through HolonBridge, which checks permissions and shapes. push and
 * pull talk to a triplestore and check neither.
 */

import { documentIri } from '../lib/core/index.js';
import { atomicWriteEncoded, resolveEncoding, writeOutput } from '../lib/encoding.js';
import { checkIri, failure, loadDocument } from '../lib/documents.js';
import { callBridge } from '../lib/holonbridge.js';

const note = (opts, text) => { if (!opts.quiet) process.stderr.write(`${text}\n`); };

export async function runStore(file, opts) {
  const { text, book } = loadDocument(file);
  const older  = book.olderForms.length > 0;
  // HolonBridge reads only the current form, so an older document is sent as
  // that, under the id that the original has.
  const docIri = opts.docIri ?? (older ? documentIri(book, text) : null);
  const answer = await callBridge(opts, 'store', 'POST', '/databook/store', { body: {
    databook:  older ? book.render() : text,
    graph_iri: checkIri(opts.graph, '--graph'),
    doc_iri:   docIri && checkIri(docIri, '--doc-iri'),
  } });
  if (answer) note(opts, `${answer.replaced ? 'replaced' : 'stored'}: ${answer.doc_iri} in ${answer.graph} (${answer.segments} segments)`);
}

const stored = opts => ({ query: { graph: opts.graph, doc: opts.docIri } });

export async function runRender(opts) {
  const enc    = resolveEncoding(opts.encoding);
  const answer = await callBridge(opts, 'render', 'GET', '/databook/render', stored(opts));
  if (typeof answer.databook !== 'string') throw failure('the answer holds no DataBook', 1);
  if (!opts.output || opts.output === '-') { writeOutput(null, answer.databook, enc); return; }
  atomicWriteEncoded(opts.output, answer.databook, enc);
  note(opts, `rendered: ${answer.doc_iri} → ${opts.output}`);
}

export async function runSequence(opts) {
  if (!['table', 'json'].includes(opts.format)) throw failure(`unknown format '${opts.format}'. Valid formats: table, json`);
  const answer = await callBridge(opts, 'sequence', 'GET', '/databook/sequence', stored(opts));
  const rows = [['#', 'Type', 'Segment'], ...(answer.segments ?? []).map(s => [s.index, s.type, s.segment])];
  writeOutput(opts.output, opts.format === 'json' ? `${JSON.stringify(answer, null, 2)}\n`
    : rows.map(([n, type, iri]) => `${String(n).padStart(4)}  ${String(type).padEnd(6)} ${iri}\n`).join(''));
}

export async function runLand(file, opts) {
  const { text, book } = loadDocument(file);
  const receipt = await callBridge(opts, 'land', 'POST', '/ingest', { body: {
    databook:     book.olderForms.length ? book.render() : text,
    graph_iri:    opts.graph && checkIri(opts.graph, '--graph'),
    mode:         opts.replace ? 'replace' : 'merge',
    shapes_graph: opts.shapesGraph && checkIri(opts.shapesGraph, '--shapes-graph'),
    pipeline:     opts.pipeline,
  } });
  if (receipt) process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}
