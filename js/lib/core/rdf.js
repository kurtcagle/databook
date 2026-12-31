/**
 * lib/core/rdf.js — a DataBook as RDF, and back.
 *
 *   <doc> a dbk:DataBook ;
 *       dbk:frontmatter "..."^^lang:yaml ;
 *       dbk:sequence ( <doc#p-3f9a...> <doc#intro-query> ) .
 *   <doc#p-3f9a...> a dbk:Prose ; dbk:inDocument <doc> ;
 *       dbk:text "## Overview\n..."^^lang:markdown .
 *   <doc#intro-query> a dbk:Block ; dbk:inDocument <doc> ;
 *       dbk:blockId "intro-query" ; dbk:info "sparql" ;
 *       dbk:source "SELECT ..."^^lang:sparql .
 *
 * The sequence is the document, so it is an rdf:List and positions are not
 * stored. The namespaces are HolonBridge's, which calls them provisional.
 *
 * Terms and quads follow the RDF/JS interfaces, so N3.js, Oxigraph and other
 * libraries take them as they are. This module needs none of them.
 */

import yaml from 'js-yaml';
import { Block, DataBook, DataBookError, Prose, documentIri, fragment, parse, segmentIris } from './document.js';
import { HEADER_FIELDS, undescribedWarning } from './header.js';

const DBK  = 'https://w3id.org/databook/doc#';
const LANG = 'https://w3id.org/databook/lang#';
const RDF  = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const XSD  = 'http://www.w3.org/2001/XMLSchema#';
const DCTERMS = 'http://purl.org/dc/terms/';
const OWL  = 'http://www.w3.org/2002/07/owl#';
const DATABOOK = HEADER_FIELDS.namespace;
export const PREFIXES = { dbk: DBK, lang: LANG, dcterms: DCTERMS, owl: OWL };

/** The block languages that hold RDF, and their media types. */
export const RDF_MEDIA_TYPES = {
  turtle: 'text/turtle', turtle12: 'text/turtle', ttl: 'text/turtle', shacl: 'text/turtle',
  trig: 'application/trig', 'json-ld': 'application/ld+json', 'n-triples': 'application/n-triples',
};

// ─── Terms ───────────────────────────────────────────────────────────────────

class Term {
  constructor(termType, value, more) { Object.assign(this, { termType, value }, more); }
  equals(other) {
    return Boolean(other) && this.termType === other.termType && this.value === other.value
      && (this.termType !== 'Literal' || (this.datatype.value === other.datatype.value && this.language === other.language));
  }
}
const namedNode = value => new Term('NamedNode', value);
const literal = (value, datatype = `${XSD}string`) =>
  new Term('Literal', value, { datatype: namedNode(datatype), language: '', direction: '' });
