# databook index

Show, repair or rebuild the index graph that `list` reads.

## Synopsis

<!-- contract:synopsis -->
```
databook index [options]
```
<!-- /contract -->

## Description

This command is in the Node.js CLI only.

`push` adds a record to the dataset's index graph and `delete` removes it. The two can drift apart when graphs are changed by other means. Give one of:

| Option | Effect |
|---|---|
| `--show` | Print the index graph, as [`list`](list.md) does |
| `--repair` | Remove records whose graph no longer exists. It checks only DataBooks that have `graph.named_graph` in their frontmatter |
| `--rebuild` | Write the index again from the `#meta` graphs. Use it once for a dataset filled before the index existed. It reads only `#meta` graphs in the form used up to August 2026. To index a newer DataBook again, `push` it again |

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-s, --server <n>` | Named server from `processors.toml` |
| `-d, --dataset <n>` | Fuseki dataset name on localhost |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `--index-graph <iri>` | Index graph IRI (default: derived from dataset) |
| `--repair` | Remove stale index records whose named graphs no longer exist |
| `--rebuild` | Rebuild index from existing `#meta` graphs (migration) |
| `--show` | Print the index graph (alias for list `--index-graph`) |
| `-a, --auth <credential>` | Auth credential (Basic/Bearer or bare base64) |
| `--dry-run` | Print operations without executing |
| `-v, --verbose` | Verbose output |
| `-q, --quiet` | Suppress summary |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Print the index
databook index -d ds --show

# See which records a repair would remove
databook index -d ds --repair --dry-run

# Build an index for an older dataset
databook index -d ds --rebuild
```

## Related commands

- [`list`](list.md) — list the DataBooks in a triplestore
- [`push`](push.md) — send a DataBook and record it in the index
