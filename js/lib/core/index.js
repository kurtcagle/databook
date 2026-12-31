/**
 * lib/core — the DataBook library, for Node and for web pages.
 *
 * Nothing here touches the file system, the network or any Node API. js-yaml is
 * the only dependency.
 */
export { Block, DataBook, DataBookError, Prose, documentIri, parse, segmentIris } from './document.js';
export { HEADER_FIELDS, HeaderFields } from './header.js';
export { PREFIXES, RDF_MEDIA_TYPES, fromRdf, toNTriples, toRdf, toTurtle } from './rdf.js';
export { modernise } from './write.js';
