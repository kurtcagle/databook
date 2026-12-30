# databook transform

Apply an XSLT stylesheet to XML content extracted from a DataBook or a plain XML/RDF file.

## Synopsis

<!-- contract:synopsis -->
```
databook transform [source] [options]
```
<!-- /contract -->

## Description

Only the Node.js CLI has this command.

`transform` extracts an XML block from a DataBook (or accepts a plain XML file) and applies an XSLT stylesheet to produce HTML, XML, or text output. Both the source content and the stylesheet can live inside DataBooks as named blocks. Name them with `--block-id` and `--xslt-block-id`: the `file#block-id` form does not work here. Without these, the first XML or XSLT block is used.

**Typical pipeline for SHACL report rendering:**
```
validate → report DataBook
  → convert --to xml-rdf → RDF/XML file
    → transform --xslt report.xsl → HTML or Markdown
```

**Processor resolution** (`--processor auto`):
1. `SAXON_JAR` environment variable → `java [JVM_ARGS] -jar $SAXON_JAR` (Saxon)
2. `saxon` on PATH
3. `xsltproc` on PATH (XSLT 1.0 only)

Saxon (2.0/3.0) is strongly recommended for RDF/XML rendering. `xsltproc` is XSLT 1.0 only and may not handle all RDF namespace patterns. `--to` does not set the output method of `xsltproc`, so use `xsl:output` in the stylesheet.

## Running a stylesheet you did not write

A stylesheet can read files and use the network, and `transform` warns about that each time (`W_NOT_CLOSED`, which `--quiet` hides). With `--closed`, a stylesheet that uses `doc()`, `document()`, `xsl:import`, `xsl:result-document`, an extension function or anything else that reaches past its input is refused before it starts, and so is a source with a document type declaration. The processor is also told not to use the network or load entities.

`--closed` checks what the stylesheet says. It is not a sandbox around the processor, so keep Saxon or xsltproc up to date.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--xslt <file>` | XSLT DataBook or plain `.xslt`/`.xsl` stylesheet file (required) |
| `-b, --block-id <id>` | Block ID to extract from source DataBook |
| `--xslt-block-id <id>` | Block ID to extract from XSLT DataBook |
| `--param <name=value>` | XSLT parameter (repeatable) |
| `--to <format>` | Output method: `html` \| `xml` \| `text` (default: auto-detected) |
| `--processor <mode>` | Processor: `auto` (default) \| `saxon` \| `xsltproc` |
| `--encoding <enc>` | Output encoding: `utf8` (default), `utf8bom`, `utf16` |
| `-o, --output <file>` | Write output to file instead of stdout |
| `--closed` | Refuse a stylesheet or source that could read other files or use the network. For a document you did not write |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Usage error, or no XSLT processor |
| `2` | No such block |
| `3` | The XSLT processor failed |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |
<!-- /contract -->

## Examples

```bash
# Transform an RDF/XML file to HTML using Saxon
databook transform report.rdf --xslt shacl-to-html.xsl -o report.html

# Use a stylesheet embedded in a DataBook
databook transform report.rdf --xslt pipeline.databook.md --xslt-block-id html-stylesheet -o report.html

# Transform to Markdown using a different stylesheet
databook transform report.rdf --xslt shacl-to-markdown.xsl --to text -o report.md

# Pass XSLT parameters
databook transform data.rdf --xslt report.xsl --param title="My Report" -o report.html

# Use xsltproc explicitly (XSLT 1.0)
databook transform data.rdf --xslt simple.xsl --processor xsltproc
```

## Related commands

- [`convert`](convert.md) — convert Turtle/RDF to RDF/XML (`--to xml-rdf`) before transforming
- [`validate`](validate.md) — produce the SHACL report that is the typical input to `transform`
