# databook create

Wrap one or more data files into a new DataBook document with auto-generated YAML frontmatter, typed fenced blocks, graph statistics, and a provenance process stamp.

## Synopsis

<!-- contract:synopsis -->
```
databook create [inputs...] [options]
```
<!-- /contract -->

## Description

`create` is the primary entry point for building a DataBook from raw data. It accepts one or more input files (Turtle, SHACL, SPARQL, JSON-LD, TriG, JSON, YAML, CSV, XML, XSLT, prompt files, or existing DataBooks), infers the fence label from each file extension, counts triples for Turtle, SHACL and TriG blocks (not for JSON-LD), and emits a well-formed `.databook.md` document.

If two inputs give a block the same id, `create` stops with `E_DUPLICATE_ID`. Give one of them another id, with `block_id` in a `--config` file or by editing the DataBook it comes from.

From an existing DataBook, `create` takes every named block. To take only one, save it with [`extract`](extract.md) first: a reference such as `file.databook.md#block-id` does not work here.

A databook with just a data input file will use the name of that input as the base name for the output file, unless otherwise specified. With no input files, `--body` or `--body-file` is needed, and the result goes to stdout unless `-o` or `--filepath` names a file.

`--set` only changes keys that are there already, either generated or from the config. It cannot add a key.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-C, --config <file>` | Config YAML supplying metabindings, per-input annotations, and optional template path |
| `--set <k=v>` | Frontmatter key and value (repeatable; dot-path notation) |
| `--template <file>` | Markdown prose template to wrap the generated content |
| `--format <blocktype>` | Global format fallback for inputs where the extension is ambiguous |
| `-o, --output <file>` | Output path (default: `{stem}.databook.md`; use `-` for stdout) |
| `--filepath <path>` | Logical path for the DataBook, such as `reports/2026/kenya`. Sets frontmatter `path`; its last segment names the output file when `-o` is not given |
| `--id <iri>` | Document id, used as the subject IRI when the DataBook is pushed (default: generated under `https://w3id.org/databook/`) |
| `--description <text>` | Frontmatter `description`, which also opens the body |
| `--title <text>` | DataBook title and `#` heading. Defaults to one made from the file path or output name |
| `--body <text>` | Prose for the overview section. With no input files, makes a DataBook with no blocks |
| `--body-file <path>` | Read that prose from a file instead of `--body` |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `--force` | Overwrite output file if it already exists |
| `--dry-run` | Print the resolved input plan without producing output |
| `--no-infer` | Require explicit role annotation for all inputs (suppress auto-detection) |
| `--registry <file>` | Additional plugin registry DataBook (repeatable) |
| `-v, --verbose` | Emit per-input handler resolution details |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Template resolution

Templates are resolved in this order:
1. `--template` flag
2. `template:` field in config YAML
3. Built-in minimal template

A template path in the config is read from the folder you run the command in. The paths under `inputs:` are read from the folder that the config is in.

## Extension → fence label mapping

| Extension | Label |
|---|---|
| `.ttl`, `.turtle` | `turtle` |
| `.ttl12` | `turtle12` |
| `.trig` | `trig` |
| `.shacl`, `.shacl.ttl`, `.shapes.ttl` | `shacl` |
| `.sparql`, `.rq` | `sparql` |
| `.ru`, `.su` | `sparql-update` |
| `.jsonld`, `.json-ld` | `json-ld` |
| `.json` | `json` |
| `.yaml`, `.yml` | `yaml` |
| `.csv`, `.tsv` | `csv` |
| `.xml` | `xml` |
| `.xsl`, `.xslt` | `xslt` |
| `.xq`, `.xquery` | `xquery` |
| `.txt` | `text` |
| `.prompt` | `prompt` |
| `.md`, `.databook.md` | (existing DataBook — blocks extracted) |

For any other extension, such as `.nt`, name the label with `--format`.

## Examples

```bash
# Wrap a single Turtle file
databook create ontology.ttl

# Name and describe it
databook create papers.ttl \
  --id https://example.org/databooks/papers-v1 \
  --title "Papers" --description "Submitted papers." \
  -o papers.databook.md

# Wrap multiple files with a config
databook create ontology.ttl shapes.shacl.ttl -C project.yaml -o output.databook.md

# Override frontmatter fields (author.name has to be in the config)
databook create ontology.ttl -C project.yaml --set version=2.0.0 --set author.name="Alice"

# Build from a config only (all inputs declared in config)
databook create -C pipeline/stage1.yaml -o output/stage1.databook.md

# Preview without writing
databook create ontology.ttl shapes.ttl --dry-run --verbose

# Assemble all blocks from multiple existing DataBooks (block ids must differ)
databook create onto.databook.md shapes.databook.md -o combined.databook.md
```

## Related commands

- [`insert`](insert.md) — add blocks to an existing DataBook
- [`from-markdown`](from-markdown.md) — convert a plain Markdown document to a DataBook
- [`head`](head.md) — inspect or patch frontmatter
