# Installation

There are two command-line tools, one for Node.js and one for Python. They take the same commands and give the same answers, so install the one that suits you. Five commands are in the Node.js one only: `process`, `transform`, `prompt`, `shacl2sparql` and `index`. The MCP server comes with the Python one.

Version 2 is not published to npm or PyPI yet, so both are installed from a copy of the repository:

```bash
git clone https://github.com/kurtcagle/databook.git
cd databook
```

## Node.js

Needs Node.js 18 or later. It is tested on 20 and 22.

```bash
npm install
npm link
databook --version
```

To use it without `npm link`, run `node bin/databook.js` in place of `databook`.

## Python

Needs Python 3.10 or later. Use a virtual environment, so that nothing else on your computer changes:

```bash
python -m venv .venv
. .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install './python[validate]'
databook --version
```

| Install | What you get |
| --- | --- |
| `./python` | The library and the command-line tool |
| `./python[validate]` | The same, with pySHACL for `databook validate` |
| `./python[mcp]` | All of that, and [the MCP server](mcp-server.md) |

## Both at once

Both tools install a command called `databook`, and the first one on your `PATH` runs. `python -m databook` always runs the Python one.

## Optional tools

| Tool | Needed for | How it is found |
| --- | --- | --- |
| [Apache Jena](https://jena.apache.org) | `validate` with RDF 1.2, and `process` | `JENA_HOME`, or `shacl` on the `PATH`. `process` uses [`processors.toml`](configuration.md#tools-for-process) |
| [pySHACL](https://github.com/RDFLib/pySHACL) | `validate`, when Jena is not there | Python: the `validate` extra. Node.js: `pyshacl` on the `PATH` |
| [Saxon-HE](https://www.saxonica.com) | `transform` with XSLT 2 or 3 | `SAXON_JAR`, or `saxon` on the `PATH` |
| xsltproc | `transform` with XSLT 1 | on the `PATH` |

pySHACL reads RDF 1.1 only. Shapes or data in RDF 1.2 need Jena.

Everything else works without them. That includes queries over a DataBook's own data, conversion between RDF formats, and RDF 1.2.

## Try it

```bash
databook head examples/minimal.databook.md
databook to-rdf examples/minimal.databook.md
databook view examples/skos-taxonomy.databook.md
```

Next, [name your servers](configuration.md), if you use any.

## Update or remove

| | Node.js | Python |
| --- | --- | --- |
| Update | `git pull`, then `npm install` | `git pull`, then `pip install --upgrade './python[validate]'` |
| Remove | `npm unlink -g databook-cli` | `pip uninstall databook` |
