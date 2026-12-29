# databook extract

Emit raw block content to stdout or a file.

## Synopsis

<!-- contract:synopsis -->
```
databook extract [input] [options]
```
<!-- /contract -->

## Description

`extract` retrieves the raw content of a named block from a DataBook, without wrapping or metadata. It is useful for feeding a block's content into another tool, writing it to a standalone file, or inspecting it directly.

Blocks are addressed by id using either the `--block-id` flag or the `#fragment` shorthand in the input path: `file.databook.md#my-block`.

Use `--list` to enumerate all named blocks without extracting content.

The lines that `--with-metadata` adds are not valid Turtle or SPARQL, so leave it out when another tool reads the output. It works with `--to` only if `--fence` is there too.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-b, --block-id <id>` | Block to extract (overridden by `#fragment` syntax in input path) |
| `-o, --output <path>` | Output file. Use `"."` to auto-name from block-id + label extension |
| `--with-metadata` | Include `<!-- databook:* -->` annotation comment lines in output |
| `--fence` | Wrap output in fence markers, with the block id above them, ready to paste into a DataBook |
| `--type` | Print the block's Content-Type to stderr |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `--to <format>` | Convert extracted content to another format before output |
| `--list` | List all named block ids and labels, then exit |
| `-q, --quiet` | Suppress info messages to stderr |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Extract to stdout (pipe to Apache Jena riot)
databook extract source.databook.md#primary-graph | riot --syntax=turtle -

# Extract to a named file
databook extract source.databook.md --block-id primary-graph -o graph.ttl

# Auto-name the output file from block-id and label extension
databook extract source.databook.md --block-id primary-graph -o .

# List all named blocks
databook extract source.databook.md --list

# Extract with metadata annotations preserved
databook extract source.databook.md#primary-graph --with-metadata

# Extract and convert in one step
databook extract source.databook.md#primary-graph --to json-ld -o graph.jsonld
```

## Related commands

- [`head`](head.md) — inspect frontmatter and block metadata
- [`convert`](convert.md) — convert between formats
- [`insert`](insert.md) — add blocks to a DataBook
