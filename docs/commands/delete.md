# databook delete

Delete a DataBook's graphs and its index record from a triplestore.

## Synopsis

<!-- contract:synopsis -->
```
databook delete [file] [options]
```
<!-- /contract -->

## Description

`delete` takes a local file, whose `id` says which DataBook to remove, or an IRI with `--databook-id`. It drops the graphs, the `#meta` graph and the record in the index graph. The local file is not touched.

- With a file, the graphs are those that [`push`](push.md) puts its blocks in, `{document id}#{block id}` for each RDF block that has an id, and `graph.named_graph` from the frontmatter.
- With `--databook-id`, they are the graphs in the triplestore whose names start with `{databook id}#`, and those that its `#meta` graph gives for a block.

Data in any other graph stays, for example after `push --graph`. So does data in the default graph or the graph named in the configuration file, which other documents may share. With a file, a warning says so (`W_SHARED_GRAPH`). With `--databook-id`, a graph named by `graph.named_graph` stays too. Use [`clear --graph`](clear.md) to delete such a graph.

There is no undo. `--dry-run` prints what would be dropped. With `--databook-id` it still asks the triplestore for its graphs.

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
