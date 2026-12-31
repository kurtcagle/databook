# databook to-rdf

Describe a whole DataBook as RDF: header, prose and blocks, in order.

## Synopsis

<!-- contract:synopsis -->
```
databook to-rdf [input] [options]
```
<!-- /contract -->

## Description

`to-rdf` describes the whole document in RDF: its header, each passage of prose, and each block with its annotations and content, in order. Nothing is lost, so [`from-rdf`](from-rdf.md) can write the document again. The description is the same one that HolonBridge stores.

The data in RDF blocks stays as text in that description. With `--payloads` it is also parsed, except in blocks marked `printed`, `hidden` or `reference`, and each block's triples go in a named graph: the one in its `databook:graph` annotation, or else the document's IRI, `#` and the block's id. The output is then TriG, unless JSON-LD is asked for. A block that does not parse gives a warning and is left out.

The header is one piece of YAML text in the description, with triples for its title, id, version and type. With `--header`, every field that a shape describes is a triple too, and a warning names the fields that no shape does. [Header fields as RDF](../header-fields.md) says how to add shapes for your own fields. `from-rdf` ignores these triples.

The document's IRI is the header's `id`. A document without one gets an IRI made from its content, so set an id or use `--doc-iri` to keep the IRI the same when the text changes.

The vocabulary is `https://w3id.org/databook/doc#`. Its shapes are in [`schema/databook-document.shacl.ttl`](../../schema/databook-document.shacl.ttl).

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-f, --format <fmt>` | Output format: `turtle` (default), `trig`, `n-triples`, `json-ld` |
| `--doc-iri <iri>` | Document IRI (default: the frontmatter `id`) |
| `--payloads` | Also parse each RDF block into a named graph. The output is then TriG |
| `--header` | Also write each header field as a triple, with the predicate that a shape gives it |
| `--fetch-profiles` | With `--header`: also read `profiles[]` that are not bundled, from their addresses |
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
# The document as Turtle
databook to-rdf notes.databook.md

# With each RDF block's triples in a named graph
databook to-rdf notes.databook.md --payloads -o notes.trig

# With each header field as a triple
databook to-rdf notes.databook.md --header

# As N-Triples, for a tool that reads nothing else
databook to-rdf notes.databook.md --format n-triples
```

## Related commands

- [`from-rdf`](from-rdf.md): the way back
- [`store`](store.md): keep the description in HolonBridge
- [`extract`](extract.md): only the content of one block
