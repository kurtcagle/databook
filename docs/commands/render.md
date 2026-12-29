# databook render

Write out a DataBook stored in HolonBridge.

## Synopsis

<!-- contract:synopsis -->
```
databook render [options]
```
<!-- /contract -->

## Description

`render` writes a document that [`store`](store.md) keeps in HolonBridge back out as a `.databook.md`, in canonical form. If the graph holds several documents, name one with `--doc-iri`.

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
| `-s, --server <n>` | Named HolonBridge from the configuration file |
| `-e, --endpoint <url>` | HolonBridge REST address |
| `-d, --dataset <n>` | Dataset to use, when it is not the bridge's default |
| `-a, --auth <credential>` | Access token, better given in `DATABOOK_BRIDGE_AUTH` |
| `-o, --output <file>` | Output file (default: stdout) |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# To a file
databook render --graph https://example.org/graphs/library \
  --doc-iri https://example.org/databooks/notes --server local -o notes.databook.md

# To the terminal
databook render --graph https://example.org/graphs/library --server local
```

## Related commands

- [`store`](store.md)
- [`from-rdf`](from-rdf.md): the same from a file of RDF
