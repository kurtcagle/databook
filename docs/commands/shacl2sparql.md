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

`shacl2sparql` reads a SHACL shapes graph (from a DataBook block or a plain `.ttl`/`.shacl` file) and compiles each `sh:NodeShape` into a SPARQL query that retrieves focus nodes satisfying that shape. A DataBook's file name must end in `.databook.md`.

This reflects a key insight: a SHACL `sh:NodeShape` targeting a class with `sh:property` constraints is simultaneously a retrieval specification. The constraint graph and the retrieval graph are duals. `shacl2sparql` makes this relationship explicit and executable.

**SELECT queries** return the focus nodes that match the shape.  
**CONSTRUCT queries** return the triples that have those focus nodes as their subject.

The result is close to SHACL validation but not the same. Use [`validate`](validate.md) to check data. The main differences:

- A node with no value for a property is usually left out, even where SHACL would pass it. For example, `sh:maxCount 1` finds only nodes with exactly one value.
- One value that meets a constraint is enough. SHACL wants every value to meet it.
- When a property has `sh:minCount` or `sh:maxCount`, its `sh:hasValue`, `sh:node`, `sh:values`, and logical constraints are not used.
- A shape with several targets finds only nodes that match all of them.

Use `--insert` to write the generated SPARQL blocks back into the source DataBook in-place. A block whose id is already there is not replaced.

## SHACL 1.2 support

| Construct | SPARQL translation |
|---|---|
| `sh:targetClass` | `rdf:type/rdfs:subClassOf* C` |
| `sh:targetNode` | `VALUES` |
| `sh:targetSubjectsOf` / `sh:targetObjectsOf` | triple pattern |
| `sh:path` (all variants) | SPARQL property path |
| `sh:minCount` / `sh:maxCount` | Subquery + `HAVING (COUNT(...))` |
| `sh:datatype` / `sh:class` / `sh:nodeKind` | `FILTER` / type path |
| `sh:minInclusive` / `sh:maxInclusive` etc. | `FILTER` |
| `sh:pattern` / `sh:flags` | `FILTER(REGEX(...))` |
| `sh:in` | `FILTER(IN(...))` |
| `sh:hasValue` | direct triple pattern |
| `sh:not` | `FILTER NOT EXISTS { ... }` |
| `sh:and` | inline join |
| `sh:or` | `UNION` |
| `sh:xone` | comment (cannot be faithfully compiled) |
| `sh:node` (nested shape) | inlined constraint patterns, on a property only |
| `sh:values` + Node Expressions | `sh:this`, `sh:path`, `sh:filterShape`, `sh:intersection`, `sh:union`, `sh:distinct`, `sh:limit`, `sh:offset` |

**Note:** `sh:maxCount` uses a subquery + `HAVING`. `sh:xone` emits a `#` comment and requires manual review. In `sh:not`, `sh:and`, `sh:or`, and `sh:node`, refer to a shape by its IRI. A shape written in place, in square brackets, is not compiled.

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
