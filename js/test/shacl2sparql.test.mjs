// `shacl2sparql` finds the nodes that conform to a shape: its targets, less the ones that a
// SHACL processor reports. Each expectation below was confirmed with pyshacl 0.40.2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import oxigraph from 'oxigraph';
import { shaclToSparql } from '../lib/shacl2sparql.js';
import { databook, scratch } from './helpers.mjs';

const PREFIXES = `@prefix ex: <https://example.org/> .
@prefix sh: <http://www.w3.org/ns/shacl#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
`;

// String.raw, so that a backslash here is a backslash in the Turtle.
const DATA = PREFIXES + String.raw`
ex:Sub rdfs:subClassOf ex:Kind .
ex:none  a ex:T .
ex:one   a ex:T ; ex:p 1 ; ex:q 2 .
ex:two   a ex:T ; ex:p 1, 2 ; ex:q 2 .
ex:three a ex:T ; ex:p 1, 2, 3 ; ex:q 1, 2, 3 .
ex:quote a ex:T ; ex:p "say \"hi\"" .
ex:slash a ex:T ; ex:p "C:\\u0041\\b" ; ex:q "\\" .
ex:lines a ex:T ; ex:p "a\nb\tc" .
ex:dot   a ex:T ; ex:p "a.b" .
ex:plus  a ex:T ; ex:p "a+b", "axb" .
ex:iri   a ex:T ; ex:p ex:kind ; ex:q ex:kind .
ex:blank a ex:T ; ex:p [ a ex:Kind ; ex:q 1 ] .
ex:langs a ex:T ; ex:p "a"@en, "b"@en, "c"@fr .
ex:bad   a ex:T ; ex:p "x"^^xsd:integer .
ex:feb30 a ex:T ; ex:p "2023-02-30"^^xsd:date .
ex:date  a ex:T ; ex:p "2024-02-29"^^xsd:date ; ex:q "2024-03-01"^^xsd:date .
ex:loop  a ex:T ; ex:p ex:loop ; ex:q ex:one .
ex:kind  a ex:Sub ; ex:r 1 .
`;

const ALL = 'none one two three quote slash lines dot plus iri blank langs bad feb30 date loop'.split(' ');

