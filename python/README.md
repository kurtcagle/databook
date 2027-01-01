# databook for Python

A library and a command line for DataBooks: Markdown documents with a YAML
header and fenced blocks of RDF, SPARQL, SHACL and other data. It has the same
commands as the Node.js CLI in [`js/`](https://github.com/kurtcagle/databook/tree/main/js), and both are tested against the
same files in [`conformance/`](https://github.com/kurtcagle/databook/tree/main/conformance).

## Install

With Python 3.10 or later:

```sh
pip install databook               # the library and the CLI
pip install 'databook[validate]'   # with pySHACL, for `databook validate`
```

`databook validate` uses Jena's `shacl` instead when it is on the `PATH` or in
`$JENA_HOME/bin` (on Windows, `%JENA_HOME%\bat`). pySHACL reads RDF 1.1 only, so shapes or data in RDF 1.2 need
Jena.

The Node.js CLI installs a command called `databook` too. With both installed,
`python -m databook` always runs this one.

## The library

```python
from databook import from_rdf, parse, to_rdf

with open("notes.databook.md", encoding="utf-8", newline="") as file:
    book = parse(file.read())

book.frontmatter["title"]
[(block.id, block.lang) for block in book.blocks]
book.render()                           # canonical form

described = to_rdf(book)                # header, prose and blocks, in order
print(described.serialize("turtle"))
from_rdf(described.triples) == book     # True
```

`parse` refuses a fence that is never closed, two blocks with one id, and a
header that is not valid YAML. It raises `DataBookParseError`, whose `code` is
`unterminated-fence`, `duplicate-id` or `bad-frontmatter`.

Documents in an older form, with the header in a `<script>` element or block ids
inside the fence, are read in full. `book.older_forms` says which form was met.

Reading and rendering need only PyYAML. The RDF functions use pyoxigraph, which
reads RDF 1.2.

## The command line

```sh
databook --help
databook head notes.databook.md
databook query notes.databook.md#who-lives-where --format markdown
databook to-rdf notes.databook.md --payloads
databook view notes.databook.md
```

[`docs/commands`](https://github.com/kurtcagle/databook/tree/main/docs/commands) describes each command. `databook COMMAND
--help` shows the same options, because both come from
[`contract/commands.yaml`](https://github.com/kurtcagle/databook/blob/main/contract/commands.yaml).

Five commands are in the Node.js CLI only: `process`, `transform`, `prompt`,
`shacl2sparql` and `index`.

### HolonBridge

`store`, `render`, `sequence` and `land` talk to a HolonBridge. Give its address
and your own access token in the environment:

```sh
export DATABOOK_BRIDGE_ENDPOINT=https://bridge.example.org
export DATABOOK_BRIDGE_AUTH=...
databook store notes.databook.md --graph urn:example:notes
```

or name it in `processors.toml` and use `--server`. See
[Configuration](https://github.com/kurtcagle/databook/blob/main/docs/configuration.md).

The token is never printed, and never sent on to another server.

### Queries

`databook query` runs in memory and changes nothing. Each RDF block is loaded into
a graph named `<document id>#<block id>`, or the one that its `databook:graph`
names. A query with no `FROM` sees all of them merged. Blocks marked as samples are
left out unless `--block-id` names them. A query that would call another server
with `SERVICE` is refused before it runs.

## The MCP server

`databook-mcp` lets Claude, or any other MCP client, work with the DataBook files in
one folder of your computer. [Its page](https://github.com/kurtcagle/databook/blob/main/docs/mcp-server.md) says how to set it up and
what it can reach.

## Develop

```sh
python -m venv .venv && . .venv/bin/activate
pip install -e './python[test]'
pytest python
```

The tests need no network. Each one that talks to a server starts a stand-in.

`src/databook/document.py` and `rdf.py` come from HolonBridge's
`databook_rdf.py`. `yamlio.py` follows the layout rules of
[js-yaml](https://github.com/nodeca/js-yaml), © Vitaly Puzrin, MIT licence, so that
both CLIs write a header the same way.

Licensed under the Apache License 2.0.
