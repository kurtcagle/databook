/**
 * lib/documents.js — what the whole-document commands share: reading a
 * DataBook as an ordered document.
 */

import { readFileSync } from 'fs';
import { isAbsoluteIri, parse } from './core/document.js';
import { failure } from './failure.js';
import { noteOlderForms } from './parser.js';

export { failure } from './failure.js';
export { declaredPrefixes } from './prefixes.js';
export { parseRdf, writeRdf } from './rdf-text.js';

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
