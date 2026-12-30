# databook from-rdf

Write the DataBook that an RDF description stands for.

## Synopsis

<!-- contract:synopsis -->
```
databook from-rdf [input] [options]
```
<!-- /contract -->

## Description

`from-rdf` takes the RDF that [`to-rdf`](to-rdf.md) writes and gives the DataBook back in canonical form.

The format is found from the file's extension or `--from`. Text from standard input is read as TriG, which takes in Turtle and N-Triples too.

A graph that breaks the document model is refused, with the reason: a document with two sequences, a list that loops or breaks off, a segment of an unknown type, and so on. If a graph is sound but the text it gives would read back differently, there is a `W_READS_DIFFERENTLY` warning.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--from <format>` | Input format (default: from the file name) |
| `--doc-iri <iri>` | Which document to write, when the RDF describes more than one |
| `-o, --output <file>` | Output file (default: stdout) |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# There and back
databook to-rdf notes.databook.md -o notes.ttl
databook from-rdf notes.ttl -o notes-again.databook.md

# One document out of several in the same file
databook from-rdf library.trig --doc-iri https://example.org/databooks/notes
```

## Related commands

- [`to-rdf`](to-rdf.md)
- [`render`](render.md): the same for a document that HolonBridge stores
