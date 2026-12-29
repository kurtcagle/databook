# databook store

Store a whole DataBook in HolonBridge, replacing its earlier version.

## Synopsis

<!-- contract:synopsis -->
```
databook store <file> [options]
```
<!-- /contract -->

## Description

`store` keeps the whole document in HolonBridge as RDF: header, prose and blocks, in order. [`render`](render.md) gives it back. A document that is already stored under the same IRI is replaced.

This is not [`push`](push.md), which sends only the triples in the RDF blocks, straight to a triplestore. It is not [`land`](land.md) either, which puts those triples in a graph through HolonBridge.

Some versions of HolonBridge read only the current form, so a document in an older form is sent in the current one. The file is not changed.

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
| `-g, --graph <iri>` | Graph to store it in. The graph can hold nothing else (required) |
| `--doc-iri <iri>` | Document IRI (default: the frontmatter `id`) |
| `-s, --server <n>` | Named HolonBridge from the configuration file |
| `-e, --endpoint <url>` | HolonBridge REST address |
| `-d, --dataset <n>` | Dataset to use, when it is not the bridge's default |
| `-a, --auth <credential>` | Access token, better given in `DATABOOK_BRIDGE_AUTH` |
| `--dry-run` | Print the request without sending it |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Store a document
databook store notes.databook.md --graph https://example.org/graphs/library --server local

# See what would be sent
databook store notes.databook.md --graph https://example.org/graphs/library --server local --dry-run
```

## Related commands

- [`render`](render.md): write a stored document out
- [`sequence`](sequence.md): list what is in one
- [`land`](land.md): put the data in a graph