// [what it covers, constraints, the nodes of ex:T that violate them]
const onP = constraints => `sh:property [ sh:path ex:p ; ${constraints} ]`;
const CASES = [
  ['a minimum',               onP('sh:minCount 2'), 'none one quote slash lines dot iri blank bad feb30 date loop'],
  ['a maximum, with none',    onP('sh:maxCount 1'), 'two three plus langs'],
  ['no values allowed',       onP('sh:maxCount 0'), 'one two three quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['a count and a datatype',  onP('sh:minCount 1 ; sh:maxCount 2 ; sh:datatype xsd:integer'), 'none three quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['an ill-formed date',      onP('sh:or ( [ sh:datatype xsd:date ] [ sh:nodeKind sh:IRI ] )'), 'one two three quote slash lines dot plus blank langs bad feb30'],
  ['a class and its subclass', onP('sh:class ex:Kind'), 'one two three quote slash lines dot plus langs bad feb30 date loop'],
  ['blank nodes',             onP('sh:nodeKind sh:BlankNode'), 'one two three quote slash lines dot plus iri langs bad feb30 date loop'],
  ['every value, not just one', onP('sh:minInclusive 1 ; sh:maxInclusive 2'), 'three quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['a range',                 onP('sh:minExclusive 0 ; sh:maxExclusive 3'), 'three quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['a length',                onP('sh:minLength 2 ; sh:maxLength 5'), 'one two three quote slash langs blank bad feb30 date iri loop'],
  ['a dot in a pattern',      onP(String.raw`sh:pattern "a\\.b"`), 'one two three quote slash lines plus iri blank langs bad feb30 date loop'],
  ['a quote in a pattern',    onP(String.raw`sh:pattern "\"hi\"$"`), 'one two three slash lines dot plus iri blank langs bad feb30 date loop'],
  ['a backslash in a pattern', onP(String.raw`sh:pattern "^C:\\\\u"`), 'one two three quote lines dot plus iri blank langs bad feb30 date loop'],
  ['a newline in a pattern',  onP(String.raw`sh:pattern "a\nb"`), 'one two three quote slash dot plus iri blank langs bad feb30 date loop'],
  ['a pattern with flags',    onP(String.raw`sh:pattern "A[+x]B" ; sh:flags "i"`), 'one two three quote slash lines dot iri blank langs bad feb30 date loop'],
  ['literals in a list',      onP(String.raw`sh:in ( 1 "say \"hi\"" "C:\\u0041\\b" "a\nb\tc" "c"@fr ex:kind )`), 'two three dot plus blank langs bad feb30 date loop'],
  ['only IRIs in a list',     onP('sh:in ( ex:kind ex:loop )'), 'one two three quote slash lines dot plus blank langs bad feb30 date'],
  ['a value with escapes',    onP(String.raw`sh:hasValue "C:\\u0041\\b"`), 'none one two three quote lines dot plus iri blank langs bad feb30 date loop'],
  ['two values at once',      onP('sh:hasValue 1, 2'), 'none one quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['languages',               onP('sh:languageIn ( "en" )'), 'one two three quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['one value for a language', onP('sh:uniqueLang true'), 'langs'],
  ['equal properties',        onP('sh:equals ex:q'), 'one two quote slash lines dot plus blank langs bad feb30 date loop'],
  ['disjoint properties',     onP('sh:disjoint ex:q'), 'two three iri'],
  ['a closed value',          onP('sh:closed true ; sh:ignoredProperties ( rdf:type )'), 'iri blank loop'],
  ['a closed node',           `sh:closed true ; sh:ignoredProperties ( rdf:type ) ; sh:property [ sh:path ex:p ]`, 'one two three slash iri date loop'],
  ['a nested node shape',     onP('sh:node [ sh:property [ sh:path ex:q ; sh:minCount 1 ] ]'), 'one two three quote slash lines dot plus iri langs bad feb30 date'],
  ['constraints on the node itself', 'sh:nodeKind sh:IRI ; sh:pattern "o[^/]*$"', 'three slash lines plus iri blank langs bad feb30 date'],
  ['a qualified count',       onP('sh:qualifiedValueShape [ sh:datatype xsd:integer ] ; sh:qualifiedMinCount 1 ; sh:qualifiedMaxCount 2'), 'none three quote slash lines dot plus iri blank langs bad feb30 date loop'],
  ['a qualified maximum',     onP('sh:qualifiedValueShape [ sh:in ( 2 3 ) ] ; sh:qualifiedMaxCount 1'), 'three'],
  ['a property that is off',  onP('sh:minCount 9 ; sh:deactivated true'), ''],

  ['not, on a property',      `sh:not [ sh:path ex:p ; sh:minCount 2 ]`, 'two three plus langs'],
  ['not, on every value',     `sh:not [ sh:path ex:p ; sh:datatype xsd:integer ]`, 'none one two three'],
  ['not, on two constraints', `sh:not [ sh:property [ sh:path ex:p ; sh:minCount 1 ] , [ sh:path ex:q ; sh:maxCount 0 ] ]`, 'quote lines dot plus blank langs bad feb30'],
  ['not, by name',            `sh:not ex:HasQ`, 'one two three slash iri date loop'],
  ['or',                      `sh:or ( [ sh:path ex:p ; sh:hasValue 3 ] [ sh:path ex:q ; sh:maxCount 0 ] )`, 'one two slash iri date loop'],
  ['or, on values',           onP('sh:or ( [ sh:datatype xsd:integer ] [ sh:nodeKind sh:IRI ] )'), 'quote slash lines dot plus blank langs bad feb30 date'],
  ['and',                     `sh:and ( ex:HasQ [ sh:path ex:p ; sh:maxCount 1 ] )`, 'none two three quote lines dot plus blank langs bad feb30'],
  ['exactly one',             `sh:xone ( ex:HasQ [ sh:path ex:p ; sh:minCount 2 ] )`, 'none two three quote lines dot blank bad feb30'],
  ['nested logic',            `sh:not [ sh:or ( [ sh:not ex:HasQ ] [ sh:and ( ex:HasQ [ sh:path ex:p ; sh:nodeKind sh:Literal ] ) ] ) ]`, 'none one two three quote slash lines dot plus blank langs bad feb30 date'],

  ['a sequence',              'sh:property [ sh:path ( ex:p ex:q ) ; sh:minCount 1 ]', 'none one two three quote slash lines dot plus iri langs bad feb30 date'],
  ['an alternative, where one value comes both ways', 'sh:property [ sh:path [ sh:alternativePath ( ex:p ex:q ) ] ; sh:maxCount 2 ]', 'three langs'],
  ['the inverse of an alternative', 'sh:property [ sh:path [ sh:inversePath [ sh:alternativePath ( ex:p ex:q ) ] ] ; sh:maxCount 0 ]', 'one loop'],
  ['a repeated sequence',     'sh:property [ sh:path [ sh:oneOrMorePath ( ex:q ex:p ) ] ; sh:hasValue 1 ]', 'none one two three quote slash lines dot plus iri blank langs bad feb30 date'],
  ['a path with no steps',    'sh:property [ sh:path [ sh:zeroOrMorePath ex:q ] ; sh:maxCount 2 ]', 'three loop'],
];

// [what it covers, targets, constraints, the nodes that conform, the nodes that violate]
const TARGETS = [
  ['several kinds of target', 'sh:targetClass ex:Kind ; sh:targetNode ex:one, ex:dot ; sh:targetSubjectsOf ex:r', 'sh:property [ sh:path ex:q ; sh:maxCount 0 ]', 'dot kind', 'one _'],
  ['two classes',             'sh:targetClass ex:Kind, ex:T', onP('sh:maxCount 1 ; sh:nodeKind sh:IRI'), 'none iri loop kind _', 'one two three quote slash lines dot plus blank langs bad feb30 date'],
  ['objects, some literal',   'sh:targetObjectsOf ex:q', 'sh:nodeKind sh:Literal ; sh:not [ sh:in ( 1 3 ) ]', '2 \\ 2024-03-01', '1 3 kind one'],
  ['nodes with values to compare', 'sh:targetNode ex:one, ex:two, ex:slash, ex:quote, ex:date', onP('sh:lessThan ex:q'), 'one slash quote date', 'two'],
  ['a node with no triples',  'sh:targetNode ex:absent, ex:one', onP('sh:maxCount 0'), 'absent', 'one'],
  ['a deactivated shape',     'sh:targetNode ex:one ; sh:deactivated true', onP('sh:minCount 5'), 'one', ''],
];
// end of cases

const NAMED = 'ex:HasQ a sh:NodeShape ; sh:property [ sh:path ex:q ; sh:minCount 1 ] .\n';

const store = new oxigraph.Store();
store.load(DATA, { format: 'text/turtle' });

async function compile(shape) {
  const all = await shaclToSparql(PREFIXES + NAMED + shape);
  return all.find(r => r.shapeId.endsWith('/S'));
}
const name  = term => term.termType === 'BlankNode' ? '_' : term.value.replace('https://example.org/', '');
const nodes = query => store.query(query).map(row => name(row.get('focusNode'))).sort();
const words = text => text.split(' ').filter(Boolean).sort();

for (const [title, constraints, violating] of CASES) {
  test(`finds the nodes that conform: ${title}`, async () => {
    const { select, warnings } = await compile(`ex:S a sh:NodeShape ; sh:targetClass ex:T ; ${constraints} .`);
    assert.deepEqual(warnings, []);
    const conforming = nodes(select);
    assert.deepEqual(ALL.filter(n => !conforming.includes(n)).sort(), words(violating), select);
    assert.deepEqual(conforming.filter(n => !ALL.includes(n)), []);
  });
}

for (const [title, targets, constraints, conforming, violating] of TARGETS) {
  test(`takes every target of a shape: ${title}`, async () => {
    const { select, warnings, hasTargets } = await compile(`ex:S a sh:NodeShape ; ${targets} ; ${constraints} .`);
    assert.deepEqual(warnings, []);
    assert.equal(hasTargets, true);
    assert.deepEqual(nodes(select), words(conforming), select);
    const everyTarget = await compile(`ex:S a sh:NodeShape ; ${targets} .`);
    assert.deepEqual(nodes(everyTarget.select), words(`${conforming} ${violating}`));
  });
}

test('a shape that is a class takes the instances of that class', async () => {
  const [{ select }] = await shaclToSparql(`${PREFIXES}ex:Kind a owl:Class, sh:NodeShape ; sh:property [ sh:path ex:r ; sh:minCount 1 ] .`);
  assert.deepEqual(nodes(select), ['kind']);
});

test('a property shape with a target of its own has a query', async () => {
  const { select } = await compile('ex:S a sh:PropertyShape ; sh:targetClass ex:T ; sh:path ex:q ; sh:minCount 3 .');
  assert.deepEqual(nodes(select), ['three']);
});

test('CONSTRUCT returns the triples of the nodes that conform', async () => {
  const [{ select, construct }] = await shaclToSparql(
    `${PREFIXES}ex:S a sh:NodeShape ; sh:targetClass ex:T ; ${onP('sh:minCount 3')} .`, { queryType: 'both' });
  assert.deepEqual(nodes(select), ['langs', 'three']);
  assert.equal(store.query(construct).length, 11);
});

test('a simple count and value are written as they were before', async () => {
  const { select } = await compile(`ex:S a sh:NodeShape ; sh:targetClass ex:T ;
    sh:property [ sh:path ex:p ; sh:minCount 1 ; sh:maxCount 1 ] , [ sh:path ex:q ; sh:hasValue 2 ] .`);
  assert.equal(select, `SELECT DISTINCT ?focusNode
WHERE {
  ?focusNode <http://www.w3.org/1999/02/22-rdf-syntax-ns#type>/<http://www.w3.org/2000/01/rdf-schema#subClassOf>* <https://example.org/T> .
  {
    SELECT ?focusNode WHERE {
      ?focusNode <https://example.org/p> ?_cv_0 .
    }
    GROUP BY ?focusNode
    HAVING (COUNT(?_cv_0) >= 1 && COUNT(?_cv_0) <= 1)
  }
  ?focusNode <https://example.org/q> "2"^^<http://www.w3.org/2001/XMLSchema#integer> .
}`);
});

// [the constraints, what the warning must say]
const NOT_TRANSLATED = [
  ['sh:sparql [ sh:select "" ]',                      /sh:sparql is not translated/],
  [onP('sh:sparql [ sh:select "" ]'),                 /sh:sparql on <https:\/\/example.org\/p> is not translated/],
  ['sh:not [ sh:or ( [ sh:sparql [] ] ex:HasQ ) ]',   /sh:not is not translated: it uses sh:sparql/],
  ['sh:node ex:Elsewhere',                            /sh:node .*<https:\/\/example.org\/Elsewhere> is not in this block/],
  ['sh:not ex:S',                                     /sh:not .*refers to itself/],
  ['sh:or "not a list"',                              /sh:or .*not a well-formed RDF list/],
  [onP('sh:in ( ex:one [] )'),                        /sh:in on .*blank node/],
  [onP('sh:datatype ( xsd:string rdf:langString )'),  /sh:datatype on .*not an IRI/],
  ['sh:not [ sh:path ex:p ; sh:minCount 11 ]',        /sh:not .*a count above 10/],
  ['sh:property ex:Elsewhere',                        /sh:property is not translated/],
  ['sh:minCount 1',                                   /sh:minCount .*only a property shape/],
  ['ex:limit 3',                                      /<https:\/\/example.org\/limit> is not translated/],
  [onP('sh:values [ sh:path ex:q ; sh:limit 1 ] '),   /sh:values on .* is not translated exactly/],
  [onP('sh:values [ sh:nodes [ sh:path ex:q ] ; sh:limit 1 ]'), /sh:values on .*sh:limit/],
];
const COMPONENT = 'ex:Limit a sh:ConstraintComponent ; sh:parameter [ sh:path ex:limit ] .\n';

for (const [constraints, expected] of NOT_TRANSLATED) {
  test(`says what it leaves out: ${constraints}`, async () => {
    const { select, warnings } = await compile(`${COMPONENT}ex:S a sh:NodeShape ; sh:targetClass ex:T ; ${constraints} .`);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], expected);
    assert.ok(select.includes(`  # ${warnings[0]}\n`));
    nodes(select); // still a query that runs
  });
}

test('a target that is left out is reported, and does not turn into every node', async () => {
  const { select, warnings } = await compile('ex:S a sh:NodeShape ; sh:target [ a sh:SPARQLTarget ] ; sh:nodeKind sh:IRI .');
  assert.match(warnings.join(), /^sh:target is not translated: .* misses the nodes/);
  assert.deepEqual(nodes(select), []);
});

test('sh:values finds the nodes that already have one of its values', async () => {
  const { select } = await compile(`ex:S a sh:NodeShape ; sh:targetClass ex:T ; ${onP('sh:values [ sh:path ex:q ]')} .`);
  assert.deepEqual(nodes(select), ['iri', 'three', 'two']);
});

test('the command names the shape in its warnings, even with --quiet', async () => {
  const { dir, write } = scratch();
  write('shapes.ttl', `${PREFIXES}ex:S a sh:NodeShape ; sh:targetClass ex:T ; sh:sparql [ sh:select "" ] .`);
  const { code, stdout, stderr } = await databook(['shacl2sparql', 'shapes.ttl', '--quiet'], { cwd: dir });
  assert.equal(code, 0);
  assert.match(stderr, /^warn: W_SHACL_NOT_TRANSLATED: <https:\/\/example.org\/S>: sh:sparql is not translated/);
  assert.match(stdout, /^# Shape: <https:\/\/example.org\/S>\n\n## SELECT/);
  assert.match(stdout, /\n {2}# sh:sparql is not translated/);
});
