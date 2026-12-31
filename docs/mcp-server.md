# The MCP server

`databook-mcp` lets Claude, or any other MCP client, read, check and write the DataBooks in one folder of your computer. It runs on your computer, and the client starts it for you.

## Install

With Python 3.10 or later:

```bash
python -m venv .venv
. .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install 'databook[mcp]'
databook-mcp --version
```

You need the full path of the command in the next step. `command -v databook-mcp` prints it, and `where databook-mcp` does on Windows.

## Connect Claude Desktop

Open **Settings**, then **Developer**, then **Edit Config**. Add the server, with full paths, and start Claude Desktop again:

```json
{
  "mcpServers": {
    "databook-files": {
      "command": "/path/to/.venv/bin/databook-mcp",
      "args": ["/path/to/my/databooks"]
    }
  }
}
```

On Windows, write each `\` in a path as `\\`.

## Connect Claude Code

```bash
claude mcp add databook-files -- /path/to/.venv/bin/databook-mcp /path/to/my/databooks
```

## Try it

Ask: "Which DataBooks are in my folder, and what is in each?"

## Settings

| Start it with | To |
| --- | --- |
| a folder | work with the files in it |
| `--read-only` | read and check, and save nothing |
| no folder | take a DataBook's text in the conversation only |

## The tools

| Tool | What it does |
| --- | --- |
| `inspect_databook` | Lists the DataBooks in the folder, or shows one's header and blocks, or one block |
| `create_databook` | Writes a new DataBook from prose and blocks |
| `validate_databook` | Checks its data against SHACL shapes, or its header. The report leaves out [instructions to agents](header-fields.md#instructions-to-agents) |
| `show_header_fields` | Lists the header fields that the core, the DataBook's profiles and its own shapes describe: what each means, its rules and its origin |
| `format_databook` | Rewrites it in canonical form |
| `migrate_databook` | Rewrites it from an older form |
| `convert_databook_block` | Writes a block in another format |
| `fetch_databook` | Gets a DataBook from a public web address |
| `write_databook_as_rdf` | Describes the whole document as RDF, with its [header fields](header-fields.md) as triples if asked |
| `read_databook_from_rdf` | Rebuilds the document from that RDF |
| `query_databook` | Runs SPARQL on the data inside one DataBook |

Each takes a file in the folder, or the text itself. It returns the result, or saves it.

## With HolonBridge

HolonBridge has MCP tools for DataBooks too. The two do different work, and can be connected at the same time. HolonBridge stores documents and lands their data in a dataset, for everyone who can read it. This server works on files, and stores nothing in a dataset. The tools' descriptions tell the client which to use.

## What it can reach

- It opens and saves only inside the folder. A link that leads outside is refused, and so are hidden files and folders.
- It replaces a file only when told to. It saves only documents and data, never scripts or web pages.
- Only `fetch_databook` uses the network. It sends no credentials, and refuses addresses on your computer or your own network.
- Queries run in memory and cannot call another server.
- Nothing else in a DataBook is run.

| Limit | |
| --- | --- |
| A file or text it reads | 20 MB |
| An answer | 100,000 characters |
| A query or a validation | 60 seconds |

A DataBook can hold text written to mislead an assistant, as any document can. Read what Claude proposes before you let it act on a DataBook from someone you don't know.

## If it does not start

- Run the command yourself, with the same folder. If it waits and prints nothing, it works. Press Ctrl+C to stop it.
- "databook-mcp needs the MCP library": install `./python[mcp]`, not `./python`.
- The client shows no tools: check that both paths are full paths, and start the client again.
