# databook process

Execute a processor-registry DataBook as a directed acyclic graph (DAG) pipeline.

## Synopsis

<!-- contract:synopsis -->
```
databook process [source] [options]
```
<!-- /contract -->

## Description

This command is in the Node.js CLI only.

`process` runs a pipeline declared in a processor-registry DataBook, which `-P` names. The `source` DataBook holds the data. Each stage names a processor by its type: `sparql` (the default), `shacl`, `xslt`, `xquery`, or `sparql-anything`. Stages are executed in dependency order (DAG topological sort).

SPARQL and SHACL stages run in Apache Jena, XSLT and XQuery stages in Saxon. Say where they are in `.databook/processors.toml` or `~/.config/databook/processors.toml`. The entries to copy are in [`processors.default.toml`](../../js/processors.default.toml).

For single-operation SPARQL or SHACL work, use the dedicated `query`, `sparql`, and `validate` commands directly. `process` is intended for multi-stage pipelines with explicit inter-stage dependencies.

Pipeline stages are declared as RDF in a `manifest` or `processor-registry` fenced block using the `build:` vocabulary.

`--params` puts its values where a payload says `<<db:inject>>`. Add `--interpolate` to fill in `{{name}}` as well.

An output file that exists is overwritten, with or without `--force`. `--config` and `--source-block` have no effect yet, and `--set` changes only the `id`.

## Running a document you did not write

A pipeline can do whatever its stages can: read files, call other servers, run a stylesheet that does either. `process` warns about that each time (`W_NOT_CLOSED`, which `--quiet` hides). With `--closed`:

- SPARQL stages run in memory, on their input alone, and need no Jena. Updates and `SERVICE` are refused.
- SHACL, XSLT and XQuery stages still run in Jena or Saxon. Anything in them that could read a file, reach the network or call other code is refused before they start, such as `owl:imports`, `doc()`, `xsl:import` or a document type declaration.
- A stage's payload must be a block of the process DataBook.
- SPARQL Anything stages are refused, because reading files is what they do.

`--closed` checks what a stage says. It is not a sandbox around the program that runs it, so keep Jena and Saxon up to date. In version 2 it has to be asked for.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-P, --process <file>` | Process DataBook declaring the pipeline |
| `--pipeline <id>` | `build:Target` IRI or fragment id to execute |
| `--params <source>` | Parameter source: inline JSON, `.json`/`.yaml` file, or fragment ref |
| `--interpolate` | Enable `{{variable}}` template interpolation in payloads |
| `--source-block <id>` | Use only this source block as input |
| `-C, --config <file>` | Config YAML for output DataBook frontmatter |
| `--set <k=v>` | Frontmatter NVP override (repeatable) |
| `-o, --output <file>` | Output DataBook path (default: `{source-stem}-output.databook.md`) |
| `--force` | Overwrite output if it exists |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `--to <format>` | Convert all output blocks to another format |
| `--closed` | Run nothing that could read other files or use the network, and run SPARQL in memory. For a document you did not write |
| `--dry-run` | Print execution plan without processing |
| `-v, --verbose` | Emit per-stage execution details |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Run a pipeline
databook process source.databook.md -P pipeline.databook.md -o output.databook.md

# Preview the execution plan
databook process source.databook.md -P pipeline.databook.md --dry-run

# Run with parameter injection
databook process source.databook.md -P pipeline.databook.md --params '{"type":"ex:Person"}'
```

## Related commands

- [`query`](query.md) — single SPARQL query on a DataBook's own blocks
- [`sparql`](sparql.md) — single SPARQL query on a triplestore
- [`validate`](validate.md) — single SHACL validation
- [`prompt`](prompt.md) — single LLM call
