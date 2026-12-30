/**
 * lib/shacl2sparql.js
 *
 * SHACL Core → SPARQL 1.1 compiler.
 * Parses a SHACL shapes graph (Turtle string) with N3.js and generates
 * SPARQL SELECT (and optionally CONSTRUCT) queries that return the focus
 * nodes that conform to each shape: the shape's targets, less the nodes for
 * which a SHACL processor reports a violation.
 *
 * How it works: a constraint becomes a SPARQL expression that is always true or
 * false, never an error, for a node held in a variable. sh:not, sh:and, sh:or,
 * sh:xone and sh:node then combine those expressions, to any depth. Only the
 * outermost counts are done another way, with a GROUP BY subquery.
 *
 * A constraint that cannot be translated is left out of the query. It is named
 * in a comment in the query and in the shape's `warnings`. If it is nested, the
 * whole outer constraint is left out, because half a sh:not or sh:or would give
 * a wrong answer. The query can then return too many nodes, but never too few,
 * unless it is a target that is left out.
 */

import { Parser, Store } from 'n3';

// ─── Namespace helpers ────────────────────────────────────────────────────────

const SH   = 'http://www.w3.org/ns/shacl#';
const RDF  = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD  = 'http://www.w3.org/2001/XMLSchema#';

const sh   = p => `${SH}${p}`;
const rdf  = p => `${RDF}${p}`;

const TYPE_PATH = `<${rdf('type')}>/<${RDFS}subClassOf>*`;

/** Thrown for anything that has no exact translation. */
class Untranslated extends Error {}
const cannot = reason => { throw new Untranslated(reason); };

// ─── Terms and expressions ────────────────────────────────────────────────────

const ESCAPES = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\r': '\\r', '\t': '\\t' };

