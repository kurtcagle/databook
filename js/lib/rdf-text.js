/**
 * lib/rdf-text.js — parse and write RDF text with Oxigraph and N3.
 * Uses no Node API, so the page of `databook view` has it too.
 */

import { Writer } from 'n3';
import oxigraph from 'oxigraph';

/** A store with what RDF text says. Fetches nothing. */
export function loadStore(text, mediaType, baseIri) {
  const store = new oxigraph.Store();
  try {
    store.load(text, { format: mediaType, base_iri: baseIri });
  } catch (e) {
    throw /LoadDocumentCallback/.test(e.message) ? new Error('it names a remote @context, which is not fetched') : e;
  }
  return store;
}

/** Parse RDF with its blank nodes renamed, so that two texts can go in one graph. */
export const parseRdf = (text, mediaType, baseIri) => loadStore(text, mediaType, baseIri).match();

/** Quads as Turtle or TriG for people to read. */
export function writeRdf(quads, format, prefixes) {
  let out;
  const writer = new Writer({ format, prefixes });
  writer.addQuads([...quads]);
  writer.end((error, text) => { if (error) throw error; out = text; });
  return out;
}
