# databook shacl2sparql

Compile SHACL 1.2 shapes to SPARQL SELECT and/or CONSTRUCT retrieval queries.

## Synopsis

<!-- contract:synopsis -->
```
databook shacl2sparql <source> [options]
```
<!-- /contract -->

## Description

This command is in the Node.js CLI only.

`shacl2sparql` reads a SHACL shapes graph (from a DataBook block or a plain `.ttl`/`.shacl` file) and compiles each shape into a SPARQL query that finds the nodes that conform to it. A DataBook's file name must end in `.databook.md`.

A shape that says what good data looks like also says how to find it. The query takes the shape's targets and leaves out every node for which a SHACL processor would report a violation. To see the violations themselves, use [`validate`](validate.md).

**SELECT queries** return the nodes that conform to the shape.  
**CONSTRUCT queries** return the triples that have those nodes as their subject.

The rules are the SHACL ones:

- A node with no value for a property conforms, unless the shape asks for one with `sh:minCount` or `sh:hasValue`. For example, `sh:maxCount 1` finds nodes with one value or none.
- Every value has to meet a constraint, not just one of them.
- A shape with several targets finds nodes that any of them selects.
- A shape with no target is tried on every node in the graph.
- A deactivated shape finds all of its targets.

There is a query for each node shape and for each property shape that has a target of its own.

Use `--insert` to write the generated SPARQL blocks back into the source DataBook in-place. A block whose id is already there is not replaced.

## What is translated

| Construct | SPARQL translation |
|---|---|
| `sh:targetClass`, and a shape that is also a class | `rdf:type/rdfs:subClassOf* C` |
| `sh:targetNode` | `VALUES` |
| `sh:targetSubjectsOf` / `sh:targetObjectsOf` | triple pattern |
| several targets | `UNION` |
| `sh:path` (all variants) | SPARQL property path |
| `sh:minCount` / `sh:maxCount` | subquery + `HAVING (COUNT(...))` |
| `sh:qualifiedValueShape` and its counts | the same subquery, with a `FILTER` |
| `sh:datatype` | `DATATYPE(...)`, and a check that numbers, booleans, `xsd:date`, and `xsd:dateTime` are well formed |
| `sh:class` / `sh:nodeKind` | type path / `isIRI(...)` and the like |
| `sh:minInclusive` / `sh:maxInclusive` etc. | comparison |
| `sh:minLength` / `sh:maxLength` | `STRLEN(...)` |
| `sh:pattern` / `sh:flags` | `REGEX(...)` |
| `sh:languageIn` / `sh:uniqueLang` | `LANGMATCHES(...)` / `LANG(...)` |
| `sh:in` | `IN (...)` for IRIs, `sameTerm(...)` for literals |
| `sh:hasValue` | direct triple pattern |
| `sh:equals` / `sh:disjoint` / `sh:lessThan` / `sh:lessThanOrEquals` | patterns with both properties |
| `sh:closed` / `sh:ignoredProperties` | `NOT IN (...)` on the property |
| `sh:not` / `sh:and` / `sh:or` / `sh:xone` | `!`, `&&`, `\|\|`, and a sum that must be 1 |
| `sh:node`, `sh:property` | the constraints of that shape, to any depth |

A shape inside `sh:not`, `sh:and`, `sh:or`, `sh:xone`, `sh:node`, or `sh:qualifiedValueShape` can be written in place, in square brackets, or referred to by its IRI.

## What is not translated

A constraint that is not translated is left out of the query, so the query can return nodes that do not conform. The command says so on stderr, even with `--quiet`, and puts the same words in a comment in the query:

```
warn: W_SHACL_NOT_TRANSLATED: <https://example.org/PersonShape>: sh:sparql on <https://example.org/name> is not translated: this command does not support that constraint. The query can return nodes that do not conform.
```

These are not translated:

- `sh:sparql`, constraint components that the shapes graph defines for itself, and SHACL 1.2 constraints that are not in the table above, including lists of values for `sh:datatype` or `sh:class`
- a reference to a shape that is not in the same block, or a shape that refers to itself
- a blank node as a member of `sh:in` or as a value of `sh:hasValue`
- a count above 10 inside another constraint, such as `sh:not`, or on a path that can have no steps, such as `sh:zeroOrMorePath`
- `sh:target` and other targets that are not in the table. Here the query misses the nodes that only that target selects, and the warning says that instead.

If a part of a `sh:not`, `sh:or`, or other nested constraint is not translated, the whole of that constraint is left out, because half of it would give a wrong answer.

SHACL 1.2 `sh:values` adds values to a property; it does not test them. The query finds nodes that already have at least one of those values, and there is always a warning. The node expressions `sh:this`, `sh:path`, `sh:nodes`, `sh:filterShape`, `sh:intersection`, `sh:union`, and `sh:distinct` are translated. `sh:limit` and `sh:offset` are not.

**Triplestores differ.** SPARQL leaves some points to the triplestore, such as how it orders dates or text with a language tag, and some triplestores rewrite numbers, so that `1.50` becomes `1.5`. A few do not follow a path with no steps from a `sh:targetNode` that has no triples.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-b, --block-id <id>` | SHACL block to compile (default: first `shacl` or `turtle` block) |
| `--data-block <id>` | Turtle data block whose graph IRI to inject as a `FROM` clause |
| `--from-graph <iri>` | Explicit `FROM` graph IRI (repeatable) |
| `--shape <iri>` | Compile only this named shape IRI (default: all shapes) |
| `--type <type>` | Query type: `select` (default) \| `construct` \| `both` |
| `--insert` | Insert generated SPARQL block(s) into the source DataBook in-place |
| `--prefix <id>` | Block ID prefix for generated blocks (default: `select-` / `construct-`) |
| `-o, --output <file>` | Output file (default: stdout; or in-place DataBook with `--insert`) |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `--dry-run` | Print generated queries without writing |
| `-v, --verbose` | Log shape extraction and block insertion details |
| `-q, --quiet` | Suppress info messages |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Print SELECT queries for all shapes in a DataBook
databook shacl2sparql shapes.databook.md

# Print CONSTRUCT queries for a specific SHACL block
databook shacl2sparql shapes.databook.md -b person-shapes --type construct

# Insert generated queries back into the DataBook
databook shacl2sparql shapes.databook.md --insert

# Generate queries with a FROM clause, {document id}#{block id}, for a data block
databook shacl2sparql shapes.databook.md --data-block primary-graph --insert

# Compile only one shape
databook shacl2sparql shapes.databook.md --insert --shape https://example.org/PersonShape

# Compile a plain Turtle file, output both SELECT and CONSTRUCT
databook shacl2sparql shapes.ttl --type both -o queries.sparql
```

## Related commands

- [`validate`](validate.md) — run SHACL validation (constraint direction)
- [`sparql`](sparql.md) — execute the generated queries against a triplestore
