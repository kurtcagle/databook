# databook head

Read frontmatter and block metadata from a DataBook, or patch frontmatter fields in-place.

## Synopsis

<!-- contract:synopsis -->
```
databook head [input] [options]
```
<!-- /contract -->

## Description

In **read mode** (default), `head` extracts and serialises the frontmatter and block inventory of a DataBook, useful for inspecting a document without opening it.

In **update mode** (triggered by `--set`, `--json`, `--yaml`, or `--file`), `head` performs a deep-merge patch of the frontmatter and rewrites the document. Use `--replace` for a full replacement instead of a merge.

`input` accepts a file path. In read mode it can also be `-`, or be left out, to read stdin. Read mode prints to stdout unless `-o` names a file. Update mode needs a file path, and overwrites that file unless `-o` names another.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--block-id <id>` | Read mode: return metadata for a specific block only |
| `-f, --format <fmt>` | Read mode: output format: `json` (default), `yaml`, `xml`, `turtle` |
| `--set <key=value>` | Update mode: set a frontmatter key (dot-path notation; repeatable). Supports `@now` and `@today` tokens |
| `--json <string>` | Update mode: inline JSON patch object |
| `--yaml <string>` | Update mode: inline YAML patch object |
| `--file <path>` | Update mode: path to a `.json` or `.yaml` patch file |
| `--replace` | Update mode: replace entire frontmatter (default: deep merge) |
| `--dry-run` | Update mode: print resulting document to stdout without writing |
| `-o, --output <file>` | Output file (read: default stdout; update: default overwrites input) |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-q, --quiet` | Suppress warnings and info messages |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Read frontmatter as JSON (default)
databook head onto.databook.md

# Read as Turtle
databook head onto.databook.md --format turtle

# Read metadata for a specific block
databook head onto.databook.md --block-id primary-graph --format yaml

# Update a single field
databook head onto.databook.md --set version=2.0.0

# Update multiple fields
databook head onto.databook.md --set modified=@now --set version=2.0.0

# Update a nested field (dot-path)
databook head onto.databook.md --set graph.triple_count=47

# Patch with inline JSON
databook head onto.databook.md --json '{"license":"CC-BY-4.0"}'

# Patch from a YAML file, preview without writing
databook head onto.databook.md --file patch.yaml --dry-run

# Patch and write to a new file
databook head onto.databook.md --set version=2.0.0 -o updated.databook.md

# Read from stdin
cat onto.databook.md | databook head --format json
```

## Token expansion

`@now` expands to an ISO 8601 timestamp at the time of execution.  
`@today` expands to `YYYY-MM-DD`.  
`true`, `false`, `null` and numbers are written as such, so `--set version=1.0` gives the number `1`. For text that looks like a number, use `--json '{"version":"1.0"}'`.

## Related commands

- [`extract`](extract.md) — emit raw block content
- [`insert`](insert.md) — add blocks to a DataBook
- [`create`](create.md) — create a DataBook from data files
