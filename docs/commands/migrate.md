# databook migrate

Rewrite a DataBook from an older form in the current one, changing nothing else.

## Synopsis

<!-- contract:synopsis -->
```
databook migrate <files...> [options]
```
<!-- /contract -->

## Description

`migrate` moves a DataBook from an older form to the current one, and leaves every other line as it is. The older forms are:

- a header in `<script language="application/yaml">` in place of `---` lines
- block ids and other annotations inside the fence in place of above it

Nobody has to migrate. Version 2 reads the older forms in full, with a `W_OLDER_FORM` warning, and every command that writes a block writes it in the current form. The current form can be read by every CLI since 19 May 2026.

A file that is already in the current form is not touched.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--check` | List the files in an older form and exit with code 1, without writing |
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
| `1` | With `--check`: a file is in an older form |
| `2` | Usage or configuration error: bad arguments, a missing file, no such block |
| `3` | Access refused (401 or 403) |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# See what would change
databook migrate old.databook.md --dry-run

# Migrate every DataBook in a folder
databook migrate docs/*.databook.md

# List the files that are in an older form, and fail if there are any
databook migrate docs/*.databook.md --check
```

## Related commands

- [`format`](format.md): rewrite the whole file in canonical form
