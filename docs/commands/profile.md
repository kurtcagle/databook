# databook profile

Show the shapes that a DataBook's header has to follow and whose they are, or keep a copy of its profiles' shapes in it.

## Synopsis

<!-- contract:synopsis -->
```
databook profile <source> [options]
```
<!-- /contract -->

## Description

`<source>` is a DataBook file or the IRI of a profile.

By default, `profile` prints the shapes as Turtle: the core ones, those of each profile in the header, then the DataBook's own. Each part is under a comment with its origin and version. The whole is valid Turtle, so you can save it and give it to a SHACL tool. With a profile's IRI, it prints the shapes of that profile.

`-f json` lists the fields that the shapes describe, with the origin of each: `core`, a profile's IRI, or `#` and the id of the DataBook's own block. Each field has its whole path, such as `review.status`, also if its shape has the plain name `status`. The list has what each field means, its rules and its instructions to agents. An instruction whose origin isn't `core` is from whoever wrote that shape. [Instructions to agents](../header-fields.md#instructions-to-agents) says how to treat it.

`--include` puts a copy of each declared profile's shapes in the DataBook, at the end. `--update` reads the profiles again, shows the lines that change, checks the header against the new shapes and replaces the copies. [Keep a copy of a profile's shapes](../header-fields.md#keep-a-copy-of-a-profiles-shapes) has the rules for using a copy.

A profile is read from the ones that come with DataBook, or else from its web address. `--profile-file` reads it from a file instead, to try a profile before it's published. Nothing is ever written to a profile's address.

The check in `--update` needs Jena's `shacl` or pySHACL, like [`validate`](validate.md). Without either, a warning says that the header wasn't checked.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--include` | Put a copy of the shapes of each declared profile in the DataBook |
| `--update` | Bring the copies in the DataBook up to date with their profiles |
| `--profile <iri>` | Only this declared profile (repeatable) |
| `--profile-file <file>` | Read a profile from this file, whose `id` is the profile's IRI, and not from its address (repeatable) |
| `--offline-profiles` | Read profiles from the bundled registry only, with no network fetch |
| `-f, --format <fmt>` | What to show: `turtle` (default), `json` |
| `--no-core` | Leave the core shapes out of what is shown |
| `--no-check` | With `--update`: don't check the header against the new shapes |
| `--force` | With `--update`: replace a copy that was edited, or whose new shapes the header does not pass |
| `-o, --output <file>` | Output file (default: stdout, or with `--include` and `--update` the source DataBook) |
| `--dry-run` | With `--include` or `--update`: print the resulting document to stdout without writing |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-q, --quiet` | Suppress info and warning messages |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | A profile could not be read, or a copy was left as it was |
| `2` | Usage or configuration error: bad arguments, a missing file, no such block |
| `3` | The SHACL engine failed |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# All the shapes for this header, each part with its origin
databook profile notes.databook.md

# What the profiles and the DataBook itself add, as fields
databook profile notes.databook.md --no-core -f json

# The shapes of one profile
databook profile https://example.org/profiles/field-notes

# Put copies in, to work without the network
databook profile notes.databook.md --include

# See what an update would change
databook profile notes.databook.md --update --dry-run

# Try a new version of a profile before it's published
databook profile notes.databook.md --update --profile-file field-notes.databook.md -o trial.databook.md
```
