# databook clear

Remove named graphs from a triplestore via GSP DELETE, or drop all graphs in a dataset.

## Synopsis

<!-- contract:synopsis -->
```
databook clear [file] [options]
```
<!-- /contract -->

## Description

`clear` deletes named graphs from a triplestore. When a DataBook file is provided, it deletes the graphs that [`push`](push.md) puts the file's RDF blocks in, and the `#meta` graph. It also deletes `{document id}#{block id}` for each of them, where a block pushed by itself or by an earlier version may be. Alternatively, specify a graph IRI directly with `--graph`, and only that graph is deleted.

With `--block-id`, it does this for that block only and leaves the `#meta` graph.

Some graphs can hold data from other documents: the default graph, where a block with no id goes, and the graph named in the configuration file. `clear` leaves those and warns with `W_SHARED_GRAPH`. Use `--graph` to delete the configured graph, or run the update `CLEAR DEFAULT` with [`sparql-update`](sparql-update.md) to empty the default one. `clear` does not know about a graph that was given with `push --graph`. It also leaves the record in the index graph, so [`list`](list.md) still shows the DataBook. Use [`delete`](delete.md) to remove the record too.

`--all` issues a `DROP ALL` SPARQL Update, which removes everything in the dataset, the default graph included. This operation is destructive and prompts for confirmation unless `--force` is also given.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-s, --server <n>` | Named server from `processors.toml` (use "list" to show all) |
| `-d, --dataset <n>` | Fuseki dataset name on localhost (shorthand for `--endpoint` http://localhost:3030/<n>/sparql) |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `--gsp-endpoint <url>` | Explicit GSP (data) endpoint URL |
| `-g, --graph <iri>` | Explicit named graph IRI to delete (no DataBook required) |
| `-b, --block-id <id>` | Clear only this block's named graph |
| `--meta` | Also clear the `#meta` graph (default: on when file is given) |
| `--no-meta` | Suppress `#meta` graph deletion |
| `--all` | `DROP ALL` graphs in the dataset (destructive — prompts for confirmation) |
| `--force` | Skip confirmation when used with `--all` |
| `-a, --auth <credential>` | Auth credential (Basic/Bearer or bare base64) |
| `--dry-run` | Print DELETE requests without sending them |
| `-v, --verbose` | Log per-graph status |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Some graphs could not be cleared |
| `2` | Usage error, or no graph could be cleared |
| `3` | `--all` failed, or access was refused |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# Clear all graphs associated with a DataBook
databook clear onto.databook.md -d ds

# Clear a specific named graph by IRI (no DataBook needed)
databook clear -d ds --graph https://example.org/graphs/primary

# Clear all graphs in the dataset (with confirmation)
databook clear -d ds --all

# Clear all graphs, skip confirmation prompt
databook clear -d ds --all --force

# Preview without sending
databook clear onto.databook.md -d ds --dry-run --verbose
```

## Related commands

- [`push`](push.md) — upload graphs (inverse of clear)
- [`delete`](delete.md) — remove a DataBook's graphs and its index record
- [`sparql-update`](sparql-update.md) — fine-grained DELETE WHERE operations
