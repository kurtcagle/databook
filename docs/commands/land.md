# databook land

Land a DataBook's data in a graph through HolonBridge, which checks it and returns a receipt.

## Synopsis

<!-- contract:synopsis -->
```
databook land <file> [options]
```
<!-- /contract -->

## Description

`land` sends a DataBook to HolonBridge, which puts the triples of one block in a graph: the first `turtle`, `turtle12` or `json-ld` block that has content and is not marked `printed`, `hidden` or `reference`. To land another block, put it in a DataBook of its own. A `json-ld` block fails here in the current HolonBridge, so [`convert`](convert.md) it to Turtle first. HolonBridge checks that you may write there, and checks the data against the dataset's shapes before it lands anything. The receipt it returns is printed as JSON: the graph (`targetGraph`), how many triples were sent to it (`triplesWritten` of the `ingest` stage), what the check found (`validation`), and under `warnings` any RDF blocks that were left out. An older HolonBridge always gives 0 triples, and says nothing of the check or of the other blocks.

If the header has an `@context` of its own, HolonBridge keeps the header as RDF in a graph apart from the data, and the receipt names it under `packet.headerGraph`. It has what the context says and the [fields that shapes describe](../header-fields.md), such as the process stamp. An older HolonBridge has only the first.

[`push`](push.md) writes straight to a triplestore and checks neither.

Without `--graph`, the graph is the one in the header's `graph.named_graph`. Data is merged with what the graph holds, unless `--replace` is given.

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
| `-g, --graph <iri>` | Target graph (default: `graph.named_graph` in the header) |
| `--shapes-graph <iri>` | Validate against this shapes graph instead of the dataset's own |
| `--replace` | Replace what the graph holds (default: merge into it) |
| `--pipeline <n>` | Pipeline to run once the data has landed |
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
# Land the data, checked against the dataset's shapes
databook land people.databook.md --server local

# Replace what the graph holds, and check against other shapes
databook land people.databook.md --graph https://example.org/graphs/people \
  --replace --shapes-graph https://example.org/shapes/people --server local
```

## Related commands

- [`push`](push.md): straight to a triplestore
- [`store`](store.md): keep the document and not only its data
- [`from-markdown`](from-markdown.md): what `ingest` used to mean here