const DEFAULT_GRAPH = new Term('DefaultGraph', '');
const NIL = `${RDF}nil`;
/** An absolute IRI that can be written as it is. */
const IRI = /^[A-Za-z][A-Za-z0-9+.-]*:(?:[^\u0000-\u0020<>"{}|\\^`%]|%[0-9A-Fa-f]{2})*$/;

// ─── To RDF ──────────────────────────────────────────────────────────────────

// HolonBridge reads the header as YAML 1.1, where a bare yes, no, on, off or
// 12:30 is not a string. Only strings become triples, so those must not.
const YAML_1_1 = yaml.DEFAULT_SCHEMA.extend({ implicit: [new yaml.Type('tag:databook,2026:yaml11', {
  kind: 'scalar',
  resolve: v => /^(?:yes|no|on|off)$/i.test(v ?? '') || /^[-+]?[1-9][0-9_]*(?::[0-5]?[0-9])+(?:\.[0-9_]*)?$/.test(v ?? ''),
  construct: () => null,
})] });

function headerFacts(raw) {
  if (!raw?.trim()) return {};
  const typed = yaml.load(raw, { schema: YAML_1_1 });
  if (!typed || typeof typed !== 'object') return {};
  const text = key => (typeof typed[key] === 'string' ? typed[key] : null);
  let version = typeof typed.version === 'number' ? String(typed.version) : text('version');
  // 1.0 is the number 1 in JavaScript. Keep the point.
  if (Number.isInteger(typed.version) && /\./.test(yaml.load(raw, { schema: yaml.FAILSAFE_SCHEMA }).version)) version += '.0';
  return { title: text('title'), id: text('id'), version, type: text('type') };
}

/**
 * Describe a DataBook as RDF.
 *
 * @param {string|DataBook} source
 * @param {object} [options]
 * @param {string} [options.docIri]
 * @param {(text: string, mediaType: string, baseIri: string) => Iterable} [options.parseRdf]
 *        When given, each block of RDF that is not a sample is also parsed into
 *        a graph of its own, linked by dbk:graph. fromRdf ignores those graphs.
 * @param {(block: Block, iri: string) => string} [options.graphFor]
 *        Names the graph for a block. Without it, that is `<block>/graph`.
 * @param {boolean|import('./header.js').HeaderFields} [options.header]
 *        When given, the header's fields become triples too: the core ones for
 *        `true`, or those of a HeaderFields. fromRdf ignores those triples.
 * @returns {{ docIri: string, quads: object[], payloads: Map<string, object[]>, warnings: string[] }}
 */
export function toRdf(source, { docIri, parseRdf, graphFor = (_, iri) => `${iri}/graph`, header = false } = {}) {
  const text = typeof source === 'string' ? source : null;
  const book = text === null ? source : parse(source);
  const iri = docIri ?? documentIri(book, text);
  const doc = namedNode(iri);
  const quads = [], warnings = [], payloads = new Map();
  const add = (subject, predicate, object) => quads.push({
    subject, predicate: namedNode(predicate), object: typeof object === 'string' ? literal(object) : object, graph: DEFAULT_GRAPH,
  });

  add(doc, `${RDF}type`, namedNode(`${DBK}DataBook`));
  if (book.frontmatterRaw !== null) {
    add(doc, `${DBK}frontmatter`, literal(book.frontmatterRaw, `${LANG}yaml`));
    // Read off the frontmatter for convenience. fromRdf ignores them.
    const facts = headerFacts(book.frontmatterRaw);
    for (const [key, predicate] of [['title', `${DCTERMS}title`], ['id', `${DCTERMS}identifier`],
                                    ['version', `${OWL}versionInfo`], ['type', `${DBK}type`]]) {
      if (facts[key] != null) add(doc, predicate, facts[key]);
    }
  }

  const names = segmentIris(book, iri);
  if (header && book.frontmatterRaw?.trim()) {
    // A block can have the id `process`, which is what a part of the header is called.
    const { facts, undescribed } = (header === true ? HEADER_FIELDS : header).describe(book.frontmatter, iri, n => names.includes(n));
    for (const { subject, predicate, value, key } of facts) {
      if (value.iri === undefined) add(namedNode(subject), predicate, literal(value.text, value.datatype ?? undefined));
      else if (IRI.test(value.iri)) add(namedNode(subject), predicate, namedNode(value.iri));
      else warnings.push(`W_HEADER_NOT_AN_IRI: the header field ${key} takes an IRI, and '${value.iri}' is not one, so it is not in the header's triples`);
    }
    warnings.push(...undescribedWarning(undescribed));
  }

  const nodes = names.map(namedNode);
  book.segments.forEach((segment, i) => {
    const node = nodes[i];
    const isProse = segment instanceof Prose;
    add(node, `${RDF}type`, namedNode(DBK + (isProse ? 'Prose' : 'Block')));
    add(node, `${DBK}inDocument`, doc);
    if (isProse) { add(node, `${DBK}text`, literal(segment.text, `${LANG}markdown`)); return; }

    if (segment.id) add(node, `${DBK}blockId`, segment.id);
    add(node, `${DBK}info`, segment.info);
    for (const [predicate, kind, items] of [['meta', 'Meta', segment.meta], ['directive', 'Directive', segment.directives]]) {
      for (const [key, value] of Object.entries(items)) {
        const slot = namedNode(`${node.value}/${predicate}/${fragment(key)}`);
        add(node, DBK + predicate, slot);
        add(slot, `${RDF}type`, namedNode(DBK + kind));
        add(slot, `${DBK}key`, key);
        add(slot, `${DBK}value`, value);
      }
    }
    const lang = segment.lang.toLowerCase();
    add(node, `${DBK}source`, literal(segment.source, LANG + (lang ? fragment(lang) : 'text')));
    if (!parseRdf || !Object.hasOwn(RDF_MEDIA_TYPES, lang) || segment.isSample) return;
    const graph = namedNode(graphFor(segment, node.value));
    try {
      const parsed = inGraph(parseRdf(segment.source, RDF_MEDIA_TYPES[lang], iri), graph);
      payloads.set(graph.value, [...(payloads.get(graph.value) ?? []), ...parsed]);
      add(node, `${DBK}graph`, graph);
    } catch (e) {
      warnings.push(`W_PAYLOAD_NOT_PARSED: ${node.value} is kept as text only (${e.message})`);
    }
  });

  const cells = nodes.map((_, i) => new Term('BlankNode', `c${i}`));
  const nil = namedNode(NIL);
  add(doc, `${DBK}sequence`, cells[0] ?? nil);
  cells.forEach((cell, i) => {
    add(cell, `${RDF}first`, nodes[i]);
    add(cell, `${RDF}rest`, cells[i + 1] ?? nil);
  });
  return { docIri: iri, quads, payloads, warnings };
}

/** Quads of the default graph moved to `graph`. Named graphs keep their names. */
export const inGraph = (quads, graph) => Array.from(quads, q => ({
  subject: q.subject, predicate: q.predicate, object: q.object,
  graph: q.graph.termType === 'DefaultGraph' ? graph : q.graph,
}));

// ─── Writing the description ─────────────────────────────────────────────────

const CONTROL = { '\n': '\\n', '\r': '\\r', '\t': '\\t', '\b': '\\b', '\f': '\\f', '"': '\\"', '\\': '\\\\' };
const quoted = text => `"${text.replace(/["\\\u0000-\u001f\u007f]/g, c =>
  CONTROL[c] ?? `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`)}"`;

/** The quads of toRdf() as N-Triples, one line each and in the same order. */
export function toNTriples(quads) {
  const term = t => t.termType === 'NamedNode' ? `<${t.value}>`
    : t.termType === 'BlankNode' ? `_:${t.value}`
    : quoted(t.value) + (t.datatype.value === `${XSD}string` ? '' : `^^<${t.datatype.value}>`);
  return quads.map(q => `${term(q.subject)} ${term(q.predicate)} ${term(q.object)} .\n`).join('');
}

/** The quads of toRdf() as Turtle, in document order and with the list as `( … )`. */
export function toTurtle(quads) {
  const subjects = new Map();
  for (const { subject, predicate, object } of quads) {
    const key = `${subject.termType} ${subject.value}`;
    if (!subjects.has(key)) subjects.set(key, { subject, byPredicate: new Map() });
    const { byPredicate } = subjects.get(key);
    if (!byPredicate.has(predicate.value)) byPredicate.set(predicate.value, []);
    byPredicate.get(predicate.value).push(object);
  }

  const list = cell => {
    const items = [];
    while (cell.value !== NIL) {
      const { byPredicate } = subjects.get(`BlankNode ${cell.value}`);
      items.push(`\n        ${term(byPredicate.get(`${RDF}first`)[0])}`);
      cell = byPredicate.get(`${RDF}rest`)[0];
    }
    return items.length ? `(${items.join('')} )` : '()';
  };
  const prefixes = { ...PREFIXES };
  if (quads.some(q => q.predicate.value.startsWith(DATABOOK))) {
    Object.assign(prefixes, { databook: DATABOOK, xsd: XSD });
  }
  const iri = value => {
    for (const [prefix, namespace] of Object.entries(prefixes)) {
      const local = value.startsWith(namespace) ? value.slice(namespace.length) : '';
      if (/^[A-Za-z_][A-Za-z0-9_-]*$/.test(local)) return `${prefix}:${local}`;
    }
    return `<${value}>`;
  };
  const term = t => t.termType === 'NamedNode' ? iri(t.value)
    : t.termType === 'BlankNode' ? list(t)
    : turtleString(t.value) + (t.datatype.value === `${XSD}string` ? '' : `^^${iri(t.datatype.value)}`);

  let out = Object.entries(prefixes).map(([p, ns]) => `@prefix ${p}: <${ns}> .\n`).join('');
  for (const { subject, byPredicate } of subjects.values()) {
    if (subject.termType === 'BlankNode') continue;
    const lines = [...byPredicate].map(([p, objects]) => p === `${DBK}sequence` ? `dbk:sequence ${objects.map(list).join(', ')}`
      : `${p === `${RDF}type` ? 'a' : iri(p)} ${objects.map(term).join(', ')}`);
    out += `\n${iri(subject.value)} ${lines.join(' ;\n    ')} .\n`;
  }
  return out;
}

function turtleString(text) {
  let escaped = text.replaceAll('\\', '\\\\').replaceAll('\r', '\\r');
  if (!escaped.includes('\n')) return `"${escaped.replaceAll('"', '\\"')}"`;
  // The last quote first, or the escape of a final """ is escaped again.
  escaped = escaped.replace(/"$/, '\\"').replaceAll('"""', '\\"\\"\\"');
  return `"""${escaped}"""`;
}

// ─── From RDF ────────────────────────────────────────────────────────────────

/** The RDF does not describe a well-formed DataBook. */
const bad = message => new DataBookError('bad-description', message);

/**
 * Rebuild a DataBook from its description.
 *
 * Reads only the triples of the default graph that hold the truth: the
 * frontmatter literal, the sequence, and each segment's text or source, info,
 * id, annotations and directives. Refuses a sequence that loops, forks or
 * breaks off.
 *
 * @param {Iterable} quads    RDF/JS quads
 * @param {string} [docIri]   Which document, when there are several
 * @returns {DataBook}
 * @throws {DataBookError} with code `bad-description`
 */
export function fromRdf(quads, docIri) {
  const index = new Map();
  const key = t => `${t.termType} ${t.value} ${t.datatype?.value ?? ''} ${t.language ?? ''}`;
  for (const q of quads) {
    if (q.graph.termType !== 'DefaultGraph') continue;
    const at = `${key(q.subject)} ${q.predicate.value}`;
    if (!index.has(at)) index.set(at, new Map());
    index.get(at).set(key(q.object), { subject: q.subject, object: q.object });
  }
  const all = (node, predicate) => [...(index.get(`${key(node)} ${predicate}`)?.values() ?? [])].map(e => e.object);
  const one = (node, predicate, name) => {
    const values = all(node, predicate);
    if (values.length !== 1) throw bad(`${node.value} has ${values.length} ${name} values; expected exactly one`);
    return values[0];
  };
  const isA = (node, kind) => all(node, `${RDF}type`).some(t => t.value === DBK + kind);

  if (!docIri) {
    const found = [...index.entries()].filter(([at]) => at.startsWith('NamedNode ') && at.endsWith(` ${RDF}type`))
      .flatMap(([, objects]) => [...objects.values()])
      .filter(e => e.object.value === `${DBK}DataBook`).map(e => e.subject.value).sort();
    if (found.length !== 1) {
      throw bad(`expected exactly one dbk:DataBook in the default graph, found ${found.length}` +
        (found.length ? `; name one: ${found.join(', ')}` : ''));
    }
    [docIri] = found;
  }
  const doc = namedNode(docIri);
  if (!isA(doc, 'DataBook')) throw bad(`${docIri} is not a dbk:DataBook in this graph`);

  const pairs = (node, name) => Object.fromEntries(all(node, DBK + name).map(slot =>
    [one(slot, `${DBK}key`, 'dbk:key').value, one(slot, `${DBK}value`, 'dbk:value').value]));

  const segments = [];
  const seen = new Set();
  let cell = one(doc, `${DBK}sequence`, 'dbk:sequence');
  while (cell.value !== NIL) {
    if (seen.has(key(cell))) throw bad(`dbk:sequence of ${docIri} loops back on itself`);
    seen.add(key(cell));
    const node = one(cell, `${RDF}first`, 'rdf:first');
    cell = one(cell, `${RDF}rest`, 'rdf:rest');
    if (!all(node, `${DBK}inDocument`).some(d => d.value === docIri)) {
      throw bad(`${node.value} is in the sequence of ${docIri} but not dbk:inDocument it`);
    }
    if (isA(node, 'Prose')) {
      segments.push(new Prose(one(node, `${DBK}text`, 'dbk:text').value));
    } else if (isA(node, 'Block')) {
      segments.push(new Block({
        info: one(node, `${DBK}info`, 'dbk:info').value,
        source: one(node, `${DBK}source`, 'dbk:source').value,
        id: all(node, `${DBK}blockId`)[0]?.value ?? null,
        meta: pairs(node, 'meta'),
        directives: pairs(node, 'directive'),
      }));
    } else {
      throw bad(`${node.value} is neither a dbk:Prose nor a dbk:Block`);
    }
  }
  return new DataBook(all(doc, `${DBK}frontmatter`)[0]?.value ?? null, segments);
}
