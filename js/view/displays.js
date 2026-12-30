/** What a block looks like besides its source. Each function gives an element, or throws when the content is broken. */
import { Parser, Store } from 'n3';
import yaml from 'js-yaml';
import { declaredPrefixes } from '../lib/prefixes.js';
import { h, note, table } from './dom.js';

const MOST_ROWS = 1000;
const RDF  = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const SH   = 'http://www.w3.org/ns/shacl#';
const COMMON = {
  rdf: RDF, rdfs: 'http://www.w3.org/2000/01/rdf-schema#', xsd: 'http://www.w3.org/2001/XMLSchema#',
  owl: 'http://www.w3.org/2002/07/owl#', skos: 'http://www.w3.org/2004/02/skos/core#', sh: SH,
};

/** At most MOST_ROWS rows, and a line that says so when there are more. */
function rowsOf(head, rows, what = 'rows') {
  if (!rows.length) return note(`No ${what}.`);
  const shown = table(head, rows.slice(0, MOST_ROWS));
  return rows.length <= MOST_ROWS ? shown
    : h('div', {}, shown, note(`The first ${MOST_ROWS} of ${rows.length} ${what}. The source has them all.`));
}

/** A function from an IRI to its shortest form, using the longest namespace that fits. */
function shortener(prefixes) {
  const known = Object.entries({ ...COMMON, ...prefixes }).sort((a, b) => b[1].length - a[1].length);
  return iri => {
    const hit = known.find(([, ns]) => iri.startsWith(ns) && /^[\p{L}\p{N}_.-]*$/u.test(iri.slice(ns.length)));
    return hit ? `${hit[0]}:${iri.slice(hit[1].length)}` : `<${iri}>`;
  };
}

/** A term of N3 or of a SPARQL result, for a table cell. */
function termText(term, short) {
  switch (term.termType) {
    case 'NamedNode':    return short(term.value);
    case 'BlankNode':    return `_:${term.value.replace(/^n3-/, 'b')}`;
    case 'Variable':     return `?${term.value}`;
    case 'DefaultGraph': return '';
    case 'Quad':         return `<<( ${[term.subject, term.predicate, term.object].map(t => termText(t, short)).join(' ')} )>>`;
    default: {
      const type = short(term.datatype?.value ?? `${COMMON.xsd}string`);
      const plain = type === 'xsd:string' || (/^xsd:(integer|decimal|boolean)$/.test(type) && /^([+-]?[\d.]+|true|false)$/.test(term.value));
      return term.value + (term.language ? ` @${term.language}` : plain ? '' : ` (${type})`);
    }
  }
}

const cell = (term, short) => h('span', { class: term.termType === 'Literal' ? 'literal' : 'term', title: term.termType === 'NamedNode' ? term.value : null }, termText(term, short));

function parseRdf(text, format) {
  const quads = new Parser({ format, baseIRI: 'https://example.org/' }).parse(text);
  return { quads, short: shortener(declaredPrefixes(text)) };
}

export function triples(text, format) {
  const { quads, short } = parseRdf(text, format);
  const graphs = quads.some(q => q.graph.termType !== 'DefaultGraph');
  let last = '';
  const rows = quads.map(q => {
    const key = `${q.graph.id} ${q.subject.id}`, again = key === last;
    last = key;
    return [
      ...(graphs ? [again ? '' : cell(q.graph, short)] : []),
      again ? '' : cell(q.subject, short),
      q.predicate.value === `${RDF}type` ? h('span', { class: 'term' }, 'a') : cell(q.predicate, short),
      cell(q.object, short),
    ];
  });
  return rowsOf([...(graphs ? ['Graph'] : []), 'Subject', 'Property', 'Value'], rows, 'triples');
}

