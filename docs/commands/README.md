# Commands

Generated from [`contract/commands.yaml`](../../contract/commands.yaml), which every DataBook CLI follows. The Node.js CLI has all the commands under "Today". The Python CLI has all but five of them, and those under "Planned" too.

## Today

### Read and edit a file

| Command | What it does | CLIs |
| --- | --- | --- |
| [`head`](head.md) | Extract frontmatter / block metadata (read), or patch frontmatter in-place (update) | Node.js, Python |
| [`insert`](insert.md) | Insert a data file as a named block, or edit body prose, in an existing DataBook | Node.js, Python |
| [`drop`](drop.md) | Remove one or more named blocks from a DataBook | Node.js, Python |
| [`convert`](convert.md) | Convert a DataBook block to another format | Node.js, Python |
| [`extract`](extract.md) | Emit raw block content to stdout or a file | Node.js, Python |
| [`create`](create.md) | Wrap data files into a DataBook document | Node.js, Python |
| [`ingest`](ingest.md) | Convert a plain Markdown document to a DataBook | Node.js, Python |
| [`fetch`](fetch.md) | Retrieve a DataBook or block from an HTTP URL or registry alias | Node.js, Python |

### Validate

| Command | What it does | CLIs |
| --- | --- | --- |
| [`validate`](validate.md) | Run SHACL validation against RDF blocks in a DataBook, or its frontmatter header (--header) | Node.js, Python |

### Talk to a triplestore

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

### Pipelines and generation

| Command | What it does | CLIs |
| --- | --- | --- |
| [`process`](process.md) | Execute a processor-registry DataBook as a DAG pipeline | Node.js |
| [`transform`](transform.md) | Apply an XSLT stylesheet to XML content from a DataBook or plain XML file | Node.js |
| [`prompt`](prompt.md) | Send a DataBook (or block) as context to an LLM and write the response to an output DataBook | Node.js |
| [`shacl2sparql`](shacl2sparql.md) | Compile SHACL shapes to SPARQL SELECT/CONSTRUCT retrieval queries | Node.js |

## Planned for version 2

A draft. Names and options can still change.

### The whole document

| Command | What it does | CLIs |
| --- | --- | --- |
| `databook format <files...> [options]` | Rewrite a DataBook in canonical form | Node.js, Python |
| `databook migrate <files...> [options]` | Rewrite a DataBook from an older form in the current one, changing nothing else | Node.js, Python |
| `databook to-rdf [input] [options]` | Describe a whole DataBook as RDF: header, prose and blocks, in order | Node.js, Python |
| `databook from-rdf [input] [options]` | Write the DataBook that an RDF description stands for | Node.js, Python |
| `databook query <source> [options]` | Run a SPARQL query on a DataBook's own data, with no server | Node.js, Python |
| `databook view <file> [options]` | Open a DataBook in the web browser as a formatted page | Node.js, Python |

### Talk to HolonBridge

| Command | What it does | CLIs |
| --- | --- | --- |
| `databook store <file> [options]` | Store a whole DataBook in HolonBridge, replacing its earlier version | Node.js, Python |
| `databook render [options]` | Write out a DataBook stored in HolonBridge | Node.js, Python |
| `databook sequence [options]` | List the passages and blocks of a DataBook stored in HolonBridge, in order | Node.js, Python |
| `databook land <file> [options]` | Land a DataBook's data in a graph through HolonBridge, which checks it and returns a receipt | Node.js, Python |

- `ingest` becomes `from-markdown`. The old name keeps working. In HolonBridge, "ingest" means landing a DataBook's data in a graph.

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
