/**
 * lib/rdf12.js — read RDF as leniently as Oxigraph can, and tell RDF 1.2 from 1.1.
 */

import oxigraph from 'oxigraph';

/** The quads of Turtle or TriG, also where an IRI is not quite valid. Throws if it is neither. */
export function readLeniently(text, mediaType = 'text/turtle') {
  const store = new oxigraph.Store();
  store.load(text, { format: mediaType, base_iri: 'urn:x-base:', lenient: true });
  return store.match();
}

/**
 * Whether Turtle or TriG says something that an RDF 1.1 reader can't read: a triple
 * term, a text direction or a version. False if it is no RDF at all.
 */
export function usesRdf12(text, mediaType) {
  // Nothing in RDF 1.2 can be written without one of these, so most text needs no parsing.
  if (!/<<|\{\||~|--(?:ltr|rtl)\b|\bversion\b/i.test(text)) return false;
  if (/^[ \t]*@?version[ \t]+["']1\.2/im.test(text)) return true;
  try {
    return readLeniently(text, mediaType).some(({ object }) => object.termType === 'Quad' || Boolean(object.direction));
  } catch { return false; }
}
