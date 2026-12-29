/**
 * lib/documents.js — what the whole-document commands share: reading a
 * DataBook as an ordered document, and parsing and writing RDF.
 */

import { readFileSync } from 'fs';
import { Writer } from 'n3';
import oxigraph from 'oxigraph';
import { isAbsoluteIri, parse } from './core/document.js';
import { noteOlderForms } from './parser.js';

/** An error with the exit code that bin/databook.js ends with. */
export function failure(message, exitCode = 2) {
  return Object.assign(new Error(message), { exitCode });
}

/** The text of a file, or of stdin when there is no path or it is "-". */
export function readInput(path) {
  if (!path && process.stdin.isTTY) throw failure('no input file, and nothing is piped in');
  try {
    return readFileSync(path && path !== '-' ? path : 0, 'utf8');
  } catch {
    throw failure(path && path !== '-' ? `file not found: ${path}` : 'cannot read from stdin');
  }
}

/** Read a whole document in order. What the model refuses ends the command with 1. */
export function parseDocument(text, name) {
  let book;
  try {
    book = parse(text);
  } catch (e) {
    throw e.code ? failure(`${name}: ${e.code}: ${e.message}`, 1) : e;
  }
  noteOlderForms(name, book.olderForms);
  return book;
}

export function loadDocument(path) {
  const text = readInput(path);
  return { text, book: parseDocument(text, path && path !== '-' ? path : 'stdin') };
}

export function checkIri(value, option) {
  if (!isAbsoluteIri(value) || /[<>"{}|\\^`]/.test(value)) throw failure(`${option} is not an absolute IRI: '${value}'`);
  return value;
}

/** Parse RDF with its blank nodes renamed, so that two texts can go in one graph. Fetches nothing. */
export function parseRdf(text, mediaType, baseIri) {
  const store = new oxigraph.Store();
  try {
    store.load(text, { format: mediaType, base_iri: baseIri });
  } catch (e) {
    throw /LoadDocumentCallback/.test(e.message) ? new Error('it names a remote @context, which is not fetched') : e;
  }
  return store.match();
}

/** Quads as Turtle or TriG for people to read. */
export function writeRdf(quads, format, prefixes) {
  let out;
  const writer = new Writer({ format, prefixes });
  writer.addQuads([...quads]);
  writer.end((error, text) => { if (error) throw error; out = text; });
  return out;
}

/** The prefixes that Turtle, TriG or SHACL text declares. */
export function declaredPrefixes(text) {
  return Object.fromEntries(Array.from(text.matchAll(/^\s*@?prefix\s+([\w.-]*):\s*<([^>]+)>/gim), m => [m[1], m[2]]));
}
