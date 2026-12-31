/**
 * commands/document-rdf.js — databook to-rdf and databook from-rdf
 *
 *   databook to-rdf notes.databook.md             the whole document as Turtle
 *   databook to-rdf notes.databook.md --header    each header field as a triple too
 *   databook to-rdf notes.databook.md --payloads  each RDF block in a graph too
 *   databook from-rdf notes.ttl                   the DataBook it stands for
 */

import { extname } from 'path';
import oxigraph from 'oxigraph';
import { PREFIXES, documentIri, fromRdf, parse, toNTriples, toRdf, toTurtle } from '../lib/core/index.js';
import { blockGraph } from '../lib/dataset.js';
import { documentCopies, headerFieldsOf } from '../lib/profiles.js';
import { resolveEncoding, writeOutput } from '../lib/encoding.js';
import { checkIri, declaredPrefixes, failure, loadDocument, parseRdf, readInput, writeRdf } from '../lib/documents.js';

const ALIASES = { ttl: 'turtle', nt: 'n-triples', ntriples: 'n-triples', jsonld: 'json-ld' };
const OUTPUTS = ['turtle', 'trig', 'n-triples', 'json-ld'];

export async function runToRdf(input, opts) {
  const enc = resolveEncoding(opts.encoding);
  let format = ALIASES[opts.format] ?? opts.format;
  if (!OUTPUTS.includes(format)) throw failure(`unknown format '${opts.format}'. Valid formats: ${OUTPUTS.join(', ')}`);
  if (opts.payloads && format === 'n-triples') throw failure('n-triples cannot hold the payload graphs; use trig or json-ld');
  if (opts.payloads && format === 'turtle') format = 'trig';

  const { text, book } = loadDocument(input);
  const docIri = opts.docIri ? checkIri(opts.docIri, '--doc-iri') : documentIri(book, text);
  const warn = opts.quiet ? () => {} : message => process.stderr.write(`warn: ${message}\n`);
  const shapes = book.blocks.filter(b => b.lang.toLowerCase() === 'shacl' && !b.isSample).map(b => b.source);
  const copies = documentCopies(book.blocks);
  const header = opts.header && await headerFieldsOf(book.frontmatter, shapes, { fetch: opts.fetchProfiles, copies, warn });
  const { quads, payloads, warnings } = toRdf(book, { docIri, parseRdf: opts.payloads && parseRdf, graphFor: blockGraph, header });
  warnings.forEach(warn);

  const parsed = [...payloads.values()].flat();
  let output;
  if (format === 'json-ld') {
    output = jsonLd([...quads, ...parsed]);
  } else if (format === 'n-triples') {
    output = toNTriples(quads);
  } else {
    output = toTurtle(quads);
    if (parsed.length) {
      const declared = Object.assign({}, ...book.blocks.map(b => declaredPrefixes(b.source)).reverse());
      output += `\n${writeRdf(parsed, 'TriG', Object.fromEntries(Object.entries(declared).filter(([p]) => !(p in PREFIXES))))}`;
    }
  }
  writeOutput(opts.output, output, enc);
}

function jsonLd(quads) {
  const store = new oxigraph.Store();
  for (const q of quads) store.add(oxigraph.fromQuad(q));
  return `${JSON.stringify(JSON.parse(store.dump({ format: 'application/ld+json' })), null, 2)}\n`;
}

const INPUTS = {
  turtle: 'text/turtle', trig: 'application/trig', 'n-triples': 'application/n-triples',
  'n-quads': 'application/n-quads', 'json-ld': 'application/ld+json', 'xml-rdf': 'application/rdf+xml',
};
const INPUT_ALIASES = { ...ALIASES, nq: 'n-quads', nquads: 'n-quads', json: 'json-ld', rdf: 'xml-rdf' };

export function runFromRdf(input, opts) {
  const enc = resolveEncoding(opts.encoding);
  // TriG takes in Turtle and N-Triples too, so it is what piped text is read as.
  const piped = !input || input === '-';
  const name  = opts.from ?? (piped ? 'trig' : extname(input).slice(1).toLowerCase());
  const media = INPUTS[INPUT_ALIASES[name] ?? name];
  if (!media) throw failure(`unknown format '${name}'. Name one with --from: ${Object.keys(INPUTS).join(', ')}`);

  let quads, book;
  const text = readInput(input);
  try {
    quads = parseRdf(text, media, 'https://example.org/');
  } catch (e) {
    throw failure(`cannot parse ${piped ? 'stdin' : input} as ${name}: ${e.message}`, 1);
  }
  try {
    book = fromRdf(quads, opts.docIri);
  } catch (e) {
    throw failure(`${e.code}: ${e.message}`, 1);
  }
  const output = book.render();
  if (!opts.quiet && !readsBack(output)) {
    process.stderr.write('warn: W_READS_DIFFERENTLY: the DataBook written does not read back as the graph describes it\n');
  }
  writeOutput(opts.output, output, enc);
}

function readsBack(text) {
  try { return parse(text).render() === text; } catch { return false; }
}
