# databook list

List the DataBooks that have been pushed to a triplestore.

## Synopsis

<!-- contract:synopsis -->
```
databook list [options]
```
<!-- /contract -->

## Description

`list` reads the dataset's index graph, which `push` keeps up to date. If a DataBook is missing from the index, use `--index-graph none` to look through the `#meta` graphs instead. That finds only DataBooks pushed since the terms in the `#meta` graph changed in September 2026, and it ignores `--path`. To put older ones, or any that are missing, in the index, run [`index --rebuild`](index.md).

It doesn't look at local files. To see the blocks in a file, use [`extract --list`](extract.md).

| Format | Output |
|---|---|
| `table` | Aligned columns: id, title, version, path, when it was pushed. With `--index-graph none` there is no path |
| `json` | An array with full IRIs, for scripts |
| `turtle` | The catalogue as RDF: title, version, date, and path |
| `sparql` | The query itself, without running it |

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-s, --server <n>` | Named server from `processors.toml` (use "list" to show all) |
| `-d, --dataset <n>` | Fuseki dataset name on localhost |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `--index-graph <iri>` | Index graph IRI (default: derived from dataset; "none" uses legacy `#meta` scan) |
| `--path <prefix>` | Filter to DataBooks under this folder path prefix |
| `--tree` | Display results as a path tree |
| `-f, --format <fmt>` | Output format: table (default), json, turtle, sparql |
| `-a, --auth <credential>` | Auth credential (Basic/Bearer or bare base64) |
| `-v, --verbose` | Show full IRI when truncated in table |
| `-q, --quiet` | Suppress count summary line |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# What is in a local Fuseki dataset
databook list -d ds

# As a tree, under one path
databook list -d ds --path reports --tree

# The id of the first DataBook
databook list -e http://localhost:3030/ds/sparql -f json | jq -r '.[0].id'
```

## Related commands

- [`push`](push.md) — send a DataBook and record it in the index
- [`pull`](pull.md) — recover one with `--databook-id`
- [`index`](index.md) — repair or rebuild the index (Node.js CLI only)
