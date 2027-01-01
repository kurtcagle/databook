# databook validate

Run SHACL validation against RDF blocks in a DataBook.

## Synopsis

<!-- contract:synopsis -->
```
databook validate <source> [options]
```
<!-- /contract -->

## Description

`validate` extracts RDF blocks from a DataBook and validates them against a SHACL shapes graph. By default it validates all pushable RDF blocks; use `--block-id` to restrict to a single block. With `--header` it checks the frontmatter instead, against the shapes that come with the CLI, those of its profiles, and any for the header in the DataBook itself. A warning names each field that no shape describes. [Header fields as RDF](../header-fields.md) has the details.

The shapes reference supports fragment addressing: `shapes.databook.md#person-shapes` extracts the named block from a DataBook, while a plain `.ttl` path loads the file directly.

**Engine resolution** (in priority order):
1. `JENA_HOME/bin/shacl`, on Windows `JENA_HOME\bat\shacl.bat`, or `shacl` on PATH (Jena — recommended, supports SHACL 1.2)
2. pySHACL: the Node.js CLI runs the `pyshacl` command from PATH, and the Python CLI uses the library, installed with `pip install './python[validate]'`

pySHACL reads RDF 1.1 only, so blocks with RDF 1.2 syntax need Jena.

If the engine ends without writing a report, `validate` stops with exit code 3 and shows what it wrote. Jena does that on Windows when it can't find itself, and gives no error code of its own.

The output is a SHACL validation report wrapped in a new DataBook by default. Use `--no-wrap` for the raw report.

The Node.js CLI passes on what the engine prints. With pySHACL that is a plain text report, not Turtle, and `--format json-ld` does not convert it. For a report to process further, use Jena or the Python CLI.

Severity levels in the report:
- `sh:Violation` — structural error
- `sh:Warning` — incomplete or non-conformant
- `sh:Info` — informational deviation

The summary line and `--fail-on-violation` look only for `sh:Violation`. A report with only warnings counts as `CONFORMS`.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-b, --block-id <id>` | Validate only this block (default: all RDF blocks; not used with `--header`) |
| `--shapes <ref>` | SHACL shapes: `file#block-id` or plain `.ttl` file (required unless `--header`) |
| `--header` | Validate the frontmatter header against the bundled shapes, any declared `profiles[]` and the DataBook's own header shapes, instead of a data block |
| `--no-profiles` | With `--header`: leave out `profiles[]` and the DataBook's own shapes, and use the core header shapes only |
| `--offline-profiles` | With `--header`: take `profiles[]` from the bundled registry only, with no network fetch |
| `-s, --server <n>` | Named server (for future remote SHACL endpoint) |
| `-e, --endpoint <url>` | Remote SHACL validation endpoint (not yet implemented) |
| `--wrap` | Wrap report in a DataBook (default: on) |
| `--no-wrap` | Emit raw SHACL report without DataBook wrapping |
| `-f, --format <fmt>` | Report format: `turtle` (default), `json-ld` |
| `--fail-on-violation` | Exit with code 1 if report contains any `sh:Violation` |
| `-o, --output <file>` | Output file (default: stdout) |
| `-a, --auth <credential>` | Auth credential (for remote endpoint) |
| `--dry-run` | Print plan without validating |
| `-v, --verbose` | Log engine resolution and block details |
| `-q, --quiet` | Suppress CONFORMS/VIOLATION summary line |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | With `--fail-on-violation`: the report holds a violation |
| `2` | Usage or configuration error: bad arguments, a missing file, no such block |
| `3` | The SHACL engine failed |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# Validate all RDF blocks using shapes from a DataBook block
databook validate data.databook.md --shapes shapes.databook.md#person-shapes

# Validate a specific block with shapes from a plain .ttl file
databook validate data.databook.md --block-id primary-graph --shapes shapes.ttl

# Fail the process on any violation (useful for CI/CD gates)
databook validate data.databook.md --shapes shapes.ttl --fail-on-violation --no-wrap

# Write the validation report to a new DataBook
databook validate data.databook.md --shapes shapes.databook.md#org-shapes -o report.databook.md

# Self-validation — shapes block lives in the same DataBook as the data
databook validate registry.databook.md --shapes registry.databook.md#paper-shapes
```

## Related commands

- [`shacl2sparql`](shacl2sparql.md) — compile SHACL shapes to SPARQL retrieval queries (Node.js CLI only)
- [`convert`](convert.md) — convert the validation report to RDF/XML or JSON-LD
- [`transform`](transform.md) — apply XSLT to the converted report for HTML/Markdown rendering (Node.js CLI only)