/** A SPARQL string literal. */
function quote(text) {
  return '"' + text
    .replace(/[\\"\n\r\t]/g, c => ESCAPES[c])
    // Some SPARQL parsers replace \uXXXX before they look at \\, so a backslash in
    // the text that comes before "u0041" would vanish. Write that u as a code point.
    .replace(/\\\\([uU])(?=[0-9A-Fa-f]{4})/g, (_, u) => `\\\\\\U000000${u === 'u' ? 75 : 55}`)
    + '"';
}

/** Serialise an N3 Term to a SPARQL token. */
function termToSparql(term) {
  if (term.termType === 'NamedNode') return `<${term.value}>`;
  if (term.termType === 'BlankNode') cannot('a blank node in a shape cannot be matched to one in the data');
  if (term.termType !== 'Literal')   cannot('triple terms are not supported');
  if (term.direction)                cannot('text direction is not supported');
  if (term.language) return `${quote(term.value)}@${term.language}`;
  const datatype = term.datatype.value;
  return datatype === `${XSD}string` ? quote(term.value) : `${quote(term.value)}^^<${datatype}>`;
}

function iri(term) {
  return term.termType === 'NamedNode' ? termToSparql(term) : cannot('its value is not an IRI');
}

function integer(term) {
  return /^\+?\d+$/.test(term.value) ? parseInt(term.value, 10) : cannot('its value is not a whole number');
}

function boolean(term) {
  if (['true', '1'].includes(term.value)) return true;
  return ['false', '0'].includes(term.value) ? false : cannot('its value is not true or false');
}

let _varIdx = 0;
const freshVar  = (hint = 'v') => `?_${hint}_${_varIdx++}`;
export const resetVars = () => { _varIdx = 0; };

const indent   = text => text.replace(/^/gm, '  ');
const block    = (keyword, lines) => `${keyword} {\n${indent(lines.join('\n'))}\n}`;
const allOf    = parts => parts.length === 1 ? parts[0] : parts.length ? `(${parts.join(' && ')})` : 'true';
const anyOf    = parts => parts.length === 1 ? parts[0] : parts.length ? `(${parts.join(' || ')})` : 'false';
const not      = part  => part.startsWith('(') ? `!${part}` : `!(${part})`;
const noError  = part  => `COALESCE(${part}, false)`;
const sameTerm = (a, b) => `sameTerm(${a}, ${b})`;

const isExists = part => /^(NOT )?EXISTS /.test(part);
const filter   = part => isExists(part) || part.startsWith('(') ? `FILTER ${part}` : `FILTER(${part})`;

// ─── RDF list helper ──────────────────────────────────────────────────────────

function collectList(store, listNode) {
  const items = [];
  const seen  = new Set();
  let cur = listNode;
  while (cur.value !== rdf('nil')) {
    const [first] = store.getObjects(cur, rdf('first'), null);
    const [rest]  = store.getObjects(cur, rdf('rest'), null);
    if (!first || !rest || seen.has(cur.value)) cannot('its value is not a well-formed RDF list');
    seen.add(cur.value);
    items.push(first);
    cur = rest;
  }
  return items;
}

// ─── Path compiler ────────────────────────────────────────────────────────────

const PATH_OPERATORS = [
  // [property, SPARQL text for the path inside it, whether it can match with no step]
  ['inversePath',    p => `^${p}`,   inner => inner],
  ['zeroOrMorePath', p => `${p}*`,   () => true],
  ['oneOrMorePath',  p => `${p}+`,   inner => inner],
  ['zeroOrOnePath',  p => p.startsWith('(') ? `${p}?` : `(${p})?`, () => true],
];

/**
 * A path as { text, simple, optional }. `simple` is a single property. `optional`
 * can match with no step at all, so a node can reach itself.
 */
function compilePath(store, node) {
  if (node.termType === 'NamedNode') return { text: termToSparql(node), simple: true, optional: false };

  if (store.getObjects(node, rdf('first'), null).length) {
    const steps = collectList(store, node).map(n => compilePath(store, n));
    return { text: steps.map(s => s.text).join('/'), optional: steps.every(s => s.optional) };
  }

  const [alternatives] = store.getObjects(node, sh('alternativePath'), null);
  if (alternatives) {
    const branches = collectList(store, alternatives).map(n => compilePath(store, n));
    return { text: `(${branches.map(b => b.text).join('|')})`, bracketed: true, optional: branches.some(b => b.optional) };
  }

  for (const [property, write, optional] of PATH_OPERATORS) {
    const [inside] = store.getObjects(node, sh(property), null);
    if (!inside) continue;
    const inner = compilePath(store, inside);
    // An operator binds to one step, so a longer path needs brackets round it.
    const step = inner.simple || inner.bracketed ? inner.text : `(${inner.text})`;
    return { text: write(step), optional: optional(inner.optional) };
  }
  return cannot('its sh:path is not a well-formed path');
}

// ─── Datatypes ────────────────────────────────────────────────────────────────

const DECIMAL = '([0-9]+(\\.[0-9]*)?|\\.[0-9]+)';
const LEXICAL = {
  integer: '^[+-]?[0-9]+$',
  decimal: `^[+-]?${DECIMAL}$`,
  double:  `^([+-]?${DECIMAL}([eE][+-]?[0-9]+)?|[+-]?INF|NaN)$`,
  boolean: '^(true|false|1|0)$',
};
LEXICAL.float = LEXICAL.double;
const TIME_ZONE = '(Z|[+-](0[0-9]|1[0-4]):[0-5][0-9])$';

const INTEGER_RANGES = {
  long:  ['-9223372036854775808', '9223372036854775807'],
  int:   ['-2147483648', '2147483647'],
  short: ['-32768', '32767'],
  byte:  ['-128', '127'],
  unsignedLong:  ['0', '18446744073709551615'],
  unsignedInt:   ['0', '4294967295'],
  unsignedShort: ['0', '65535'],
  unsignedByte:  ['0', '255'],
  nonNegativeInteger: ['0', null],
  positiveInteger:    ['1', null],
  nonPositiveInteger: [null, '0'],
  negativeInteger:    [null, '-1'],
};

/** SHACL wants the right datatype and, for the datatypes SPARQL knows, a value that is valid for it. */
function datatypeTest(datatype, v) {
  const tests = [`DATATYPE(${v}) = ${iri(datatype)}`];
  const name  = datatype.value.startsWith(XSD) ? datatype.value.slice(XSD.length) : '';
  const range = INTEGER_RANGES[name];
  const lexical = LEXICAL[range ? 'integer' : name];
  if (lexical) tests.push(`REGEX(STR(${v}), ${quote(lexical)})`);
  if (range?.[0]) tests.push(`<${XSD}decimal>(STR(${v})) >= ${range[0]}`);
  if (range?.[1]) tests.push(`<${XSD}decimal>(STR(${v})) <= ${range[1]}`);
  if (name === 'dateTime') tests.push(`isLiteral(<${XSD}dateTime>(STR(${v})))`);
  // SPARQL 1.1 can convert to xsd:dateTime but not to xsd:date, so give the date a time.
  if (name === 'date') tests.push(`isLiteral(<${XSD}dateTime>(CONCAT(REPLACE(STR(${v}), ${quote(TIME_ZONE)}, ""), "T00:00:00")))`);
  return noError(tests.join(' && '));
}

// ─── Constraints on one value ─────────────────────────────────────────────────

const NODEKIND_TESTS = {
  [`${sh('IRI')}`]:                v => `isIRI(${v})`,
  [`${sh('Literal')}`]:            v => `isLiteral(${v})`,
  [`${sh('BlankNode')}`]:          v => `isBlank(${v})`,
  [`${sh('BlankNodeOrIRI')}`]:     v => `(isBlank(${v}) || isIRI(${v}))`,
  [`${sh('BlankNodeOrLiteral')}`]: v => `(isBlank(${v}) || isLiteral(${v}))`,
  [`${sh('IRIOrLiteral')}`]:       v => `(isIRI(${v}) || isLiteral(${v}))`,
};

// A comparison between values that have no order is an error in SPARQL and a violation in SHACL.
const compare = operator => (term, v) => noError(`${v} ${operator} ${termToSparql(term)}`);
// SHACL gives a blank node no text, so it fails every test on text.
const onText  = (v, test) => `(!isBlank(${v}) && ${test})`;

/** property → (value of the property, variable, shape node, compiler) → expression */
const VALUE_TESTS = {
  datatype: datatypeTest,
  class:    (term, v) => block('EXISTS', [`${v} ${TYPE_PATH} ${iri(term)} .`]),
  nodeKind: (term, v) => (NODEKIND_TESTS[term.value] ?? (() => cannot('its value is not a known node kind')))(v),
  minInclusive: compare('>='),
  maxInclusive: compare('<='),
  minExclusive: compare('>'),
  maxExclusive: compare('<'),
  minLength: (term, v) => onText(v, `STRLEN(STR(${v})) >= ${integer(term)}`),
  maxLength: (term, v) => onText(v, `STRLEN(STR(${v})) <= ${integer(term)}`),
  pattern: (term, v, shape, c) => {
    const [flags] = c.get(shape, 'flags');
    if (flags && !/^[smixq]*$/.test(flags.value)) cannot('its sh:flags are not flags that SPARQL has');
    return onText(v, `REGEX(STR(${v}), ${quote(term.value)}${flags ? `, ${quote(flags.value)}` : ''})`);
  },
  languageIn: (term, v, shape, c) => noError(anyOf(
    collectList(c.store, term).map(tag => `LANGMATCHES(LANG(${v}), ${quote(tag.value)})`))),
  in: (term, v, shape, c) => {
    const members = collectList(c.store, term);
    const tokens  = members.map(termToSparql);
    if (!tokens.length) return 'false';
    // IN compares values, so 1 would match 1.0. SHACL compares terms. For IRIs the two agree.
    return members.every(m => m.termType === 'NamedNode')
      ? `${v} IN (${tokens.join(', ')})`
      : anyOf(tokens.map(t => sameTerm(v, t)));
  },
  closed: (term, v, shape, c) => {
    if (!boolean(term)) return 'true';
    const allowed = [
      ...c.get(shape, 'property').flatMap(p => c.get(p, 'path')).filter(p => p.termType === 'NamedNode'),
      ...c.get(shape, 'ignoredProperties').flatMap(l => collectList(c.store, l)),
    ].map(iri);
    const p = freshVar('cp');
    return block('NOT EXISTS', [
      `${v} ${p} ${freshVar('co')} .`,
      ...(allowed.length ? [`FILTER(${p} NOT IN (${[...new Set(allowed)].join(', ')}))`] : []),
    ]);
  },
  node:     (term, v, shape, c) => c.conforms(term, v),
  property: (term, v, shape, c) => c.conforms(term, v),
  and:      (term, v, shape, c) => allOf(collectList(c.store, term).map(s => c.conforms(s, v))),
  or:       (term, v, shape, c) => anyOf(collectList(c.store, term).map(s => c.conforms(s, v))),
  not:      (term, v, shape, c) => not(c.conforms(term, v)),
  xone:     (term, v, shape, c) => {
    const ones = collectList(c.store, term).map(s => `IF(${c.conforms(s, v)}, 1, 0)`);
    return `1 = (${ones.join(' + ') || 0})`;
  },
};

// The same properties on a node shape, where the node itself is the only value.
const NODE_TESTS = {
  hasValue: (term, x) => sameTerm(x, termToSparql(term)),
  equals: (term, x) => {
    const w = freshVar('w');
    return allOf([
      block('EXISTS', [`${x} ${iri(term)} ${x} .`]),
      block('NOT EXISTS', [`${x} ${iri(term)} ${w} .`, `FILTER(!${sameTerm(x, w)})`]),
    ]);
  },
  disjoint: (term, x) => block('NOT EXISTS', [`${x} ${iri(term)} ${x} .`]),
};

// ─── Constraints on all the values of a path ──────────────────────────────────

// Inside another constraint, "at least n" is written as n values that all differ, which
// is exact but grows with the square of n. Past this, say so instead.
const MAX_NESTED_COUNT = 10;

/** The body of an EXISTS that holds when `x` has `n` different values, each passing `test`. */
function differentValues(n, x, path, test = () => []) {
  if (n > MAX_NESTED_COUNT) cannot(`a count above ${MAX_NESTED_COUNT} inside another constraint, or on a path that can have no steps, is too large`);
  const vars = Array.from({ length: n }, () => freshVar('cv'));
  return vars.flatMap((v, i) => [
    `${x} ${path.text} ${v} .`,
    ...vars.slice(0, i).map(w => `FILTER(!${sameTerm(v, w)})`),
    ...test(v),
  ]);
}

const atLeast = (n, ...args) => n === 0 ? 'true' : block('EXISTS', differentValues(n, ...args));
const atMost  = (n, ...args) => block('NOT EXISTS', differentValues(n + 1, ...args));

const compareWith = operator => (term, x, path) => {
  const [v, w] = [freshVar('val'), freshVar('w')];
  return block('NOT EXISTS', [
    `${x} ${path.text} ${v} .`, `${x} ${iri(term)} ${w} .`, `FILTER(!${noError(`${v} ${operator} ${w}`)})`,
  ]);
};

/** property → (value of the property, focus node variable, path, shape node, compiler) → expression */
const PATH_TESTS = {
  minCount: (term, x, path) => atLeast(integer(term), x, path),
  maxCount: (term, x, path) => atMost(integer(term), x, path),
  qualifiedValueShape: (term, x, path, shape, c) => {
    const test = c.qualifiedTest(term, shape);
    return allOf([
      ...c.get(shape, 'qualifiedMinCount').map(n => atLeast(integer(n), x, path, test)),
      ...c.get(shape, 'qualifiedMaxCount').map(n => atMost(integer(n), x, path, test)),
    ]);
  },
  hasValue: (term, x, path) => block('EXISTS', [`${x} ${path.text} ${termToSparql(term)} .`]),
  equals: (term, x, path) => {
    const v = freshVar('val');
    const [here, there] = [`${x} ${path.text} ${v} .`, `${x} ${iri(term)} ${v} .`];
    return allOf([
      block('NOT EXISTS', [here, filter(block('NOT EXISTS', [there]))]),
      block('NOT EXISTS', [there, filter(block('NOT EXISTS', [here]))]),
    ]);
  },
  disjoint: (term, x, path) => {
    const v = freshVar('val');
    return block('NOT EXISTS', [`${x} ${path.text} ${v} .`, `${x} ${iri(term)} ${v} .`]);
  },
  lessThan:         compareWith('<'),
  lessThanOrEquals: compareWith('<='),
  uniqueLang: (term, x, path) => {
    if (!boolean(term)) return 'true';
    const [v, w] = [freshVar('val'), freshVar('w')];
    return block('NOT EXISTS', [
      `${x} ${path.text} ${v} .`, `${x} ${path.text} ${w} .`,
      `FILTER(!${sameTerm(v, w)} && LANG(${v}) != "" && LCASE(LANG(${v})) = LCASE(LANG(${w})))`,
    ]);
  },
};

const COUNTS = ['minCount', 'maxCount', 'qualifiedValueShape'];

// sh: properties that say something about a shape but do not constrain the data.
const NOT_CONSTRAINTS = new Set([
  'path', 'flags', 'ignoredProperties', 'qualifiedMinCount', 'qualifiedMaxCount', 'qualifiedValueShapesDisjoint',
  'deactivated', 'severity', 'message', 'name', 'description', 'order', 'group', 'defaultValue',
  'declare', 'prefixes', 'entailment', 'shapesGraph', 'suggestedShapesGraph', 'values',
]);

const TARGETS = {
  targetClass:      (term, x) => `${x} ${TYPE_PATH} ${iri(term)} .`,
  targetNode:       (term, x) => `VALUES ${x} { ${termToSparql(term)} }`,
  targetSubjectsOf: (term, x) => `${x} ${iri(term)} ?_so .`,
  targetObjectsOf:  (term, x) => `?_oo ${iri(term)} ${x} .`,
};

const isTarget = name => name === 'target' || /^target[A-Z]/.test(name);

// ─── SPARQL compiler ──────────────────────────────────────────────────────────

const FOCUS = '?focusNode';

class SPARQLCompiler {
  constructor(store) {
    this.store = store;
    this.path  = [];   // the shapes being compiled, to catch one that refers to itself
    // The parameters of constraint components that the shapes graph defines for itself.
    this.customParameters = new Set(store.getObjects(null, sh('parameter'), null)
      .flatMap(p => this.get(p, 'path')).map(p => p.value));
  }

  get(node, name) { return this.store.getObjects(node, sh(name), null); }

  /** Compile a shape to { body, notes }: the WHERE patterns, and what was left out. */
  compile(shape) {
    resetVars();
    this.path = [shape];
    const notes = this.notes = [];
    // Run `make`, but turn "cannot translate" into a note and leave the pattern out.
    const attempt = (what, effect, make) => {
      try { return [make()].flat(); } catch (e) {
        if (!(e instanceof Untranslated)) throw e;
        notes.push(`${what} is not translated: ${e.message}. ${effect}`);
        return [];
      }
    };
    const attemptTest = (what, make) => attempt(what, 'The query can return nodes that do not conform.', make);

    const patterns = this._compileTargets(shape, attempt);

    const off = attemptTest('sh:deactivated', () => this.isOff(shape));
    if (off[0] !== true) {
      if (this.get(shape, 'path').length) {
        patterns.push(...this._compileProperty(shape, attemptTest));
      } else {
        for (const property of this.get(shape, 'property'))
          patterns.push(...this._compileProperty(property, attemptTest));
        patterns.push(...this.nodeTests(shape, FOCUS, attemptTest, ['property']).map(filter));
      }
    }
    return { body: [...notes.map(n => `# ${n}`), ...patterns], notes };
  }

  // ── Targets ────────────────────────────────────────────────────────────────

  _compileTargets(shape, attempt) {
    const everything = `{ ${FOCUS} ?_anyP ?_anyO . } UNION { ?_anyS ?_anyP2 ${FOCUS} . }`;
    const declared = this.targets(shape);
    if (!declared.length) return [everything];

    const lost = 'The query misses the nodes that only this target selects.';
    const branches = declared.flatMap(({ name, term }) => attempt(`sh:${name}`, lost, () =>
      (TARGETS[name] ?? (() => cannot('only class, node, subjects-of and objects-of targets are supported')))(term, FOCUS)));

    if (branches.length < 2) return branches.length ? branches : ['FILTER(false)'];
    return [branches.map(b => `{\n${indent(b)}\n}`).join('\nUNION\n')];
  }

  /** The targets of a shape. A shape that is also a class targets its own instances. */
  targets(shape) {
    const found = this.store.getQuads(shape, null, null, null)
      .map(q => ({ name: q.predicate.value.startsWith(SH) ? q.predicate.value.slice(SH.length) : '', term: q.object }))
      .filter(t => isTarget(t.name));
    const order = Object.keys(TARGETS);
    found.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
    if (shape.termType === 'NamedNode' && this.isClass(shape)) found.push({ name: 'targetClass', term: shape });
    return found;
  }

  isClass(shape) {
    const seen  = new Set();
    const queue = this.store.getObjects(shape, rdf('type'), null);
    for (const type of queue) {
      if ([`${RDFS}Class`, 'http://www.w3.org/2002/07/owl#Class'].includes(type.value)) return true;
      if (seen.has(type.value)) continue;
      seen.add(type.value);
      queue.push(...this.store.getObjects(type, `${RDFS}subClassOf`, null));
    }
    return false;
  }

  // ── Property shapes at the top level ───────────────────────────────────────

  _compileProperty(property, attemptTest) {
    const [pathNode] = this.get(property, 'path');
    const label = pathNode?.termType === 'NamedNode' ? ` on <${pathNode.value}>` : '';
    const attempt = (what, make) => attemptTest(`${what}${label}`, make);

    return attempt('sh:property', () => {
      if (this.isOff(property)) return [];
      const path = this.pathOf(property);
      // A path that can have no steps reaches nodes that a subquery on its own cannot see.
      const own = path.optional ? [] : [...COUNTS, 'hasValue'];
      return [
        ...(path.optional ? [] : this._compileCounts(property, path, attempt)),
        ...(path.optional ? [] : this.get(property, 'hasValue').flatMap(term =>
          attempt('sh:hasValue', () => `${FOCUS} ${path.text} ${termToSparql(term)} .`))),
        ...this.get(property, 'values').flatMap(term => attempt('sh:values', () => this._compileValues(term, path, label))),
        ...this.pathTests(property, FOCUS, attempt, own).map(filter),
      ];
    });
  }

  _compileCounts(property, path, attempt) {
    const counts = [];
    const add = (name, min, max, test) => counts.push(...attempt(name, () =>
      this._countPatterns(path, min.map(integer), max.map(integer), test?.())));

    const [min, max] = [this.get(property, 'minCount'), this.get(property, 'maxCount')];
    add([min.length && 'sh:minCount', max.length && 'sh:maxCount'].filter(Boolean).join(' and '), min, max);
    for (const term of this.get(property, 'qualifiedValueShape'))
      add('sh:qualifiedValueShape', this.get(property, 'qualifiedMinCount'), this.get(property, 'qualifiedMaxCount'),
        () => this.qualifiedTest(term, property));
    return counts;
  }

  _countPatterns(path, min, max, test = () => []) {
    min = min.filter(n => n > 0);
    if (!min.length && !max.length) return [];
    const v = freshVar('cv');
    const count = path.simple ? `COUNT(${v})` : `COUNT(DISTINCT ${v})`;
    const subquery = having => [
      `  SELECT ${FOCUS} WHERE {`,
      indent(indent([`${FOCUS} ${path.text} ${v} .`, ...test(v)].join('\n'))),
      `  }`,
      `  GROUP BY ${FOCUS}`,
      `  HAVING (${having.join(' && ')})`,
      `}`,
    ].join('\n');
    // A node with no values is in no group. With a minimum that is right. With only a
    // maximum it must stay, so take away the nodes that have too many instead.
    return min.length
      ? [`{\n${subquery([...min.map(n => `${count} >= ${n}`), ...max.map(n => `${count} <= ${n}`)])}`]
      : [`MINUS {\n${subquery([max.map(n => `${count} > ${n}`).join(' || ')])}`];
  }

  // ── Shapes as expressions ──────────────────────────────────────────────────

  isOff(shape) { return this.get(shape, 'deactivated').some(boolean); }

  pathOf(property) {
    const [path] = this.get(property, 'path');
    return path ? compilePath(this.store, path) : cannot('the property shape has no sh:path in this block');
  }

  /** An expression that is true when the node in `x` conforms to `shape`. */
  conforms(shape, x) {
    if (shape.termType === 'NamedNode' && !this.store.getQuads(shape, null, null, null).length)
      cannot(`the shape <${shape.value}> is not in this block`);
    if (this.path.some(s => s.equals(shape))) cannot('a shape refers to itself');
    if (this.isOff(shape)) return 'true';

    this.path.push(shape);
    const direct = (what, make) => {
      try { return [make()].flat(); } catch (e) {
        if (e instanceof Untranslated && !e.inside) { e.message = `it uses ${what}, and ${e.message}`; e.inside = true; }
        throw e;
      }
    };
    try {
      if (!this.get(shape, 'path').length) return allOf(this.nodeTests(shape, x, direct));
      if (this.get(shape, 'values').length) direct('sh:values', () => cannot('that is only translated at the top level'));
      return allOf(this.pathTests(shape, x, direct));
    } finally {
      this.path.pop();
    }
  }

  /** The constraints of a node shape on `x`, less those in `skip`. */
  nodeTests(shape, x, attempt, skip = []) {
    return [
      ...this._tests(shape, { ...VALUE_TESTS, ...NODE_TESTS }, attempt, skip, (test, term) => test(term, x, shape, this)),
      ...this._unknown(shape, attempt, name => VALUE_TESTS[name] || NODE_TESTS[name],
        name => PATH_TESTS[name] && 'only a property shape can have it'),
    ];
  }

  /** The constraints of a property shape on the values that `x` reaches, less those in `skip`. */
  pathTests(shape, x, attempt, skip = []) {
    const path = this.pathOf(shape);
    const v = freshVar('val');
    const each = this._tests(shape, VALUE_TESTS, attempt, skip, (test, term) => test(term, v, shape, this))
      .filter(t => t !== 'true');
    return [
      ...this._tests(shape, PATH_TESTS, attempt, skip, (test, term) => test(term, x, path, shape, this)),
      ...(each.length ? [block('NOT EXISTS', [`${x} ${path.text} ${v} .`, filter(not(allOf(each)))])] : []),
      ...this._unknown(shape, attempt, name => VALUE_TESTS[name] || PATH_TESTS[name], () => null),
    ];
  }

  _tests(shape, table, attempt, skip, run) {
    return Object.keys(table).filter(name => !skip.includes(name)).flatMap(name =>
      this.get(shape, name).flatMap(term => attempt(`sh:${name}`, () => run(table[name], term))));
  }

  /** Report every other constraint on the shape, so that none is passed over in silence. */
  _unknown(shape, attempt, isKnown, why) {
    const names = new Set(this.store.getQuads(shape, null, null, null).map(q => q.predicate.value));
    return [...names].flatMap(property => {
      const name = property.startsWith(SH) ? property.slice(SH.length) : null;
      if (name === null
        ? !this.customParameters.has(property)
        : isKnown(name) || NOT_CONSTRAINTS.has(name) || isTarget(name)) return [];
      return attempt(name === null ? `<${property}>` : `sh:${name}`,
        () => cannot((name && why(name)) || 'this command does not support that constraint'));
    });
  }

  /** The patterns that keep a value for sh:qualifiedValueShape. */
  qualifiedTest(term, property) {
    const siblings = this.get(property, 'qualifiedValueShapesDisjoint').some(boolean)
      ? this.store.getSubjects(sh('property'), property, null)
        .flatMap(parent => this.get(parent, 'property'))
        .flatMap(p => this.get(p, 'qualifiedValueShape'))
        .filter((s, i, all) => !s.equals(term) && all.findIndex(o => o.equals(s)) === i)
      : [];
    return v => [this.conforms(term, v), ...siblings.map(s => not(this.conforms(s, v)))]
      .filter(t => t !== 'true').map(filter);
  }

  // ── SHACL 1.2 sh:values ────────────────────────────────────────────────────

  /**
   * sh:values adds values to the path; it does not constrain them. For retrieval, this
   * asks for a node that already has one of those values.
   */
  _compileValues(expression, path, label) {
    const v = freshVar('nexpr');
    const pattern = filter(block('EXISTS', [`${FOCUS} ${path.text} ${v} .`, filter(this.isResult(expression, v))]));
    this.notes.push(`sh:values${label} is not translated exactly: SHACL uses it to add values. ` +
      'The query returns only nodes that already have one of those values.');
    return pattern;
  }

  /** An expression that is true when `v` is a result of a node expression for the focus node. */
  isResult(node, v) {
    if (node.value === sh('this')) return sameTerm(v, FOCUS);
    if (node.termType !== 'BlankNode') return sameTerm(v, termToSparql(node));

    const [nodes] = this.get(node, 'nodes');
    const inner   = w => nodes ? this.isResult(nodes, w) : sameTerm(w, FOCUS);

    const [path] = this.get(node, 'path');
    if (path) {
      const { text } = compilePath(this.store, path);
      if (!nodes) return block('EXISTS', [`${FOCUS} ${text} ${v} .`]);
      const w = freshVar('ni');
      return block('EXISTS', [`${w} ${text} ${v} .`, filter(inner(w))]);
    }
    const [shape] = this.get(node, 'filterShape');
    if (shape) return allOf([inner(v), this.conforms(shape, v)]);

    const [every] = this.get(node, 'intersection');
    if (every) return allOf(collectList(this.store, every).map(m => this.isResult(m, v)));

    const [any] = this.get(node, 'union');
    if (any) return anyOf(collectList(this.store, any).map(m => this.isResult(m, v)));

    if (this.get(node, 'limit').length || this.get(node, 'offset').length)
      cannot('sh:limit and sh:offset are not supported');
    if (this.get(node, 'distinct').length) return inner(v);
    return cannot('it uses a node expression that is not supported');
  }
}

// ─── Shape extractor ──────────────────────────────────────────────────────────

/**
 * The shapes to compile: node shapes, and any shape that has a target. A property
 * shape without a target is part of another shape, so it has no query of its own.
 */
function extractShapes(store, compiler) {
  const candidates = [
    ...store.getSubjects(rdf('type'), sh('NodeShape'), null),
    ...store.getSubjects(sh('property'), null, null),
    ...store.getSubjects(rdf('type'), sh('PropertyShape'), null),
    ...store.getQuads(null, null, null, null)
      .filter(q => q.predicate.value.startsWith(SH) && isTarget(q.predicate.value.slice(SH.length)))
      .map(q => q.subject),
  ];
  const seen = new Set();
  return candidates
    .filter(n => { if (seen.has(n.value)) return false; seen.add(n.value); return true; })
    .filter(n => n.termType === 'NamedNode' || n.termType === 'BlankNode')
    .filter(n => !compiler.get(n, 'path').length || compiler.targets(n).length);
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Parse a Turtle string and return an N3 Store.
 */
async function parseTurtle(turtleSource) {
  const store = new Store();
  return new Promise((resolve, reject) => {
    const parser = new Parser({ format: 'text/turtle' });
    parser.parse(turtleSource, (err, quad) => {
      if (err) return reject(new Error(`SHACL parse error: ${err.message}`));
      if (quad) store.addQuad(quad);
      else resolve(store);
    });
  });
}

/**
 * Convert a SHACL Turtle string to SPARQL queries.
 *
 * @param {string}   turtleSource   - SHACL shapes graph as Turtle
 * @param {object}   [opts]
 * @param {string[]} [opts.fromGraphs]     - IRIs to include as FROM clauses
 * @param {'select'|'construct'|'both'} [opts.queryType='select']
 * @param {string}   [opts.shapeIri]       - compile only this shape IRI
 * @returns {Promise<Array<{
 *   shapeId: string,
 *   label: string,
 *   select: string|null,
 *   construct: string|null,
 *   warnings: string[],
 * }>>}
 */
export async function shaclToSparql(turtleSource, opts = {}) {
  const {
    fromGraphs = [],
    queryType  = 'select',
    shapeIri   = null,
  } = opts;

  const store    = await parseTurtle(turtleSource);
  const compiler = new SPARQLCompiler(store);
  let shapes     = extractShapes(store, compiler);

  if (shapeIri) {
    shapes = shapes.filter(s => s.value === shapeIri);
    if (shapes.length === 0)
      throw new Error(`No shape found with IRI <${shapeIri}>`);
  }

  return shapes.map(shape => {
    // Derive a human-readable label from the shape IRI
    const iri    = shape.value;
    const label  = iri.replace(/[#/]([^#/]+)$/, '$1');
    const { body, notes } = compiler.compile(shape);
    const from   = fromGraphs.map(graph => `\nFROM <${graph}>`).join('');
    const where  = `${from}\nWHERE {\n${indent(body.join('\n'))}`;

    return {
      shapeId:   iri,
      label,
      hasTargets: compiler.targets(shape).length > 0,
      select:    queryType !== 'construct'
                   ? `SELECT DISTINCT ${FOCUS}${where}\n}` : null,
      construct: queryType !== 'select'
                   ? `CONSTRUCT { ${FOCUS} ?_p ?_o . }${where}\n  ${FOCUS} ?_p ?_o .\n}` : null,
      warnings:  notes,
    };
  });
}
