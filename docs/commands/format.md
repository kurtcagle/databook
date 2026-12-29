# databook format

Rewrite a DataBook in canonical form.

## Synopsis

<!-- contract:synopsis -->
```
databook format <files...> [options]
```
<!-- /contract -->

## Description

`format` writes each file again in canonical form, which is the form HolonBridge writes:

- each block's id and other annotations are on comment lines directly above its fence, in alphabetical order after the id
- fences are the shortest run of backticks that holds the content
- there is one blank line between passages and blocks, and one newline at the end

The header, the prose and the blocks' content are not changed. Formatting a file twice gives the same file as formatting it once, so `--check` can guard a repository.

Files in an older form are read in full and written in the current one. To change only that and leave the rest of the layout alone, use [`migrate`](migrate.md).

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--check` | List the files that are not in canonical form and exit with code 1, without writing |
| `-o, --output <file>` | Output file, for a single input (default: overwrites the input) |
| `--dry-run` | Print the result without writing |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | With `--check`: a file is not in canonical form |
| `2` | Usage or configuration error: bad arguments, a missing file, no such block |
| `3` | Access refused (401 or 403) |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# Rewrite one file
databook format notes.databook.md

# Fail in CI when a file is not in canonical form
databook format docs/*.databook.md --check

# Write the result somewhere else
databook format notes.databook.md -o tidy.databook.md
```

## Related commands

- [`migrate`](migrate.md): change an older form and nothing else
- [`validate`](validate.md): check the header or the data against SHACL shapes