/** One table for each shape: what it applies to, and what it asks of each property. */
export function shapes(text) {
  const { quads, short } = parseRdf(text, 'text/turtle');
  const store = new Store(quads);
  const of    = (s, p) => store.getObjects(s, SH + p, null);
  const items = node => {
    const out = [];
    while (node && node.value !== `${RDF}nil` && out.length < 1000) {
      out.push(...store.getObjects(node, `${RDF}first`, null));
      [node] = store.getObjects(node, `${RDF}rest`, null);
    }
    return out;
  };
  const value = (term, depth = 0) => {
    if (term.termType !== 'BlankNode' || depth > 4) return termText(term, short);
    if (store.countQuads(term, `${RDF}first`, null)) return `(${items(term).map(t => value(t, depth + 1)).join(' ')})`;
    return `[${rules(term, depth + 1).join('; ')}]`;
  };
  const APART = ['property', 'path', 'message', 'name', 'description', 'order', 'group', 'targetClass', 'targetNode', 'targetSubjectsOf', 'targetObjectsOf'];
  const rules = (node, depth = 0) => store.getQuads(node, null, null, null)
    .filter(q => q.predicate.value !== `${RDF}type` && !APART.includes(q.predicate.value.replace(SH, '')))
    .map(q => `${short(q.predicate.value).replace(/^sh:/, '')} ${value(q.object, depth)}`);
  const lines = list => list.map(text => h('div', {}, text));

  const nested = new Set(store.getObjects(null, `${SH}property`, null).map(t => t.id));
  const tops = store.getSubjects(null, null, null).filter(s => !nested.has(s.id) && (
    of(s, 'property').length || APART.slice(-4).some(t => of(s, t).length)
    || store.countQuads(s, `${RDF}type`, `${SH}NodeShape`) || store.countQuads(s, `${RDF}type`, `${SH}PropertyShape`)));
  if (!tops.length) return note('No shapes.');
  return h('div', {}, tops.map(shape => {
    const targets = [['targetClass', 'instances of'], ['targetNode', ''], ['targetSubjectsOf', 'subjects of'], ['targetObjectsOf', 'objects of']]
      .flatMap(([p, words]) => of(shape, p).map(t => `${words} ${termText(t, short)}`.trim()));
    const own  = [...(of(shape, 'path').length ? [shape] : []), ...of(shape, 'property')];
    const rows = own.map(p => [
      h('span', { class: 'term' }, of(p, 'path').map(t => value(t)).join(' ')),
      lines(rules(p)),
      lines([...of(p, 'message'), ...of(p, 'description')].map(t => t.value)),
    ]);
    const general = of(shape, 'path').length ? [] : rules(shape);
    return h('div', { class: 'shape' },
      h('h4', {}, termText(shape, short)),
      targets.length > 0 && note(`Applies to ${targets.join(', ')}.`),
      general.length > 0 && note(`${general.join('; ')}.`),
      rows.length > 0 && table(['Property', 'Rules', 'Message'], rows));
  }));
}

/** JSON or YAML as lists that fold. */
export function tree(value, depth = 0) {
  if (value === null || typeof value !== 'object') {
    return h('span', { class: typeof value === 'string' ? 'string' : 'number' }, String(value));
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i + 1), v]) : Object.entries(value);
  if (!entries.length) return h('span', { class: 'quiet' }, Array.isArray(value) ? 'empty list' : 'empty');
  return h('ul', { class: 'tree' }, entries.map(([key, v]) => {
    const name = h('span', { class: Array.isArray(value) ? 'quiet' : 'name' }, key);
    if (v === null || typeof v !== 'object') return h('li', {}, name, ' ', tree(v));
    const size = Array.isArray(v) ? `${v.length} item${v.length === 1 ? '' : 's'}` : '';
    return h('li', {}, h('details', { open: depth < 2 }, h('summary', {}, name, ' ', h('span', { class: 'quiet' }, size)), tree(v, depth + 1)));
  }));
}

export const parseYaml = text => yaml.load(text, { schema: yaml.JSON_SCHEMA });

/** CSV with quoted cells, or TSV. The first row is the head. */
export function csv(text, separator = ',') {
  const rows = [[]];
  const cells = separator === ',' ? /("(?:[^"]|"")*"|[^,\r\n]*)(,|\r?\n|$)/g : /([^\t\r\n]*)(\t|\r?\n|$)/g;
  for (const [all, value, end] of text.replace(/\r?\n$/, '').matchAll(cells)) {
    if (!all && rows.at(-1).length) break;
    rows.at(-1).push(separator === ',' && value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value);
    if (!end) break;
    if (/\n/.test(end)) rows.push([]);
  }
  return rowsOf(rows[0], rows.slice(1));
}

/** A SPARQL result in JSON. */
export function results(json, prefixes) {
  const { head, results: found, boolean } = JSON.parse(json), short = shortener(prefixes);
  if (boolean !== undefined) return note(boolean ? 'Yes.' : 'No.');
  const TYPES = { uri: 'NamedNode', bnode: 'BlankNode' };
  const term  = b => (b.type === 'triple'
    ? { termType: 'Quad', subject: term(b.value.subject), predicate: term(b.value.predicate), object: term(b.value.object) }
    : { termType: TYPES[b.type] ?? 'Literal', value: b.value, language: b['xml:lang'], datatype: b.datatype && { value: b.datatype } });
  return rowsOf(head.vars, found.bindings.map(b => head.vars.map(v => (b[v] ? cell(term(b[v]), short) : ''))), 'results');
}
