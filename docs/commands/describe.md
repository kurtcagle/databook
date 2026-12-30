# databook describe

Retrieve resource descriptions by IRI from a SPARQL triplestore (SPARQL DESCRIBE).

## Synopsis

<!-- contract:synopsis -->
```
databook describe [file] [options]
```
<!-- /contract -->

## Description

`describe` issues a SPARQL DESCRIBE query for one or more IRIs and returns what the triplestore says about each resource. The triplestore decides how much that is. Many return a Concise Bounded Description (CBD). By default the result is wrapped in a new DataBook with provenance frontmatter.

Multiple IRIs can be described in a single call by repeating `--iri`.

**Note:** SHACL-guided CONSTRUCT (Phase 2, `--shapes`) is planned but not yet implemented; `--shapes` currently falls back to standard DESCRIBE behaviour. `--symmetric` does not change the query either.

`push` puts each block in a named graph. Many triplestores do not look there unless `--graph` names it.

The optional `file` is a DataBook that the result names as its source. It is not changed.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--iri <iri>` | IRI to describe (required; repeatable) |
| `-s, --server <n>` | Named server from `processors.toml` (use "list" to show all) |
| `-d, --dataset <n>` | Fuseki dataset name on localhost |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `-g, --graph <iri>` | Restrict DESCRIBE to a named graph |
| `--shapes <ref>` | SHACL shapes for guided CONSTRUCT (Phase 2 — not yet implemented) |
| `--symmetric` | Document intent: symmetric CBD (Jena default behaviour) |
| `--wrap` | Wrap result in a DataBook (default: on) |
| `--no-wrap` | Emit raw Turtle/TriG without DataBook wrapping |
| `-f, --format <fmt>` | Output format: `turtle` (default), `trig`, `json-ld` |
| `-o, --output <file>` | Output file (default: stdout) |
| `-a, --auth <credential>` | Auth credential |
| `--dry-run` | Print query without sending |
| `-v, --verbose` | Log request details |
| `-q, --quiet` | Suppress warnings |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Describe a single resource
databook describe -d ggsc --iri https://example.org/ns#Observatory

# Describe multiple resources
databook describe -d ggsc \
  --iri https://example.org/ns#Observatory \
  --iri https://example.org/ns#Station

# Restrict to a specific named graph
databook describe -d ggsc \
  --iri https://example.org/ns#Observatory \
  --graph https://example.org/graphs/geodetic

# Emit raw Turtle
databook describe -d ggsc --iri https://example.org/ns#Observatory --no-wrap

# Write result to a DataBook
databook describe data.databook.md -d ggsc \
  --iri https://example.org/ns#Observatory -o desc.databook.md
```

## Related commands

- [`sparql`](sparql.md) — arbitrary SELECT/CONSTRUCT queries
- [`pull`](pull.md) — fetch named graphs by IRI
