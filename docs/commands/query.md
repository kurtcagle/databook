# databook query

Run a SPARQL query on a DataBook's own data, with no server.

## Synopsis

<!-- contract:synopsis -->
```
databook query <source> [options]
```
<!-- /contract -->

## Description

`query` runs SPARQL on the data inside a DataBook. It loads the document's RDF blocks into memory, so no server is needed. [`sparql`](sparql.md) is the command for a query against a triplestore.

Each RDF block is in a named graph: the one in its `databook:graph` annotation, or else the document's IRI, `#` and the block's id. A query with no `FROM` sees all the blocks together. Blocks marked `printed`, `hidden` or `reference` are left out unless `--block-id` names them. Blocks labelled `manifest`, `transformer-library` or `processor-registry` are not loaded.

RDF 1.2 and SPARQL 1.2, with triple terms and reifiers, work.

The query can't change the file, and it can't reach the network. Updates and queries with `SERVICE` are refused, and `FROM` only chooses among the graphs that are loaded. A block that does not parse stops the command, because an answer from half the data could be wrong.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-i, --id <id>` | Embedded `sparql` block to run (or use `source#id`) |
| `-Q, --query <file>` | External `.sparql` or `.rq` query file |
| `-b, --block-id <id>` | Load only this RDF block (default: every RDF block that is not a sample) |
| `-f, --format <fmt>` | Output format: `json`, `csv`, `tsv`, `markdown`, `turtle` |
| `--wrap` | Wrap the result in a DataBook |
| `-o, --output <file>` | Output file (default: stdout) |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | The query is not valid, or a block does not parse |
| `2` | Usage error, an update, or a query that calls another server with `SERVICE` |
| `3` | Access refused (401 or 403) |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# Run a query that is in the document
databook query notes.databook.md#who-lives-where

# Run one from a file, as a table
databook query notes.databook.md --query places.rq --format markdown

# Use only two of the blocks
databook query notes.databook.md --query places.rq --block-id people --block-id places

# Keep the answer as a DataBook, with its provenance
databook query notes.databook.md#who-lives-where --wrap -o answer.databook.md
```

## Related commands

- [`sparql`](sparql.md): the same against a triplestore
- [`shacl2sparql`](shacl2sparql.md): make queries from shapes
