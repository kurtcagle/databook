# Commands

Generated from [`contract/commands.yaml`](../../contract/commands.yaml), which every DataBook CLI follows.

## Read and edit a file

| Command | What it does | CLIs |
| --- | --- | --- |
| [`head`](head.md) | Extract frontmatter / block metadata (read), or patch frontmatter in-place (update) | Node.js, Python |
| [`insert`](insert.md) | Insert a data file as a named block, or edit body prose, in an existing DataBook | Node.js, Python |
| [`drop`](drop.md) | Remove one or more named blocks from a DataBook | Node.js, Python |
| [`convert`](convert.md) | Convert a DataBook block to another format | Node.js, Python |
| [`extract`](extract.md) | Emit raw block content to stdout or a file | Node.js, Python |
| [`create`](create.md) | Wrap data files into a DataBook document | Node.js, Python |
| [`from-markdown`](from-markdown.md) | Convert a plain Markdown document to a DataBook | Node.js, Python |
| [`fetch`](fetch.md) | Retrieve a DataBook or block from an HTTP URL or registry alias | Node.js, Python |

## The whole document

| Command | What it does | CLIs |
| --- | --- | --- |
| [`format`](format.md) | Rewrite a DataBook in canonical form (new in 2.0) | Node.js, Python |
| [`migrate`](migrate.md) | Rewrite a DataBook from an older form in the current one, changing nothing else (new in 2.0) | Node.js, Python |
| [`to-rdf`](to-rdf.md) | Describe a whole DataBook as RDF: header, prose and blocks, in order (new in 2.0) | Node.js, Python |
| [`from-rdf`](from-rdf.md) | Write the DataBook that an RDF description stands for (new in 2.0) | Node.js, Python |
| [`query`](query.md) | Run a SPARQL query on a DataBook's own data, with no server (new in 2.0) | Node.js, Python |
| [`view`](view.md) | Open a DataBook in the web browser as a formatted page (new in 2.0) | Node.js, Python |

## Validate

| Command | What it does | CLIs |
| --- | --- | --- |
| [`validate`](validate.md) | Run SHACL validation against RDF blocks in a DataBook, or its frontmatter header (--header) | Node.js, Python |
| [`profile`](profile.md) | Show the shapes a header has to follow and whose they are, or keep a copy of its profiles' shapes in the DataBook (new in the next version) | Node.js, Python |

## Talk to a triplestore

| Command | What it does | CLIs |
| --- | --- | --- |
| [`push`](push.md) | Transfer RDF blocks from a DataBook to a SPARQL triplestore via GSP | Node.js, Python |
| [`pull`](pull.md) | Retrieve RDF from a SPARQL triplestore into a DataBook | Node.js, Python |
| [`sparql`](sparql.md) | Execute a SPARQL SELECT, CONSTRUCT, or ASK query against a triplestore | Node.js, Python |
| [`sparql-update`](sparql-update.md) | Execute a SPARQL INSERT, DELETE, or DROP update against a triplestore | Node.js, Python |
| [`describe`](describe.md) | Retrieve resource descriptions by IRI from a SPARQL triplestore (SPARQL DESCRIBE) | Node.js, Python |
| [`clear`](clear.md) | Remove named graphs from a triplestore via GSP DELETE, or DROP ALL graphs in a dataset | Node.js, Python |
| [`list`](list.md) | List DataBooks in the triplestore (index graph or #meta fallback) | Node.js, Python |
| [`delete`](delete.md) | Delete a DataBook's named graphs and index record from the triplestore | Node.js, Python |
| [`index`](index.md) | Manage the dataset index named graph (repair, rebuild, show) | Node.js |

## Talk to HolonBridge

| Command | What it does | CLIs |
| --- | --- | --- |
| [`store`](store.md) | Store a whole DataBook in HolonBridge, replacing its earlier version (new in 2.0) | Node.js, Python |
| [`render`](render.md) | Write out a DataBook stored in HolonBridge (new in 2.0) | Node.js, Python |
| [`sequence`](sequence.md) | List the passages and blocks of a DataBook stored in HolonBridge, in order (new in 2.0) | Node.js, Python |
| [`land`](land.md) | Land a DataBook's data in a graph through HolonBridge, which checks it and returns a receipt (new in 2.0) | Node.js, Python |

## Pipelines and generation

| Command | What it does | CLIs |
| --- | --- | --- |
| [`process`](process.md) | Execute a processor-registry DataBook as a DAG pipeline | Node.js |
| [`transform`](transform.md) | Apply an XSLT stylesheet to XML content from a DataBook or plain XML file | Node.js |
| [`prompt`](prompt.md) | Send a DataBook (or block) as context to an LLM and write the response to an output DataBook | Node.js |
| [`shacl2sparql`](shacl2sparql.md) | Compile SHACL shapes to SPARQL SELECT/CONSTRUCT retrieval queries | Node.js |

`ingest` is now called `from-markdown`. The old name keeps working. In HolonBridge, "ingest" means landing a DataBook's data in a graph.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Runtime error, or only part of the work was done |
| `2` | Usage or configuration error: bad arguments, a missing file, no such block |
| `3` | Access refused (401 or 403) |
| `4` | Endpoint unreachable |
| `5` | Nothing found: the query or graph returned no data |

A few commands give a code another meaning. Their own pages say so.
