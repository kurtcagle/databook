# databook delete

Delete a DataBook's graphs and its index record from a triplestore.

## Synopsis

<!-- contract:synopsis -->
```
databook delete [file] [options]
```
<!-- /contract -->

## Description

`delete` takes a local file, whose `id` says which DataBook to remove, or an IRI with `--databook-id`. It drops each block's named graph, the `#meta` graph and the record in the index graph. The local file is not touched.

There is no undo. `--dry-run` prints what would be dropped.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-s, --server <n>` | Named server from `processors.toml` |
| `-d, --dataset <n>` | Fuseki dataset name on localhost |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `--databook-id <iri>` | DataBook IRI (no source file needed) |
| `--index-graph <iri>` | Index graph IRI ("none" to skip index removal) |
| `--no-meta` | Skip deleting the `#meta` graph |
| `-a, --auth <credential>` | Auth credential (Basic/Bearer or bare base64) |
| `--dry-run` | Print operations without executing |
| `-v, --verbose` | Verbose output |
| `-q, --quiet` | Suppress summary |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | One or more graphs could not be deleted |
| `2` | Usage or configuration error: bad arguments, a missing file, no such block |
| `3` | Access refused (401 or 403) |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# See what would go
databook delete papers.databook.md -d ds --dry-run

# Delete by IRI, without the file
databook delete --databook-id https://example.org/databooks/papers-v1 -d ds

# Keep the frontmatter graph
databook delete papers.databook.md -d ds --no-meta
```

## Related commands

- [`clear`](clear.md) — drop chosen graphs, or all of them
- [`list`](list.md) — see which DataBooks a triplestore holds
