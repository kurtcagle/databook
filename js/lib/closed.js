/**
 * lib/closed.js — `process --closed` and `transform --closed`: run what a
 * document asks for only when it can't read other files or use the network.
 *
 * SPARQL runs in memory, on the input alone. For what runs in another program,
 * a stylesheet, a query or shapes with anything that could reach out is refused
 * before the program starts. When in doubt, that means refused.
 */

import { Parser } from 'n3';
import { checkQuery, runQueryOn } from './dataset.js';
import { failure } from './failure.js';
import { declaredPrefixes } from './prefixes.js';
import { loadStore } from './rdf-text.js';
import { callsAService } from './sparql-text.js';

export const NOT_CLOSED = 'warn: W_NOT_CLOSED: what this runs can read files and use the network. For a document you did not write, use --closed\n';

/** What tells each program to stay closed too. */
export const SAXON_CLOSED    = ['-ext:off', '-dtd:off', '-xi:off'];
export const XSLTPROC_CLOSED = ['--nonet', '--nowrite', '--nomkdir', '--novalid'];

const refuse = reason => { throw failure(`E_CLOSED: ${reason}, which --closed does not allow`, 1); };

/** Run a query on Turtle in memory: Turtle for CONSTRUCT and DESCRIBE, else results as JSON. */
export function closedQuery(turtle, query) {
  const kind = checkQuery(query);
  const base = 'https://example.org/';
  const data = { store: loadStore(turtle, 'text/turtle', base), prefixes: declaredPrefixes(turtle) };
  return runQueryOn(data, query, base, kind === 'SELECT' || kind === 'ASK' ? 'json' : 'turtle');
}

/** Shapes may not import others, and a query or a script in them may not call out. */
export function checkShapes(turtle) {
  for (const { predicate, object } of new Parser({ format: 'text/turtle', baseIRI: 'https://example.org/' }).parse(turtle)) {
    if (predicate.value === 'http://www.w3.org/2002/07/owl#imports') refuse(`the shapes import ${object.value}`);
    if (/^http:\/\/www\.w3\.org\/ns\/shacl#js/.test(predicate.value)) refuse('the shapes run JavaScript');
    if (object.termType === 'Literal' && callsAService(object.value)) refuse('a query in the shapes calls another server');
    if (/\bjava:/i.test(object.value)) refuse('the shapes call Java code');
  }
}

/** Entities could name a file, so XML may not declare any. */
export function checkXml(text, what) {
  // Read as something else than UTF-8, the text would not say what is checked here.
  const encoding = /^[^>]*?\bencoding\s*=?\s*["']([^"']+)/.exec(text)?.[1] ?? 'utf-8';
  if (text.includes('\0') || !/^(utf-?8|us-ascii|ascii)$/i.test(encoding)) refuse(`${what} is not in UTF-8`);
  if (/<!(DOCTYPE|ENTITY)/i.test(text)) refuse(`${what} has a document type declaration`);
  if (text.includes('http://www.w3.org/2001/XInclude')) refuse(`${what} includes other files`);
}

// Functions of XPath, XSLT, XQuery and EXSLT that read, write or run something named by a string.
const REACHES = /(?:^|[^\w.-])((?:doc|doc-available|document|unparsed-text[\w-]*|collection|uri-collection|json-doc|environment-variable|available-environment-variables|system-property|transform|function-lookup|load-xquery-module|stream-available|evaluate|put|serialize-to-file)\s*(?:\(|#))/;
// Namespaces of the languages themselves. Any other may stand for an extension that a function or element comes from.
const EXTENSION = /(?:^|["'{\s=])((?:(?:java|clitype|file|sql):|http:\/\/(?:saxon\.sf\.net|exslt\.org|expath\.org|xml\.apache\.org|icl\.com|www\.saxonica\.com))[\w:/.-]*)/i;

/** A stylesheet or an XQuery may only work on its input. */
export function checkTransform(text, what) {
  // A character reference or an XPath comment could hide a name.
  const plain = text.replace(/<!--[^]*?-->/g, ' ')
    .replace(/&#(?:x([0-9a-f]+)|(\d+));/gi, (_, hex, dec) => String.fromCodePoint(Math.min(parseInt(hex ?? dec, hex ? 16 : 10), 0x10ffff)))
    .replace(/\(:[^]*?:\)/g, '');
  checkXml(plain, what);
  const call = REACHES.exec(plain)?.[1];
  if (call) refuse(`${what} uses ${call.replace(/[\s(#]+$/, '')}`);
  const element = /<(?:[\w.-]+:)?(import|include|import-schema|use-package|result-document|source-document|stream|evaluate|document|merge-source)[\s/>]/.exec(plain)?.[1]
    ?? /\bimport\s+(module|schema)\b/.exec(plain)?.[1];
  if (element) refuse(`${what} uses ${element}`);
  const extension = EXTENSION.exec(plain)?.[1];
  if (extension) refuse(`${what} names ${extension}`);
}
