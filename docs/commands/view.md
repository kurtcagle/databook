# databook view

Open a DataBook in the web browser as a formatted page.

## Synopsis

<!-- contract:synopsis -->
```
databook view <file> [options]
```
<!-- /contract -->

## Description

`view` makes one HTML page that holds the whole DataBook, and opens it in your web browser. The page needs no server and fetches nothing: everything it shows comes from the file.

The header is hidden at first. A button shows it, and `--header` opens the page with it showing.

Each block is shown for what it is:

| Block | Shown as |
| --- | --- |
| Turtle, TriG, N-Triples, N-Quads | Coloured source, with a switch to a table of its triples |
| SPARQL query | Source with a **Run** button. The query runs in the page on the document's own data |
| SPARQL update | Source only |
| SHACL | Source, with a switch to a table of the shapes |
| Mermaid, Graphviz | The drawing, with a switch to the source |
| JSON, YAML, JSON-LD | A tree that folds, with a switch to the source |
| CSV, TSV | A table, with a switch to the source |
| HTML, SVG | A frame in which no script runs, with a switch to the source |
| Prompt | The text, with a field for each variable and a **Copy** button |
| Anything else | Source |

A block marked `printed` never gets a **Run** button. One marked `reference` is behind a link. One marked `hidden` is not in the page at all. **Run** refuses updates and queries that call another server.

A query marked `mode=executed` with an `endpoint` runs on the document's own data too, and the page says so. Nothing is sent to the endpoint.

The page is written to the temporary folder. To keep it or send it to someone, use `-o`. It has the whole document in it, so treat it like the DataBook itself.

## Options

<!-- contract:options -->
| Option | Description |
| --- | --- |
| `--header` | Open the page with the header showing (default: hidden, with a button to show it) |
| `-o, --output <file>` | Write the page to this file instead of opening it |
| `--no-open` | Write the page to a temporary file and print its path |
| `-q, --quiet` | Suppress warnings |
<!-- /contract -->

## Exit codes

<!-- contract:exit-codes -->
The [usual exit codes](README.md#exit-codes).
<!-- /contract -->

## Examples

```bash
# Open a DataBook
databook view notes.databook.md

# Start with the header showing
databook view notes.databook.md --header

# Write the page without opening it
databook view notes.databook.md -o notes.html
```

To see everything the page can do, open [`examples/harbour-weather.databook.md`](../../examples/harbour-weather.databook.md). It has a block for every display, and each section says what to look for. One of its blocks is JSON that is broken on purpose, and one has its id inside the fence, as older DataBooks do, so `view` gives the `W_OLDER_FORM` warning for it.

## Related commands

- [`query`](query.md): run a query in the terminal
- [`head`](head.md): print the header
