# databook pull

Retrieve RDF content from a SPARQL-compatible triplestore into a DataBook.

## Synopsis

<!-- contract:synopsis -->
```
databook pull [file] [options]
```
<!-- /contract -->

## Description

`pull` reads from a triplestore and delivers the result either to stdout, a new file, or in-place into a block of an existing DataBook. It operates in four modes:

| Mode | Trigger | Protocol |
|---|---|---|
| **Named graph fetch** | Default | GSP GET |
| **Embedded query** | `-i / --id <id>` | SPARQL query POST |
| **External query** | `-Q / --query <file>` | SPARQL query POST |
| **Recovery** | `--databook-id <iri>` | SPARQL query POST, then GSP GET |

Every mode except recovery needs a source DataBook, even with `--query`.

**Which graph is fetched** (priority order):
1. Each `--graph <iri>`
2. `graph.named_graph` in frontmatter
3. `named_graph` under `[default_endpoint]` in `.databook/processors.toml` or `~/.config/databook/processors.toml`
4. For the first block that has an id, the graph in its `databook:graph` annotation, or else `{document id}#{block id}`. Other blocks are not fetched

**Recovery** builds a DataBook from the graphs whose names start with `{databook id}#`, and those that its `#meta` graph gives for a block. It brings back the RDF blocks and the title, version, and date. It does not bring back prose, queries, or a block that was pushed to `graph.named_graph` or with `--graph`. The result goes to a new file named after the IRI. If that file exists, the Node.js CLI overwrites it and the Python CLI stops. Use `--output` to choose the file, or `-o -` for stdout.

The result can be wrapped in a new DataBook with full provenance frontmatter (`--wrap`, default) or emitted as raw content (`--no-wrap`).

Turtle that says something only RDF 1.2 can, such as a triple term, gets the label `turtle12`, and the header's `graph.rdf_version` is then `1.2`. Other Turtle keeps the label `turtle`. `sparql` and `describe` do the same.

`--replace-block` enables in-place block replacement: the result takes the place of a specific block of the source DataBook. It requires `--output`. Name the source file there to change it in place.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-s, --server <n>` | Named server from `processors.toml` (use "list" to show all) |
| `-d, --dataset <n>` | Fuseki dataset name on localhost (shorthand for `--endpoint` http://localhost:3030/<n>/sparql) |
| `-e, --endpoint <url>` | SPARQL query endpoint URL |
| `-g, --graph <iri>` | Named graph IRI to fetch (repeatable) |
| `-i, --id <id>` | `databook:id` of an embedded SPARQL block to execute |
| `-Q, --query <file>` | Path to external `.sparql`/`.rq` query file |
| `--replace-block <id>` | Block to replace with pull results (requires `--output`) |
| `--databook-id <iri>` | Recover all blocks of the DataBook with this IRI. No source file is needed |
| `--infer` | Use inference-enabled endpoint |
| `-f, --format <fmt>` | Output format: `turtle`, `trig`, `json`, `csv`, `tsv` |
| `--stats` | Recompute `graph.triple_count` and `graph.subjects` after pull |
| `--wrap` | Wrap result in a new DataBook with provenance (default: on) |
| `--no-wrap` | Emit raw content without DataBook wrapping |
| `-o, --output <file>` | Output file (for raw output or in-place replacement) |
| `-a, --auth <credential>` | Auth credential |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `--dry-run` | Print requests without sending |
| `-v, --verbose` | Log endpoint, query, status, result size |
<!-- /contract -->

> **Note:** `--infer` has no effect yet.

> **Note:** Options were renamed in v1.2.0: `--fragment` → `-i/--id`; `--out` → `--output`; `--block-id` → `--replace-block`.

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Fetch a named graph
databook pull sensors.databook.md -d ds --graph https://example.org/sensors

# Execute an embedded SPARQL block and replace a block in-place
databook pull sensors.databook.md -e http://host/sparql \
  -i sensor-construct --replace-block sensor-graph --stats -o sensors.databook.md

# Execute an external query, output raw Turtle
databook pull onto.databook.md -e http://host/sparql -Q queries/extract.sparql --no-wrap -o result.ttl

# Fetch without DataBook wrapping
databook pull sensors.databook.md -d ds --graph https://example.org/sensors --no-wrap

# Recover a DataBook from the triplestore, without the source file
databook pull --databook-id https://example.org/databooks/sensors-v1 -d sensors -o recovered.databook.md
```

## Related commands

- [`push`](push.md) — transfer data to a triplestore
- [`sparql`](sparql.md) — execute queries without in-place replacement
- [`describe`](describe.md) — retrieve individual resource descriptions
