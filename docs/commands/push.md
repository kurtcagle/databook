# databook push

Transfer RDF blocks from a DataBook to a SPARQL-compatible triplestore using the SPARQL 1.1 Graph Store Protocol (GSP).

## Synopsis

<!-- contract:synopsis -->
```
databook push <file> [options]
```
<!-- /contract -->

## Description

`push` uploads each RDF block in the DataBook (Turtle, TriG, JSON-LD, and SHACL) to the triplestore as a graph of its own, and runs each SPARQL Update block. By default it uses GSP PUT (replace); `--merge` switches to GSP POST (merge/accumulate). A block shown as a sample inside a longer fence is skipped with a warning, unless `--block-id` names it.

**Named graph assignment** (priority order):
1. Explicit `--graph <iri>` — only valid when a single block is being pushed
2. The block's own `databook:graph` annotation, if it is a full IRI
3. `graph.named_graph` in frontmatter — only used when a single block is being pushed
4. `named_graph` under `[default_endpoint]` in `.databook/processors.toml` or `~/.config/databook/processors.toml`
5. `{document id}#{block id}`
6. Default graph (`?default`) — when the block or the document has no id

Blocks whose annotations name the same graph are put in it together: the first replaces what is there, and the rest are added. If two blocks would go to the same graph for any other reason, `push` stops before it sends anything, because the second would replace the first. Give each block an id, or use `--merge`.

Versions before 2 did not read `databook:graph`. [What to do about data they pushed](../migrating-to-2.md#push-follows-databookgraph).

**Frontmatter metadata graph:** unless suppressed with `--no-meta`, a serialisation of the frontmatter is pushed to `{document.id}#meta` as a provenance record. It also notes the graph of each block that has a `databook:graph` annotation, so that `delete` and `pull` can find it from the document's IRI. Fields that a profile or the DataBook's own shapes describe are in it too, and so are those that the header's own `@context` names. A warning names those that neither does. [Header fields as RDF](../header-fields.md) has the details.

If the document has no `id`, there is no `#meta` graph and no index record. A failure to write this graph is only a warning.

**SPARQL Update blocks** are sent to the update endpoint rather than via GSP, and do not receive a named graph assignment. They do count as blocks for the "single block" rules above.

**What it says:** when it's done, `push` writes one line to stderr, and nothing to stdout:

```
pushed to http://localhost:3030/ds/data: 2 blocks in 2 graphs, the header in https://example.org/databooks/people-v1#meta
```

A graph is named there if it's the only one. `--verbose` lists them all. A SPARQL query with no `GRAPH` or `FROM` doesn't look in named graphs unless the triplestore is set up to do that.

**Index record:** when every block has been sent, `push` also records the DataBook in the dataset's index graph, `urn:{dataset}:databook:index#graph`, which [`list`](list.md) reads. The record names a graph only if this push wrote it.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-s, --server <n>` | Named server from `processors.toml` (use "list" to show all) |
| `-d, --dataset <n>` | Fuseki dataset name on localhost (shorthand for `--endpoint` http://localhost:3030/<n>/sparql) |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `--gsp-endpoint <url>` | Explicit GSP (data) endpoint URL. Needed only for stores other than Fuseki, GraphDB and RDF4J; `push` stops if it cannot work the address out |
| `-b, --block-id <id>` | Push only this block (repeatable) |
| `-g, --graph <iri>` | Override named graph IRI (single-block only) |
| `--meta` | Push frontmatter as `#meta` graph (default: on) |
| `--no-meta` | Suppress frontmatter meta graph push |
| `--fetch-profiles` | For the `#meta` graph: also read `profiles[]` that are not bundled, from their addresses |
| `--merge` | Use GSP POST (merge) instead of PUT (replace) |
| `-a, --auth <credential>` | Auth credential (Basic/Bearer or bare base64) |
| `--dry-run` | Print requests without sending them |
| `-v, --verbose` | Log per-block status |
| `-q, --quiet` | Leave out the line that says what was pushed |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Some blocks could not be sent |
| `2` | Usage error, or no block could be sent |
| `3` | Access refused (401 or 403) |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Empty `--graph` guard

Passing `--graph ""` exits immediately with an error. It does not mean the default graph. Leave `--graph` out to have the graph chosen by the rules above.

## Examples

```bash
# Push all blocks to a local Fuseki dataset
databook push onto.databook.md -d ds

# Push to a GraphDB repository
databook push ontology.databook.md -e http://localhost:7200/repositories/MyRepo

# Push to an explicit endpoint, dry-run first
databook push onto.databook.md -e http://localhost:3030/ds/sparql --dry-run

# Push a single block to a specific named graph
databook push onto.databook.md -b primary-block -g https://example.org/graphs/primary

# Push two specific blocks
databook push onto.databook.md -b data-graph -b shapes-graph -d ds

# Push with authentication
DATABOOK_FUSEKI_AUTH="Basic YWRtaW46cGFzc3dvcmQ=" databook push onto.databook.md -e http://host/ds/sparql

# Push and merge (accumulate) rather than replace
databook push onto.databook.md -d ds --merge

# Push without the meta graph
databook push onto.databook.md -d ds --no-meta
```

## Related commands

- [`pull`](pull.md) — retrieve data back from a triplestore
- [`clear`](clear.md) — delete named graphs from a triplestore
- [`sparql-update`](sparql-update.md) — execute SPARQL INSERT/DELETE updates
