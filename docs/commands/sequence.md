# databook sequence

List the passages and blocks of a DataBook stored in HolonBridge, in order.

## Synopsis

<!-- contract:synopsis -->
```
databook sequence [options]
```
<!-- /contract -->

## Description

`sequence` lists the passages and blocks of a stored document in order, each with its IRI, without fetching their content.

The address of HolonBridge comes from `--endpoint`, from a `[bridges.NAME]` entry in `processors.toml` that `--server` names, or from `DATABOOK_BRIDGE_ENDPOINT`. The access token comes from `--auth`, from that entry, or from `DATABOOK_BRIDGE_AUTH`. It is never printed, and `--dry-run` only says whether there is one.

```toml
[bridges.local]
endpoint = "http://localhost:3031"
auth_env = "MY_BRIDGE_TOKEN"   # the name of the variable that has the token
dataset  = "notes"
```

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-g, --graph <iri>` | Graph it is stored in (required) |
| `--doc-iri <iri>` | Which document, when the graph names more than one |
| `-f, --format <fmt>` | Output format: `table` (default), `json` |
| `-s, --server <n>` | Named HolonBridge from the configuration file |
| `-e, --endpoint <url>` | HolonBridge REST address |
| `-d, --dataset <n>` | Dataset to use, when it is not the bridge's default |
| `-a, --auth <credential>` | Access token, better given in `DATABOOK_BRIDGE_AUTH` |
| `-o, --output <file>` | Output file (default: stdout) |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
databook sequence --graph https://example.org/graphs/library --server local

databook sequence --graph https://example.org/graphs/library --server local --format json
```

## Related commands

- [`store`](store.md)
- [`render`](render.md)
