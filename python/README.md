# databook for Python

A library and a command line for DataBooks: Markdown documents with a YAML
header and fenced blocks of RDF, SPARQL, SHACL and other data. It has the same
commands as the Node.js CLI in [`../js`](../js), and both are tested against the
same files in [`../conformance`](../conformance).

This is a development version. Nothing is published to PyPI yet.

## Install

From a copy of the repository, with Python 3.10 or later:

```sh
pip install ./python               # the library and the CLI
pip install './python[validate]'   # with pySHACL, for `databook validate`
```

`databook validate` uses Jena's `shacl` instead when it is on the `PATH` or in
`$JENA_HOME/bin`. pySHACL reads RDF 1.1 only, so shapes or data in RDF 1.2 need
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

[`docs/commands`](../docs/commands) describes each command. `databook COMMAND
--help` shows the same options, because both come from
[`contract/commands.yaml`](../contract/commands.yaml).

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

or name it in `processors.toml` and use `--server home`:

```toml
[bridges.home]
endpoint = "https://bridge.example.org"
auth_env = "HOME_BRIDGE_TOKEN"
dataset = "notes"
```

The token is never printed, and never sent on to another server.

### Queries

`databook query` runs in memory and changes nothing. Each RDF block is loaded into
a graph named `<document id>#<block id>`, or the one that its `databook:graph`
names. A query with no `FROM` sees all of them merged. Blocks marked as samples are
left out unless `--block-id` names them. A query that would call another server
with `SERVICE` is refused before it runs.

## The MCP server

`databook-mcp` lets Claude, or any other MCP client, work with the DataBook files in
one folder of your computer. Install it with its extra, and name the folder:

```sh
pip install './python[mcp]'
databook-mcp ~/databooks               # --read-only saves nothing
```

A client starts it for you. For Claude Desktop, put this in
`claude_desktop_config.json`, with full paths:

```json
{
  "mcpServers": {
    "databook-files": {
      "command": "/path/to/.venv/bin/databook-mcp",
      "args": ["/path/to/databooks"]
    }
  }
}
```

For Claude Code:

```sh
claude mcp add databook-files -- /path/to/.venv/bin/databook-mcp /path/to/databooks
```

| Tool | What it does |
|---|---|
| `inspect_databook` | lists the DataBooks in the folder, or shows one's header and blocks, or one block |
| `create_databook` | writes a new DataBook from prose and blocks |
| `validate_databook` | checks its data against SHACL shapes, or its header |
| `format_databook` | rewrites it in canonical form |
| `migrate_databook` | rewrites it from an older form |
| `convert_databook_block` | writes a block in another format |
| `fetch_databook` | gets a DataBook from a public web address |
| `write_databook_as_rdf` | describes the whole document as RDF |
| `read_databook_from_rdf` | rebuilds the document from that RDF |
| `query_databook` | runs SPARQL on the data inside one DataBook |

Each takes a file in the folder or the text itself, and returns the result or saves it.
HolonBridge's tools store DataBooks in a dataset. These store nothing, and their
descriptions say when to use the bridge's instead, so both servers can be connected.

What it can reach:

- It opens and saves only inside the folder. A link that leads outside is refused, and
  so are hidden files and folders. Without a folder it takes text only.
- It replaces a file only when told to, and saves only documents and data, never
  scripts or web pages.
- Only `fetch_databook` uses the network. It sends no credentials and refuses addresses
  on your computer or your own network.
- Queries run in memory, cannot call another server, and are stopped after a minute.
  Nothing else in a DataBook is run.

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
