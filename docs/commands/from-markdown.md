# databook from-markdown

Convert a plain Markdown document into a DataBook by uplifting semantic fenced blocks and generating YAML frontmatter.

## Synopsis

<!-- contract:synopsis -->
```
databook from-markdown [input] [options]
```
<!-- /contract -->

## Description

This command was called `ingest` up to version 1.5.0, and `databook ingest` still works. In HolonBridge, "ingest" means landing a DataBook's data in a graph, which is what [`land`](land.md) does.

`from-markdown` is a document conversion tool for bringing existing Markdown content into the DataBook ecosystem. It:

1. Parses the source Markdown front matter (if present) and maps known fields to DataBook frontmatter
2. Scans all fenced blocks and classifies them by label or adjacent `<!-- databook:* -->` annotations
3. Uplifts semantic blocks (Turtle, SPARQL, SHACL, JSON-LD, etc.) with DataBook metadata
4. Counts triples for RDF blocks to populate `graph.triple_count` and `graph.subjects`. The Node.js CLI leaves out JSON-LD and TriG blocks, so its numbers can be lower
5. Writes the DataBook to stdout, or to the file that `-o` names

Non-semantic fenced blocks (JavaScript, Python, bash, etc.) are preserved verbatim as display-only content.

**Two-phase workflow:** Phase 1 is this command. It uses rules only, and calls no language model. Phase 2 is optional: `databook prompt --patch frontmatter.description` has a language model write a description. Only the Node.js CLI has `prompt`.

## Uplifted fence labels

`turtle`, `turtle12`, `trig`, `json-ld`, `shacl`, `sparql`, `sparql-update`, `prompt`, `manifest`

A `json` block with an `@context` is uplifted as `json-ld`, and an `xml` block with `rdf:RDF` as `xml`. A block of any language is uplifted if it has a `<!-- databook:* -->` annotation above it.

Display-only (not uplifted): `javascript`, `js`, `python`, `bash`, `html`, `css`, `sql`, and others, `ttl` among them.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `-o, --output <file>` | Output file (default: stdout) |
| `--base-iri <iri>` | Base IRI for RDF triple counting (default: `https://example.org/`) |
| `--namespace <iri>` | `graph.namespace` to inject into frontmatter |
| `--domain <iri>` | `domain` to inject into frontmatter |
| `--id <iri>` | Override generated document IRI |
| `--version <v>` | Override version (default: `1.0.0`) |
| `--source-iri <iri>` | Override source IRI in `process.inputs` |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `--dry-run` | Print block scan summary without writing output |
| `-v, --verbose` | Emit per-block classification details |
| `-q, --quiet` | Suppress progress messages |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Convert a Markdown article
databook from-markdown article.md -o article.databook.md

# Specify a base IRI for triple counting
databook from-markdown article.md --base-iri https://vocab.example.org/ -o article.databook.md

# Preview classification without writing
databook from-markdown article.md --dry-run --verbose

# Read from stdin
cat article.md | databook from-markdown - -o article.databook.md

# Phase 2 enrichment after conversion (Node.js CLI only)
databook prompt article.databook.md \
  --prompt "Write a concise 2-sentence description of this DataBook" \
  --patch frontmatter.description
```

## Related commands

- [`create`](create.md) — build a DataBook from raw data files (not Markdown)
- [`insert`](insert.md) — add blocks to an existing DataBook
- [`prompt`](prompt.md) — LLM enrichment of frontmatter fields (Node.js CLI only)
